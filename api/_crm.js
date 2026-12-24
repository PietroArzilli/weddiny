/*
  Weddiny · collegamento con il CRM (oggi Brevo)

  È l'UNICO file che parla con Brevo. Se un giorno cambiate piattaforma,
  si riscrivono solo le due funzioni esportate qui sotto, con gli stessi ingressi e le stesse uscite.

  I file in api/ che iniziano con "_" non diventano indirizzi pubblici su Vercel.

  Documentazione usata (API v3 dei contatti):
  - crea o aggiorna: https://developers.brevo.com/reference/createcontact
  - aggiorna:        https://developers.brevo.com/reference/updatecontact
  - attributi:       https://developers.brevo.com/reference/get-attributes

  Variabili d'ambiente (vedi .env.example):
  BREVO_API_KEY            chiave API v3. Se manca, l'invio è solo simulato (lavoro in locale).
  BREVO_LISTA_ISCRITTI     id numerico della lista "Iscritti" (tutti)
  BREVO_LISTA_CALDE        id numerico della lista "Calde"
  BREVO_LISTA_NEWSLETTER   id numerico della lista "Newsletter" (solo con consenso a consigli e proposte via email)
*/

const BREVO_API = 'https://api.brevo.com/v3';

/*
  NOMI DEGLI ATTRIBUTI SU BREVO
  Devono esistere già nell'account, scritti identici (Contatti → Impostazioni → Attributi).
  Nome e cognome: gli account Brevo hanno già un attributo per ciascuno. Di solito si chiamano
  FIRSTNAME e LASTNAME, in alcuni account italiani NOME e COGNOME: controlla e, se serve, cambia qui.
*/
const ATTRIBUTI = {
  nome: 'FIRSTNAME',
  cognome: 'LASTNAME',
  telefono: 'TELEFONO',                     // testo, formato +39…
  consensoNewsletter: 'CONSENSO_NEWSLETTER', // sì/no
  dataIscrizione: 'DATA_ISCRIZIONE',         // data
  dataMatrimonio: 'DATA_MATRIMONIO',         // data (sempre il giorno 1 del mese)
  citta: 'CITTA',                            // testo
  invitati: 'INVITATI',                      // testo
  budget: 'BUDGET',                          // testo
  location: 'LOCATION',                      // testo
  stile: 'STILE',                            // testo, stili separati da virgola
  consensoConcierge: 'CONSENSO_CONCIERGE',   // sì/no: può essere ricontattata
  consensoFornitori: 'CONSENSO_FORNITORI',   // sì/no: i dati possono andare a location e fornitori
  tipoCoppia: 'TIPO_COPPIA',                 // testo: "calda" o "tiepida"
};

