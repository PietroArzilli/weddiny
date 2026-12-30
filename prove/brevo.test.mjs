/* Prove del collegamento con Brevo: database LOCALE vero, Brevo finto (brevo-finto.mjs) */
import test, { before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { chiamaSupabase } from '../api/_database.js';
import { POST as iscrivi } from '../api/iscrizione.js';
import { POST as revoca, DELETE as elimina, PUT as allinea } from '../api/coppie.js';
import { GET as scadenze } from '../api/scadenze.js';
import { risolutore } from '../api/_indirizzo.js';
import { creaBrevoFinto } from './brevo-finto.mjs';
import { locale, opzioni, indirizzo, browser, server, creaPersona, pulisci } from './_comune.mjs';

const { stato: brevo, server: finto } = creaBrevoFinto();
const email = indirizzo('sposi');
const persone = {};
const riga = async () => (await chiamaSupabase('GET', `/rest/v1/coppie?email=eq.${encodeURIComponent(email)}`))[0];

before(async () => {
  if (!locale) return;
  await new Promise((ok) => { finto.listen(0, '127.0.0.1', ok); });
  Object.assign(process.env, {
    BREVO_API_URL: `http://127.0.0.1:${finto.address().port}`, BREVO_API_KEY: 'xkeysib-finta',
    BREVO_LISTA_ISCRITTI: '1', BREVO_LISTA_CALDE: '2', BREVO_LISTA_NEWSLETTER: '3',
  });
  console.error = () => {};
  // Gli indirizzi delle prove sono @example.com, che per davvero non riceve posta: qui il DNS è finto
  mock.method(risolutore, 'resolveMx', async () => [{ exchange: 'posta.test', priority: 1 }]);
  persone.membro = await creaPersona('membro', { nelTeam: true });
  persone.estraneo = await creaPersona('estraneo', { nelTeam: false });
});
after(async () => {
  if (!locale) return;
  finto.close();
  await pulisci(Object.values(persone));
});

const anno = new Date().getFullYear() + 1;
const passo1 = { passo: 1, nome: 'Ada', email, dataMatrimonio: `${anno}-06`, zona: 'forli-cesena', newsletter: true, provenienza: { canale: 'Instagram', campagna: 'gennaio' } };
let lasciapassare;

test('iscrizione: arriva su Brevo con dati, consensi e liste giuste', opzioni, async () => {
  const r = await server(iscrivi, passo1);
  lasciapassare = r.dati.lasciapassare;
  // Chi spunta la casella entra subito nella Newsletter, e il sito non manda nessuna email
  assert.equal(brevo.email.length, 0);
  assert.deepEqual(brevo.contatti[email].listIds, [1, 3]);
  assert.equal((await riga()).brevo_tipo, 'tiepida');

  await server(iscrivi, { passo: 2, lasciapassare, invitati: '50-100', budget: '15-30', location: 'cercando', servizi: ['foto', 'fiori'], stili: ['mare', 'boho'], concierge: true, telefono: '333 123 4567' });
  const { attributes: a, listIds } = brevo.contatti[email];
  assert.deepEqual(listIds, [1, 3, 2]);
  assert.deepEqual(
    [a.FIRSTNAME, a.TELEFONO, a.DATA_MATRIMONIO, a.CITTA, a.BUDGET, a.SERVIZI, a.CANALE, a.CAMPAGNA, a.STILE, a.TIPO_COPPIA, a.CONSENSO_EMAIL, a.CONSENSO_RICONTATTO, a.CONSENSO_FORNITORI],
    ['Ada', '+393331234567', `${anno}-06-01`, 'Forlì-Cesena', '15-30.000 €', 'Foto e video, Fiori', 'instagram', 'gennaio', 'Al mare, Boho e country', 'calda', true, true, false],
  );
  assert.equal((await riga()).brevo_tipo, 'calda');
});

test('un secondo invio senza caselle non toglie i consensi già dati', opzioni, async () => {
  await server(iscrivi, { ...passo1, newsletter: false });
  assert.deepEqual(brevo.contatti[email].listIds, [1, 3, 2]);
});

test('revoca: la coppia esce dalle liste anche su Brevo', opzioni, async () => {
  const { id } = await riga();
  assert.equal((await server(revoca, { coppia: id, revoca: 'email' }, persone.estraneo.token)).stato, 401);
  assert.deepEqual((await server(revoca, { coppia: id, revoca: 'email' }, persone.membro.token)).dati, { ok: true, brevo: true });
  assert.deepEqual(brevo.contatti[email].listIds, [1, 2]);
  assert.equal(brevo.contatti[email].attributes.CONSENSO_EMAIL, false);
  await server(revoca, { coppia: id, revoca: 'ricontatto' }, persone.membro.token);
  assert.deepEqual(brevo.contatti[email].listIds, [1]);
  assert.equal(brevo.contatti[email].attributes.TIPO_COPPIA, 'tiepida');
  const [ultimo] = await chiamaSupabase('GET', `/rest/v1/consensi?coppia=eq.${id}&order=id.desc&limit=1`);
  assert.equal(ultimo.registrato_da, persone.membro.id);
});

test('Brevo spento: l\'iscrizione e la revoca valgono lo stesso, poi il pannello rimette in pari', opzioni, async () => {
  brevo.spento = true;
  assert.equal((await server(iscrivi, { ...passo1, nome: 'Bea' })).stato, 200);
  const { id, brevo_tipo: segnato } = await riga();
  assert.equal(segnato, null);
  assert.deepEqual((await server(allinea, { coppie: [id] }, persone.membro.token)).dati.fatte, []);
  assert.deepEqual((await server(revoca, { coppia: id, revoca: 'email' }, persone.membro.token)).dati, { ok: true, brevo: false });

  // Con Brevo spento non si elimina niente, altrimenti il contatto resterebbe lì senza che nessuno lo sappia
  assert.equal((await server(elimina, { coppia: id }, persone.membro.token)).stato, 502);
  assert.ok(await riga());

  brevo.spento = false;
  assert.deepEqual((await server(allinea, { coppie: [id] }, persone.membro.token)).dati.fatte, [id]);
  assert.equal(brevo.contatti[email].attributes.FIRSTNAME, 'Bea');
  assert.deepEqual(brevo.contatti[email].listIds, [1]);
  assert.equal((await riga()).brevo_tipo, 'tiepida');
});

test('cambiare lo stato o scrivere note non rimanda la coppia a Brevo', opzioni, async () => {
  const { id } = await riga();
  await browser('PATCH', `/rest/v1/coppie?id=eq.${id}`, { stato: 'contattata' }, persone.membro.token);
  assert.equal((await riga()).brevo_tipo, 'tiepida');
});

test('elimina: sparisce da Brevo e dal database, e solo il team può farlo', opzioni, async () => {
  const { id } = await riga();
  assert.equal((await server(elimina, { coppia: id })).stato, 401);
  assert.equal((await server(elimina, { coppia: id }, persone.estraneo.token)).stato, 401);
  assert.equal((await server(elimina, { coppia: id }, persone.membro.token)).stato, 200);
  assert.equal(brevo.contatti[email], undefined);
  assert.equal(await riga(), undefined);
  assert.equal((await server(elimina, { coppia: id }, persone.membro.token)).stato, 404);
});

test('richieste sbagliate rifiutate', opzioni, async () => {
  const { token } = persone.membro;
  assert.equal((await server(revoca, { coppia: 'x', revoca: 'email' }, token)).stato, 422);
  assert.equal((await server(allinea, { coppie: [] }, token)).stato, 422);
  assert.equal((await server(allinea, { coppie: ['x'] }, token)).stato, 422);
});

/* ---------- Fine del periodo di conservazione ---------- */

const SEGRETO_CRON = 'cron-di-prova';
const leggi = async (e) => (await chiamaSupabase('GET', `/rest/v1/coppie?email=eq.${encodeURIComponent(e)}`))[0];

test('scadenze: dopo 24 mesi la coppia sparisce da Brevo e dal database, le altre restano', opzioni, async () => {
  process.env.CRON_SECRET = SEGRETO_CRON;
  const mesiFa = (m, giorni = 0) => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - m); d.setUTCDate(d.getUTCDate() + giorni); return d.toISOString(); };
  const modifica = (e, dati) => chiamaSupabase('PATCH', `/rest/v1/coppie?email=eq.${encodeURIComponent(e)}`, dati);
  const casi = {
    sposata: { data_matrimonio: mesiFa(24, -1).slice(0, 10) },                                          // via: 24 mesi dal matrimonio
    recente: { data_matrimonio: mesiFa(24, 2).slice(0, 10), creata_il: mesiFa(40) },                    // resta: conta il matrimonio, non l'iscrizione
    senzadata: { data_matrimonio: null, data_non_decisa: true, creata_il: mesiFa(24, -1) },             // via: senza data conta l'iscrizione
    senzarecente: { data_matrimonio: null, data_non_decisa: true, creata_il: mesiFa(24, 2) },           // resta
  };
  for (const [nome, dati] of Object.entries(casi)) {
    await server(iscrivi, { ...passo1, email: indirizzo(nome) });
    await modifica(indirizzo(nome), dati);
  }
  const { id } = await leggi(indirizzo('sposata'));
  const cancella = (chiave = SEGRETO_CRON) => server(scadenze, undefined, chiave);
  const rimaste = async () => (await Promise.all(Object.keys(casi).map(async (n) => ((await leggi(indirizzo(n))) ? n : null)))).filter(Boolean);

  for (const chiave of ['sbagliata', '']) assert.equal((await cancella(chiave)).stato, 401);
  // Senza la chiave su Vercel non deve poterla chiamare nessuno
  process.env.CRON_SECRET = '';
  assert.equal((await cancella('')).stato, 401);
  process.env.CRON_SECRET = SEGRETO_CRON;

  // Con Brevo spento non si cancella niente: il contatto resterebbe lì senza che nessuno lo sappia
  brevo.spento = true;
  assert.equal((await cancella()).dati.cancellate, 0);
  brevo.spento = false;
  assert.equal((await rimaste()).length, 4);

  assert.deepEqual((await cancella()).dati, { ok: true, cancellate: 2 });
  assert.deepEqual(await rimaste(), ['recente', 'senzarecente']);
  assert.equal(brevo.contatti[indirizzo('sposata')], undefined);
  assert.ok(brevo.contatti[indirizzo('recente')]);
  assert.deepEqual(await chiamaSupabase('GET', `/rest/v1/consensi?coppia=eq.${id}`), []);
  assert.equal((await cancella()).dati.cancellate, 0);
});
