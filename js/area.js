/*
  Weddiny · area privata

  Legge e scrive su Supabase con la chiave pubblica: cosa si può fare lo decidono le regole del database
  (supabase/migrations), non questo file.

  I testi scritti dalle coppie arrivano da un form pubblico: qui si inseriscono sempre come testo (funzione "el"),
  mai come HTML. Non usare innerHTML in questo file.
*/
import { OPZIONI, tipoDellaRiga, mesiDaOggi } from './regole.js';

const $ = (sel, dentro = document) => dentro.querySelector(sel);
const $$ = (sel, dentro = document) => [...dentro.querySelectorAll(sel)];

/** Crea un elemento: el('p', { class: 'x', onclick: fn }, 'testo', altroElemento) */
function el(tag, attributi = {}, ...figli) {
  const nodo = document.createElement(tag);
  for (const [nome, valore] of Object.entries(attributi)) {
    if (valore === undefined || valore === null || valore === false) continue;
    if (nome.startsWith('on')) nodo.addEventListener(nome.slice(2), valore);
    else nodo.setAttribute(nome, valore === true ? '' : valore);
  }
  nodo.append(...figli.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return nodo;
}

const STATI = { nuova: 'Nuova', contattata: 'Contattata', in_corso: 'In corso', chiusa: 'Chiusa' };
const TIPI = { calda: 'Calda', tiepida: 'Tiepida' };
const NOMI_CONSENSI = { email: 'Consigli via email', ricontatto: 'Ricontatto', fornitori: 'Contatti ai fornitori' };
const FATTI = { privacy: 'Informativa privacy', conferma: 'Indirizzo email confermato' }; // stanno nella storia ma non sono consensi che si revocano
const RIGHE_PER_VOLTA = 100;
const PAGINA_DATABASE = 1000; // il massimo che Supabase restituisce in una richiesta

const etichetta = (gruppo, value) => OPZIONI[gruppo].find((o) => o.value === value)?.label ?? value ?? '';
const giorno = (iso) => new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
const giornoOra = (iso) => new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
const meseAnno = (data) => new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${data}T00:00:00Z`));
const numero = (n) => new Intl.NumberFormat('it-IT').format(n);
const quandoSiSposa = (c) => (c.data_matrimonio ? meseAnno(c.data_matrimonio) : c.data_non_decisa ? 'Non ancora decisa' : '');
const telefonoLeggibile = (t) => (t || '').replace(/^(\+39)(\d{3})(\d+)$/, '$1 $2 $3');

// Chi si è iscritto dal 29/12/2026 ha solo il nome: il cognome non si chiede più
const nomeIntero = (c) => [c.nome, c.cognome].filter(Boolean).join(' ');
const scelte = (gruppo, valori) => valori.map((v) => etichetta(gruppo, v)).join(', ');
const arrivaDa = (c) => ['canale', 'mezzo', 'campagna', 'contenuto'].map((k) => c.provenienza?.[k]).filter(Boolean).join(', ');

let db;            // collegamento a Supabase
let io;            // la persona entrata (riga di "membri")
let membri = [];
let coppie = [];
let caricateAlle = 0;
let mostrate = RIGHE_PER_VOLTA;
let rapido = 'tutte';
let brevoAttivo = false;
let aperta = null; // id della coppia nella scheda

/* ---------- Pezzi comuni ---------- */

function mostraVista(nome) {
  $$('[data-vista]').forEach((v) => { v.hidden = v.dataset.vista !== nome; });
  document.documentElement.scrollTop = 0;
}

const avviso = $('[data-messaggio]'); // si tiene da parte: ridisegnare la scheda lo toglie dalla pagina
let timerMessaggio;
function messaggio(testo, errore = false) {
  // Dentro una finestra modale il resto della pagina non viene letto: il messaggio va spostato lì
  (aperta ? $('[data-coppia]') : document.body).append(avviso);
  avviso.textContent = testo;
  avviso.classList.toggle('is-error', errore);
  avviso.hidden = false;
  clearTimeout(timerMessaggio);
  timerMessaggio = setTimeout(() => { avviso.hidden = true; }, errore ? 8000 : 4000);
}

function statoForm(form, testo, errore = false) {
  const s = $('[data-stato]', form);
  s.textContent = testo;
  s.classList.toggle('is-error', errore);
}

/** Risposta di Supabase: restituisce i dati oppure lancia l'errore */
function dati({ data, error }) {
  if (error) throw error;
  return data;
}

/** Blocca il pulsante mentre l'azione è in corso e mostra l'errore se non riesce */
async function esegui(pulsante, azione) {
  if (pulsante) pulsante.disabled = true;
  try {
    return await azione();
  } catch (err) {
    console.error('[Weddiny]', err);
    messaggio(err.perUtente || 'Non è andata. Controlla la connessione e riprova.', true);
    return undefined;
  } finally {
    if (pulsante) pulsante.disabled = false;
  }
}

/* ---------- Entrare ---------- */

$('[data-form="entra"]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const pulsante = $('[type="submit"]', form);
  const email = form.email.value.trim();
  const password = form.password.value;
  if (!email || !password) {
    statoForm(form, 'Scrivi email e password', true);
    (email ? form.password : form.email).focus();
    return;
  }
  pulsante.disabled = true;
  statoForm(form, 'Un momento…');
  const { error } = await db.auth.signInWithPassword({ email, password });
  pulsante.disabled = false;
  if (error) {
    const sbagliata = error.code === 'invalid_credentials';
    statoForm(form, sbagliata ? 'Email o password non corretta' : 'Non riesco a collegarmi. Riprova tra un momento', true);
    if (sbagliata) form.password.select();
    return;
  }
  statoForm(form, '');
  form.reset();
  await entra();
});

/*
  Link di invito: /area/#tipo=invite&codice=…
  Il codice sta dopo il "#" così non viene mai mandato al server né finisce nei log.
  Si consuma solo quando la persona salva la password, non all'apertura della pagina.
*/
let invito = null;
function leggiInvito() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.get('codice') || !['invite', 'recovery'].includes(p.get('tipo'))) return null;
  history.replaceState(null, '', location.pathname);
  return { type: p.get('tipo'), token_hash: p.get('codice'), usato: false };
}

$('[data-form="password"]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const pulsante = $('[type="submit"]', form);
  const nuova = form.nuova.value;
  if (nuova.length < 10) {
    statoForm(form, 'La password deve avere almeno 10 caratteri', true);
    form.nuova.focus();
    return;
  }
  if (nuova !== form.ripeti.value) {
    statoForm(form, 'Le due password non sono uguali', true);
    form.ripeti.focus();
    return;
  }
  pulsante.disabled = true;
  statoForm(form, 'Un momento…');
  try {
    if (!invito.usato) {
      const { error } = await db.auth.verifyOtp({ type: invito.type, token_hash: invito.token_hash });
      if (error) {
        const scaduto = error.code === 'otp_expired' || error.status === 403;
        statoForm(form, scaduto ? 'Questo link è scaduto o è già stato usato. Chiedine uno nuovo al team' : 'Non riesco a collegarmi. Riprova tra un momento', true);
        return;
      }
      invito.usato = true;
    }
    // Chi ha già la verifica in due passi deve dare il codice anche per cambiare la password
    const { data: livello } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (livello?.nextLevel === 'aal2' && livello.currentLevel !== 'aal2') {
      statoForm(form, '');
      if (!await chiediVerifica()) return;
      mostraVista('password');
    }
    const { error } = await db.auth.updateUser({ password: nuova });
    if (error && error.code !== 'same_password') {
      statoForm(form, error.code === 'weak_password' ? 'Scegli una password più difficile da indovinare' : 'Password non salvata. Riprova tra un momento', true);
      return;
    }
    form.reset();
    statoForm(form, '');
    await entra();
  } catch (err) {
    console.error('[Weddiny]', err);
    statoForm(form, 'Non riesco a collegarmi. Riprova tra un momento', true);
  } finally {
    pulsante.disabled = false;
  }
});

$$('[data-esci]').forEach((b) => b.addEventListener('click', async () => {
  await db.auth.signOut({ scope: 'local' });
  if (!io) esci(); // dalla schermata del codice non si è ancora dentro
}));

/*
  VERIFICA IN DUE PASSI
  Con la sola password il database non mostra niente (privato.e_membro in supabase/migrations). La prima volta
  si collega un'app che crea codici, poi a ogni accesso si scrive il codice.
*/
let verificaInCorso = null;
const sbloccaVerifica = (esito) => { verificaInCorso?.fine(esito); verificaInCorso = null; };

/** Mostra la schermata del codice. Restituisce vero quando il codice è giusto, falso se la persona esce */
async function chiediVerifica() {
  sbloccaVerifica(false);
  const form = $('[data-form="verifica"]');
  form.reset();
  statoForm(form, '');

  const fattori = dati(await db.auth.mfa.listFactors());
  let fattore = fattori.totp[0]?.id;
  const nuovo = !fattore;
  if (nuovo) {
    // Un collegamento iniziato e mai finito non serve più: la sua chiave non si può rileggere
    for (const f of fattori.all.filter((x) => x.status === 'unverified')) dati(await db.auth.mfa.unenroll({ factorId: f.id }));
    const { id, totp } = dati(await db.auth.mfa.enroll({ factorType: 'totp', issuer: 'Weddiny', friendlyName: 'App dei codici' }));
    fattore = id;
    $('[data-qr]').src = totp.qr_code;
    $('[data-chiave]').textContent = totp.secret;
  }
  $('[data-verifica-titolo]').textContent = nuovo ? 'Collega la verifica in due passi' : 'Scrivi il codice';
  $('[data-collega]').hidden = !nuovo;
  $('[data-perso]').hidden = nuovo;
  mostraVista('verifica');
  if (nuovo) $('[data-verifica-titolo]').focus(); else form.codice.focus();
  return new Promise((fine) => { verificaInCorso = { fattore, fine }; });
}

$('[data-form="verifica"]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const pulsante = $('[type="submit"]', form);
  const code = form.codice.value.replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) {
    statoForm(form, 'Scrivi le 6 cifre che vedi nell\'app', true);
    form.codice.focus();
    return;
  }
  pulsante.disabled = true;
  statoForm(form, 'Un momento…');
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId: verificaInCorso.fattore, code });
  pulsante.disabled = false;
  if (error) {
    const sbagliato = error.code === 'mfa_verification_failed' || error.status === 422;
    statoForm(form, sbagliato ? 'Codice sbagliato o scaduto. Aspetta il prossimo e riprova' : 'Non riesco a collegarmi. Riprova tra un momento', true);
    form.codice.select();
    return;
  }
  statoForm(form, '');
  form.reset();
  $('[data-qr]').removeAttribute('src');
  $('[data-chiave]').textContent = '';
  sbloccaVerifica(true);
});

function esci(testo = '') {
  io = null;
  sbloccaVerifica(false);
  $('[data-qr]').removeAttribute('src');
  $('[data-chiave]').textContent = '';
  membri = [];
  coppie = [];
  const scheda = $('[data-coppia]');
  if (scheda.open) scheda.close();
  scheda.replaceChildren();
  $('[data-lista]').replaceChildren();
  $('[data-persone]').replaceChildren();
  $('[data-link]').value = '';
  $('[data-link-box]').hidden = true;
  mostraVista('entra');
  statoForm($('[data-form="entra"]'), testo, Boolean(testo));
}

/** Dopo l'accesso: controlla di essere nel team e carica le coppie */
async function entra() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return esci();
  try {
    const livello = dati(await db.auth.mfa.getAuthenticatorAssuranceLevel());
    if (livello.currentLevel !== 'aal2' && !await chiediVerifica()) return undefined;
    membri = dati(await db.from('membri').select('*').order('creato_il'));
  } catch (err) {
    console.error('[Weddiny]', err);
    return esci('Non riesco a collegarmi. Riprova tra un momento');
  }
  io = membri.find((m) => m.utente === session.user.id);
  if (!io) {
    await db.auth.signOut({ scope: 'local' });
    return esci('Questo account non ha accesso all\'area privata');
  }
  $('[data-io]').textContent = io.nome;
  mostraVista('area');
  apriSezione('coppie');
  return caricaCoppie();
}

/* ---------- Sezioni ---------- */

function apriSezione(nome) {
  $$('[data-pannello]').forEach((p) => { p.hidden = p.dataset.pannello !== nome; });
  $$('[data-sezione]').forEach((b) => {
    if (b.dataset.sezione === nome) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (nome === 'accessi') caricaPersone();
}
$$('[data-sezione]').forEach((b) => b.addEventListener('click', () => apriSezione(b.dataset.sezione)));

/* ---------- Elenco delle coppie ---------- */

/** Aggiunge i valori che dipendono da oggi: si calcolano qui, non stanno nel database */
function prepara(c) {
  c.mesi = c.data_matrimonio ? mesiDaOggi(c.data_matrimonio.slice(0, 7)) : null;
  c.tipo = tipoDellaRiga(c);
  c.testoCerca = [c.nome, c.cognome, c.email, c.telefono, c.citta, arrivaDa(c)].filter(Boolean).join(' ').toLowerCase();
  return c;
}

async function caricaCoppie() {
  const lista = $('[data-lista]');
  if (!coppie.length) lista.replaceChildren(el('p', { class: 'niente' }, 'Carico le coppie…'));
  try {
    const trovate = new Map();
    for (let da = 0; ; da += PAGINA_DATABASE) {
      const pagina = dati(await db.from('coppie').select('*').order('creata_il', { ascending: false }).order('id').range(da, da + PAGINA_DATABASE - 1));
      pagina.forEach((c) => trovate.set(c.id, prepara(c)));
      if (pagina.length < PAGINA_DATABASE) break;
    }
    coppie = [...trovate.values()];
    caricateAlle = Date.now();
    disegna();
    allineaBrevo();
  } catch (err) {
    console.error('[Weddiny]', err);
    if (coppie.length) return messaggio('Elenco non aggiornato. Controlla la connessione.', true);
    lista.replaceChildren(el('div', { class: 'niente' },
      el('strong', {}, 'Non riesco a caricare le coppie'),
      el('button', { type: 'button', class: 'testo-btn', onclick: caricaCoppie }, 'Riprova')));
  }
  return undefined;
}

/*
  Brevo ha una copia delle coppie. Resta indietro quando non risponde, oppure quando una coppia
  diventa calda perché la data si avvicina: a ogni caricamento si rimanda chi non è aggiornato.
*/
let allineando = false;
async function allineaBrevo() {
  if (!brevoAttivo || allineando) return;
  allineando = true;
  $('[data-brevo-riprova]').disabled = true;
  const indietro = () => coppie.filter((c) => c.brevo_tipo !== c.tipo);
  try {
    for (let daFare = indietro(); daFare.length; daFare = indietro()) {
      const { fatte } = await chiamaServer('/api/coppie', 'PUT', { coppie: daFare.slice(0, 25).map((c) => c.id) });
      coppie.forEach((c) => { if (fatte.includes(c.id)) c.brevo_tipo = c.tipo; });
      if (fatte.length < Math.min(25, daFare.length)) break;
    }
  } catch (err) {
    console.error('[Weddiny]', err);
  }
  const mancano = indietro().length;
  $('[data-brevo-testo]').textContent = mancano === 1 ? '1 coppia non è aggiornata su Brevo.' : `${numero(mancano)} coppie non sono aggiornate su Brevo.`;
  $('[data-brevo]').hidden = mancano === 0;
  $('[data-brevo-riprova]').disabled = false;
  allineando = false;
}
$('[data-brevo-riprova]').addEventListener('click', allineaBrevo);

const SETTE_GIORNI = 7 * 24 * 60 * 60 * 1000;
const RAPIDI = {
  tutte: { nome: 'Tutte le coppie', vale: () => true },
  calde: { nome: 'Calde', vale: (c) => c.tipo === 'calda' },
  tiepide: { nome: 'Tiepide', vale: (c) => c.tipo === 'tiepida' },
  recenti: { nome: 'Iscritte negli ultimi 7 giorni', vale: (c) => Date.now() - new Date(c.creata_il) < SETTE_GIORNI },
};

const QUANDO = {
  oltre: (m) => m !== null && m > 18,
  senza: (m) => m === null,
  passato: (m) => m !== null && m < 0,
};
const valeQuando = (scelta, mesi) => (QUANDO[scelta] ? QUANDO[scelta](mesi) : mesi !== null && mesi >= 0 && mesi <= Number(scelta));

function filtrate() {
  const f = $('[data-filtri]');
  const parole = f.cerca.value.toLowerCase().split(/\s+/).filter(Boolean);
  // "333 123" deve trovare anche +39333123…: i numeri si cercano senza spazi
  const cifre = /^[\d\s+]+$/.test(f.cerca.value.trim()) ? f.cerca.value.replace(/\s/g, '') : '';
  const trovate = coppie.filter((c) => RAPIDI[rapido].vale(c)
    && (cifre ? (c.telefono || '').includes(cifre) : parole.every((p) => c.testoCerca.includes(p)))
    && (!f.quando.value || valeQuando(f.quando.value, c.mesi))
    && (!f.budget.value || c.budget === f.budget.value)
    && (!f.stato.value || c.stato === f.stato.value)
    && (!f.consenso.value || c[f.consenso.value]));
  if (f.ordine.value === 'vicine') {
    // Prima le date future dalla più vicina, poi chi non ha data, in fondo i matrimoni passati
    const peso = (m) => (m === null ? 1000 : m < 0 ? 2000 - m : m);
    trovate.sort((a, b) => peso(a.mesi) - peso(b.mesi));
  }
  return trovate;
}

const vuoto = (testo) => testo || el('span', { class: 'vuoto' }, 'Non indicato');
const tagTipo = (tipo) => el('span', { class: `tipo tipo--${tipo}` }, TIPI[tipo]);

function riga(c) {
  const apri = () => apriCoppia(c.id);
  return el('tr', { onclick: () => { if (!String(getSelection())) apri(); } },
    el('td', { class: 'chi' },
      el('button', { type: 'button', class: 'nome-btn', 'data-apri': c.id, onclick: (e) => { e.stopPropagation(); apri(); } }, nomeIntero(c)),
      el('span', { class: 'sotto' }, c.email)),
    el('td', { class: 'a-destra' }, tagTipo(c.tipo)),
    el('td', {}, vuoto(quandoSiSposa(c)), c.citta ? el('span', { class: 'sotto' }, c.citta) : null),
    el('td', { class: 'largo' }, vuoto(etichetta('budget', c.budget))),
    el('td', { class: 'largo' }, vuoto(etichetta('location', c.location))),
    el('td', { class: 'a-destra' }, STATI[c.stato]),
    el('td', { class: 'largo' }, giorno(c.creata_il)));
}

function disegna() {
  $('[data-numeri]').replaceChildren(...Object.entries(RAPIDI).map(([chiave, r]) => el('button', {
    type: 'button', class: 'numero', 'data-rapido': chiave, 'aria-pressed': String(rapido === chiave),
    onclick: () => { rapido = chiave; ricomincia(); $(`[data-rapido="${chiave}"]`).focus(); },
  }, el('strong', {}, numero(coppie.filter(r.vale).length)), r.nome)));

  const elenco = filtrate();
  const lista = $('[data-lista]');
  $('[data-esporta]').disabled = elenco.length === 0;
  $('[data-conteggio]').textContent = elenco.length === 1 ? '1 coppia' : `${numero(elenco.length)} coppie`;

  if (!coppie.length) {
    lista.replaceChildren(el('div', { class: 'niente' }, el('strong', {}, 'Ancora nessuna coppia'), 'Appena qualcuno si iscrive dal sito lo trovi qui.'));
    return;
  }
  if (!elenco.length) {
    lista.replaceChildren(el('div', { class: 'niente' },
      el('strong', {}, 'Nessuna coppia con questi filtri'),
      el('button', { type: 'button', class: 'testo-btn', onclick: () => { $('[data-filtri]').reset(); rapido = 'tutte'; ricomincia(); } }, 'Togli i filtri')));
    return;
  }

  const intestazioni = [['Coppia'], ['Tipo'], ['Matrimonio'], ['Budget', 'largo'], ['Location', 'largo'], ['Stato'], ['Iscritta il', 'largo']];
  const tabella = el('table', { class: 'tabella' },
    el('thead', {}, el('tr', {}, intestazioni.map(([t, classe]) => el('th', { scope: 'col', class: classe }, t)))),
    el('tbody', {}, elenco.slice(0, mostrate).map(riga)));
  const altre = elenco.length > mostrate
    ? el('p', { class: 'altre' }, el('button', { type: 'button', class: 'btn btn--sm btn--secondario', onclick: () => { mostrate += RIGHE_PER_VOLTA; disegna(); } }, 'Mostra altre coppie'))
    : null;
  lista.replaceChildren(tabella, ...(altre ? [altre] : []));
}

function ricomincia() {
  mostrate = RIGHE_PER_VOLTA;
  disegna();
}

const filtri = $('[data-filtri]');
Object.entries(STATI).forEach(([value, nome]) => filtri.stato.append(el('option', { value }, nome)));
OPZIONI.budget.forEach((o) => filtri.budget.append(el('option', { value: o.value }, o.label)));
filtri.addEventListener('input', ricomincia);
filtri.addEventListener('submit', (e) => e.preventDefault());

// Tornando sulla pagina dopo un po' l'elenco si aggiorna da solo
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && io && !aperta && Date.now() - caricateAlle > 60_000) caricaCoppie();
});

/* ---------- Esporta ---------- */

const COLONNE = [
  ['Iscritta il', (c) => giorno(c.creata_il)],
  ['Nome', (c) => c.nome],
  ['Cognome', (c) => c.cognome],
  ['Email', (c) => c.email],
  ['Telefono', (c) => telefonoLeggibile(c.telefono), true],
  ['Tipo', (c) => TIPI[c.tipo]],
  ['Stato', (c) => STATI[c.stato]],
  ['Matrimonio', quandoSiSposa],
  ['Zona', (c) => c.citta],
  ['Invitati', (c) => etichetta('invitati', c.invitati)],
  ['Budget', (c) => etichetta('budget', c.budget)],
  ['Location', (c) => etichetta('location', c.location)],
  ['Servizi cercati', (c) => scelte('servizi', c.servizi)],
  ['Stili', (c) => scelte('stili', c.stili)],
  ['Canale', (c) => c.provenienza?.canale],
  ['Mezzo', (c) => c.provenienza?.mezzo],
  ['Campagna', (c) => c.provenienza?.campagna],
  ['Post o annuncio', (c) => c.provenienza?.contenuto],
  ['Email confermata', (c) => (c.email_confermata_il ? 'Sì' : 'No')],
  ['Ok al ricontatto', (c) => (c.consenso_ricontatto ? 'Sì' : 'No')],
  ['Ok alle email', (c) => (c.consenso_email ? 'Sì' : 'No')],
  ['Ok ai fornitori', (c) => (c.consenso_fornitori ? 'Sì' : 'No')],
];

function cella(valore, sicuro) {
  let t = String(valore ?? '');
  // Un testo che inizia con = + - @ verrebbe eseguito da Excel come formula: l'apostrofo lo blocca
  if (!sicuro && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

$('[data-esporta]').addEventListener('click', () => {
  const righe = [COLONNE.map(([nome]) => cella(nome)), ...filtrate().map((c) => COLONNE.map(([, valore, sicuro]) => cella(valore(c), sicuro)))];
  // Punto e virgola e BOM: così Excel in italiano apre il file con colonne e accenti giusti
  const file = new Blob([`\uFEFF${righe.map((r) => r.join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  el('a', { href: url, download: `weddiny-coppie-${new Date().toLocaleDateString('sv-SE')}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
});

/* ---------- Scheda di una coppia ---------- */

const scheda = $('[data-coppia]');
const nomeMembro = (id) => membri.find((m) => m.utente === id)?.nome;

async function apriCoppia(id) {
  aperta = id;
  scheda.replaceChildren(); // via la coppia di prima, compresa la sua bozza di nota
  disegnaScheda();
  scheda.showModal();
  scheda.scrollTop = 0;
  window.lenis?.stop();
  $('#coppia-nome').focus();
  await aggiornaStoria(id);
}

scheda.addEventListener('close', () => {
  const id = aperta;
  aperta = null;
  window.lenis?.start();
  document.body.append(avviso);
  $(`[data-apri="${id}"]`)?.focus({ preventScroll: true });
});
// Clic fuori dalla scheda: chiude
scheda.addEventListener('click', (e) => { if (e.target === scheda) scheda.close(); });

function disegnaScheda() {
  const c = coppie.find((x) => x.id === aperta);
  const ricontatto = c.consenso_ricontatto;
  const bozza = $('.scrivi textarea', scheda)?.value ?? ''; // una nota non ancora salvata non si perde
  const voce = (nome, valore) => [el('dt', {}, nome), el('dd', {}, vuoto(valore))];

  scheda.replaceChildren(
    el('div', { class: 'coppia-testa' },
      el('div', {}, el('h2', { id: 'coppia-nome', tabindex: '-1' }, nomeIntero(c)), tagTipo(c.tipo)),
      el('button', { type: 'button', class: 'testo-btn', onclick: () => scheda.close() }, 'Chiudi')),
    el('div', { class: 'coppia-corpo' },
      el('div', { class: `nota-ricontatto nota-ricontatto--${ricontatto ? 'si' : 'no'}` }, el('p', {},
        ricontatto ? 'Ha dato l\'ok a essere ricontattata.' : 'Non ha dato l\'ok a essere ricontattata: niente proposte per telefono, WhatsApp o email personale.'),
        el('button', { type: 'button', class: 'testo-btn', onclick: vaiAiConsensi }, 'Vedi i consensi')),
      el('div', { class: 'field' },
        el('label', { for: 'c-stato' }, 'Stato'),
        el('select', { id: 'c-stato', onchange: cambiaStato }, Object.entries(STATI).map(([value, nome]) => el('option', { value, selected: value === c.stato }, nome)))),
      el('section', {}, el('h3', {}, 'Contatti'), el('dl', { class: 'dati' },
        voce('Email', el('a', { href: `mailto:${encodeURIComponent(c.email)}` }, c.email)),
        voce('Conferma', c.email_confermata_il ? `Confermata il ${giorno(c.email_confermata_il)}` : c.conferma_inviata_il ? 'Non ancora confermata' : 'Mai chiesta'),
        voce('Telefono', c.telefono ? el('a', { href: `tel:${c.telefono}` }, telefonoLeggibile(c.telefono)) : ''),
        voce('Iscritta il', giornoOra(c.creata_il)),
        voce('Arriva da', arrivaDa(c)))),
      el('section', {}, el('h3', {}, 'Matrimonio'), el('dl', { class: 'dati' },
        voce('Data', quandoSiSposa(c)),
        voce('Zona', c.citta),
        voce('Invitati', etichetta('invitati', c.invitati)),
        voce('Budget', etichetta('budget', c.budget)),
        voce('Location', etichetta('location', c.location)),
        voce('Servizi', scelte('servizi', c.servizi)),
        voce('Stile', scelte('stili', c.stili)))),
      el('section', {}, el('h3', { id: 'coppia-consensi', tabindex: '-1' }, 'Consensi'),
        el('ul', { class: 'righe consensi' }, ['ricontatto', 'email', 'fornitori'].map((tipo) => el('li', {},
          el('p', {}, NOMI_CONSENSI[tipo], el('span', { class: 'sotto' }, c[`consenso_${tipo}`] ? 'Sì' : 'No')),
          c[`consenso_${tipo}`] ? conferma('Revoca', `Revoca il consenso: ${NOMI_CONSENSI[tipo]}`, 'Sì, revoca', (b) => revoca(tipo, b)) : null))),
        el('details', { class: 'storia' }, el('summary', {}, 'Storia dei consensi'), el('ul', { class: 'righe', 'data-storia': true }))),
      el('section', {}, el('h3', {}, 'Note'),
        el('form', { class: 'scrivi', onsubmit: scriviNota },
          el('textarea', { name: 'testo', 'aria-label': 'Nuova nota', maxlength: '4000', placeholder: 'Scrivi una nota per il team…', required: true }, bozza),
          el('button', { type: 'submit', class: 'btn btn--sm btn--primary' }, 'Salva nota')),
        el('ul', { class: 'righe', 'data-note': true })),
      el('section', {}, el('h3', {}, 'Elimina'),
        el('p', { class: 'field-help' }, `Cancella la coppia, le note e la storia dei consensi${brevoAttivo ? ', anche da Brevo' : ''}. Non si può annullare.`),
        conferma('Elimina la coppia', undefined, 'Sì, elimina per sempre', elimina))),
  );
}

function vaiAiConsensi() {
  const titolo = $('#coppia-consensi');
  titolo.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  titolo.focus({ preventScroll: true });
}

/** Pulsante in due tempi: il primo clic chiede conferma, il secondo esegue */
function conferma(testo, etichettaLunga, testoSi, azione) {
  const box = el('div', { class: 'conferma' });
  const chiudi = () => box.replaceChildren(el('button', { type: 'button', class: 'testo-btn testo-btn--rosso', 'aria-label': etichettaLunga, onclick: chiedi }, testo));
  const chiedi = () => {
    box.replaceChildren(
      el('button', { type: 'button', class: 'testo-btn', onclick: () => { chiudi(); box.firstChild.focus(); } }, 'Annulla'),
      el('button', { type: 'button', class: 'testo-btn testo-btn--rosso', onclick: (e) => azione(e.currentTarget) }, testoSi));
    box.firstChild.focus();
  };
  chiudi();
  return box;
}

/** Note e storia dei consensi, caricate all'apertura e dopo ogni modifica */
async function aggiornaStoria(id) {
  try {
    const [note, consensi] = await Promise.all([
      db.from('note').select('*').eq('coppia', id).order('creata_il', { ascending: false }).then(dati),
      db.from('consensi').select('*').eq('coppia', id).order('id', { ascending: false }).then(dati),
    ]);
    if (aperta !== id) return;
    $('[data-note]', scheda).replaceChildren(...note.map((n) => el('li', {},
      el('p', {}, n.testo, el('span', { class: 'sotto' }, `${nomeMembro(n.autore) || 'Persona non più nel team'}, ${giornoOra(n.creata_il)}`)),
      n.autore === io.utente ? conferma('Elimina', 'Elimina la nota', 'Sì, elimina', (b) => eliminaNota(n.id, b)) : null)));
    $('[data-storia]', scheda).replaceChildren(...consensi.map((r) => el('li', {},
      el('strong', {}, FATTI[r.tipo] ?? `${NOMI_CONSENSI[r.tipo]}: ${r.dato ? 'dato' : 'revocato'}`),
      el('span', { class: 'sotto' }, `${giornoOra(r.registrato_il)}${r.registrato_da ? `, registrato da ${nomeMembro(r.registrato_da) || 'una persona non più nel team'}` : r.tipo === 'conferma' ? '' : ', dal form del sito'}`),
      el('p', {}, r.testo))));
  } catch (err) {
    console.error('[Weddiny]', err);
    if (aperta === id) messaggio('Note e consensi non caricati. Chiudi la scheda e riprova.', true);
  }
}

async function cambiaStato(e) {
  const c = coppie.find((x) => x.id === aperta);
  const stato = e.currentTarget.value;
  const select = e.currentTarget;
  const fatto = await esegui(null, async () => {
    const righe = dati(await db.from('coppie').update({ stato }).eq('id', c.id).select('id'));
    if (righe.length !== 1) throw new Error('coppia non trovata');
    return true;
  });
  if (!fatto) { select.value = c.stato; return; }
  c.stato = stato;
  disegna();
  messaggio('Stato salvato');
}

async function scriviNota(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const testo = form.testo.value.trim();
  const id = aperta;
  if (!testo) return;
  await esegui($('[type="submit"]', form), async () => {
    dati(await db.from('note').insert({ coppia: id, testo }));
    form.reset();
    await aggiornaStoria(id);
  });
}

const eliminaNota = (nota, pulsante) => esegui(pulsante, async () => {
  dati(await db.from('note').delete().eq('id', nota));
  await aggiornaStoria(aperta);
});

const revoca = (tipo, pulsante) => esegui(pulsante, async () => {
  const id = aperta;
  const { brevo } = await chiamaServer('/api/coppie', 'POST', { coppia: id, revoca: tipo });
  const nuova = prepara(dati(await db.from('coppie').select('*').eq('id', id).single()));
  coppie = coppie.map((c) => (c.id === id ? nuova : c));
  disegna();
  if (aperta !== id) return;
  disegnaScheda();
  $('#coppia-nome').focus();
  messaggio(brevo ? 'Consenso revocato' : 'Consenso revocato, ma Brevo non risponde: riprovo alla prossima apertura.', !brevo);
  await aggiornaStoria(id);
});

const elimina = (pulsante) => esegui(pulsante, async () => {
  const id = aperta;
  await chiamaServer('/api/coppie', 'DELETE', { coppia: id });
  coppie = coppie.filter((c) => c.id !== id);
  scheda.close();
  disegna();
  messaggio('Coppia eliminata');
});

/* ---------- Accessi ---------- */

/** Chiama una funzione in api/ a nome della persona entrata */
async function chiamaServer(percorso, metodo, corpo) {
  const { data: { session } } = await db.auth.getSession();
  const res = await fetch(percorso, {
    method: metodo,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token ?? ''}` },
    body: JSON.stringify(corpo),
  });
  const risposta = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(risposta.errore || 'Qualcosa non è andato'), { perUtente: risposta.errore });
  return risposta;
}

