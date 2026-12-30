/*
  Weddiny · POST /api/iscrizione (funzione serverless su Vercel)

  Riceve i due passi del form del club:
  - passo 1: nome, email, periodo e zona del matrimonio, consenso a consigli e proposte via email, da dove arriva la coppia
    (link della campagna)
  - passo 2 (facoltativo): dettagli del matrimonio, consenso a essere ricontattati, telefono, consenso ai fornitori.
    I dettagli si salvano anche senza consensi. Il telefono solo con il consenso a essere ricontattati.

  Controlla i dati, scarta lo spam (campo nascosto "sito") e poi:
  1. salva la coppia nel database (api/_database.js): è il passaggio che conta, se fallisce si avvisa la coppia;
  2. aggiorna Brevo (api/_allinea.js), che serve per le email: se fallisce l'iscrizione resta valida.
  Non manda nessuna email: l'indirizzo si controlla prima di salvare (api/_indirizzo.js).
  Le chiavi restano qui sul server: il browser non le vede mai.
*/
import { OPZIONI, CONSENSI, VERSIONE_INFORMATIVA, ANNI_AVANTI, EMAIL_VALIDA, normalizzaTelefono, mesiDaOggi } from '../js/regole.js';
import { databaseAttivo, online, registraIscrizione, registraDettagli } from './_database.js';
import { allineaCoppia } from './_allinea.js';
import { problemaIndirizzo } from './_indirizzo.js';
import { creaCodice, leggiCodice } from './_firma.js';

const risposta = (stato, dati) => Response.json(dati, { status: stato, headers: { 'cache-control': 'no-store' } });
const errore = (stato, messaggio, campo) => risposta(stato, { ok: false, errore: messaggio, campo });

const testo = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
// { tipo: testo } dei soli consensi dati: finisce nel registro del database
const consensiDati = (dati) => Object.fromEntries(Object.keys(dati).filter((k) => dati[k]).map((k) => [k, CONSENSI[k]]));
// Non è un consenso: è la prova di quale informativa era a disposizione al momento dell'invio
const informativa = () => ({ privacy: `${CONSENSI.privacy} (informativa del ${VERSIONE_INFORMATIVA})` });

// Brevo non deve mai far perdere un'iscrizione già salvata: se non risponde si scrive l'errore nei log e si va avanti.
// La coppia resta segnata "da mandare" e ci pensa l'area privata alla prima apertura.
const aggiornaBrevo = (id) => allineaCoppia(id).catch((err) => console.error('[Weddiny] Brevo non aggiornato:', err.message));

const sceltaValida = (gruppo, value) => OPZIONI[gruppo].some((o) => o.value === value);

// Da quale canale, campagna e post arriva la coppia: sono le parole scritte nel link (vedi README, "Misurazione")
function leggiProvenienza(p) {
  if (!p || typeof p !== 'object') return null;
  const pulita = Object.fromEntries(['canale', 'mezzo', 'campagna', 'contenuto'].map((k) => [k, testo(p[k], 80).toLowerCase()]).filter(([, v]) => v));
  return Object.keys(pulita).length ? pulita : null;
}

/* ---------- Passo 1 ---------- */
async function passo1(b) {
  const nome = testo(b.nome, 60);
  const email = testo(b.email, 254).toLowerCase();

  if (!nome) return errore(422, 'Inserisci il nome', 'nome');
  if (!EMAIL_VALIDA.test(email)) return errore(422, 'Controlla l\'email: c\'è qualcosa che non torna', 'email');

  // Periodo: 'AAAA-MM', oppure il sì a "Non abbiamo ancora deciso"
  const dataNonDecisa = b.dataNonDecisa === true;
  const dataMatrimonio = dataNonDecisa ? null : b.dataMatrimonio;
  if (!dataNonDecisa) {
    const valida = typeof dataMatrimonio === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(dataMatrimonio);
    const mesi = valida ? mesiDaOggi(dataMatrimonio) : -1;
    if (mesi < 0 || mesi > (ANNI_AVANTI + 1) * 12) return errore(422, 'Controllate la data del matrimonio', 'data');
  }
  if (!sceltaValida('zona', b.zona)) return errore(422, 'Scegliete la zona delle nozze', 'zona');

  // Per ultimo, perché è l'unico controllo che chiede qualcosa fuori da qui
  const problema = await problemaIndirizzo(email);
  if (problema) return errore(422, problema, 'email');

  const provenienza = leggiProvenienza(b.provenienza);
  if (databaseAttivo()) {
    const id = await registraIscrizione({ email, nome, dataMatrimonio, dataNonDecisa, zona: b.zona, provenienza }, { ...informativa(), ...consensiDati({ email: b.newsletter === true }) });
    await aggiornaBrevo(id);
  } else {
    console.info('[Weddiny] Database non collegato: passo 1 simulato', { nome, email, dataMatrimonio, zona: b.zona, provenienza });
  }
  return risposta(200, { ok: true, lasciapassare: creaCodice('passo2', email) });
}

/* ---------- Passo 2 ---------- */
async function passo2(b) {
  const email = leggiCodice('passo2', b.lasciapassare);
  if (!email) return errore(401, 'La sessione è scaduta. Ricarica la pagina e iscriviti di nuovo');

  // Le scelte si salvano con il codice di js/regole.js. Vuoto = non risposto
  const scelte = Object.fromEntries(['invitati', 'budget', 'location'].map((campo) => [campo, b[campo] || null]));
  const [servizi, stili] = ['servizi', 'stili'].map((campo) => (Array.isArray(b[campo]) ? [...new Set(b[campo])] : []));
  if (Object.entries(scelte).some(([campo, v]) => v !== null && !sceltaValida(campo, v))
    || !servizi.every((v) => sceltaValida('servizi', v)) || !stili.every((v) => sceltaValida('stili', v))) {
    return errore(422, 'Una delle scelte non è valida. Ricarica la pagina e riprova');
  }

  // Facoltativi: vale solo un sì esplicito
  const ricontatto = b.concierge === true;
  // Il telefono serve solo a chi accetta di essere ricontattato: senza quel sì non si salva
  const conTelefono = ricontatto && typeof b.telefono === 'string' && b.telefono.trim() !== '';
  const telefono = conTelefono ? normalizzaTelefono(b.telefono) : null;
  if (conTelefono && !telefono) return errore(422, 'Controlla il numero di telefono', 'telefono');

  const dettagli = { telefono, ...scelte, servizi, stili };
  const consensi = { ...informativa(), ...consensiDati({ ricontatto, fornitori: b.fornitori === true }) };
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
