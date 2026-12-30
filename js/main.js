/* Weddiny · landing */
import { OPZIONI, ANNI_AVANTI, EMAIL_VALIDA, suggerisciEmail, normalizzaTelefono } from './regole.js';
import { avviaCookie } from './cookie.js';
import { conversione, provenienza } from './misurazione.js';

(() => {
  // URL del profilo Instagram: DA CONFERMARE. Cambialo qui e vale per tutti i link della pagina
  const INSTAGRAM_URL = 'https://www.instagram.com/weddiny/';

  const root = document.documentElement;
  root.classList.add('js');
  if (new URLSearchParams(location.search).has('bozza')) root.classList.add('bozza');

  document.querySelectorAll('[data-instagram]').forEach((a) => { a.href = INSTAGRAM_URL; });
  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

  // Si legge subito: dopo, l'indirizzo della pagina può cambiare
  const arrivoDa = provenienza();
  avviaCookie();

  /* Lenis: scroll morbido + ancore */
  const navH = () => document.querySelector('[data-nav]').offsetHeight;
  if (window.Lenis) {
    window.lenis = new Lenis({
      autoRaf: true,
      autoToggle: true,
      anchors: { offset: -navH() },
      allowNestedScroll: true,
      stopInertiaOnNavigate: true,
    });
  }

  /* Hero: un solo ingresso al caricamento */
  const heroImg = document.querySelector('.hero-media img');
  // Niente requestAnimationFrame: nelle schede in pausa non parte e la hero resterebbe nascosta
  const reveal = () => setTimeout(() => root.classList.add('is-loaded'), 30);
  if (heroImg && !heroImg.complete) {
    heroImg.addEventListener('load', reveal, { once: true });
    heroImg.addEventListener('error', reveal, { once: true });
    setTimeout(reveal, 1200);
  } else reveal();

  /* Nav: linea sotto dopo lo scroll, menu mobile */
  const nav = document.querySelector('[data-nav]');
  const toggle = document.querySelector('[data-menu-toggle]');
  const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  const setMenu = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.querySelector('.sr-only').textContent = open ? 'Chiudi il menu' : 'Apri il menu';
  };
  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  nav.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  /* Comparsa delle sezioni, con un piccolo scarto tra elementi vicini */
  const items = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting);
      visible.forEach((e, i) => {
        e.target.style.setProperty('--delay', `${Math.min(i, 3) * 80}ms`);
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });
    items.forEach((el) => io.observe(el));
  } else items.forEach((el) => el.classList.add('is-in'));

  /* Form del club in due passi (fasce e stili arrivano da js/regole.js) */
  const box = document.querySelector('[data-signup]');
  if (box) {
    const endpoint = box.dataset.endpoint;
    const passo1 = box.querySelector('[data-passo="1"]');
    const passo2 = box.querySelector('[data-passo="2"]');
    const conferma = box.querySelector('[data-conferma]');
    const fine = box.querySelector('[data-fine]');
    const LOCALE = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    // "npm run dev" (porta 4321) serve solo i file, senza server: lì l'invio è sempre simulato.
    // Per provare il server vero usa "npm run dev:api" (porta 4322).
    const SOLO_FILE = LOCALE && location.port === '4321';
    const ERRORE_GENERICO = 'Qualcosa non è andato. Riprova tra un momento';
    let lasciapassare = '';
    let nome = '';

    // Scelte a pillola: la zona nel passo 1, le altre nel passo 2
    box.querySelectorAll('[data-opzioni]').forEach((wrap) => {
      OPZIONI[wrap.dataset.opzioni].forEach((o) => {
        const label = document.createElement('label');
        label.className = 'pill';
        const input = document.createElement('input');
        input.type = wrap.dataset.tipo;
        input.name = wrap.dataset.opzioni;
        input.value = o.value;
        const span = document.createElement('span');
        span.textContent = o.label;
        label.append(input, span);
        wrap.append(label);
      });
    });

    // Periodo e zona del matrimonio: passo 1
    const zona = passo1.querySelector('[data-zona]');
    const mese = passo1.querySelector('[data-mesi]');
    const anno = passo1.querySelector('[data-anni]');
    const nonDecisa = passo1.querySelector('[data-non-decisa]');
    const oggi = new Date();
    const nomeMese = new Intl.DateTimeFormat('it-IT', { month: 'long' });
    for (let m = 1; m <= 12; m++) {
      const testo = nomeMese.format(new Date(2000, m - 1, 1));
      mese.add(new Option(testo[0].toUpperCase() + testo.slice(1), String(m).padStart(2, '0')));
    }
    for (let a = oggi.getFullYear(); a <= oggi.getFullYear() + ANNI_AVANTI; a++) anno.add(new Option(a, a));
    nonDecisa.addEventListener('change', () => {
      [mese, anno].forEach((s) => {
        s.disabled = nonDecisa.checked;
        if (nonDecisa.checked) { s.value = ''; s.setAttribute('aria-invalid', 'false'); }
      });
    });

    const stato = (form) => form.querySelector('[data-status]');
    const segna = (el, sbagliato) => {
      if (el.type === 'checkbox') el.closest('.check').classList.toggle('is-invalid', sbagliato);
      else el.setAttribute('aria-invalid', String(sbagliato));
    };
    const errore = (form, messaggio, el) => {
      const s = stato(form);
      s.classList.add('is-error');
      s.textContent = messaggio;
      if (el) { segna(el, true); (el === zona ? zona.querySelector('input') : el).focus(); }
    };
    const occupato = (form, si, etichetta) => {
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = si;
      if (si) { btn.dataset.testo = btn.textContent; btn.textContent = etichetta; } else btn.textContent = btn.dataset.testo;
      form.setAttribute('aria-busy', String(si));
    };
    const mostra = (daNascondere, daMostrare, titolo) => {
      if (daNascondere) daNascondere.hidden = true;
      daMostrare.hidden = false;
      titolo.focus({ preventScroll: true });
      // Il form cambia altezza di colpo e Safari lascia la pagina dov'era, cioè sul footer: si riporta la scheda sotto il menu.
      // Se il messaggio nuovo si vede già bene, la pagina non si muove
      const { top } = titolo.getBoundingClientRect();
      if (top > navH() && box.getBoundingClientRect().top > 0 && top < window.innerHeight * 0.6) return;
      const y = box.getBoundingClientRect().top + window.scrollY - navH() - 16;
      if (window.lenis) window.lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo(0, y);
    };

    // Invio al server. In locale con "npm run dev" il server non c'è: l'invio viene simulato.
    const simula = async (dati) => {
      await new Promise((r) => setTimeout(r, 600));
      console.info('[Weddiny] Server non attivo (npm run dev): invio simulato. Per provare il server usa npm run dev:api', dati);
      return { ok: true, lasciapassare: 'simulato' };
    };
    const invia = async (dati) => {
      if (!endpoint || SOLO_FILE) return simula(dati);
      let res;
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(dati),
        });
      } catch {
        return { ok: false, errore: ERRORE_GENERICO };
      }
      if (LOCALE && [404, 405, 501].includes(res.status)) return simula(dati);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) return { ok: false, errore: json.errore || ERRORE_GENERICO, campo: json.campo };
      return json;
    };

    /* Email scritta male: si propone quella giusta, con un pulsante per correggerla */
    const email = passo1.elements.email;
    const avvisoEmail = passo1.querySelector('[data-email-avviso]');
    const correggiEmail = passo1.querySelector('[data-email-correggi]');
    let emailGiaChiesta = ''; // l'indirizzo su cui si è già chiesto: se premono di nuovo il pulsante, è giusto così
    const proponiEmail = () => {
      const proposta = suggerisciEmail(email.value);
      avvisoEmail.hidden = !proposta;
      correggiEmail.textContent = proposta;
      return proposta;
    };
    // L'avviso sposta in giù il pulsante: se lo stanno premendo si aspetta che lo lascino, altrimenti il clic va a vuoto
    let premuto = false;
    addEventListener('pointerdown', () => { premuto = true; }, true);
    ['pointerup', 'pointercancel'].forEach((ev) => addEventListener(ev, () => { premuto = false; }, true));
    email.addEventListener('change', () => {
      const dopo = () => setTimeout(proponiEmail);
      if (premuto) addEventListener('pointerup', dopo, { once: true });
      else dopo();
    });
    email.addEventListener('input', () => { avvisoEmail.hidden = true; });
    correggiEmail.addEventListener('click', () => {
      email.value = correggiEmail.textContent;
      avvisoEmail.hidden = true;
      segna(email, false);
      stato(passo1).textContent = '';
      email.focus();
    });

    /* Passo 1 */
    const dataPassata = () => !nonDecisa.checked && Boolean(mese.value) && Number(anno.value) === oggi.getFullYear() && Number(mese.value) < oggi.getMonth() + 1;

    passo1.addEventListener('submit', async (e) => {
      e.preventDefault();
      const s = stato(passo1);
      s.classList.remove('is-error');
      s.textContent = '';

      const campo = (n) => passo1.elements[n];
      const valore = (n) => campo(n).value.trim();
      const controlli = [
        [campo('nome'), !valore('nome'), 'Inserisci il nome per entrare nel club'],
        [email, !valore('email'), 'Inserisci l\'email per entrare nel club'],
        [email, valore('email') && !EMAIL_VALIDA.test(valore('email')), 'Controlla l\'email: c\'è qualcosa che non torna'],
        [mese, !nonDecisa.checked && !mese.value, 'Scegliete mese e anno, oppure "Non abbiamo ancora deciso"'],
        [anno, !nonDecisa.checked && !anno.value, 'Scegliete mese e anno, oppure "Non abbiamo ancora deciso"'],
        [mese, dataPassata(), 'Questa data è già passata: controllate mese e anno'],
        [zona, !campo('zona').value, 'Scegliete la zona delle nozze'],
      ];
      // Segna tutti i campi da sistemare, ma porta il cursore sul primo
      const sbagliati = new Set(controlli.filter(([, ko]) => ko).map(([el]) => el));
      [...new Set(controlli.map(([el]) => el))].forEach((el) => segna(el, sbagliati.has(el)));
      const primo = controlli.find(([, ko]) => ko);
      if (primo) return errore(passo1, primo[2], primo[0]);
      if (proponiEmail() && emailGiaChiesta !== email.value) {
        emailGiaChiesta = email.value;
        return errore(passo1, 'Controllate l\'email. Se è giusta così, premete di nuovo il pulsante', email);
      }

      occupato(passo1, true, 'Invio in corso…');
      const r = await invia({
        passo: 1,
        nome: valore('nome'),
        email: valore('email'),
        dataMatrimonio: nonDecisa.checked ? null : `${anno.value}-${mese.value}`,
        dataNonDecisa: nonDecisa.checked,
        zona: campo('zona').value,
        provenienza: arrivoDa,
        newsletter: campo('newsletter').checked,
        sito: campo('sito').value,
      });
      if (!r.ok) {
        occupato(passo1, false);
        return errore(passo1, r.errore, { nome: campo('nome'), email, data: mese, zona }[r.campo]);
      }

      conversione('Lead');
      lasciapassare = r.lasciapassare;
      nome = valore('nome');
      const titolo = conferma.querySelector('[data-conferma-titolo]');
      titolo.textContent = `Benvenuti nel club, ${nome}.`;
      passo2.hidden = false;
      mostra(passo1, conferma, titolo);
    });

    /* Passo 2 */
    const ringrazia = (esito) => {
      const testi = {
        book: ['Grazie, il book è vostro.', 'Scaricatelo qui sotto e tenetelo a portata di mano.'],
        inviato: ['Grazie, abbiamo i vostri dettagli.', 'Ci aiutano a capire cosa vi serve. A presto nel club.'],
        saltato: ['Tutto pronto, a presto.', 'Se più avanti volete raccontarci altro, scriveteci.'],
      };
      const titolo = fine.querySelector('[data-fine-titolo]');
      [titolo.textContent, fine.querySelector('[data-fine-testo]').textContent] = testi[esito];
      // Il book si sblocca solo con il consenso a essere ricontattati
      fine.querySelector('[data-book]').hidden = esito !== 'book';
      conferma.querySelector('[data-conferma-testo]').hidden = true;
      mostra(passo2, fine, titolo);
    };

    // Il telefono si chiede solo a chi accetta di essere ricontattato
    const casellaRicontatto = passo2.elements.concierge;
    const telefono = passo2.elements.telefono;
    casellaRicontatto.addEventListener('change', () => {
      passo2.querySelector('[data-telefono]').hidden = !casellaRicontatto.checked;
      telefono.disabled = !casellaRicontatto.checked;
    });
    telefono.disabled = true;

    passo2.querySelector('[data-salta]').addEventListener('click', () => ringrazia('saltato'));

    passo2.addEventListener('submit', async (e) => {
      e.preventDefault();
      const s = stato(passo2);
      s.classList.remove('is-error');
      s.textContent = '';

      const f = new FormData(passo2);
      segna(telefono, false);

      // Nessun campo è obbligatorio, ma un invio del tutto vuoto non serve a niente
      const vuoto = [...f.values()].every((v) => !v.trim());
      if (vuoto) return errore(passo2, 'Compilate almeno una risposta, oppure saltate questo passo');

      if (!telefono.disabled && telefono.value.trim() && !normalizzaTelefono(telefono.value)) {
        return errore(passo2, 'Controllate il numero di telefono: sembra mancare qualcosa', telefono);
      }

      occupato(passo2, true, 'Invio in corso…');
      const r = await invia({
        passo: 2,
        lasciapassare,
        invitati: f.get('invitati'),
        budget: f.get('budget'),
        location: f.get('location'),
        servizi: f.getAll('servizi'),
        stili: f.getAll('stili'),
        telefono: f.get('telefono') || '',
        concierge: f.has('concierge'),
        fornitori: f.has('fornitori'),
      });
      if (!r.ok) {
        occupato(passo2, false);
        return errore(passo2, r.errore, { telefono }[r.campo]);
      }
      ringrazia(f.has('concierge') ? 'book' : 'inviato');
    });

    // Mentre si corregge, toglie il rosso dal campo
    box.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', () => {
      if (el.type === 'checkbox' && el.closest('.check')) el.closest('.check').classList.remove('is-invalid');
      else if (el.name === 'zona') segna(zona, false);
      else if (el.getAttribute('aria-invalid') === 'true') el.setAttribute('aria-invalid', 'false');
    }));
  }
})();
