/*
  Weddiny · banner dei cookie

  "Accetta" e "Rifiuta" hanno la stessa evidenza, la X vale come un rifiuto, "Scegliete voi" apre le singole finalità.
  Compare solo se in js/misurazione.js è acceso uno strumento che ha bisogno del consenso, oppure aprendo la pagina con ?bozza.
  I pulsanti con data-cookie-preferenze (in fondo a ogni pagina) lo riaprono in qualsiasi momento.
*/
import { FINALITA, scelta, salvaScelta, bannerServe, avviaMisurazione } from './misurazione.js';

const IN_BOZZA = new URLSearchParams(location.search).has('bozza');
let banner = null;
let tornaA = null;

function crea(tag, attributi = {}, ...figli) {
  const nodo = document.createElement(tag);
  for (const [nome, valore] of Object.entries(attributi)) {
    if (nome.startsWith('on')) nodo.addEventListener(nome.slice(2), valore);
    else if (valore !== false) nodo.setAttribute(nome, valore === true ? '' : valore);
  }
  nodo.append(...figli.filter(Boolean));
  return nodo;
}

function chiudi() {
  banner?.remove();
  banner = null;
  tornaA?.focus({ preventScroll: true });
  tornaA = null;
}

function rispondi(finalita) {
  chiudi();
  salvaScelta(finalita);
}

const tutte = (valore) => Object.fromEntries(FINALITA.map((f) => [f.id, valore]));

function apri({ dettagli = false } = {}) {
  banner?.remove();
  const attuale = scelta() || {};
  // Con ?bozza si vede il testo che leggerà la coppia quando uno strumento sarà acceso
  const attive = IN_BOZZA || FINALITA.some((f) => f.attiva());
  // Collegamenti relativi: funzionano sia sul dominio sia nella copia di prova
  const base = new URL('..', import.meta.url).href;

  const titolo = crea('h2', { class: 'cookie-titolo', id: 'cookie-titolo', tabindex: '-1' }, dettagli ? 'Le vostre scelte sui cookie' : 'Possiamo usare i cookie?');
  const testo = crea('p', {}, attive
    ? 'Servono a capire quali annunci funzionano. Il sito va allo stesso modo anche se dite di no, e potete cambiare idea quando volete. '
    : 'Per ora il sito non usa cookie di misurazione. Se in futuro li useremo, ve lo chiederemo prima. ',
  crea('a', { href: `${base}cookie/` }, 'Informativa cookie'));

  const scelte = dettagli ? crea('form', {
    class: 'cookie-scelte',
    onsubmit: (e) => {
      e.preventDefault();
      rispondi(Object.fromEntries(FINALITA.map((f) => [f.id, e.currentTarget.elements[f.id].checked])));
    },
  },
  crea('label', { class: 'check' }, crea('input', { type: 'checkbox', checked: true, disabled: true }),
    crea('span', {}, crea('strong', {}, 'Necessari'), ' Ricordano questa scelta. Ci sono sempre.')),
  ...FINALITA.map((f) => crea('label', { class: 'check' }, crea('input', { type: 'checkbox', name: f.id, checked: Boolean(attuale[f.id]) }),
    crea('span', {}, crea('strong', {}, f.nome), ` ${f.testo}`))),
  crea('button', { type: 'submit', class: 'btn btn--sm cookie-btn' }, 'Salva le scelte')) : null;

  banner = crea('section', { class: 'cookie', 'aria-labelledby': 'cookie-titolo', 'data-lenis-prevent': true },
    crea('div', { class: 'cookie-testa' }, titolo,
      crea('button', { type: 'button', class: 'cookie-x', 'aria-label': scelta() ? 'Chiudi' : 'Chiudi e rifiuta', onclick: () => (scelta() ? chiudi() : rispondi(tutte(false))) }, '×')),
    testo,
    scelte,
    crea('div', { class: 'cookie-azioni' },
      crea('button', { type: 'button', class: 'btn btn--sm cookie-btn', onclick: () => rispondi(tutte(false)) }, dettagli ? 'Rifiuta tutti' : 'Rifiuta'),
      crea('button', { type: 'button', class: 'btn btn--sm cookie-btn', onclick: () => rispondi(tutte(true)) }, dettagli ? 'Accetta tutti' : 'Accetta')),
    dettagli ? null : crea('button', { type: 'button', class: 'cookie-scegli', onclick: () => apri({ dettagli: true }) }, 'Scegliete voi'));

  // Subito dopo il collegamento "Vai al contenuto": chi usa la tastiera lo trova per primo
  (document.querySelector('.skip') || document.body.firstElementChild).after(banner);
  if (dettagli) titolo.focus({ preventScroll: true });
}

export function avviaCookie() {
  avviaMisurazione();
  document.querySelectorAll('[data-cookie-preferenze]').forEach((b) => b.addEventListener('click', () => {
    tornaA = b;
    apri({ dettagli: true });
  }));
  if (bannerServe() || (IN_BOZZA && !scelta())) apri();
}
