/* Weddiny · controllo comune alle funzioni dell'area privata: le può usare solo chi è nel team */
import { chiamaSupabase, ErroreDatabase } from './_database.js';

export const risposta = (stato, dati) => Response.json(dati, { status: stato, headers: { 'cache-control': 'no-store' } });
export const errore = (stato, messaggio) => risposta(stato, { ok: false, errore: messaggio });
export const ID_VALIDO = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Restituisce { io, token } se chi chiama è nel team, altrimenti null */
async function chiChiama(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return null;
  try {
    const utente = await chiamaSupabase('GET', '/auth/v1/user', undefined, { token });
    const membri = await chiamaSupabase('GET', `/rest/v1/membri?select=utente&utente=eq.${encodeURIComponent(utente.id)}`);
    return membri.length === 1 ? { io: utente.id, token } : null;
  } catch (err) {
    if (err instanceof ErroreDatabase && [401, 403].includes(err.stato)) return null;
    throw err;
  }
}

/** Avvolge un'azione: controlla il team, legge i dati inviati, gestisce gli errori imprevisti */
export const perIlTeam = (azione) => async (request) => {
  try {
    const chi = await chiChiama(request);
    if (!chi) return errore(401, 'Accesso scaduto: entra di nuovo');
    const corpo = await request.json().catch(() => null);
    if (!corpo || typeof corpo !== 'object') return errore(400, 'Richiesta non valida');
    return await azione(corpo, chi);
  } catch (err) {
    console.error('[Weddiny] Errore area privata:', err.message);
    return errore(502, 'Qualcosa non è andato. Riprova tra un momento');
  }
};
