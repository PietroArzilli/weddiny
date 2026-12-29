/*
  Weddiny · sito + server in locale, senza bisogno di Vercel (npm run dev:api)
  Fa quello che fa Vercel: serve i file del sito, esegue le funzioni in api/ e applica gli header di vercel.json.
  Le variabili arrivano da .env. Ascolta solo su questo computer.
*/
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const PORTA = Number(process.env.PORT) || 4322;
const TIPI = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.pdf': 'application/pdf',
};
const PUBBLICI = /^\/(index\.html$|(area|assets|conferma|cookie|css|js|privacy)\/)/;

const { headers: regole = [] } = JSON.parse(await readFile(join(RADICE, 'vercel.json'), 'utf8'));
const headerPer = (percorso) => Object.fromEntries(regole
  .filter((r) => new RegExp(`^${r.source}$`).test(percorso))
  .flatMap((r) => r.headers)
  // In locale Supabase sta su un altro indirizzo: lo si aggiunge a quelli permessi
  .map(({ key, value }) => [key, key === 'Content-Security-Policy' ? value.replace('connect-src', `connect-src ${process.env.SUPABASE_URL || ''}`) : value]));

async function api(nome, req, url) {
  if (!/^[a-z][a-z-]*$/.test(nome)) return null;
  const file = join(RADICE, 'api', `${nome}.js`);
  if (!await stat(file).catch(() => null)) return null;
  const funzione = (await import(pathToFileURL(file)))[req.method];
  if (!funzione) return new Response(null, { status: 405 });
  const pezzi = [];
  for await (const p of req) pezzi.push(p);
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(pezzi);
  return funzione(new Request(url, { method: req.method, headers: req.headers, body }));
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORTA}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      const r = await api(url.pathname.slice(5), req, url);
      if (!r) return res.writeHead(404).end();
      res.writeHead(r.status, { ...headerPer(url.pathname), ...Object.fromEntries(r.headers) });
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let percorso = normalize(decodeURIComponent(url.pathname));
    if (/^\/(area|conferma|cookie|privacy)$/.test(percorso)) percorso += '/';
    if (percorso.endsWith('/')) percorso += 'index.html';
    if (!PUBBLICI.test(percorso)) return res.writeHead(404).end('Non trovato');
    const corpo = await readFile(join(RADICE, percorso));
    res.writeHead(200, { ...headerPer(url.pathname), 'content-type': TIPI[extname(percorso)] || 'application/octet-stream', 'cache-control': 'no-store' });
    return res.end(corpo);
  } catch (err) {
    if (err.code === 'ENOENT') return res.writeHead(404).end('Non trovato');
    console.error(err);
    return res.writeHead(500).end();
  }
}).listen(PORTA, '127.0.0.1', () => {
  console.log(`Weddiny in locale: http://localhost:${PORTA} · area privata: http://localhost:${PORTA}/area`);
  if (!process.env.SUPABASE_URL) console.log('Database non collegato: le iscrizioni sono simulate. Vedi README, "Database".');
});
