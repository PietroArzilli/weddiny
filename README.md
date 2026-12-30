# Weddiny · landing page e area privata

- **Landing** (`index.html`, `css/style.css`, `js/main.js`): sito statico con il form del club.
- **Area privata** (`area/`, `css/area.css`, `js/area.js`): il pannello con tutte le coppie iscritte, su `/area`.
- **Pagine di servizio**: `privacy/`, `cookie/`.
- **Server** (`api/`): poche funzioni su Vercel che salvano le iscrizioni, le cancellano alla scadenza e gestiscono gli accessi.
- **Database** (`supabase/`): Supabase, dove stanno le coppie. Brevo serve solo per le email.

Logo e foto sono estratti dal deck "Weddiny - Proposta Visual Identity" di Kodama Studio. I loghi sono vettoriali (SVG) e prendono il colore dal CSS.

## Lavorare in locale

Per la sola landing bastano `git` e `python3`, che su Mac ci sono già. Per form, database e area privata servono anche Node e Docker (o OrbStack) acceso.

```bash
npm run dev          # avvia il sito su http://localhost:4321 (Ctrl+C per fermarlo)
npm run db:avvia     # accende il database locale con 24 coppie inventate (la prima volta scarica qualche minuto)
npm run dev:api      # sito, server e area privata su http://localhost:4322
npm run dev:utente   # crea l'utente di prova per entrare in http://localhost:4322/area
npm test             # prove automatiche: form, consensi, regole di accesso
npm run db:azzera    # riporta il database locale alle coppie inventate
npm run db:ferma     # spegne il database locale
npm run aggiorna     # torna su main e scarica gli ultimi aggiornamenti
```

Senza npm: `python3 -m http.server 4321` dalla cartella del progetto.

Con `npm run dev` il form funziona ma l'invio è **simulato**: i dati compaiono nella console del browser e non vanno da nessuna parte. Per provare anche il server usa `npm run dev:api`.

La prima volta: `npm run db:avvia`, poi copia `.env.example` in `.env` e riempi le tre voci `SUPABASE_…` con i valori che dà `npm run db:stato`. `.env` non finisce mai su GitHub. Email e password di prova sono in `strumenti/utente-di-prova.mjs` e valgono solo in locale: al primo accesso l'area chiede di collegare un'app che crea codici.

Quando cambiano le migrazioni o `supabase/config.jsonc`: `npm run db:ferma`, `npm run db:avvia`, `npm run db:azzera`, poi riavvia `npm run dev:api`.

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

Sta nella sezione `#club`. I pulsanti "Entra nel club" e "Ricevi il book gratis" portano lì.

1. **Passo 1, obbligatorio**: nome, email, periodo e zona del matrimonio (con "Non abbiamo ancora deciso" e "Romagna, ma non sappiamo dove") e, se vogliono, consigli e proposte via email. Vicino al pulsante c'è il link all'informativa, senza casella da spuntare. Con l'invio la coppia viene salvata nel database e su Brevo nella lista "Iscritti".
2. **Passo 2, facoltativo**: invitati, budget, location, servizi cercati, stile e due consensi separati: essere ricontattati e passare i dati ai fornitori. Il telefono compare solo con l'ok a essere ricontattati, ed è facoltativo. Serve a registrare i dati: si salva anche se le due caselle restano vuote, e la pagina non promette nessuna chiamata. Chi accetta di essere ricontattato può scaricare il book, gli altri no. Aggiorna la stessa coppia. Se è calda finisce anche nella lista "Calde". Chi preme "Salta" resta tiepido.

Dove si cambia cosa:

| Cosa | Dove |
|---|---|
| Zone, fasce (invitati, budget, location), servizi, stili, regola calda/tiepida, formato del telefono, durata dei dati | `js/regole.js` |
| Il file del book | `assets/pdf/weddiny-book.pdf`. Il pulsante compare alla fine, solo con il consenso a essere ricontattati. Il nome con cui si scarica è in `download` (`index.html`) e in `vercel.json`. Se cambia il book, aggiorna anche la sezione `#book` e le immagini `assets/img/book-copertina.webp` e `book-pagina.webp` |
| Testi dei consensi salvati nel database | `js/regole.js`, `CONSENSI`: devono essere uguali a quelli in `index.html`, `npm test` lo controlla |
| Informativa privacy | `privacy/index.html`. Se cambia il testo si cambia la data lì e in `js/regole.js`, `VERSIONE_INFORMATIVA`: resta scritta accanto a ogni iscrizione |
| Controllo dell'indirizzo email | `js/regole.js`, `EMAIL_VALIDA` e `suggerisciEmail` (errori di battitura), e `api/_indirizzo.js` (dominio e indirizzi temporanei) |
| Cancellazione dopo 24 mesi | `api/scadenze.js`. La durata è `MESI_CONSERVAZIONE` in `js/regole.js`, l'orario è in `vercel.json` |
| Attributi e liste su Brevo | `api/_crm.js`, `ATTRIBUTI` e `LISTE` |
| Testi delle caselle e dei messaggi | `index.html` (form) e `js/main.js` (messaggi) |

