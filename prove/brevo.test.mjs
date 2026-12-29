/* Prove del collegamento con Brevo: database LOCALE vero, Brevo finto (brevo-finto.mjs) */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chiamaSupabase } from '../api/_database.js';
import { POST as iscrivi } from '../api/iscrizione.js';
import { POST as revoca, DELETE as elimina, PUT as allinea } from '../api/coppie.js';
import { POST as confermaEmail } from '../api/conferma.js';
import { GET as promemoria } from '../api/promemoria.js';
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
  persone.membro = await creaPersona('membro', { nelTeam: true });
  persone.estraneo = await creaPersona('estraneo', { nelTeam: false });
});
after(async () => {
  if (!locale) return;
  finto.close();
  await pulisci(Object.values(persone));
});

const anno = new Date().getFullYear() + 1;
const passo1 = { passo: 1, nome: 'Ada', email, newsletter: true, provenienza: { canale: 'Instagram', campagna: 'gennaio' } };
let lasciapassare;

test('iscrizione: arriva su Brevo con dati, consensi e liste giuste', opzioni, async () => {
  const r = await server(iscrivi, passo1);
  lasciapassare = r.dati.lasciapassare;
  // Email di conferma non configurate: non ne parte nessuna e la pagina non dice di guardare la posta
  assert.equal(r.dati.conferma, false);
  assert.equal(brevo.email.length, 0);
  assert.deepEqual(brevo.contatti[email].listIds, [1, 3]);
  assert.equal((await riga()).brevo_tipo, 'tiepida');

  await server(iscrivi, { passo: 2, lasciapassare, dataMatrimonio: `${anno}-06`, citta: 'Lago', invitati: '50-100', budget: '15-30', location: 'cercando', servizi: ['foto', 'fiori'], stili: ['mare', 'boho'], concierge: true, telefono: '333 123 4567' });
  const { attributes: a, listIds } = brevo.contatti[email];
  assert.deepEqual(listIds, [1, 3, 2]);
  assert.deepEqual(
    [a.FIRSTNAME, a.TELEFONO, a.DATA_MATRIMONIO, a.CITTA, a.BUDGET, a.SERVIZI, a.CANALE, a.CAMPAGNA, a.STILE, a.TIPO_COPPIA, a.CONSENSO_EMAIL, a.CONSENSO_RICONTATTO, a.CONSENSO_FORNITORI],
    ['Ada', '+393331234567', `${anno}-06-01`, 'Lago', '15-30.000 €', 'Foto e video, Fiori', 'instagram', 'gennaio', 'Al mare, Boho e country', 'calda', true, true, false],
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

/* ---------- Conferma dell'indirizzo e promemoria ---------- */

const SEGRETO_CRON = 'cron-di-prova';
const codiceNellEmail = (e) => e.textContent.match(/conferma\/#c=(\S+)/)?.[1];
const giro = (chiave = SEGRETO_CRON) => server(promemoria, undefined, chiave);
const di = (e) => brevo.email.filter((x) => x.to[0].email === e);
const sposta = (e, ore) => chiamaSupabase('PATCH', `/rest/v1/coppie?email=eq.${encodeURIComponent(e)}`, { conferma_inviata_il: new Date(Date.now() - ore * 3_600_000).toISOString() });
const leggi = async (e) => (await chiamaSupabase('GET', `/rest/v1/coppie?email=eq.${encodeURIComponent(e)}`))[0];

test('conferma: parte un\'email, il link conferma una volta sola e apre la newsletter', opzioni, async () => {
  Object.assign(process.env, { EMAIL_MITTENTE: 'ciao@example.com', EMAIL_RISPOSTE: 'risposte@example.com', SITO_URL: 'https://sito.test' });
  const chi = indirizzo('conferma');
  const r = await server(iscrivi, { ...passo1, email: chi });
  assert.equal(r.dati.conferma, true);
  const [mail] = di(chi);
  assert.deepEqual([mail.sender.email, mail.replyTo.email], ['ciao@example.com', 'risposte@example.com']);
  assert.match(mail.htmlContent, /https:\/\/sito\.test\/conferma\/#c=/);
  // Finché non conferma sta tra gli iscritti ma non riceve la newsletter, anche se ha spuntato la casella
  assert.deepEqual(brevo.contatti[chi].listIds, [1]);

  // Il form rimandato subito dopo non manda altre email
  assert.equal((await server(iscrivi, { ...passo1, email: chi })).dati.conferma, true);
  assert.equal(di(chi).length, 1);

  const c = await server(confermaEmail, { codice: codiceNellEmail(mail) });
  assert.deepEqual([c.stato, c.dati.ok, c.dati.book, c.dati.passo2], [200, true, false, false]);
  assert.deepEqual(brevo.contatti[chi].listIds, [1, 3]);
  await server(confermaEmail, { codice: codiceNellEmail(mail) });
  const { id } = await leggi(chi);
  assert.equal((await chiamaSupabase('GET', `/rest/v1/consensi?coppia=eq.${id}&tipo=eq.conferma`)).length, 1);

  // Il lasciapassare della conferma permette di rispondere alle domande saltate
  assert.equal((await server(iscrivi, { passo: 2, lasciapassare: c.dati.lasciapassare, citta: 'Lago', concierge: true })).stato, 200);
  assert.equal((await server(confermaEmail, { codice: codiceNellEmail(mail) })).dati.book, true);

  // Chi è già confermato e rimanda il form riceve un avviso, non un altro link
  await sposta(chi, 2);
  await server(iscrivi, { ...passo1, email: chi });
  assert.equal(di(chi).length, 2);
  assert.equal(codiceNellEmail(di(chi)[1]), undefined);
});

test('conferma: codici falsi, di un altro tipo o di coppie eliminate non valgono', opzioni, async () => {
  const r = await server(iscrivi, { ...passo1, email: indirizzo('falso') });
  for (const codice of ['', 'x.y.z', undefined, r.dati.lasciapassare]) assert.equal((await server(confermaEmail, { codice })).stato, 410);
  const codice = codiceNellEmail(di(indirizzo('falso'))[0]);
  await chiamaSupabase('DELETE', `/rest/v1/coppie?email=eq.${encodeURIComponent(indirizzo('falso'))}`);
  assert.equal((await server(confermaEmail, { codice })).stato, 410);
});

test('conferma: nel saluto non passa niente che non sia un nome', opzioni, async () => {
  for (const [n, nome] of ['Vinci su truffa.com', '<b>Ada</b>', 'http://x'].entries()) {
    const chi = indirizzo(`nome${n}`);
    await server(iscrivi, { ...passo1, email: chi, nome });
    const [mail] = di(chi);
    assert.ok(!mail.htmlContent.includes(nome) && !mail.textContent.includes(nome), nome);
    assert.ok(mail.textContent.startsWith('Ciao,'));
  }
});

test('conferma: se Brevo non risponde l\'iscrizione vale e si può richiedere l\'email subito', opzioni, async () => {
  const chi = indirizzo('spento');
  brevo.spento = true;
  const r = await server(iscrivi, { ...passo1, email: chi });
  brevo.spento = false;
  assert.deepEqual([r.stato, r.dati.conferma], [200, false]);
  assert.equal((await server(iscrivi, { ...passo1, email: chi })).dati.conferma, true);
  assert.equal(di(chi).length, 1);
});

test('promemoria: spento finché non lo si accende, poi uno solo e solo dopo 24 ore', opzioni, async () => {
  process.env.CRON_SECRET = SEGRETO_CRON;
  // Le coppie inventate e quelle delle altre prove non devono ricevere niente qui
  await chiamaSupabase('PATCH', '/rest/v1/coppie?promemoria_inviato_il=is.null', { promemoria_inviato_il: new Date().toISOString() });
  const [presto, tardi, vecchia] = ['presto', 'tardi', 'vecchia'].map((n) => indirizzo(n));
  for (const e of [presto, tardi, vecchia]) await server(iscrivi, { ...passo1, email: e });
  await sposta(presto, 20);
  await sposta(tardi, 30);
  await sposta(vecchia, 24 * 8);

  assert.deepEqual((await giro()).dati, { ok: true, spento: true });
  process.env.EMAIL_PROMEMORIA = 'si';
  assert.equal((await giro('sbagliata')).stato, 401);
  assert.equal((await giro('')).stato, 401);

  brevo.spento = true;
  assert.equal((await giro()).dati.mandati, 0);
  brevo.spento = false;
  assert.equal((await giro()).dati.mandati, 1);
  assert.equal((await giro()).dati.mandati, 0);
  assert.deepEqual([presto, tardi, vecchia].map((e) => di(e).length), [1, 2, 1]);
  assert.equal((await server(confermaEmail, { codice: codiceNellEmail(di(tardi)[1]) })).stato, 200);
});
