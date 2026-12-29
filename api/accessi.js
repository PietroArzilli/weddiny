/*
  Weddiny · /api/accessi: chi può entrare nell'area privata

  POST   { email, nome }  crea un link di accesso valido 24 ore: invito per chi è nuovo, nuova password per chi c'è già
  PUT    { utente }       azzera la verifica in due passi di chi ha perso il telefono: al prossimo accesso la rifà
  DELETE { utente }       toglie l'accesso a una persona

  Può usarlo solo chi è già nel team: si controlla l'accesso di chi chiama prima di usare la chiave segreta.
  Il link non parte via email: lo si copia e lo si manda a mano alla persona.
*/
import { chiamaSupabase } from './_database.js';
import { perIlTeam, risposta, errore, ID_VALIDO } from './_squadra.js';
import { EMAIL_VALIDA } from '../js/regole.js';

export const POST = perIlTeam(async (corpo) => {
  const email = typeof corpo.email === 'string' ? corpo.email.trim().toLowerCase() : '';
  if (!EMAIL_VALIDA.test(email)) return errore(422, 'Controlla l\'email: sembra mancare qualcosa');

  const [membro] = await chiamaSupabase('GET', `/rest/v1/membri?select=utente&email=eq.${encodeURIComponent(email)}`);
  if (membro) {
    const link = await chiamaSupabase('POST', '/auth/v1/admin/generate_link', { type: 'recovery', email });
    return risposta(200, { ok: true, tipo: 'recovery', codice: link.hashed_token });
  }

  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim().slice(0, 60) : '';
  if (!nome) return errore(422, 'Scrivi il nome della persona');
  let tipo = 'invite';
  let link;
  try {
    link = await chiamaSupabase('POST', '/auth/v1/admin/generate_link', { type: tipo, email });
  } catch (err) {
    // L'utente esiste già su Supabase (es. creato dalla dashboard) ma non è ancora nel team
    if (err.codice !== 'email_exists') throw err;
    tipo = 'recovery';
    link = await chiamaSupabase('POST', '/auth/v1/admin/generate_link', { type: tipo, email });
  }
  await chiamaSupabase('POST', '/rest/v1/membri', { utente: link.id, nome, email });
  return risposta(200, { ok: true, tipo, codice: link.hashed_token });
});

export const PUT = perIlTeam(async (corpo, { io }) => {
  if (!ID_VALIDO.test(corpo.utente)) return errore(422, 'Persona non valida');
  if (corpo.utente === io) return errore(422, 'La tua verifica la può azzerare solo un\'altra persona del team');
  const [membro] = await chiamaSupabase('GET', `/rest/v1/membri?select=utente&utente=eq.${corpo.utente}`);
  if (!membro) return errore(404, 'Questa persona non è nel team');
  const fattori = await chiamaSupabase('GET', `/auth/v1/admin/users/${corpo.utente}/factors`);
  for (const f of fattori || []) await chiamaSupabase('DELETE', `/auth/v1/admin/users/${corpo.utente}/factors/${f.id}`);
  return risposta(200, { ok: true });
});

export const DELETE = perIlTeam(async (corpo, { io }) => {
  if (!ID_VALIDO.test(corpo.utente)) return errore(422, 'Persona non valida');
  if (corpo.utente === io) return errore(422, 'Non puoi togliere l\'accesso a te stesso');
  // Si cancella solo chi è nel team. La riga in "membri" sparisce insieme all'utente
  const [membro] = await chiamaSupabase('GET', `/rest/v1/membri?select=utente&utente=eq.${corpo.utente}`);
  if (!membro) return errore(404, 'Questa persona non è nel team');
  await chiamaSupabase('DELETE', `/auth/v1/admin/users/${corpo.utente}`);
  return risposta(200, { ok: true });
});
