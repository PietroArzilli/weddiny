/*
  Weddiny · POST /api/iscrizione (funzione serverless su Vercel)

  Riceve i due passi del form del club:
  - passo 1: nome, cognome, email, telefono, consenso privacy, consenso a consigli e proposte via email
  - passo 2 (facoltativo): dettagli del matrimonio, consenso a essere ricontattati, consenso ai fornitori.
    I dettagli si salvano anche senza consensi.

  Controlla i dati, scarta lo spam (campo nascosto "sito") e poi:
  1. salva la coppia nel database (api/_database.js): è il passaggio che conta, se fallisce si avvisa la coppia;
  2. aggiorna Brevo (api/_allinea.js), che serve per le email: se fallisce l'iscrizione resta valida.
  Le chiavi restano qui sul server: il browser non le vede mai.
*/
import { createHmac, timingSafeEqual } from 'node:crypto';
import { OPZIONI, CONSENSI, ANNI_AVANTI, EMAIL_VALIDA, normalizzaTelefono, mesiDaOggi } from '../js/regole.js';
import { databaseAttivo, online, registraIscrizione, registraDettagli } from './_database.js';
import { allineaCoppia } from './_allinea.js';

const risposta = (stato, dati) => Response.json(dati, { status: stato, headers: { 'cache-control': 'no-store' } });
const errore = (stato, messaggio, campo) => risposta(stato, { ok: false, errore: messaggio, campo });

const testo = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
// { tipo: testo } dei soli consensi dati: finisce nel registro del database
const consensiDati = (dati) => Object.fromEntries(Object.keys(dati).filter((k) => dati[k]).map((k) => [k, CONSENSI[k]]));

// Brevo non deve mai far perdere un'iscrizione già salvata: se non risponde si scrive l'errore nei log e si va avanti.
// La coppia resta segnata "da mandare" e ci pensa l'area privata alla prima apertura.
const aggiornaBrevo = (id) => allineaCoppia(id).catch((err) => console.error('[Weddiny] Brevo non aggiornato:', err.message));

const sceltaValida = (gruppo, value) => OPZIONI[gruppo].some((o) => o.value === value);

/*
  LASCIAPASSARE TRA PASSO 1 E PASSO 2
  Dopo il passo 1 il server consegna un codice firmato che contiene l'email e vale un'ora.
  Il passo 2 lo rimanda indietro: così nessuno può modificare la scheda di un'altra persona
  conoscendo solo la sua email. Per firmare usa la chiave segreta di Supabase, quindi non serve un'altra variabile.
*/
const DURATA_LASCIAPASSARE_MS = 60 * 60 * 1000;
const segreto = () => process.env.SUPABASE_SECRET_KEY || 'weddiny-sviluppo-locale';
const firma = (dati) => createHmac('sha256', segreto()).update(dati).digest('base64url');

function creaLasciapassare(email) {
  const dati = `${Buffer.from(email).toString('base64url')}.${Date.now() + DURATA_LASCIAPASSARE_MS}`;
  return `${dati}.${firma(dati)}`;
}

function leggiLasciapassare(codice) {
  if (typeof codice !== 'string') return null;
  const [emailB64, scadenza, f] = codice.split('.');
  if (!emailB64 || !scadenza || !f) return null;
  const attesa = Buffer.from(firma(`${emailB64}.${scadenza}`));
  const ricevuta = Buffer.from(f);
  if (attesa.length !== ricevuta.length || !timingSafeEqual(attesa, ricevuta)) return null;
  if (Number(scadenza) < Date.now()) return null;
  return Buffer.from(emailB64, 'base64url').toString();
}