async function caricaPersone() {
  await esegui(null, async () => {
    membri = dati(await db.from('membri').select('*').order('creato_il'));
    $('[data-persone]').replaceChildren(...membri.map((m) => el('li', {},
      el('div', {}, el('strong', {}, m.nome), m.utente === io.utente ? ' (tu)' : null, el('span', { class: 'sotto' }, m.email)),
      el('button', { type: 'button', class: 'testo-btn', 'aria-label': `Nuova password per ${m.nome}`, onclick: (e) => creaLink(e.currentTarget, m) }, 'Nuova password'),
      m.utente === io.utente ? null : conferma('Azzera verifica', `Azzera la verifica in due passi di ${m.nome}`, 'Sì, azzera', (b) => azzeraVerifica(m, b)),
      m.utente === io.utente ? null : conferma('Togli accesso', `Togli l'accesso a ${m.nome}`, 'Sì, togli', (b) => togliAccesso(m, b)))));
  });
}

function mostraLink({ tipo, codice }, nome) {
  $('[data-link-titolo]').textContent = tipo === 'invite' ? `Invito per ${nome}` : `Nuova password per ${nome}`;
  $('[data-link]').value = `${location.origin}/area/#tipo=${tipo}&codice=${codice}`;
  $('[data-link-box]').hidden = false;
  $('[data-link-titolo]').focus();
}

