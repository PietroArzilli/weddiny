# Weddiny · landing page

Sito statico (`index.html`, `css/style.css`, `js/` e `assets/`) più una piccola funzione su Vercel (`api/`) che salva le iscrizioni su Brevo. Si pubblica su Vercel.

Logo e foto sono estratti dal deck "Weddiny - Proposta Visual Identity" di Kodama Studio. I loghi sono vettoriali (SVG) e prendono il colore dal CSS.

## Lavorare in locale

Serve solo `git` e `python3`, che su Mac ci sono già. `npm` è comodo ma facoltativo.

```bash
npm run dev          # avvia il sito su http://localhost:4321 (Ctrl+C per fermarlo)
npm run dev:api      # sito + server delle iscrizioni su http://localhost:3000 (serve Vercel, vedi sotto)
npm run aggiorna     # torna su main e scarica gli ultimi aggiornamenti
```

Senza npm: `python3 -m http.server 4321` dalla cartella del progetto.

Con `npm run dev` il form funziona ma l'invio è **simulato**: i dati compaiono nella console del browser e non vanno da nessuna parte. Per provare anche il server usa `npm run dev:api`.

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

## Il form del club

Sta nella sezione `#club`. Tutti i pulsanti "Entra nel club" portano lì.

1. **Passo 1, obbligatorio**: nome, cognome, email, telefono, consenso privacy e, se vogliono, la mail mensile. Con l'invio il contatto viene salvato su Brevo nella lista "Iscritti" (e in "Newsletter" se hanno spuntato la mail mensile).
2. **Passo 2, facoltativo**: data, zona, invitati, budget, location, stile e consenso a essere richiamati dal concierge. Aggiorna lo stesso contatto. Se la coppia è calda finisce anche nella lista "Calde". Chi preme "Salta" resta tiepido.

Dove si cambia cosa:

| Cosa | Dove |
|---|---|
| Fasce (invitati, budget, location), stili, regola calda/tiepida, formato del telefono | `js/regole.js` |
| Come si consegna il book: `'email'`, `'download'` o `'entrambi'` | `js/main.js`, costante `CONSEGNA_PDF` |
| Il file del book (per `'download'` ed `'entrambi'`) | `assets/pdf/weddiny-book.pdf`: ora è un segnaposto |
| Nomi degli attributi su Brevo | `api/_crm.js`, oggetto `ATTRIBUTI` |
| Testi delle caselle e dei messaggi | `index.html` (form) e `js/main.js` (messaggi) |

Come è fatto il codice:

- `api/iscrizione.js` riceve i dati, li controlla, scarta lo spam con un campo nascosto e calcola calda/tiepida.
- `api/_crm.js` è l'unico file che parla con Brevo. Se un giorno si cambia CRM, si riscrive solo lui.
- La chiave di Brevo sta solo sul server, nelle variabili d'ambiente: il browser non la vede mai.
- Se `BREVO_API_KEY` manca, il server non manda niente a Brevo e scrive i dati nel terminale (invio simulato).

## Brevo: cosa preparare

I nomi dei menu di Brevo possono cambiare un po' da un aggiornamento all'altro: se non trovi una voce, cercala con la lente in alto.

1. **Liste** (Contatti → Liste → Crea una lista): `Iscritti`, `Calde`, `Newsletter`. Il numero accanto al nome di ogni lista è il suo id: serve per le variabili d'ambiente.
2. **Attributi** (Contatti → Impostazioni → Attributi dei contatti → Aggiungi). Nomi in maiuscolo, scritti identici:

   | Nome | Tipo | Cosa contiene |
   |---|---|---|
   | `TELEFONO` | Testo | Il numero in formato internazionale, es. +393331234567 |
   | `CONSENSO_NEWSLETTER` | Booleano (sì/no) | Ha chiesto la mail mensile |
   | `DATA_ISCRIZIONE` | Data | Giorno dell'ultima iscrizione |
   | `DATA_MATRIMONIO` | Data | Sempre il giorno 1 del mese scelto. Vuoto = non ancora decisa |
   | `CITTA` | Testo | Città o zona |
   | `INVITATI` | Testo | Es. "50-100" |
   | `BUDGET` | Testo | Es. "15-30.000 €" |
   | `LOCATION` | Testo | "Già scelta", "La stiamo cercando" o "Non ancora" |
   | `STILE` | Testo | Stili separati da virgola |
   | `CONSENSO_CONCIERGE` | Booleano (sì/no) | Accetta di essere richiamata |
   | `TIPO_COPPIA` | Testo | "calda" o "tiepida" |

   Nome e cognome usano gli attributi che Brevo ha già. Di solito si chiamano `FIRSTNAME` e `LASTNAME`, in alcuni account italiani `NOME` e `COGNOME`: guarda come si chiamano nel tuo e, se serve, cambiali in `api/_crm.js`.
