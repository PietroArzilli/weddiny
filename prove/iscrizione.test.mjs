/* Prove del server del form. Supabase qui è finto: non parte nessuna richiesta vera. Brevo ha le sue prove in brevo.test.mjs */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const DB = 'http://database.test';
Object.assign(process.env, {
  SUPABASE_URL: DB, SUPABASE_PUBLISHABLE_KEY: 'pubblica', SUPABASE_SECRET_KEY: 'segreta',
});
delete process.env.VERCEL_ENV;
delete process.env.BREVO_API_KEY;

let chiamate = [];
let guasto = false;
globalThis.fetch = async (url, o) => {
  assert.ok(url.startsWith(`${DB}/`), url);
  chiamate.push({ url, corpo: JSON.parse(o.body), headers: o.headers });
  return guasto ? new Response('{"message":"guasto"}', { status: 500 }) : Response.json('00000000-0000-0000-0000-000000000001');
};
console.error = () => {};

console.warn = () => {};

const { POST } = await import('../api/iscrizione.js');
const { risolutore } = await import('../api/_indirizzo.js');
const { CONSENSI, VERSIONE_INFORMATIVA, MESI_CONSERVAZIONE, EMAIL_VALIDA, suggerisciEmail, calcolaTipoCoppia } = await import('../js/regole.js');
const INFORMATIVA = `${CONSENSI.privacy} (informativa del ${VERSIONE_INFORMATIVA})`;

// Anche il DNS è finto: risponde quello che dice "posta", un elenco oppure un codice d'errore
const RICEVE = [{ exchange: 'posta.test', priority: 1 }];
let posta = RICEVE;
const dns = mock.method(risolutore, 'resolveMx', async () => {
  if (typeof posta === 'string') throw Object.assign(new Error(posta), { code: posta });
  return posta;
});

async function invia(corpo, conGuasto = false) {
  chiamate = [];
  guasto = conGuasto;
  const res = await POST(new Request('http://sito.test/api/iscrizione', { method: 'POST', body: JSON.stringify(corpo) }));
  return { stato: res.status, dati: await res.json(), db: chiamate };
}

const anno = new Date().getFullYear() + 1;
const passo1 = { passo: 1, nome: 'Prova', email: 'Prova@Example.com', dataMatrimonio: `${anno}-06`, dataNonDecisa: false, zona: 'ravenna', sito: '' };
const { lasciapassare } = (await invia(passo1)).dati;
const passo2 = { passo: 2, lasciapassare, invitati: '50-100', budget: '15-30', location: 'cercando', servizi: ['foto', 'foto'], stili: ['mare', 'mare'] };

test('passo 1: salva nel database con i soli consensi dati', async () => {
  const senza = await invia(passo1);
  assert.equal(senza.stato, 200);
  assert.ok(senza.db[0].url.endsWith('/rest/v1/rpc/registra_iscrizione'));
  assert.deepEqual(senza.db[0].corpo, {
    p_nome: 'Prova', p_email: 'prova@example.com', p_data: `${anno}-06-01`, p_data_non_decisa: false, p_zona: 'ravenna',
    p_consensi: { privacy: INFORMATIVA }, p_provenienza: null,
  });
  assert.equal(senza.db[0].headers.apikey, 'segreta');

  const con = await invia({ ...passo1, newsletter: true });
  assert.deepEqual(Object.keys(con.db[0].corpo.p_consensi), ['privacy', 'email']);
});

test('passo 1: senza nome o con un\'email sbagliata non si salva niente', async () => {
  for (const [sbagliato, campo] of [[{ nome: ' ' }, 'nome'], [{ email: 'prova@' }, 'email'], [{ email: undefined }, 'email']]) {
    const r = await invia({ ...passo1, ...sbagliato });
    assert.deepEqual([r.stato, r.dati.campo], [422, campo]);
    assert.equal(chiamate.length, 0);
  }
});

test('email: il server ferma i domini che non ricevono posta e gli indirizzi temporanei', async () => {
  const prova = async (risposta, email = 'giulia@dominio.it') => {
    posta = risposta;
    const r = await invia({ ...passo1, email });
    posta = RICEVE;
    return [r.stato, r.dati.campo, chiamate.length];
  };
  for (const risposta of ['ENOTFOUND', 'ENODATA', [], [{ exchange: '', priority: 0 }]]) assert.deepEqual(await prova(risposta), [422, 'email', 0], JSON.stringify(risposta));
  for (const temporanea of ['x@yopmail.com', 'x@posta.mailinator.com']) assert.deepEqual(await prova(RICEVE, temporanea), [422, 'email', 0], temporanea);
  // Se è il DNS a non rispondere l'iscrizione vale lo stesso
  for (const guastoDns of ['ETIMEOUT', 'ESERVFAIL', 'ECONNREFUSED']) assert.deepEqual(await prova(guastoDns), [200, undefined, 1], guastoDns);
  // Al DNS arriva solo il dominio
  assert.deepEqual(dns.mock.calls.at(-1).arguments, ['dominio.it']);
});

