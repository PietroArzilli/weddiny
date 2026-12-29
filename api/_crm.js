/*
  Weddiny · collegamento con Brevo, che serve per mandare le email

  È l'UNICO file che parla con Brevo: anche le email di conferma (api/_posta.js) passano da chiamaBrevo.
  I dati veri stanno nel database: Brevo ne riceve una copia.
  Se un giorno cambiate piattaforma si riscrivono solo salvaContatto ed eliminaContatto.

  I file in api/ che iniziano con "_" non diventano indirizzi pubblici su Vercel.

  Documentazione (API v3 dei contatti): https://developers.brevo.com/reference/createcontact

  Liste e attributi li crea "npm run brevo:prepara", che salva su Vercel anche le variabili d'ambiente:
  BREVO_API_KEY            chiave API v3. Se manca, Brevo si salta
  BREVO_LISTA_…            id numerico di ogni lista
  BREVO_ATTRIBUTO_NOME     facoltativa: come si chiama il nome in quell'account (di solito FIRSTNAME, a volte NOME)
  BREVO_ATTRIBUTO_COGNOME  facoltativa: come sopra per il cognome (LASTNAME o COGNOME)
*/
import { OPZIONI } from '../js/regole.js';

const env = (nome) => (process.env[nome] || '').trim();
const indirizzo = () => env('BREVO_API_URL') || 'https://api.brevo.com/v3'; // BREVO_API_URL serve solo alle prove

export const crmAttivo = () => Boolean(env('BREVO_API_KEY'));

const etichetta = (gruppo, value) => OPZIONI[gruppo].find((o) => o.value === value)?.label ?? '';

/* Cosa si scrive su Brevo per ogni coppia. "da" riceve la riga della tabella "coppie" e il tipo */
export const ATTRIBUTI = [
  { nome: () => env('BREVO_ATTRIBUTO_NOME') || 'FIRSTNAME', tipo: 'text', da: (c) => c.nome },
  { nome: () => env('BREVO_ATTRIBUTO_COGNOME') || 'LASTNAME', tipo: 'text', da: (c) => c.cognome },
  { nome: () => 'TELEFONO', tipo: 'text', da: (c) => c.telefono },
  { nome: () => 'DATA_ISCRIZIONE', tipo: 'date', da: (c) => c.creata_il.slice(0, 10) },
  { nome: () => 'DATA_MATRIMONIO', tipo: 'date', da: (c) => c.data_matrimonio }, // sempre il giorno 1 del mese
  { nome: () => 'CITTA', tipo: 'text', da: (c) => c.citta },
  { nome: () => 'INVITATI', tipo: 'text', da: (c) => etichetta('invitati', c.invitati) },
  { nome: () => 'BUDGET', tipo: 'text', da: (c) => etichetta('budget', c.budget) },
  { nome: () => 'LOCATION', tipo: 'text', da: (c) => etichetta('location', c.location) },
  { nome: () => 'SERVIZI', tipo: 'text', da: (c) => c.servizi.map((s) => etichetta('servizi', s)).join(', ') },
  { nome: () => 'STILE', tipo: 'text', da: (c) => c.stili.map((s) => etichetta('stili', s)).join(', ') },
  { nome: () => 'TIPO_COPPIA', tipo: 'text', da: (c, tipo) => tipo },
  { nome: () => 'CANALE', tipo: 'text', da: (c) => c.provenienza?.canale },
  { nome: () => 'CAMPAGNA', tipo: 'text', da: (c) => c.provenienza?.campagna },
  { nome: () => 'EMAIL_CONFERMATA', tipo: 'boolean', da: (c) => Boolean(c.email_confermata_il) },
  { nome: () => 'CONSENSO_EMAIL', tipo: 'boolean', da: (c) => c.consenso_email },
  { nome: () => 'CONSENSO_RICONTATTO', tipo: 'boolean', da: (c) => c.consenso_ricontatto },
  { nome: () => 'CONSENSO_FORNITORI', tipo: 'boolean', da: (c) => c.consenso_fornitori },
];

// Consigli e proposte solo a chi ha confermato l'indirizzo. Chi si è iscritto prima che la conferma esistesse non l'ha mai ricevuta e vale lo stesso
const puoRicevere = (c) => c.consenso_email && Boolean(c.email_confermata_il || !c.conferma_inviata_il);

/* In quali liste sta una coppia. Una revoca la toglie dalla lista */
export const LISTE = [
  { nome: 'Iscritti', variabile: 'BREVO_LISTA_ISCRITTI', dentro: () => true },
  { nome: 'Calde', variabile: 'BREVO_LISTA_CALDE', dentro: (c, tipo) => tipo === 'calda' },
  { nome: 'Newsletter', variabile: 'BREVO_LISTA_NEWSLETTER', dentro: puoRicevere },
];

function idLista({ nome, variabile }) {
  const n = Number(env(variabile));
  if (!Number.isInteger(n) || n < 1) throw new ErroreCrm(`Manca ${variabile} (lista "${nome}")`);
  return n;
}

export class ErroreCrm extends Error {
  constructor(messaggio, { stato, codice } = {}) {
    super(messaggio);
    this.stato = stato;
    this.codice = codice;
  }
}

export async function chiamaBrevo(metodo, percorso, corpo, chiave = env('BREVO_API_KEY')) {
  let res;
  try {
    res = await fetch(`${indirizzo()}${percorso}`, {
      method: metodo,
      headers: { 'api-key': chiave, 'content-type': 'application/json', accept: 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw new ErroreCrm(`Brevo non risponde: ${err.message}`);
  }
  if (res.ok) return res.status === 204 ? null : res.json().catch(() => null);
  const errore = await res.json().catch(() => ({}));
  throw new ErroreCrm(`Brevo ${res.status} ${errore.code || ''}: ${errore.message || ''}`.trim(), { stato: res.status, codice: errore.code });
}

const contatto = (email) => `/contacts/${encodeURIComponent(email)}?identifierType=email_id`;

/**
 * Porta su Brevo la situazione attuale di una coppia: dati, consensi e liste. Si può ripetere senza danni.
 * Non tocca mai la disiscrizione: chi si è cancellato da un'email resta cancellato.
 * @param {object} c  riga della tabella "coppie"
 * @param {'calda'|'tiepida'} tipo
 */
export async function salvaContatto(c, tipo) {
  const dentro = LISTE.filter((l) => l.dentro(c, tipo)).map(idLista);
  const fuori = LISTE.filter((l) => !l.dentro(c, tipo)).map(idLista);
  const attributes = Object.fromEntries(ATTRIBUTI
    .map((a) => [a.nome(), a.da(c, tipo)])
    .filter(([, valore]) => valore !== null && valore !== undefined && valore !== ''));

  const creato = await chiamaBrevo('POST', '/contacts', { email: c.email, attributes, listIds: dentro, updateEnabled: true });
  if (creato?.id) return; // contatto nuovo: non può essere in altre liste

  const { listIds = [] } = await chiamaBrevo('GET', contatto(c.email));
  const daTogliere = fuori.filter((id) => listIds.includes(id));
  if (daTogliere.length) await chiamaBrevo('PUT', contatto(c.email), { unlinkListIds: daTogliere });
}

/** Cancella il contatto. Se su Brevo non c'è, va bene lo stesso */
export async function eliminaContatto(email) {
  try {
    await chiamaBrevo('DELETE', contatto(email));
  } catch (err) {
    if (err.stato !== 404 && err.codice !== 'document_not_found') throw err;
  }
}
