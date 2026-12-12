# Weddiny · landing page

Sito statico: `index.html`, `css/style.css`, `js/main.js` e `assets/`. Si mette online così com'è, su Netlify, Vercel, GitHub Pages o qualsiasi hosting.

Logo e foto sono estratti dal deck "Weddiny - Proposta Visual Identity" di Kodama Studio. I loghi sono vettoriali (SVG) e prendono il colore dal CSS.

## Lavorare in locale

Serve solo `git` e `python3`, che su Mac ci sono già. `npm` è comodo ma facoltativo.

```bash
npm run dev          # avvia il sito su http://localhost:4321 (Ctrl+C per fermarlo)
npm run aggiorna     # torna su main e scarica gli ultimi aggiornamenti
```

Senza npm: `python3 -m http.server 4321` dalla cartella del progetto.

## Come si lavora

`main` è sempre la versione buona, quella che si può mettere online. Non si lavora direttamente su `main`.

1. Parti aggiornato: `npm run aggiorna`
2. Crea un branch per la modifica: `git switch -c testi/hero-definitivi`
3. Modifica, controlla in locale, poi salva: `git add -A` e `git commit -m "Testi definitivi della hero"`
4. Carica il branch: `git push -u origin testi/hero-definitivi`
5. Apri la pull request su GitHub (`gh pr create` oppure dal pulsante che compare sul repo), fai controllare e unisci in `main`
6. Torna su `main` aggiornato: `npm run aggiorna`

Nomi dei branch: `testi/…`, `design/…`, `fix/…`, `chore/…` (configurazione e manutenzione).
Messaggi di commit: brevi, in italiano, che dicono cosa cambia ("Aggiunge le testimonianze vere", non "update").

Dopo aver clonato, consigliato una volta sola:

```bash
git config pull.ff only     # git pull non crea mai merge automatici
git config fetch.prune true # toglie i branch già cancellati su GitHub
```

Se poi `git pull` si ferma, vuol dire che hai modifiche locali da salvare o da mettere da parte prima (`git stash`).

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
