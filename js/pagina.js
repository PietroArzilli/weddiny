/* Weddiny · pagine semplici (privacy, cookie): scroll morbido, anno, cookie, segnaposto */
import { avviaCookie } from './cookie.js';

if (new URLSearchParams(location.search).has('bozza')) document.documentElement.classList.add('bozza');
document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
if (window.Lenis) window.lenis = new window.Lenis({ autoRaf: true, anchors: true, allowNestedScroll: true, stopInertiaOnNavigate: true });
avviaCookie();
