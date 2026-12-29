/*
  Weddiny · misurazione e scelta sui cookie

  Qui si accendono gli strumenti. Finché sono vuoti il sito non mette cookie di misurazione e il banner non compare.
  Il Pixel di Meta parte SOLO dopo un "Accetta": prima di quel momento da qui non parte nessuna richiesta verso Meta.
*/

// ID del Pixel di Meta: Gestione eventi → Origini dati. Solo cifre, es. '1234567890123456'
export const META_PIXEL_ID = '';
// Statistiche di Vercel: contano le visite senza cookie. Prima si accendono su Vercel (Analytics → Enable), poi qui: true
export const VERCEL_ANALYTICS = false;

/*
  FINALITÀ che la coppia può accettare o rifiutare una per una. Il banner le mostra tutte.
  Per aggiungerne una (es. TikTok, se parte una campagna lì) si aggiunge una voce, con la sua funzione "accendi".
*/
export const FINALITA = [
  {
    id: 'campagne',
    nome: 'Misurare le campagne',
    testo: 'Il Pixel di Meta ci dice quali annunci su Instagram e Facebook portano iscrizioni. Meta può usare questi dati anche per mostrarvi annunci.',
    attiva: () => /^\d+$/.test(META_PIXEL_ID),
    accendi: accendiPixel,
    cookie: ['_fbp', '_fbc'],
  },
];

/* ---------- La scelta ---------- */

const CHIAVE = 'weddiny-cookie';
const VERSIONE = 1; // da aumentare se cambiano le finalità: la scelta viene chiesta di nuovo
const MESI_VALIDITA = 6; // il Garante chiede di non riproporre il banner prima di sei mesi

/** Restituisce { idFinalita: true|false } oppure null se non hanno ancora scelto */
export function scelta() {
  try {
    const s = JSON.parse(localStorage.getItem(CHIAVE));
    const scade = new Date(s.il);
    scade.setMonth(scade.getMonth() + MESI_VALIDITA);
    return s.versione === VERSIONE && scade > new Date() ? s.finalita : null;
  } catch {
    return null;
  }
}

export function salvaScelta(finalita) {
  const prima = scelta() || {};
  try {
    localStorage.setItem(CHIAVE, JSON.stringify({ versione: VERSIONE, il: new Date().toISOString(), finalita }));
  } catch { /* navigazione privata: la scelta vale solo per questa pagina */ }

  const tolte = FINALITA.filter((f) => prima[f.id] && !finalita[f.id]);
  if (tolte.length) {
    // Uno strumento già partito si spegne solo ricaricando: prima si cancellano i suoi cookie
    const dominio = location.hostname.split('.').slice(-2).join('.');
    tolte.flatMap((f) => f.cookie).forEach((nome) => {
      for (const d of ['', `; domain=.${dominio}`]) document.cookie = `${nome}=; path=/; max-age=0${d}`;
    });
    location.reload();
    return;
  }
  accendi(finalita);
}

export const bannerServe = () => FINALITA.some((f) => f.attiva()) && !scelta();

const accese = new Set();
function accendi(finalita) {
  FINALITA.filter((f) => finalita?.[f.id] && f.attiva() && !accese.has(f.id)).forEach((f) => { accese.add(f.id); f.accendi(); });
}

/* ---------- Strumenti ---------- */

function script(src) {
  document.head.append(Object.assign(document.createElement('script'), { src, async: true }));
}

function accendiPixel() {
  // Codice di Meta, scritto in modo leggibile: mette in coda gli eventi finché lo script non è caricato
  const fbq = function (...a) { if (fbq.callMethod) fbq.callMethod(...a); else fbq.queue.push(a); };
  Object.assign(fbq, { push: fbq, loaded: true, version: '2.0', queue: [] });
  window.fbq = fbq;
  window._fbq = fbq;
  script('https://connect.facebook.net/en_US/fbevents.js');
  fbq('init', META_PIXEL_ID);
  fbq('track', 'PageView');
}

/**
 * Le due conversioni: "Lead" dopo un'iscrizione andata a buon fine (non al clic), "CompleteRegistration" quando
 * confermano l'email: il costo per contatto si calcola su questa. Senza consenso non succede niente.
 */
export function conversione(nome) {
  if (accese.has('campagne')) window.fbq('track', nome);
}

export function avviaMisurazione() {
  if (VERCEL_ANALYTICS && !['localhost', '127.0.0.1'].includes(location.hostname)) script('/_vercel/insights/script.js');
  accendi(scelta());
}

/* ---------- Provenienza ---------- */

/** Le parole del link da cui arriva la coppia (utm_…). Si leggono dall'indirizzo, senza salvare niente nel browser */
export function provenienza() {
  const p = new URLSearchParams(location.search);
  const voci = { canale: 'utm_source', mezzo: 'utm_medium', campagna: 'utm_campaign', contenuto: 'utm_content' };
  const trovate = Object.entries(voci).map(([k, utm]) => [k, p.get(utm)]).filter(([, v]) => v);
  return trovate.length ? Object.fromEntries(trovate) : null;
}
