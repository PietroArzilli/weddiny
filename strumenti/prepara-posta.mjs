/*
  Weddiny · accende le email di conferma dell'indirizzo (npm run posta:prepara)

  Chiede mittente e indirizzo per le risposte e li salva su Vercel, solo per il sito pubblicato. Prima serve Brevo
  collegato (npm run brevo:prepara) e il dominio del mittente autenticato in Brevo → Mittenti e domini.
  Per spegnerle: su Vercel cancella la variabile EMAIL_MITTENTE. Dopo ogni modifica serve un nuovo deploy.
*/
import { randomBytes } from 'node:crypto';
import { EMAIL_VALIDA } from '../js/regole.js';
import { salvaSuVercel } from './_vercel.mjs';
import { chiedi } from './_chiedi.mjs';

const SITO = 'https://weddiny.com';

async function chiediEmail(domanda, predefinita) {
  const email = (await chiedi(`${domanda} [${predefinita}]: `)) || predefinita;
  if (!EMAIL_VALIDA.test(email)) throw new Error(`"${email}" non sembra un'email`);
  return email.toLowerCase();
}

try {
  const mittente = await chiediEmail('Chi risulta come mittente?', 'ciao@weddiny.com');
  const risposte = await chiediEmail('Dove arrivano le risposte?', 'weddiny.info@gmail.com');
  const promemoria = /^s/i.test(await chiedi('Il consulente privacy ha detto sì al promemoria dopo 24 ore? (s/n) '));
  console.log(`\nMittente ${mittente}, risposte a ${risposte}, promemoria ${promemoria ? 'acceso' : 'spento'}, link verso ${SITO}.`);
  if (!/^s/i.test(await chiedi('Salvo su Vercel? (s/n) '))) throw new Error('fermato, non ho cambiato niente');
  salvaSuVercel({
    EMAIL_MITTENTE: mittente,
    EMAIL_RISPOSTE: risposte,
    EMAIL_PROMEMORIA: promemoria ? 'si' : 'no',
    SITO_URL: SITO,
    CRON_SECRET: randomBytes(32).toString('base64url'), // la usa solo Vercel per chiamare /api/promemoria
  }, { segrete: ['CRON_SECRET'] });
  console.log('Fatto. Ora serve un nuovo deploy.');
} catch (err) {
  console.error('Non riuscito:', err.message);
  process.exitCode = 1;
}
