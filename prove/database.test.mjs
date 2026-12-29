/*
  Prove delle regole di accesso, sul database LOCALE vero (npm run db:avvia).
  Creano persone e coppie di prova e le cancellano alla fine.
*/
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chiamaSupabase, registraIscrizione, registraDettagli } from '../api/_database.js';
import { POST, PUT, DELETE } from '../api/accessi.js';
import { locale, opzioni, indirizzo, password, browser, accedi, verifica, server as accessi, creaPersona, pulisci } from './_comune.mjs';

const persone = {};
let coppia;

before(async () => {
  if (!locale) return;
  persone.membro = await creaPersona('membro', { nelTeam: true });
  persone.estraneo = await creaPersona('estraneo', { nelTeam: false });
  coppia = await registraIscrizione({ nome: 'Ada', email: indirizzo('coppia'), provenienza: { canale: 'instagram' } }, { privacy: 'testo', email: 'testo' });
});
after(() => (locale ? pulisci(Object.values(persone)) : undefined));

const TABELLE = ['coppie', 'consensi', 'note', 'membri'];

test('chi non è entrato non legge e non scrive niente', opzioni, async () => {
  for (const t of TABELLE) assert.ok([401, 403].includes((await browser('GET', `/rest/v1/${t}?select=*`)).stato), t);
  for (const [nome, corpo] of [
    ['registra_iscrizione', { p_nome: 'x', p_email: 'x@example.com', p_consensi: {}, p_provenienza: null }],
    ['prenota_conferma', { p_coppia: coppia }],
    ['prenota_promemoria', { p_quanti: 1 }],
    ['conferma_email', { p_coppia: coppia }],
    ['revoca_consenso', { p_coppia: coppia, p_tipo: 'email' }],
  ]) assert.ok([401, 403, 404].includes((await browser('POST', `/rest/v1/rpc/${nome}`, corpo)).stato), nome);
});

test('nessuno si può registrare da solo', opzioni, async () => {
  const r = await browser('POST', '/auth/v1/signup', { email: indirizzo('furbo'), password });
  assert.equal(r.stato, 422);
  assert.equal(r.dati.error_code, 'signup_disabled');
});

test('chi ha un account ma non è nel team non vede niente e non può aggiungersi', opzioni, async () => {
  const { token, id } = persone.estraneo;
  for (const t of TABELLE) assert.deepEqual((await browser('GET', `/rest/v1/${t}?select=*`, undefined, token)).dati, [], t);
  assert.equal((await browser('POST', '/rest/v1/membri', { utente: id, nome: 'x', email: 'x' }, token)).stato, 403);
  assert.equal((await browser('POST', '/rest/v1/note', { coppia, testo: 'x' }, token)).stato, 403);
  assert.equal((await browser('POST', '/rest/v1/rpc/revoca_consenso', { p_coppia: coppia, p_tipo: 'email' }, token)).stato, 403);
  assert.deepEqual((await browser('PATCH', `/rest/v1/coppie?id=eq.${coppia}&select=id`, { stato: 'chiusa' }, token)).dati, []);
  assert.deepEqual((await browser('DELETE', `/rest/v1/coppie?id=eq.${coppia}&select=id`, undefined, token)).dati, []);
  assert.equal((await accessi(POST, { email: indirizzo('amico'), nome: 'x' }, token)).stato, 401);
});

test('con la sola password, senza il codice dell\'app, il team non vede e non cambia niente', opzioni, async () => {
  const { soloPassword } = persone.membro;
  for (const t of TABELLE) assert.deepEqual((await browser('GET', `/rest/v1/${t}?select=*`, undefined, soloPassword)).dati, [], t);
  assert.deepEqual((await browser('PATCH', `/rest/v1/coppie?id=eq.${coppia}&select=id`, { stato: 'chiusa' }, soloPassword)).dati, []);
  assert.equal((await browser('POST', '/rest/v1/rpc/revoca_consenso', { p_coppia: coppia, p_tipo: 'email' }, soloPassword)).stato, 403);
  assert.equal((await accessi(POST, { email: indirizzo('amico'), nome: 'x' }, soloPassword)).stato, 401);
});

test('il team vede le coppie e cambia solo lo stato', opzioni, async () => {
  const { token } = persone.membro;
  assert.equal((await browser('GET', `/rest/v1/coppie?id=eq.${coppia}`, undefined, token)).dati.length, 1);
  assert.equal((await browser('PATCH', `/rest/v1/coppie?id=eq.${coppia}&select=stato`, { stato: 'contattata' }, token)).dati[0].stato, 'contattata');
  assert.equal((await browser('PATCH', `/rest/v1/coppie?id=eq.${coppia}`, { stato: 'inventato' }, token)).stato, 400);
  assert.equal((await browser('PATCH', `/rest/v1/coppie?id=eq.${coppia}`, { consenso_fornitori: true }, token)).stato, 403);
  assert.equal((await browser('DELETE', `/rest/v1/consensi?coppia=eq.${coppia}`, undefined, token)).stato, 403);
  assert.equal((await browser('PATCH', `/rest/v1/coppie?id=eq.${coppia}`, { brevo_tipo: 'calda' }, token)).stato, 403);
});

