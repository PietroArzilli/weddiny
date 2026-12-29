/* Weddiny · pagina di conferma dell'indirizzo: legge il codice dal link ricevuto via email e lo manda a /api/conferma */
import './pagina.js';
import { conversione } from './misurazione.js';

const $ = (sel) => document.querySelector(sel);
const codice = new URLSearchParams(location.hash.slice(1)).get('c') || '';
// Via il codice dall'indirizzo: non resta nella cronologia e non finisce in un link copiato
history.replaceState(null, '', location.pathname + location.search);

function mostra(titolo, testo, ...pulsanti) {
  $('[data-titolo]').textContent = titolo;
  $('[data-testo]').textContent = testo;
  document.querySelectorAll('[data-book], [data-domande], [data-riprova], [data-iscriviti]').forEach((b) => { b.hidden = !pulsanti.some((p) => b.matches(p)); });
  $('[data-titolo]').focus({ preventScroll: true });
}

async function conferma() {
  let res;
  let r = {};
  try {
    res = await fetch('/api/conferma', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ codice }) });
    r = await res.json();
  } catch { /* gestito sotto */ }

  if (r.ok) {
    conversione('CompleteRegistration');
    $('[data-instagram-invito]').hidden = false;
    if (r.book) return mostra('Ecco il vostro book', 'L\'indirizzo è confermato. Scaricate il book e tenetelo a portata di mano.', '[data-book]');
    if (r.passo2) return mostra('Indirizzo confermato', 'È tutto a posto. A presto nel club.');
    // Hanno saltato le domande: si può tornare al secondo passo senza iscriversi di nuovo
    try { sessionStorage.setItem('weddiny-passo2', r.lasciapassare); } catch { return mostra('Indirizzo confermato', 'È tutto a posto. A presto nel club.'); }
    return mostra('Indirizzo confermato', 'Se vi va, rispondete a qualche domanda sul matrimonio: con l\'ok a ricontattarvi scaricate anche il book. Potete anche lasciar perdere.', '[data-domande]');
  }
  if (res?.status === 410) return mostra('Questo link non è più valido', 'I link di conferma durano 7 giorni. Iscrivetevi di nuovo con la stessa email e ve ne mandiamo un altro.', '[data-iscriviti]');
  return mostra('Non ci siamo riusciti', 'Controllate la connessione e riprovate tra un momento.', '[data-riprova]');
}

$('[data-riprova]').addEventListener('click', conferma);
conferma();