Come è fatto il codice:

- `api/iscrizione.js` riceve i dati, li controlla e scarta lo spam con un campo nascosto. Prima salva nel database, poi aggiorna Brevo.
- `api/_database.js` è l'unico file del server che parla con Supabase, `api/_crm.js` l'unico che parla con Brevo.
- Se il database non risponde la coppia vede un errore e può riprovare. Se non risponde Brevo l'iscrizione resta valida e l'errore finisce nei log di Vercel.
- Se `BREVO_API_KEY` manca, Brevo si salta. Se manca il database: in locale l'invio è simulato, online il form dà errore, così nessuna iscrizione si perde in silenzio.
- Le chiavi segrete stanno solo sul server, nelle variabili d'ambiente: il browser non le vede mai.

## Controllo dell'indirizzo email

Il sito non manda nessuna email di verifica (scelta del 30/12/2026). L'indirizzo si controlla nel form, prima di salvare:

1. **Forma**: niente spazi, virgole o lettere accentate.
2. **Errori di battitura**: se il dominio somiglia a uno molto usato (`gmial.com`, `gmail.it`), la pagina propone quello giusto e si corregge con un clic. Se la coppia preme di nuovo il pulsante, vale quello che ha scritto.
3. **Dominio**: il server chiede al DNS se la parte dopo la @ esiste e riceve posta. Al DNS arriva solo il dominio, mai l'indirizzo intero. Se il DNS non risponde l'iscrizione vale lo stesso.
4. **Indirizzi temporanei** (yopmail, mailinator e simili): rifiutati. L'elenco è in `api/_indirizzo.js`.

**Cosa non può sapere**: se la casella esiste davvero e se è di chi compila il form. Un nome scritto male prima della @ passa. Gli indirizzi sbagliati si vedono su Brevo dopo il primo invio, tra le email respinte.

Nessuno viene cancellato per l'indirizzo: tutte le coppie restano 24 mesi, come scritto nell'informativa.

## Misurazione e cookie

**Da dove arrivano le coppie.** Il sito legge le parole `utm_…` dal link e le salva con l'iscrizione, senza cookie. Si vedono nella scheda della coppia, nel CSV e su Brevo. Usate sempre lo stesso schema, in minuscolo e senza spazi:

| Parola | Cosa ci va | Esempi |
|---|---|---|
| `utm_source` | il canale | `instagram`, `tiktok`, `facebook` |
| `utm_medium` | il mezzo | `bio`, `storia`, `post`, `ads` |
| `utm_campaign` | la campagna | `lancio-gennaio` |
| `utm_content` | il post o l'annuncio | `domande-scomode-3` |

Per esempio, il link nella bio: `https://weddiny.com/?utm_source=instagram&utm_medium=bio&utm_campaign=lancio-gennaio`

**Gli strumenti** si accendono in `js/misurazione.js`:

- `META_PIXEL_ID`: l'ID del Pixel di Meta. Parte solo dopo "Accetta". Conta `Lead` dopo un'iscrizione riuscita.
- `VERCEL_ANALYTICS`: le visite, senza cookie. Va acceso prima su Vercel (Analytics → Enable).

**Il banner** (`js/cookie.js`) compare solo se è acceso uno strumento che ha bisogno del consenso. Con `?bozza` si vede sempre. "Preferenze cookie", in fondo a ogni pagina, lo riapre. Se aggiungi uno strumento, aggiungilo anche in `cookie/index.html`.

## Area privata

Si apre su `/area`. Non è collegata da nessuna pagina del sito e i motori di ricerca non la mostrano.

- **Coppie**: elenco con ricerca, filtri, stato, note, storia dei consensi, esportazione CSV per Excel.
- **Calda o tiepida** si ricalcola ogni volta con la regola di `js/regole.js`: una coppia lontana diventa calda da sola quando la data si avvicina.
- **Verifica in due passi**: dopo la password serve un codice di 6 cifre da un'app (Password di Apple, Google Authenticator, 1Password). La prima volta si inquadra un QR. Senza codice il database non mostra niente, nemmeno a chi ha la password giusta.
- **Telefono perso**: un'altra persona del team apre Accessi e preme "Azzera verifica". Al prossimo accesso si collega di nuovo l'app. Conviene essere almeno in due: se c'è una persona sola, si azzera dalla dashboard di Supabase (Authentication → Users → la persona → Remove MFA factors).
- **Accessi**: chi è dentro può invitare altre persone. Il pannello crea un link valido 24 ore da mandare a mano: non parte nessuna email. Tutti vedono e modificano le stesse cose. Togliere l'accesso ha effetto subito.
- **Revocare un consenso o eliminare una coppia** vale anche su Brevo, se è collegato. Se Brevo non risponde la revoca resta valida, mentre l'eliminazione si ferma e va ripetuta.

