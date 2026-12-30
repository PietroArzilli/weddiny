/*
  Weddiny · copia indirizzo e chiavi del database da Supabase a Vercel (npm run chiavi:vercel)

  Da lanciare la prima volta e ogni volta che si cambia la chiave segreta. Le chiavi passano da un programma
  all'altro senza comparire sullo schermo e senza finire in nessun file. Dopo serve un nuovo deploy.

  Crea anche CRON_SECRET, la chiave con cui Vercel fa partire la cancellazione delle coppie dopo 24 mesi.
*/
import { randomBytes } from 'node:crypto';
import { lancia, salvaSuVercel } from './_vercel.mjs';

const PROGETTO_SUPABASE = 'ymltvhdlhxbitbpsvpfv';

try {
  console.log('Leggo le chiavi da Supabase…');
  let testo;
  try {
    testo = lancia(['supabase@3.8.0', 'projects', 'api-keys', `--remote=${PROGETTO_SUPABASE}`, '--reveal', '--output-format', 'json']);
  } catch {
    throw new Error('Supabase non ha risposto: entra con "npx supabase@3.8.0 login" e riprova');
  }
  const trova = (inizio) => {
    const chiave = testo.match(new RegExp(`${inizio}[A-Za-z0-9_-]{20,}`))?.[0];
    if (!chiave) throw new Error(`Supabase non ha dato la chiave ${inizio}…`);
    return chiave;
  };
  salvaSuVercel({
    SUPABASE_URL: `https://${PROGETTO_SUPABASE}.supabase.co`,
    SUPABASE_PUBLISHABLE_KEY: trova('sb_publishable_'),
    SUPABASE_SECRET_KEY: trova('sb_secret_'),
    CRON_SECRET: randomBytes(32).toString('base64url'),
  }, { segrete: ['SUPABASE_SECRET_KEY', 'CRON_SECRET'] });
  console.log('Fatto. Ora serve un nuovo deploy.');
} catch (err) {
  console.error('Non riuscito:', err.message);
  process.exitCode = 1;
}
