/*
  Weddiny · collegamento con il database (Supabase)

  È l'UNICO file del server che parla con Supabase. Qui stanno i dati delle coppie: l'area privata legge da lì.
  Brevo (api/_crm.js) serve solo a mandare le email.

  I file in api/ che iniziano con "_" non diventano indirizzi pubblici su Vercel.

  Variabili d'ambiente (vedi .env.example):
  SUPABASE_URL                indirizzo del progetto
  SUPABASE_PUBLISHABLE_KEY    chiave pubblica: la usa anche il browser, da sola non apre niente
  SUPABASE_SECRET_KEY         chiave segreta: salta tutte le regole di accesso, resta SOLO sul server
*/
const env = (nome) => (process.env[nome] || '').trim();

export const databaseAttivo = () => Boolean(env('SUPABASE_URL') && env('SUPABASE_SECRET_KEY'));
// Vero sul sito pubblicato e sulle anteprime di Vercel, falso in locale
export const online = () => ['production', 'preview'].includes(process.env.VERCEL_ENV);
export const configPubblica = () => ({ url: env('SUPABASE_URL'), chiave: env('SUPABASE_PUBLISHABLE_KEY') });

export class ErroreDatabase extends Error {
  constructor(messaggio, { stato, codice } = {}) {
    super(messaggio);
    this.stato = stato;
    this.codice = codice;
  }
}

/** Chiamata a Supabase con la chiave segreta, oppure a nome di una persona se si passa il suo "token" */
export async function chiamaSupabase(metodo, percorso, corpo, { token } = {}) {
  const chiave = token ? env('SUPABASE_PUBLISHABLE_KEY') : env('SUPABASE_SECRET_KEY');
  const headers = { apikey: chiave, 'content-type': 'application/json', accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${env('SUPABASE_URL')}${percorso}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw new ErroreDatabase(`Supabase non risponde: ${err.message}`);
  }
  const testo = await res.text();
  let dati = null;
  try { dati = testo ? JSON.parse(testo) : null; } catch { /* risposta non JSON: resta null */ }
  if (!res.ok) {
    throw new ErroreDatabase(`Supabase ${res.status}: ${dati?.message || dati?.msg || 'errore'}`, {
      stato: res.status,
      codice: dati?.code || dati?.error_code,
    });
  }
  return dati;
}

const funzione = (nome, dati) => chiamaSupabase('POST', `/rest/v1/rpc/${nome}`, dati);

/**
 * Passo 1: crea la coppia oppure, se l'email c'è già, aggiorna nome, periodo e zona. La provenienza resta quella della prima volta.
 * @param {{email:string, nome:string, dataMatrimonio:string|null, dataNonDecisa:boolean, zona:string, provenienza:object|null}} c
 * @param {Record<string,string>} consensi  { tipo: testo della casella }, solo quelli dati
 */
export const registraIscrizione = (c, consensi) => funzione('registra_iscrizione', {
  p_nome: c.nome,
  p_email: c.email,
  p_data: c.dataMatrimonio ? `${c.dataMatrimonio}-01` : null,
  p_data_non_decisa: c.dataNonDecisa,
  p_zona: c.zona,
  p_consensi: consensi,
  p_provenienza: c.provenienza ?? null,
});

/** Passo 2: aggiunge i dettagli del matrimonio. I valori sono i codici di js/regole.js, null = non risposto. */
export const registraDettagli = (email, d, consensi) => funzione('registra_dettagli', {
  p_email: email,
  p_telefono: d.telefono,
  p_invitati: d.invitati,
  p_budget: d.budget,
  p_location: d.location,
  p_servizi: d.servizi,
  p_stili: d.stili,
  p_consensi: consensi,
});