test('le note hanno sempre il nome di chi le scrive', opzioni, async () => {
  const { token, id } = persone.membro;
  const r = await browser('POST', '/rest/v1/note?select=autore', { coppia, testo: 'Prova' }, token);
  assert.equal(r.dati[0].autore, id);
  assert.equal((await browser('POST', '/rest/v1/note', { coppia, testo: 'x', autore: persone.estraneo.id }, token)).stato, 403);
});

test('i consensi: un nuovo invio non li cancella, la revoca sì e resta scritta', opzioni, async () => {
  const email = indirizzo('coppia');
  await registraIscrizione({ nome: 'Adele', email, provenienza: { canale: 'tiktok' } }, { privacy: 'testo' });
  await registraDettagli(email, { telefono: '+393331111111', servizi: ['foto'], dataMatrimonio: '2030-05', dataNonDecisa: false, citta: 'Lago', invitati: null, budget: '15-30', location: null, stili: ['mare'] }, { ricontatto: 'sì' });
  await registraDettagli(email, { telefono: null, servizi: [], dataMatrimonio: null, dataNonDecisa: false, citta: '', invitati: '50-100', budget: null, location: null, stili: [] }, {});
  const [c] = await chiamaSupabase('GET', `/rest/v1/coppie?id=eq.${coppia}`);
  assert.deepEqual(
    [c.nome, c.telefono, c.provenienza.canale, c.servizi, c.data_matrimonio, c.citta, c.invitati, c.budget, c.stili, c.consenso_email, c.consenso_ricontatto, c.consenso_fornitori],
    ['Adele', '+393331111111', 'instagram', ['foto'], '2030-05-01', 'Lago', '50-100', '15-30', ['mare'], true, true, false],
  );

  const { token, id } = persone.membro;
  assert.equal((await browser('POST', '/rest/v1/rpc/revoca_consenso', { p_coppia: coppia, p_tipo: 'ricontatto' }, token)).stato, 204);
  const [dopo] = await chiamaSupabase('GET', `/rest/v1/coppie?id=eq.${coppia}`);
  assert.deepEqual([dopo.consenso_ricontatto, dopo.consenso_email], [false, true]);
  const storia = await chiamaSupabase('GET', `/rest/v1/consensi?coppia=eq.${coppia}&tipo=eq.ricontatto&order=id`);
  assert.deepEqual(storia.map((s) => [s.dato, s.registrato_da]), [[true, null], [false, id]]);
});

test('inviti: link, password, ingresso, e fuori subito quando si toglie l\'accesso', opzioni, async () => {
  const { token, id } = persone.membro;
  const email = indirizzo('nuova');
  assert.equal((await accessi(POST, { email, nome: 'Nuova' })).stato, 401);

  const invito = await accessi(POST, { email, nome: 'Nuova' }, token);
  assert.equal(invito.stato, 200);
  assert.equal(invito.dati.tipo, 'invite');
  // Chi non ha aperto l'invito può averne un altro
  const secondo = await accessi(POST, { email }, token);
  assert.equal(secondo.dati.tipo, 'recovery');

  const sessione = (await browser('POST', '/auth/v1/verify', { type: 'recovery', token_hash: secondo.dati.codice })).dati;
  persone.nuova = { id: sessione.user.id };
  assert.equal((await browser('PUT', '/auth/v1/user', { password: 'corta' }, sessione.access_token)).stato, 422);
  assert.equal((await browser('PUT', '/auth/v1/user', { password }, sessione.access_token)).stato, 200);
  assert.notEqual((await browser('POST', '/auth/v1/verify', { type: 'recovery', token_hash: secondo.dati.codice })).stato, 200);

  const nuova = await verifica((await accedi(email)).access_token);
  assert.equal((await browser('GET', `/rest/v1/coppie?id=eq.${coppia}`, undefined, nuova)).dati.length, 1);

  // Con la verifica attiva la password non si cambia senza il codice, nemmeno con un link valido
  const terzo = await accessi(POST, { email }, token);
  const senzaCodice = (await browser('POST', '/auth/v1/verify', { type: 'recovery', token_hash: terzo.dati.codice })).dati;
  assert.equal((await browser('PUT', '/auth/v1/user', { password: `${password}x` }, senzaCodice.access_token)).dati.error_code, 'insufficient_aal');

  // Telefono perso: la verifica la azzera un'altra persona, mai da soli
  assert.equal((await accessi(PUT, { utente: id }, token)).stato, 422);
  assert.equal((await accessi(PUT, { utente: persone.estraneo.id }, token)).stato, 404);
  assert.equal((await accessi(PUT, { utente: persone.nuova.id }, token)).stato, 200);
  assert.deepEqual((await browser('GET', '/auth/v1/user', undefined, (await accedi(email)).access_token)).dati.factors ?? [], []);

  assert.equal((await accessi(DELETE, { utente: id }, token)).stato, 422);
  assert.equal((await accessi(DELETE, { utente: persone.estraneo.id }, token)).stato, 404);
  assert.equal((await accessi(DELETE, { utente: persone.nuova.id }, token)).stato, 200);
  // Il vecchio accesso non è ancora scaduto, ma non mostra più niente
  assert.deepEqual((await browser('GET', '/rest/v1/coppie?select=id', undefined, nuova)).dati, []);
  assert.equal((await accessi(POST, { email: indirizzo('amico'), nome: 'x' }, nuova)).stato, 401);
});
