/* Weddiny · landing */
(() => {
  // URL del profilo Instagram: cambialo qui e vale per tutti i link della pagina
  const INSTAGRAM_URL = 'https://www.instagram.com/weddiny/';

  const root = document.documentElement;
  root.classList.add('js');
  if (new URLSearchParams(location.search).has('bozza')) root.classList.add('bozza');

  document.querySelectorAll('[data-instagram]').forEach((a) => { a.href = INSTAGRAM_URL; });
  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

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

  /* Form iscrizione */
  const form = document.querySelector('[data-signup]');
  if (form) {
    const status = form.querySelector('[data-status]');
    const privacy = form.querySelector('[name="privacy"]');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.classList.remove('is-error');

      const fields = [...form.querySelectorAll('input[required]:not([type="checkbox"])')];
      let firstInvalid = null;
      fields.forEach((input) => {
        const ok = input.checkValidity();
        input.setAttribute('aria-invalid', String(!ok));
        if (!ok && !firstInvalid) firstInvalid = input;
      });
      privacy.closest('.check').classList.toggle('is-invalid', !privacy.checked);

      if (firstInvalid || !privacy.checked) {
        status.classList.add('is-error');
        status.textContent = firstInvalid?.type === 'email' && firstInvalid.value
          ? 'Controlla l\'email: sembra mancare qualcosa'
          : !firstInvalid ? 'Serve il consenso alla privacy per iscriverti' : 'Inserisci nome ed email per entrare nel club';
        (firstInvalid || privacy).focus();
        return;
      }

      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      button.textContent = 'Invio in corso…';

      try {
        const endpoint = form.dataset.endpoint;
        if (endpoint) {
          const res = await fetch(endpoint, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
          if (!res.ok) throw new Error(res.status);
        } else {
          await new Promise((r) => setTimeout(r, 600));
          console.info('[Weddiny] Nessun FORM_ENDPOINT impostato: invio simulato', Object.fromEntries(new FormData(form)));
        }
        const nome = form.querySelector('[name="nome"]').value.trim();
        form.classList.add('is-done');
        status.textContent = `Benvenuti nel club, ${nome}. Vi abbiamo appena scritto: controllate la posta.`;
      } catch {
        status.classList.add('is-error');
        status.textContent = 'Qualcosa non è andato. Riprova tra un momento';
        button.disabled = false;
        button.textContent = 'Entra nel club';
      }
    });

    form.querySelectorAll('input').forEach((input) => input.addEventListener('input', () => {
      if (input.type === 'checkbox') input.closest('.check').classList.remove('is-invalid');
      else if (input.getAttribute('aria-invalid') === 'true' && input.checkValidity()) input.setAttribute('aria-invalid', 'false');
    }));
  }
})();