async function creaLink(pulsante, membro) {
  pulsante.disabled = true;
  try {
    mostraLink(await chiamaServer('/api/accessi', 'POST', { email: membro.email }), membro.nome);
  } catch (err) {
    messaggio(err.perUtente || 'Link non creato. Riprova tra un momento.', true);
  } finally {
    pulsante.disabled = false;
  }
}

/** Per chi ha perso il telefono: al prossimo accesso collega di nuovo l'app */
const azzeraVerifica = (membro, pulsante) => esegui(pulsante, async () => {
  await chiamaServer('/api/accessi', 'PUT', { utente: membro.utente });
  await caricaPersone();
  messaggio(`${membro.nome} al prossimo accesso collega di nuovo l'app dei codici`);
});

async function togliAccesso(membro, pulsante) {
  pulsante.disabled = true;
  try {
    await chiamaServer('/api/accessi', 'DELETE', { utente: membro.utente });
    $('[data-link-box]').hidden = true;
    messaggio(`${membro.nome} non ha più accesso`);
    await caricaPersone();
  } catch (err) {
    pulsante.disabled = false;
    messaggio(err.perUtente || 'Accesso non tolto. Riprova tra un momento.', true);
  }
}

$('[data-form="invito"]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const pulsante = $('[type="submit"]', form);
  const nome = form.elements.nome.value.trim();
  const email = form.elements.email.value.trim();
  if (!nome || !email) {
    statoForm(form, 'Scrivi nome ed email', true);
    (nome ? form.elements.email : form.elements.nome).focus();
    return;
  }
  pulsante.disabled = true;
  statoForm(form, 'Un momento…');
  try {
    const link = await chiamaServer('/api/accessi', 'POST', { nome, email });
    form.reset();
    statoForm(form, '');
    await caricaPersone();
    mostraLink(link, nome);
  } catch (err) {
    statoForm(form, err.perUtente || 'Invito non creato. Riprova tra un momento', true);
  } finally {
    pulsante.disabled = false;
  }
});

