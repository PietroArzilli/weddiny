/*
  Weddiny · codici firmati

  Il server consegna un codice e quando torna indietro controlla di averlo firmato lui. Per ora ce n'è un tipo:
  - "passo2"    dopo il passo 1 del form, contiene l'email e vale un'ora: così nessuno può modificare
                la scheda di un'altra persona conoscendo solo la sua email.
  Il tipo fa parte della firma: se un giorno se ne aggiunge un altro, non si possono scambiare.
  Per firmare usa la chiave segreta di Supabase, quindi non serve un'altra variabile.
*/
import { createHmac, timingSafeEqual } from 'node:crypto';

const ORA_MS = 60 * 60 * 1000;
const DURATA_MS = { passo2: ORA_MS };

const segreto = () => process.env.SUPABASE_SECRET_KEY || 'weddiny-sviluppo-locale';
const firma = (tipo, dati) => createHmac('sha256', segreto()).update(`${tipo}:${dati}`).digest('base64url');

export function uguali(a, b) {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Vero se la richiesta arriva dai lavori a orario di Vercel ("crons" in vercel.json), che mandano la chiave CRON_SECRET */
export function chiamataDaVercel(request) {
  const chiave = (process.env.CRON_SECRET || '').trim();
  return Boolean(chiave) && uguali(request.headers.get('authorization') || '', `Bearer ${chiave}`);
}

export function creaCodice(tipo, valore) {
  const dati = `${Buffer.from(valore).toString('base64url')}.${Date.now() + DURATA_MS[tipo]}`;
  return `${dati}.${firma(tipo, dati)}`;
}

/** Restituisce il valore, oppure null se il codice è falso o scaduto */
export function leggiCodice(tipo, codice) {
  if (typeof codice !== 'string') return null;
  const [valore, scadenza, f] = codice.split('.');
  if (!valore || !scadenza || !f) return null;
  if (!uguali(f, firma(tipo, `${valore}.${scadenza}`))) return null;
  if (Number(scadenza) < Date.now()) return null;
  return Buffer.from(valore, 'base64url').toString();
}
