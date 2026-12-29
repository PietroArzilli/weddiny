/*
  Weddiny · POST /api/conferma { codice }

  La coppia ha aperto il link ricevuto via email (pagina conferma/). Il link da solo non conferma niente: lo fa questa
  richiesta, che parte dalla pagina, così i programmi che controllano i link nelle email non confermano al posto suo.
*/
import { chiamaSupabase } from './_database.js';
import { allineaCoppia } from './_allinea.js';
import { creaCodice, leggiCodice } from './_firma.js';

const risposta = (stato, dati) => Response.json(dati, { status: stato, headers: { 'cache-control': 'no-store' } });

export async function POST(request) {
  const corpo = await request.json().catch(() => null);
  const id = leggiCodice('conferma', corpo?.codice);
  if (!id) return risposta(410, { ok: false, errore: 'Questo link non è più valido' });
  try {
    const [c] = await chiamaSupabase('POST', '/rest/v1/rpc/conferma_email', { p_coppia: id });
    if (!c) return risposta(410, { ok: false, errore: 'Questa iscrizione non c\'è più' });
    // Con la conferma la coppia può entrare nella lista Newsletter. Se Brevo non risponde ci pensa l'area privata
    await allineaCoppia(id).catch((err) => console.error('[Weddiny] Brevo non aggiornato:', err.message));
    return risposta(200, { ok: true, book: c.ricontatto, passo2: c.passo2, lasciapassare: creaCodice('passo2', c.email) });
  } catch (err) {
    console.error('[Weddiny] Errore conferma:', err.message);
    return risposta(502, { ok: false, errore: 'Qualcosa non è andato. Riprovate tra un momento' });
  }
}
