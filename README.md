# Weddiny · landing page

Sito statico: `index.html`, `css/style.css`, `js/main.js` e `assets/`. Si mette online così com'è, su Netlify, Vercel, GitHub Pages o qualsiasi hosting.

Logo e foto sono estratti dal deck "Weddiny - Proposta Visual Identity" di Kodama Studio. I loghi sono vettoriali (SVG) e prendono il colore dal CSS.

## Da completare

| Cosa | Dove |
|---|---|
| URL del profilo Instagram | `js/main.js`, costante `INSTAGRAM_URL` |
| Servizio per le iscrizioni (Brevo, Mailchimp, Formspree…) | `index.html`, attributo `data-endpoint` del form. Se è vuoto, l'invio viene solo simulato |
| Font del brand (Neue Haas Grotesk, New Kansas) | `index.html`, link ai font, e `css/style.css`, variabili `--font-sans` e `--font-serif` |
| Pagine privacy e cookie | link `#privacy` e `#cookie` nel footer e nel form |
| Foto in alta risoluzione | `assets/img/`: le immagini vengono dal PDF e la hero è larga 1830 px |

## Segnaposto da sostituire

Apri la pagina con `?bozza` alla fine dell'indirizzo (es. `index.html?bozza`): i segnaposto vengono evidenziati in rosso.

- Le tre testimonianze di sposi (sezione "Parola di sposi")
- I tre numeri: follower, sposi nel club, guide pubblicate
- "Iscrizione gratuita, vi cancellate quando volete" sotto la CTA della hero
- La frequenza della newsletter ("Ogni settimana") nel passo 2
- L'email `ciao@weddiny.it` nel footer

## Font

Per ora ci sono due font gratuiti di Google Fonts: Inter Tight al posto di Neue Haas Grotesk e Fraunces al posto di New Kansas.
Per passare ai font del brand cambia solo le due variabili in `:root`. Per esempio, con un kit Adobe Fonts:

```css
--font-sans: "neue-haas-grotesk-text", sans-serif;
--font-serif: "new-kansas", serif;
```
