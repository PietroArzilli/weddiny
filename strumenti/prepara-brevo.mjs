/*
  Weddiny · prepara Brevo e lo collega al sito (npm run brevo:prepara)

  Chiede la chiave API (mentre la incolli non si vede), poi:
  1. mostra di quale account è e chiede conferma;
  2. crea su Brevo gli attributi e le liste che mancano, senza toccare quelli che ci sono già;
  3. salva chiave e numeri delle liste su Vercel, solo per il sito pubblicato.
  Si può rilanciare senza danni, per esempio quando si cambia la chiave. Dopo serve un nuovo deploy.
*/
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { ATTRIBUTI, LISTE, chiamaBrevo } from '../api/_crm.js';
import { salvaSuVercel } from './_vercel.mjs';

const CARTELLA = 'Sito Weddiny';

async function chiedi(domanda, { nascosta = false } = {}) {
  if (nascosta) process.stdout.write(domanda);
  const uscita = nascosta ? new Writable({ write: (_, __, fatto) => fatto() }) : process.stdout;
  const rl = createInterface({ input: process.stdin, output: uscita, terminal: Boolean(process.stdin.isTTY) });
  const testo = await rl.question(nascosta ? '' : domanda);
  rl.close();
  if (nascosta) process.stdout.write('\n');
  return testo.trim();
}

/** Tutte le pagine di un elenco di Brevo */
async function elenco(brevo, percorso, nome) {
  const tutto = [];
  for (let offset = 0; ; offset += 50) {
    const pagina = (await brevo('GET', `${percorso}?limit=50&offset=${offset}`))?.[nome] ?? [];
    tutto.push(...pagina);
    if (pagina.length < 50) return tutto;
  }
}

try {
  const chiave = await chiedi('Incolla la chiave API di Brevo e premi Invio (non si vede): ', { nascosta: true });
  if (!chiave.startsWith('xkeysib-')) throw new Error('questa non sembra una chiave API di Brevo: deve iniziare con xkeysib-');
  const brevo = (metodo, percorso, corpo) => chiamaBrevo(metodo, percorso, corpo, chiave);

  const account = await brevo('GET', '/account');
  const si = await chiedi(`Account Brevo: ${account.companyName || 'senza nome'}, ${account.email}. È quello di Weddiny? (s/n) `);
  if (!/^s/i.test(si)) throw new Error('fermato, non ho cambiato niente');

  const variabili = { BREVO_API_KEY: chiave };

  const presenti = new Set((await brevo('GET', '/contacts/attributes')).attributes.map((a) => a.name));
  // In alcuni account italiani nome e cognome si chiamano NOME e COGNOME: si usano quelli
  for (const [italiano, inglese, variabile] of [['NOME', 'FIRSTNAME', 'BREVO_ATTRIBUTO_NOME'], ['COGNOME', 'LASTNAME', 'BREVO_ATTRIBUTO_COGNOME']]) {
    if (presenti.has(italiano) && !presenti.has(inglese)) {
      variabili[variabile] = italiano;
      process.env[variabile] = italiano;
    }
  }
  for (const a of ATTRIBUTI) {
    if (presenti.has(a.nome())) continue;
    await brevo('POST', `/contacts/attributes/normal/${a.nome()}`, { type: a.tipo });
    console.log(`  Creato l'attributo ${a.nome()}`);
  }

  const cartelle = await elenco(brevo, '/contacts/folders', 'folders');
  const cartella = cartelle.find((c) => c.name === CARTELLA)?.id ?? (await brevo('POST', '/contacts/folders', { name: CARTELLA })).id;
  const liste = await elenco(brevo, '/contacts/lists', 'lists');
  for (const l of LISTE) {
    let id = liste.find((x) => x.name === l.nome && x.folderId === cartella)?.id;
    if (!id) {
      id = (await brevo('POST', '/contacts/lists', { name: l.nome, folderId: cartella })).id;
      console.log(`  Creata la lista ${l.nome}`);
    }
    variabili[l.variabile] = String(id);
  }

  console.log('Salvo su Vercel…');
  salvaSuVercel(variabili, { segrete: ['BREVO_API_KEY'] });
  console.log('Fatto. Ora serve un nuovo deploy.');
} catch (err) {
  console.error('Non riuscito:', err.message.replace(/xkeysib-[\w-]+/g, 'xkeysib-…'));
  if (err.stato === 401) console.error('Se la chiave è giusta, su Brevo guarda Sicurezza → IP autorizzati: potrebbe aver bloccato questo computer.');
  process.exitCode = 1;
}