/* ---------- Passo 1 ---------- */
async function passo1(b) {
  const nome = testo(b.nome, 60);
  const cognome = testo(b.cognome, 60);
  const email = testo(b.email, 254).toLowerCase();
  const telefono = normalizzaTelefono(b.telefono);

  if (!nome) return errore(422, 'Inserisci il nome', 'nome');
  if (!cognome) return errore(422, 'Inserisci il cognome', 'cognome');
  if (!EMAIL_VALIDA.test(email)) return errore(422, 'Controlla l\'email: sembra mancare qualcosa', 'email');
  if (!telefono) return errore(422, 'Controlla il numero di telefono', 'telefono');
  if (b.privacy !== true) return errore(422, 'Serve il consenso alla privacy per iscriverti', 'privacy');

  if (databaseAttivo()) {
    const id = await registraIscrizione({ email, nome, cognome, telefono }, consensiDati({ privacy: true, email: b.newsletter === true }));
    await aggiornaBrevo(id);
  } else {
    console.info('[Weddiny] Database non collegato: passo 1 simulato', { nome, cognome, email, telefono });
  }
  return risposta(200, { ok: true, lasciapassare: creaLasciapassare(email) });
}

/* ---------- Passo 2 ---------- */
async function passo2(b) {
  const email = leggiLasciapassare(b.lasciapassare);
  if (!email) return errore(401, 'La sessione è scaduta. Ricarica la pagina e iscriviti di nuovo');

  // Data: 'AAAA-MM' oppure null ("non ancora decisa")
  let dataMatrimonio = null;
  if (b.dataMatrimonio != null && b.dataMatrimonio !== '') {
    const valida = typeof b.dataMatrimonio === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.dataMatrimonio);
    const mesi = valida ? mesiDaOggi(b.dataMatrimonio) : -1;
    if (!valida || mesi < 0 || mesi > (ANNI_AVANTI + 1) * 12) {
      return errore(422, 'Controlla la data del matrimonio', 'data');
    }
    dataMatrimonio = b.dataMatrimonio;
  }

  // Le scelte si salvano con il codice di js/regole.js. Vuoto = non risposto
  const scelte = Object.fromEntries(['invitati', 'budget', 'location'].map((campo) => [campo, b[campo] || null]));
  const stili = Array.isArray(b.stili) ? [...new Set(b.stili)] : [];
  if (Object.entries(scelte).some(([campo, v]) => v !== null && !sceltaValida(campo, v)) || !stili.every((v) => sceltaValida('stili', v))) {
    return errore(422, 'Una delle scelte non è valida. Ricarica la pagina e riprova');
  }

  const dettagli = { dataMatrimonio, dataNonDecisa: b.dataNonDecisa === true, citta: testo(b.citta, 80), ...scelte, stili };
  // Facoltativi: vale solo un sì esplicito
  const consensi = consensiDati({ ricontatto: b.concierge === true, fornitori: b.fornitori === true });
  if (databaseAttivo()) {
    await aggiornaBrevo(await registraDettagli(email, dettagli, consensi));
  } else {
    console.info('[Weddiny] Database non collegato: passo 2 simulato', { email, ...dettagli, consensi: Object.keys(consensi) });
  }
  return risposta(200, { ok: true });
}

/* ---------- Ingresso ---------- */
export async function POST(request) {
  let b;
  try {
    b = await request.json();
  } catch {
    return errore(400, 'Richiesta non valida');
  }
  if (!b || typeof b !== 'object') return errore(400, 'Richiesta non valida');

  // Campo trappola: le persone non lo vedono e lo lasciano vuoto, i programmi spam lo riempiono.
  // Rispondiamo "ok" senza salvare niente, così chi manda spam non capisce di essere stato scartato.
  if (b.sito) return risposta(200, { ok: true, lasciapassare: '' });

  // Online il database deve esserci: senza, le iscrizioni andrebbero perse in silenzio
  if (online() && !databaseAttivo()) {
    console.error('[Weddiny] Mancano SUPABASE_URL o SUPABASE_SECRET_KEY: iscrizioni ferme');
    return errore(502, 'Qualcosa non è andato. Riprova tra un momento');
  }

  try {
    if (b.passo === 1) return await passo1(b);
    if (b.passo === 2) return await passo2(b);
    return errore(400, 'Richiesta non valida');
  } catch (err) {
    console.error('[Weddiny] Errore iscrizione:', err.message);
    return errore(502, 'Qualcosa non è andato. Riprova tra un momento');
  }
}
