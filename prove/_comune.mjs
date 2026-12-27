/* Pezzi comuni alle prove che usano il database LOCALE vero. Se in .env c'è un database online non partono. */
import { randomUUID } from 'node:crypto';
import { chiamaSupabase } from '../api/_database.js';

const URL_DB = process.env.SUPABASE_URL || '';
export const locale = /^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_DB);
export const opzioni = { skip: locale ? false : 'serve il database locale: npm run db:avvia' };

const sigla = randomUUID().slice(0, 8);
export const indirizzo = (nome) => `${nome}-${sigla}@example.com`;
export const password = randomUUID();

/** Richiesta fatta come la farebbe il browser: chiave pubblica e, se c'è, l'accesso della persona */
export async function browser(metodo, percorso, corpo, token) {
  const headers = { apikey: process.env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json', prefer: 'return=representation' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${URL_DB}${percorso}`, { method: metodo, headers, body: corpo && JSON.stringify(corpo) });
  const testo = await res.text();
  return { stato: res.status, dati: testo ? JSON.parse(testo) : null };
}
export const accedi = async (email, pw = password) => (await browser('POST', '/auth/v1/token?grant_type=password', { email, password: pw })).dati;

/** Chiama una funzione di api/ come farebbe Vercel */
export async function server(funzione, corpo, token) {
  const res = await funzione(new Request('http://sito.test/api', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(corpo) }));
  return { stato: res.status, dati: await res.json() };
}

export async function creaPersona(nome, { nelTeam }) {
  const email = indirizzo(nome);
  const { id } = await chiamaSupabase('POST', '/auth/v1/admin/users', { email, password, email_confirm: true });
  if (nelTeam) await chiamaSupabase('POST', '/rest/v1/membri', { utente: id, nome, email });
  return { id, token: (await accedi(email)).access_token };
}

export async function pulisci(persone) {
  await chiamaSupabase('DELETE', `/rest/v1/coppie?email=like.*-${sigla}@example.com`);
  for (const { id } of persone) await chiamaSupabase('DELETE', `/auth/v1/admin/users/${id}`).catch(() => {});
}