**Primo accesso online** (una volta sola, poi si usano gli inviti):

1. Dashboard di Supabase → Authentication → Users → Add user → Create new user, con email e password.
2. SQL Editor, con la stessa email e il nome giusto:
   ```sql
   insert into public.membri (utente, nome, email)
   select id, 'Nome', email from auth.users where email = 'email@esempio.it';
   ```

## Database

- Lo schema e le regole di accesso sono in `supabase/migrations/`. Per cambiarli si aggiunge un file nuovo, non si modifica quello già pubblicato.
- Ogni tabella è chiusa: dal browser legge e scrive solo chi è in `membri`. Dal pannello si cambia lo stato di una coppia, ma non i suoi dati o i suoi consensi.
- `consensi` è un registro: ogni sì e ogni revoca restano scritti con data, ora e testo accettato.
- `supabase/seed.sql` contiene coppie inventate e vale solo in locale.

Il database online è il progetto "weddiny progetto", nell'organizzazione Weddiny su Supabase. Per aggiornarlo dopo una nuova migrazione:

```bash
npx supabase@3.8.0 login
npx supabase@3.8.0 link                    # scegli "weddiny progetto"
npx supabase@3.8.0 config push             # chiude le registrazioni, accende la verifica in due passi
npx supabase@3.8.0 db push --remote        # crea tabelle e regole
```

**L'ordine conta**: prima `config push`, poi `db push`, infine il deploy del sito, uno dopo l'altro. Dalla migrazione del 29/12/2026 il database chiede la verifica in due passi: se non è ancora accesa, nessuno entra più nell'area. Tra `db push` e il deploy il form del vecchio sito dà errore, quindi vanno fatti di seguito.

Non aggiungere `--include-seed`: caricherebbe online le coppie inventate.

## Brevo: come si collega

Brevo riceve una copia delle coppie e serve per mandare le email. I dati veri restano nel database.

