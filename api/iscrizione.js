/*
  Weddiny · POST /api/iscrizione (funzione serverless su Vercel)

  Riceve i due passi del form del club:
  - passo 1: nome, cognome, email, telefono, consenso privacy, consenso a consigli e proposte via email
  - passo 2 (facoltativo): dettagli del matrimonio, consenso a essere ricontattati, consenso ai fornitori.
    I dettagli si salvano anche senza consensi.

  Controlla i dati, scarta lo spam (campo nascosto "sito"), calcola calda/tiepida
  e passa tutto a api/_crm.js, l'unico file che parla con Brevo.
  La chiave di Brevo resta qui sul server: il browser non la vede mai.
*/
import { createHmac, timingSafeEqual } from 'node:crypto';
import { OPZIONI, ANNI_AVANTI, EMAIL_VALIDA, normalizzaTelefono, calcolaTipoCoppia, mesiDaOggi } from '../js/regole.js';
import { salvaIscrizione, salvaDettagli, ErroreCrm } from './_crm.js';

const risposta = (stato, dati) => Response.json(dati, { status: stato, headers: { 'cache-control': 'no-store' } });
const errore = (stato, messaggio, campo) => risposta(stato, { ok: false, errore: messaggio, campo });

const testo = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const etichetta = (gruppo, value) => OPZIONI[gruppo].find((o) => o.value === value)?.label ?? null;

/*
  LASCIAPASSARE TRA PASSO 1 E PASSO 2
  Dopo il passo 1 il server consegna un codice firmato che contiene l'email e vale un'ora.
  Il passo 2 lo rimanda indietro: così nessuno può modificare la scheda di un'altra persona
  conoscendo solo la sua email. Per firmare usa la chiave di Brevo, quindi non serve un'altra variabile.
*/
const DURATA_LASCIAPASSARE_MS = 60 * 60 * 1000;
const segreto = () => process.env.BREVO_API_KEY || 'weddiny-sviluppo-locale';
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

  const { simulato } = await salvaIscrizione({ email, nome, cognome, telefono, consensoNewsletter: b.newsletter === true });
  return risposta(200, { ok: true, lasciapassare: creaLasciapassare(email), simulato });
}

/* ---------- Passo 2 ---------- */
async function passo2(b) {
  const email = leggiLasciapassare(b.lasciapassare);
  if (!email) return errore(401, 'La sessione è scaduta. Ricarica la pagina e iscriviti di nuovo');

  // Facoltativi: vale solo un sì esplicito
  const consensoConcierge = b.concierge === true;
  const consensoFornitori = b.fornitori === true;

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

  const scelta = (gruppo, campo) => {
    if (b[campo] == null || b[campo] === '') return { ok: true, valore: null };
    const valore = etichetta(gruppo, b[campo]);
    return { ok: valore !== null, valore };
  };
  const invitati = scelta('invitati', 'invitati');
  const budget = scelta('budget', 'budget');
  const location = scelta('location', 'location');
  const stili = Array.isArray(b.stili) ? [...new Set(b.stili)].map((v) => etichetta('stili', v)) : [];
  if (!invitati.ok || !budget.ok || !location.ok || stili.includes(null)) {
    return errore(422, 'Una delle scelte non è valida. Ricarica la pagina e riprova');
  }

  const tipo = calcolaTipoCoppia({
    dataMatrimonio,
    location: b.location || null,
    budget: b.budget || null,
    consensoConcierge,
  });

  await salvaDettagli(email, {
    dataMatrimonio,
    citta: testo(b.citta, 80),
    invitati: invitati.valore ?? '',
    budget: budget.valore ?? '',
    location: location.valore ?? '',
    stili,
    consensoConcierge,
    consensoFornitori,
  }, tipo);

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
  if (b.sito) return risposta(200, { ok: true, lasciapassare: '', simulato: true });

  try {
    if (b.passo === 1) return await passo1(b);
    if (b.passo === 2) return await passo2(b);
    return errore(400, 'Richiesta non valida');
  } catch (err) {
    console.error('[Weddiny] Errore iscrizione:', err.message, err.dettagli ?? '');
    if (err instanceof ErroreCrm && err.dati) {
      return errore(422, 'Controlla email e telefono: uno dei due non sembra valido');
    }
    return errore(502, 'Qualcosa non è andato. Riprova tra un momento');
  }
}
