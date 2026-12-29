/*
  Weddiny · un Brevo finto per le prove: stesse risposte dell'API vera per le poche chiamate che usiamo, tutto in memoria.
  Da solo ("node prove/brevo-finto.mjs") ascolta sulla porta 4390. GET /stato mostra cosa contiene.
*/
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function creaBrevoFinto({ attributi = ['FIRSTNAME', 'LASTNAME'] } = {}) {
  const stato = { spento: false, contatti: {}, attributi: attributi.map((name) => ({ name, category: 'normal' })), liste: [], cartelle: [], chiamate: [], email: [] };
  let ultimo = 0;

  const rispondi = (metodo, url, corpo, chiave) => {
    const p = url.pathname;
    if (p === '/stato') return [200, stato];
    if (p === '/spento') { stato.spento = url.searchParams.get('si') === '1'; return [200, {}]; }
    stato.chiamate.push(`${metodo} ${decodeURIComponent(p)}`);
    if (stato.spento || chiave !== 'xkeysib-finta') return [401, { code: 'unauthorized', message: 'unrecognised IP address' }];

    const [, , cosa, chi] = p.split('/').map(decodeURIComponent);
    if (p === '/account') return [200, { email: 'finto@example.com', companyName: 'Prova' }];
    if (p === '/smtp/email') { stato.email.push(corpo); return [201, { messageId: `<${ultimo += 1}@finto>` }]; }
    if (p === '/contacts' && metodo === 'POST') {
      const c = stato.contatti[corpo.email];
      if (c) {
        Object.assign(c.attributes, corpo.attributes);
        c.listIds = [...new Set([...c.listIds, ...corpo.listIds])];
        return [204];
      }
      stato.contatti[corpo.email] = { id: ultimo += 1, attributes: corpo.attributes, listIds: corpo.listIds };
      return [201, { id: ultimo }];
    }
    if (cosa === 'attributes' && metodo === 'GET') return [200, { attributes: stato.attributi }];
    if (cosa === 'attributes') { stato.attributi.push({ name: p.split('/')[4], category: chi, type: corpo.type }); return [201, {}]; }
    for (const [nome, elenco, chiaveElenco] of [['lists', stato.liste, 'lists'], ['folders', stato.cartelle, 'folders']]) {
      if (cosa !== nome) continue;
      if (metodo === 'GET') {
        const da = Number(url.searchParams.get('offset'));
        return [200, { count: elenco.length, [chiaveElenco]: elenco.slice(da, da + Number(url.searchParams.get('limit'))) }];
      }
      elenco.push({ id: ultimo += 1, ...corpo });
      return [201, { id: ultimo }];
    }
    const c = stato.contatti[cosa];
    if (!c) return [404, { code: 'document_not_found', message: 'Contact does not exist' }];
    if (metodo === 'GET') return [200, { email: cosa, ...c }];
    if (metodo === 'DELETE') { delete stato.contatti[cosa]; return [204]; }
    c.listIds = c.listIds.filter((id) => !(corpo.unlinkListIds || []).includes(id));
    return [204];
  };

  const server = createServer(async (req, res) => {
    const pezzi = [];
    for await (const x of req) pezzi.push(x);
    const testo = Buffer.concat(pezzi).toString();
    const [codice, dati] = rispondi(req.method, new URL(req.url, 'http://x'), testo ? JSON.parse(testo) : {}, req.headers['api-key']);
    res.writeHead(codice, { 'content-type': 'application/json' }).end(dati && JSON.stringify(dati));
  });
  return { stato, server };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  creaBrevoFinto().server.listen(4390, '127.0.0.1', () => console.log('Brevo finto su http://127.0.0.1:4390'));
}