test('email: forma dell\'indirizzo', () => {
  for (const giusta of ['a@b.it', 'Giulia.Rossi+nozze@gmail.com', 'x_y-z@mail.azienda.co.uk', "d'angelo@libero.it", 'a@città.it'.replace('città', 'xn--citt-0na')]) assert.ok(EMAIL_VALIDA.test(giusta), giusta);
  for (const sbagliata of ['a@b', 'a@@b.it', 'a b@c.it', '.a@b.it', 'a.@b.it', 'a..b@c.it', 'a@b..it', 'a@-b.it', 'a@b.it.', 'a@b.i', 'a@b.123', 'giulia,rossi@gmail.com', 'perché@gmail.com', '@b.it']) {
    assert.ok(!EMAIL_VALIDA.test(sbagliata), sbagliata);
  }
});

test('email: gli errori di battitura comuni ricevono la proposta giusta, i domini veri no', () => {
  const errori = {
    'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.it': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com',
    'GMIAL.com': 'gmail.com', 'hotmial.it': 'hotmail.it', 'hotmail.con': 'hotmail.com', 'libero.com': 'libero.it', 'libero.i': 'libero.it', 'outlok.it': 'outlook.it',
    'yaho.it': 'yahoo.it', 'iclod.com': 'icloud.com', 'virgilio.com': 'virgilio.it',
  };
  for (const [scritto, giusto] of Object.entries(errori)) assert.equal(suggerisciEmail(` Giulia@${scritto} `), `Giulia@${giusto}`, scritto);
  for (const vero of ['gmail.com', 'ymail.com', 'mail.com', 'email.it', 'hotmail.fr', 'yahoo.fr', 'outlook.de', 'live.it', 'me.com', 'tin.it', 'pubby.sm', 'studiorossi.it']) {
    assert.equal(suggerisciEmail(`giulia@${vero}`), '', vero);
  }
  for (const incompleta of ['', 'giulia', 'giulia@', '@gmial.com']) assert.equal(suggerisciEmail(incompleta), '', incompleta);
});

test('passo 1: periodo e zona sono obbligatori, ma si può dire "non abbiamo ancora deciso"', async () => {
  const sbagliati = [
    [{ dataMatrimonio: null }, 'data'], [{ dataMatrimonio: '2020-01' }, 'data'], [{ dataMatrimonio: 'x' }, 'data'], [{ dataMatrimonio: `${anno + 9}-01` }, 'data'],
    [{ dataMatrimonio: null, dataNonDecisa: 'on' }, 'data'], [{ zona: undefined }, 'zona'], [{ zona: 'Bari' }, 'zona'],
  ];
  for (const [sbagliato, campo] of sbagliati) {
    const r = await invia({ ...passo1, ...sbagliato });
    assert.deepEqual([r.stato, r.dati.campo], [422, campo], JSON.stringify(sbagliato));
    assert.equal(chiamate.length, 0);
  }
  const nonDecisa = (await invia({ ...passo1, dataNonDecisa: true, zona: 'fuori' })).db[0].corpo;
  assert.deepEqual([nonDecisa.p_data, nonDecisa.p_data_non_decisa, nonDecisa.p_zona], [null, true, 'fuori']);
});

test('passo 1: la provenienza si salva pulita, il resto si scarta', async () => {
  const r = await invia({ ...passo1, provenienza: { canale: ' Instagram ', campagna: 'x'.repeat(200), altro: 'no', contenuto: { a: 1 } } });
  assert.deepEqual(r.db[0].corpo.p_provenienza, { canale: 'instagram', campagna: 'x'.repeat(80) });
  for (const vuota of [null, 'testo', {}, { canale: '' }]) assert.equal((await invia({ ...passo1, provenienza: vuota })).db[0].corpo.p_provenienza, null);
});