$('[data-copia]').addEventListener('click', async () => {
  const campo = $('[data-link]');
  try {
    await navigator.clipboard.writeText(campo.value);
    messaggio('Link copiato');
  } catch {
    campo.select();
    messaggio('Copia il link selezionato con Cmd+C');
  }
});

/* ---------- Avvio ---------- */

if (window.Lenis) window.lenis = new window.Lenis({ autoRaf: true, allowNestedScroll: true, stopInertiaOnNavigate: true });

async function avvia() {
  invito = leggiInvito();
  let config;
  try {
    const res = await fetch('/api/area-config');
    if (!res.ok) throw new Error(`configurazione: ${res.status}`);
    config = await res.json();
  } catch (err) {
    console.error('[Weddiny]', err);
    mostraVista('entra');
    $('[data-form="entra"] [type="submit"]').disabled = true;
    statoForm($('[data-form="entra"]'), 'L\'area privata non è collegata al database', true);
    return;
  }
  brevoAttivo = config.brevo;
  db = window.supabase.createClient(config.url, config.chiave, { auth: { detectSessionInUrl: false, storageKey: 'weddiny-area' } });
  // Qui dentro non si chiama Supabase: bloccherebbe la libreria
  db.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_OUT' && io) esci(); });
  if (invito) mostraVista('password');
  else await entra();
}

// Link di invito aperto quando l'area è già in un'altra scheda del browser con lo stesso indirizzo
window.addEventListener('hashchange', () => {
  const nuovo = leggiInvito();
  if (nuovo && db) { sbloccaVerifica(false); invito = nuovo; if (scheda.open) scheda.close(); mostraVista('password'); }
});

avvia();