1. Crea l'account su <https://www.brevo.com> con l'email di Weddiny.
2. Crea una chiave API: nome dell'account in alto a destra → SMTP e API → Chiavi API → Genera una nuova chiave. Brevo la mostra una volta sola: tienila aperta per il passo 3 e non scriverla in nessun file.
3. `npm run brevo:prepara`: chiede la chiave, crea liste e attributi, salva tutto su Vercel. Si può rilanciare senza danni.
4. Rifai il deploy su Vercel e apri l'area privata: le coppie già iscritte arrivano su Brevo da sole.
5. **IP autorizzati** (nome dell'account → Sicurezza → IP autorizzati): Brevo può bloccare da solo gli indirizzi che non conosce, anche dopo qualche settimana. Quelli di Vercel cambiano di continuo, quindi il blocco per le chiamate API va tenuto disattivato. Se succede, il pannello mostra "coppie non aggiornate su Brevo".
6. **Mittente**: per mandare email a nome di Weddiny serve il dominio, da autenticare in Mittenti e domini. Con un indirizzo Gmail Brevo sostituisce il mittente con uno suo.
7. **Statistiche anonime**: l'informativa dice che delle email si vedono solo i totali, non chi le apre. Prima del primo invio va acceso il tracciamento anonimo, che su Brevo sono due impostazioni separate: una per le campagne e una per le email transazionali (Impostazioni → Automazioni → Email transazionali → Tracciamento).

Le liste, nella cartella "Sito Weddiny":

| Lista | Chi c'è dentro | Cosa si può mandare |
|---|---|---|
| `Iscritti` | Tutte le coppie | Solo comunicazioni sull'iscrizione, niente promozioni |
| `Newsletter` | Chi ha accettato consigli e proposte via email | Consigli e proposte |
| `Calde` | Le coppie calde, che hanno accettato di essere ricontattate | Proposte per il loro matrimonio |

Come resta aggiornato: ogni iscrizione, revoca o eliminazione arriva subito anche a Brevo. Se Brevo non risponde la coppia resta segnata nel database e il pannello la rimanda alla prima apertura. Non modificare le coppie direttamente su Brevo: al primo aggiornamento tornano come nel database. Chi si disiscrive da un'email resta disiscritto su Brevo, ma nel pannello il consenso va revocato a mano.

Attributi, liste e valori sono definiti in `api/_crm.js`.

## Vercel: pubblicare e provare

Il progetto si chiama `weddiny` ed è nel team Weddiny su Vercel.

1. Chiavi del database: `npm run chiavi:vercel` le copia da Supabase a Vercel. Quelle di Brevo le salva `npm run brevo:prepara`.
2. Settings → Git: collega il repo `PietroArzilli/weddiny`. Da quel momento ogni pull request ha un suo indirizzo di anteprima e ogni unione in `main` aggiorna il sito.

Dopo aver cambiato una variabile rifai il deploy (Deployments → ⋯ → Redeploy).

**Dominio**: Settings → Domains → aggiungi il dominio e segui le istruzioni per i record DNS dal tuo registrar.

**Aprire il sito al pubblico**: ora tutto il sito, compreso `weddiny.vercel.app`, lo vede solo chi è nel team Vercel. Quando privacy e cookie sono approvati: Settings → Deployment Protection → Vercel Authentication → **Standard Protection**. L'area privata resta comunque chiusa da email e password.

Le chiavi stanno solo sul sito pubblicato: nelle anteprime la landing si vede ma il form dà errore e l'area privata non si apre, così le prove non finiscono tra le coppie vere.

**Provare online**: apri il sito pubblicato, iscriviti con la tua email e controlla che la coppia compaia in `/area` e, se Brevo è collegato, nelle liste giuste.

`vercel.json` contiene le protezioni delle pagine e la regione del server: `dub1` è Dublino, la stessa zona del database. Senza quella riga Vercel usa gli Stati Uniti. Se un giorno l'area privata deve caricare qualcosa da un altro indirizzo, va aggiunto lì in `Content-Security-Policy`.

## Privacy

Il consulente privacy ha approvato il 29/12/2026 `privacy/index.html`, `cookie/index.html` e i testi dei consensi. **La versione del 30/12/2026 dell'informativa va fatta ricontrollare**: periodo e zona sono obbligatori, la cancellazione è automatica, c'è il passaggio alla nuova società e non ci sono più email di verifica. Anche `cookie/index.html` ha una riga in meno. Le due pagine descrivono quello che il sito fa davvero: se cambia il sito cambiano anche loro, e vanno fatte ricontrollare.

Se scegliete di usare i testi di iubenda, sostituiscono queste due pagine: i link in fondo alle pagine e nel form restano gli stessi. Il banner c'è già, quindi quello di iubenda non serve.

**Cancellazione automatica.** Ogni notte `api/scadenze.js` elimina per sempre, da Brevo e dal database, le coppie arrivate a 24 mesi dal matrimonio, o dall'iscrizione se la data manca. Vanno via anche note e consensi. Del matrimonio si conosce solo il mese, quindi si conta dal giorno 1. Funziona solo se su Vercel c'è `CRON_SECRET`: la crea `npm run chiavi:vercel`. Prima della scadenza si elimina a mano dall'area privata.

Chi viene passato a un fornitore va segnato nelle note, perché la coppia può chiedere a chi.

**Passaggio alla nuova società.** L'informativa lo prevede nel corso del 2027. Prima del passaggio vanno fatte tre cose: scrivere a tutte le coppie con nome e contatti della nuova società, eliminare dall'area privata chi si oppone, aggiornare titolare e sezione "passaggio" in `privacy/index.html`.

## Da completare

| Cosa | Dove |
|---|---|
| Statistiche anonime su Brevo | vedi "Brevo: come si collega", punto 7 |
| Conferma delle tre frasi di "Chi siamo" | `index.html`, sezione `#chi-siamo` |
| Ok del consulente alle informative del 30/12/2026, compresa la scelta di non mandare email di verifica | `privacy/index.html`, `cookie/index.html` |
| Nome e data della nuova società, quando si sanno | `privacy/index.html`, sezione "passaggio" |
| Chiave per la cancellazione automatica | `npm run chiavi:vercel` |
| ID del Pixel di Meta, statistiche di Vercel | `js/misurazione.js` |
| Aggiornamento del database online | vedi "Database", nell'ordine scritto lì |
| Font del brand (Neue Haas Grotesk, New Kansas) | `index.html`, link ai font, e `css/style.css`, variabili `--font-sans` e `--font-serif` |
| Foto in alta risoluzione e licenza | `assets/img/`: le immagini vengono dal PDF e la hero è larga 1548 px |

## Segnaposto da sostituire

Apri la pagina con `?bozza` alla fine dell'indirizzo (es. `index.html?bozza`, `privacy/?bozza`): i segnaposto vengono evidenziati in rosso. Quando una voce è confermata, togli il suo `data-segnaposto`.

- Come scegliete i fornitori e cosa succede se un fornitore paga

## Font

Per ora ci sono due font gratuiti di Google Fonts: Inter Tight al posto di Neue Haas Grotesk e Fraunces al posto di New Kansas.
Per passare ai font del brand cambia solo le due variabili in `:root`. Per esempio, con un kit Adobe Fonts:

```css
--font-sans: "neue-haas-grotesk-text", sans-serif;
--font-serif: "new-kansas", serif;
```