3. **Chiave API** (nome dell'account in alto a destra → SMTP e API → Chiavi API → Genera una nuova chiave). Copiala subito: Brevo la mostra una volta sola. Non scriverla mai nei file del progetto, solo su Vercel e nel tuo `.env` locale.
4. **Automazione per il book** (serve con `CONSEGNA_PDF = 'email'` o `'entrambi'`):
   1. Carica il PDF su Brevo (Contenuti → File) oppure in `assets/pdf/` del sito, e copia il link.
   2. Crea il modello della mail con il link al book (Campagne → Modelli).
   3. Automazioni → Crea un'automazione → parti da zero.
   4. Punto di partenza: "Un contatto viene aggiunto a una lista" → lista `Iscritti`.
   5. Passo successivo: "Invia un'email" → scegli il modello del book.
   6. Attiva l'automazione e prova iscrivendoti con la tua email.

   Chi era già nella lista e si iscrive di nuovo non riceve il book una seconda volta: l'automazione parte solo quando un contatto entra nella lista.
5. **Mail mensile**: mandala solo alla lista `Newsletter`, mai a tutti gli `Iscritti`.

## Vercel: pubblicare e provare

**Collegare il repo** (una volta sola):

1. Vai su <https://vercel.com/new> ed entra con GitHub.
2. Scegli il repo `PietroArzilli/weddiny` → Import.
3. Framework Preset: **Other**. Lascia vuoti Build Command e Output Directory.
4. Apri "Environment Variables" e aggiungi le quattro variabili di `.env.example` con i valori veri: `BREVO_API_KEY`, `BREVO_LISTA_ISCRITTI`, `BREVO_LISTA_CALDE`, `BREVO_LISTA_NEWSLETTER`.
5. Deploy. Da quel momento ogni pull request ha un suo indirizzo di anteprima e ogni unione in `main` aggiorna il sito.

Per cambiare le variabili più avanti: progetto su Vercel → Settings → Environment Variables, poi rifai il deploy (Deployments → ⋯ → Redeploy).

**Dominio**: progetto su Vercel → Settings → Domains → aggiungi il dominio e segui le istruzioni per i record DNS dal tuo registrar.

**Provare in locale con il server** (`npm run dev:api`):

1. La prima volta, nel terminale dalla cartella del progetto: `npx vercel login` (entra con il tuo account) e poi `npx vercel link` (collega la cartella al progetto Vercel creato sopra).
2. Copia `.env.example` in `.env`. Lasciala vuota per lavorare in modalità simulata, oppure metti i valori veri per provare con Brevo. `.env` non finisce mai su GitHub.
3. `npm run dev:api` e apri <http://localhost:3000/#club>.
4. Compila il form. In modalità simulata i dati compaiono nel terminale; con la chiave vera il contatto compare su Brevo in Contatti.

**Provare online**: apri l'anteprima della pull request (il link lo aggiunge Vercel nella pull request su GitHub), iscriviti con la tua email e controlla su Brevo che il contatto sia nelle liste giuste.

## Privacy

I link `#privacy` e `#cookie` (footer e form) sono segnaposto: quando avrai i documenti di iubenda, metti i loro link al posto di questi. Il banner dei cookie va aggiunto prima di Meta Pixel o di altri tracciamenti. In `index.html` un commento vicino al footer dice dove.

## Da completare

| Cosa | Dove |
|---|---|
| URL del profilo Instagram | `js/main.js`, costante `INSTAGRAM_URL` |
| Liste, attributi, chiave e automazione su Brevo | vedi "Brevo: cosa preparare" |
| Collegamento a Vercel e variabili d'ambiente | vedi "Vercel: pubblicare e provare" |
| Il book in PDF | `assets/pdf/weddiny-book.pdf` (segnaposto) o automazione Brevo |
| Font del brand (Neue Haas Grotesk, New Kansas) | `index.html`, link ai font, e `css/style.css`, variabili `--font-sans` e `--font-serif` |
| Pagine privacy e cookie (iubenda) | link `#privacy` e `#cookie` nel footer e nel form |
| Foto in alta risoluzione | `assets/img/`: le immagini vengono dal PDF e la hero è larga 1830 px |

## Segnaposto da sostituire

Apri la pagina con `?bozza` alla fine dell'indirizzo (es. `index.html?bozza`): i segnaposto vengono evidenziati in rosso.

- Le tre testimonianze di sposi (sezione "Parola di sposi")
- I tre numeri: follower, sposi nel club, guide pubblicate
- "Iscrizione gratuita, vi cancellate quando volete" sotto la CTA della hero
- Il pulsante "Scarica il book" (visibile solo con `CONSEGNA_PDF` su `'download'` o `'entrambi'`)
- L'email `ciao@weddiny.it` nel footer

## Font

Per ora ci sono due font gratuiti di Google Fonts: Inter Tight al posto di Neue Haas Grotesk e Fraunces al posto di New Kansas.
Per passare ai font del brand cambia solo le due variabili in `:root`. Per esempio, con un kit Adobe Fonts:

```css
--font-sans: "neue-haas-grotesk-text", sans-serif;
--font-serif: "new-kansas", serif;
```
