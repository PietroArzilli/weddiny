/*
  Weddiny · regole del form del club

  È l'UNICO posto dove cambiare:
  - le fasce e le scelte del passo 2 (invitati, budget, location, servizi, stili);
  - la regola che decide se una coppia è "calda" o "tiepida";
  - come viene sistemato il numero di telefono.

  Questo file lo usano sia la pagina (per disegnare le scelte e dare un primo controllo)
  sia il server (api/iscrizione.js), che rifà i controlli.
  Lo usa anche l'area privata, che ricalcola calda/tiepida ogni volta: così una coppia lontana
  diventa calda da sola quando la data si avvicina.

  Per cambiare una fascia modifica solo l'etichetta ("label"): è il testo che vede la coppia
  ed è anche quello che finisce su Brevo. Il "value" è un codice interno: se lo cambi,
  controlla che la regola qui sotto lo usi ancora nello stesso modo.
*/

export const OPZIONI = {
  invitati: [
    { value: 'meno-50', label: 'Fino a 50' },
    { value: '50-100', label: '51-100' },
    { value: '100-150', label: '101-150' },
    { value: 'oltre-150', label: 'Oltre 150' },
  ],
  budget: [
    { value: 'meno-15', label: 'Meno di 15.000 €' },
    { value: '15-30', label: '15-30.000 €' },
    { value: '30-50', label: '30-50.000 €' },
    { value: 'oltre-50', label: 'Più di 50.000 €' },
    { value: 'non-so', label: 'Non lo sappiamo ancora' }, // non conta come budget indicato, vedi la regola qui sotto
  ],
  location: [
    { value: 'scelta', label: 'Già scelta' },
    { value: 'cercando', label: 'La stiamo cercando' },
    { value: 'non-ancora', label: 'Non ancora' },
  ],
  // La location non è qui perché ha già la sua domanda, che serve alla regola calda/tiepida
  servizi: [
    { value: 'catering', label: 'Catering' },
    { value: 'foto', label: 'Foto e video' },
    { value: 'fiori', label: 'Fiori' },
    { value: 'musica', label: 'Musica' },
    { value: 'altro', label: 'Altro' },
  ],
  stili: [
    { value: 'classico', label: 'Classico ed elegante' },
    { value: 'romantico', label: 'Romantico' },
    { value: 'boho', label: 'Boho e country' },
    { value: 'minimal', label: 'Minimal e moderno' },
    { value: 'rustico', label: 'Rustico' },
    { value: 'mare', label: 'Al mare' },
    { value: 'citta', label: 'In città' },
    { value: 'intimo', label: 'Intimo' },
  ],
};

/*
  TESTI DEI CONSENSI
  Sono le frasi accanto alle caselle del form, copiate da index.html. Quando una coppia spunta una casella,
  nel database resta scritto il testo che ha accettato, con data e ora.
  Se cambi una frase in index.html cambiala anche qui: "npm test" controlla che siano uguali.

  "privacy" non è una casella: è la frase con il link all'informativa, vicino ai pulsanti dei due passi.
  Nel database resta scritto quale versione dell'informativa c'era quel giorno.
*/
// Da cambiare insieme alla data scritta in privacy/index.html ("npm test" controlla che siano uguali)
export const VERSIONE_INFORMATIVA = '29/12/2026';
export const CONSENSI = {
  privacy: "Come usiamo i vostri dati è scritto nell'informativa privacy.",
  email: 'Sì, mandatemi via email anche consigli e proposte per il matrimonio. Mi cancello quando voglio.',
  ricontatto: 'Sì, Weddiny può ricontattarmi via email, telefono o WhatsApp per il nostro matrimonio, e scarico il book in omaggio.',
  fornitori: 'Sì, Weddiny può passare i miei contatti e i dettagli del matrimonio a location e fornitori di matrimoni, che potranno scrivermi o chiamarmi con una proposta.',
};

// Fin dove si può scegliere l'anno del matrimonio (anno in corso + questi anni)
export const ANNI_AVANTI = 4;

/*
  REGOLA CALDA / TIEPIDA (proposta iniziale, da confermare)

  Una coppia è CALDA se valgono tutte e quattro:
  1. la data del matrimonio cade entro MESI_CALDA mesi da oggi;
  2. la location NON è già scelta ("la stiamo cercando" oppure "non ancora");
  3. ha indicato una fascia di budget ("Non lo sappiamo ancora" non vale);
  4. ha dato il consenso a essere ricontattata (casella facoltativa del passo 2).
  In tutti gli altri casi è TIEPIDA, compreso chi salta il passo 2.
*/
export const MESI_CALDA = 18;
const LOCATION_DA_TROVARE = ['cercando', 'non-ancora'];

/**
 * @param {object} d
 * @param {string|null} d.dataMatrimonio  'AAAA-MM' oppure null se non ancora decisa
 * @param {string|null} d.location        uno dei value di OPZIONI.location
 * @param {string|null} d.budget          uno dei value di OPZIONI.budget
 * @param {boolean} d.consensoConcierge
 * @param {Date} [oggi]
 * @returns {'calda'|'tiepida'}
 */
export function calcolaTipoCoppia(d, oggi = new Date()) {
  if (!d.consensoConcierge) return 'tiepida';
  if (!d.budget || d.budget === 'non-so') return 'tiepida';
  if (!LOCATION_DA_TROVARE.includes(d.location)) return 'tiepida';
  if (!d.dataMatrimonio) return 'tiepida';

  const mesi = mesiDaOggi(d.dataMatrimonio, oggi);
  if (mesi < 0 || mesi > MESI_CALDA) return 'tiepida';

  return 'calda';
}

/** Come sopra, partendo da una riga della tabella "coppie" del database */
export const tipoDellaRiga = (c, oggi) => calcolaTipoCoppia({
  dataMatrimonio: c.data_matrimonio ? c.data_matrimonio.slice(0, 7) : null,
  location: c.location,
  budget: c.budget,
  consensoConcierge: c.consenso_ricontatto,
}, oggi);

// Quanti mesi mancano da oggi al mese del matrimonio ('AAAA-MM'). 0 = questo mese.
export function mesiDaOggi(annoMese, oggi = new Date()) {
  const [anno, mese] = annoMese.split('-').map(Number);
  return (anno - oggi.getFullYear()) * 12 + (mese - (oggi.getMonth() + 1));
}

/*
  TELEFONO
  Lo salviamo sempre in formato internazionale, per esempio +393331234567.
  - toglie spazi, trattini, punti, barre e parentesi;
  - "0039…" diventa "+39…";
  - se manca il prefisso aggiunge +39 (numeri italiani);
  - restituisce null se il numero non sembra valido.
*/
export const PREFISSO_PREDEFINITO = '+39';

export function normalizzaTelefono(testo) {
  if (typeof testo !== 'string') return null;
  let n = testo.trim().replace(/[\s\-./()]/g, '');
  if (n.startsWith('00')) n = `+${n.slice(2)}`;
  if (!n.startsWith('+')) {
    // 12 cifre che iniziano con 39: il prefisso c'è già, manca solo il "+"
    n = /^39\d{10}$/.test(n) ? `+${n}` : `${PREFISSO_PREDEFINITO}${n}`;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(n)) return null;
  // Numeri italiani: da 6 a 11 cifre dopo il +39
  if (n.startsWith('+39') && !/^\+39\d{6,11}$/.test(n)) return null;
  return n;
}

export const EMAIL_VALIDA = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