test('passo 2: il telefono si salva solo con l\'ok al ricontatto', async () => {
  assert.equal((await invia({ ...passo2, concierge: true, telefono: '333 1234567' })).db[0].corpo.p_telefono, '+393331234567');
  assert.equal((await invia({ ...passo2, telefono: '333 1234567' })).db[0].corpo.p_telefono, null);
  assert.equal((await invia({ ...passo2, concierge: true, telefono: '' })).stato, 200);
  assert.deepEqual((({ stato, dati }) => [stato, dati.campo])(await invia({ ...passo2, concierge: true, telefono: '12' })), [422, 'telefono']);
});

test('chi non sa ancora il budget non diventa una coppia calda', () => {
  const coppia = { dataMatrimonio: `${anno}-01`, location: 'cercando', consensoConcierge: true };
  assert.equal(calcolaTipoCoppia({ ...coppia, budget: '15-30' }), 'calda');
  assert.equal(calcolaTipoCoppia({ ...coppia, budget: 'non-so' }), 'tiepida');
});

test('passo 2: codici e consensi arrivano al database', async () => {
  const r = await invia({ ...passo2, concierge: true });
  assert.equal(r.stato, 200);
  assert.deepEqual(r.db[0].corpo, {
    p_email: 'prova@example.com', p_telefono: null, p_invitati: '50-100',
    p_budget: '15-30', p_location: 'cercando', p_servizi: ['foto'], p_stili: ['mare'], p_consensi: { privacy: INFORMATIVA, ricontatto: CONSENSI.ricontatto },
  });
});

test('passo 2: vale solo un sì vero', async () => {
  const r = await invia({ ...passo2, concierge: 'false', fornitori: 'on' });
  assert.deepEqual(r.db[0].corpo.p_consensi, { privacy: INFORMATIVA });
});

test('passo 2: scelte inventate rifiutate', async () => {
  for (const sbagliata of [{ budget: 'gratis' }, { stili: ['mare', 'x'] }, { servizi: ['x'] }]) {
    assert.equal((await invia({ ...passo2, ...sbagliata })).stato, 422, JSON.stringify(sbagliata));
    assert.equal(chiamate.length, 0);
  }
});

test('se il database non risponde la coppia viene avvisata', async () => {
  assert.equal((await invia(passo1, true)).stato, 502);
});

test('online senza database il form si ferma invece di perdere le iscrizioni', async () => {
  process.env.SUPABASE_URL = '';
  try {
    for (const dove of ['production', 'preview']) {
      process.env.VERCEL_ENV = dove;
      assert.equal((await invia(passo1)).stato, 502, dove);
      assert.equal(chiamate.length, 0);
    }
  } finally {
    delete process.env.VERCEL_ENV;
    process.env.SUPABASE_URL = DB;
  }
});

test('lasciapassare falso rifiutato, spam scartato in silenzio', async () => {
  assert.equal((await invia({ ...passo2, lasciapassare: 'x.y.z' })).stato, 401);
  assert.equal((await invia({ ...passo1, sito: 'spam' })).stato, 200);
  assert.equal(chiamate.length, 0);
});

test('i testi dei consensi salvati sono quelli mostrati nel form', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const caselle = { email: 'newsletter', ricontatto: 'concierge', fornitori: 'fornitori' };
  for (const [tipo, name] of Object.entries(caselle)) {
    const [, testo] = html.match(new RegExp(`name="${name}"[^>]*>\\s*<span>(.*?)</span>\\s*</label>`, 's'));
    const pulito = testo.replace(/<span class="optional">.*$/s, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    assert.equal(CONSENSI[tipo], pulito, `Il testo di "${tipo}" in js/regole.js è diverso da index.html`);
  }

  // L'informativa è linkata vicino al pulsante di entrambi i passi, e la data è la stessa che si salva
  const vicinoAlPulsante = [...html.matchAll(/<p[^>]*data-informativa[^>]*>(.*?)<\/p>/gs)].map(([, t]) => t);
  assert.equal(vicinoAlPulsante.length, 2);
  for (const t of vicinoAlPulsante) assert.equal(t.replace(/<[^>]+>/g, ''), CONSENSI.privacy);
  const informativa = await readFile(new URL('../privacy/index.html', import.meta.url), 'utf8');
  assert.equal(informativa.match(/data-versione>(.*?)</)[1], VERSIONE_INFORMATIVA);
  // La durata promessa è quella che usa api/scadenze.js
  assert.equal(informativa.match(/id="durata".*?<\/ul>/s)[0].match(new RegExp(`${MESI_CONSERVAZIONE} mesi`, 'g')).length, 2);
});
