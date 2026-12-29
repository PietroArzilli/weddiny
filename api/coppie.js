/*
  Weddiny · /api/coppie: le azioni dell'area privata che devono arrivare anche a Brevo

  POST   { coppia, revoca }   revoca un consenso: 'email', 'ricontatto' o 'fornitori'
  DELETE { coppia }           elimina la coppia, prima da Brevo e poi dal database
  PUT    { coppie: [id…] }    rimanda a Brevo le coppie non aggiornate, al massimo 25 per volta

  Nel database si scrive a nome della persona che ha fatto l'azione, con le stesse regole del pannello.
*/
import { chiamaSupabase } from './_database.js';
import { crmAttivo, eliminaContatto } from './_crm.js';
import { allineaCoppia } from './_allinea.js';
import { perIlTeam, risposta, errore, ID_VALIDO } from './_squadra.js';

const PER_VOLTA = 25;

export const POST = perIlTeam(async ({ coppia, revoca }, { token }) => {
  if (!ID_VALIDO.test(coppia) || !['email', 'ricontatto', 'fornitori'].includes(revoca)) return errore(422, 'Richiesta non valida');
  await chiamaSupabase('POST', '/rest/v1/rpc/revoca_consenso', { p_coppia: coppia, p_tipo: revoca }, { token });
  // La revoca è già valida: se Brevo non risponde la coppia resta segnata "da mandare" e il pannello riprova
  let brevo = true;
  try {
    await allineaCoppia(coppia);
  } catch (err) {
    console.error('[Weddiny] Brevo non aggiornato:', err.message);
    brevo = false;
  }
  return risposta(200, { ok: true, brevo });
});

export const DELETE = perIlTeam(async ({ coppia }, { token }) => {
  if (!ID_VALIDO.test(coppia)) return errore(422, 'Richiesta non valida');
  const [c] = await chiamaSupabase('GET', `/rest/v1/coppie?select=email&id=eq.${coppia}`, undefined, { token });
  if (!c) return errore(404, 'Questa coppia non c\'è più');
  if (crmAttivo()) {
    try {
      await eliminaContatto(c.email);
    } catch (err) {
      console.error('[Weddiny] Contatto non eliminato da Brevo:', err.message);
      return errore(502, 'Brevo non risponde, quindi non ho eliminato niente. Riprova tra un momento');
    }
  }
  await chiamaSupabase('DELETE', `/rest/v1/coppie?id=eq.${coppia}`, undefined, { token });
  return risposta(200, { ok: true });
});

export const PUT = perIlTeam(async ({ coppie }) => {
  if (!Array.isArray(coppie) || !coppie.length || coppie.length > PER_VOLTA || !coppie.every((id) => ID_VALIDO.test(id))) {
    return errore(422, 'Richiesta non valida');
  }
  if (!crmAttivo()) return errore(409, 'Brevo non è collegato');
  const fatte = [];
  for (const id of coppie) {
    try {
      await allineaCoppia(id);
      fatte.push(id);
    } catch (err) {
      console.error('[Weddiny] Brevo non aggiornato:', err.message);
      // Senza codice, o con 401, 403 e 429, il problema è Brevo e non la singola coppia: inutile insistere
      if (!err.stato || [401, 403, 429].includes(err.stato) || err.stato >= 500) break;
    }
  }
  return risposta(200, { ok: true, fatte });
});