const env = (nome) => (process.env[nome] || '').trim();
const idLista = (nome) => {
  const n = Number.parseInt(env(nome), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export const crmAttivo = () => Boolean(env('BREVO_API_KEY'));

const oggiISO = () => new Date().toISOString().slice(0, 10);

/** Errore del CRM: "dati" = il CRM ha rifiutato i dati (es. email non valida), altrimenti problema tecnico */
export class ErroreCrm extends Error {
  constructor(messaggio, { dati = false, dettagli } = {}) {
    super(messaggio);
    this.dati = dati;
    this.dettagli = dettagli;
  }
}

async function chiamaBrevo(metodo, percorso, corpo) {
  let res;
  try {
    res = await fetch(`${BREVO_API}${percorso}`, {
      method: metodo,
      headers: {
        'api-key': env('BREVO_API_KEY'),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw new ErroreCrm('Brevo non risponde', { dettagli: err.message });
  }
  if (res.ok) return res.status === 204 ? null : res.json().catch(() => null);

  const errore = await res.json().catch(() => ({}));
  // Esempio di risposta: { "code": "invalid_parameter", "message": "Invalid email address" }
  throw new ErroreCrm(`Brevo ${res.status} ${errore.code || ''}: ${errore.message || ''}`.trim(), {
    dati: res.status === 400 && ['invalid_parameter', 'missing_parameter', 'duplicate_parameter'].includes(errore.code),
    dettagli: errore,
  });
}

/**
 * Passo 1: crea il contatto oppure, se l'email c'è già, lo aggiorna.
 * Lo mette in "Iscritti" e, se ha dato il consenso, anche in "Newsletter".
 * Chi non spunta la newsletter NON viene tolto dalla lista: per uscire c'è il link nelle mail.
 *
 * @param {{email:string, nome:string, cognome:string, telefono:string, consensoNewsletter:boolean}} c
 * @returns {Promise<{simulato:boolean}>}
 */
export async function salvaIscrizione(c) {
  const iscritti = idLista('BREVO_LISTA_ISCRITTI');
  const newsletter = idLista('BREVO_LISTA_NEWSLETTER');

  const liste = [iscritti];
  if (c.consensoNewsletter) liste.push(newsletter);

  const attributi = {
    [ATTRIBUTI.nome]: c.nome,
    [ATTRIBUTI.cognome]: c.cognome,
    [ATTRIBUTI.telefono]: c.telefono,
    [ATTRIBUTI.dataIscrizione]: oggiISO(),
    // Chi ripete il passo 1 senza poi fare il passo 2 torna tiepido (regola in js/regole.js)
    [ATTRIBUTI.tipoCoppia]: 'tiepida',
  };
  // Il consenso si registra quando viene dato; chi non spunta non cancella un sì dato in passato
  if (c.consensoNewsletter) attributi[ATTRIBUTI.consensoNewsletter] = true;

  if (!crmAttivo()) {
    console.info('[Weddiny] BREVO_API_KEY assente: passo 1 simulato', { email: c.email, attributi, liste });
    return { simulato: true };
  }
  if (!iscritti) throw new ErroreCrm('Manca BREVO_LISTA_ISCRITTI');
  if (c.consensoNewsletter && !newsletter) console.warn('[Weddiny] Manca BREVO_LISTA_NEWSLETTER: newsletter non registrata');

  await chiamaBrevo('POST', '/contacts', {
    email: c.email,
    attributes: attributi,
    listIds: liste.filter(Boolean),
    updateEnabled: true, // se l'email c'è già, aggiorna quel contatto invece di dare errore
  });
  return { simulato: false };
}

/**
 * Passo 2: aggiunge i dettagli al contatto, riconosciuto dall'email.
 * Se la coppia è calda la mette nella lista "Calde", altrimenti la toglie.
 *
 * @param {string} email
 * @param {{dataMatrimonio:string|null, citta:string, invitati:string, budget:string,
 *          location:string, stili:string[], consensoConcierge:boolean, consensoFornitori:boolean}} d  valori già in etichetta leggibile
 * @param {'calda'|'tiepida'} tipo
 * @returns {Promise<{simulato:boolean}>}
 */
export async function salvaDettagli(email, d, tipo) {
  const calde = idLista('BREVO_LISTA_CALDE');

  const attributi = {
    [ATTRIBUTI.citta]: d.citta,
    [ATTRIBUTI.invitati]: d.invitati,
    [ATTRIBUTI.budget]: d.budget,
    [ATTRIBUTI.location]: d.location,
    [ATTRIBUTI.stile]: d.stili.join(', '),
    [ATTRIBUTI.tipoCoppia]: tipo,
  };
  // Come per la newsletter: chi non spunta non cancella un sì dato in passato
  if (d.consensoConcierge) attributi[ATTRIBUTI.consensoConcierge] = true;
  if (d.consensoFornitori) attributi[ATTRIBUTI.consensoFornitori] = true;
  // Data: Brevo vuole AAAA-MM-GG. Usiamo il giorno 1 del mese scelto. Se non è decisa non la tocchiamo.
  if (d.dataMatrimonio) attributi[ATTRIBUTI.dataMatrimonio] = `${d.dataMatrimonio}-01`;

  // Le risposte lasciate vuote non cancellano quelle già salvate
  Object.keys(attributi).forEach((k) => { if (attributi[k] === '') delete attributi[k]; });

  const corpo = { attributes: attributi };
  if (calde) corpo[tipo === 'calda' ? 'listIds' : 'unlinkListIds'] = [calde];

  if (!crmAttivo()) {
    console.info('[Weddiny] BREVO_API_KEY assente: passo 2 simulato', { email, ...corpo });
    return { simulato: true };
  }
  if (!calde) console.warn('[Weddiny] Manca BREVO_LISTA_CALDE: lista Calde non aggiornata');

  const percorso = `/contacts/${encodeURIComponent(email)}?identifierType=email_id`;
  try {
    await chiamaBrevo('PUT', percorso, corpo);
  } catch (err) {
    // Se Brevo rifiuta di togliere dalla lista "Calde" un contatto che non c'era, riprova senza quel pezzo
    if (!corpo.unlinkListIds || !err.dettagli?.code) throw err;
    delete corpo.unlinkListIds;
    await chiamaBrevo('PUT', percorso, corpo);
  }
  return { simulato: false };
}
