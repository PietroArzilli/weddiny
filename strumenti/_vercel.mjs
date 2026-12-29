/* Weddiny · salva variabili d'ambiente sul progetto Vercel di Weddiny, senza mostrarle e senza scriverle in un file */
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SQUADRA = 'weddiny';
// L'accesso Vercel di Weddiny sta in una cartella a parte, per non mischiarlo con quello personale
const ACCESSO = join(homedir(), '.config', 'vercel-weddiny');

export const lancia = (argomenti, input = '') => execFileSync('npx', ['-y', ...argomenti], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });

/**
 * Solo sul sito pubblicato (Production): nelle anteprime le prove non devono mescolarsi alle coppie vere.
 * @param {Record<string,string>} variabili
 * @param {{segrete:string[]}} opzioni  quelle che nemmeno su Vercel si potranno rileggere
 */
export function salvaSuVercel(variabili, { segrete }) {
  for (const [nome, valore] of Object.entries(variabili)) {
    try {
      lancia(['vercel@69.10.0', '--global-config', ACCESSO, '--scope', SQUADRA, 'env', 'add', nome,
        '--environment', 'production', '--force', '--yes', segrete.includes(nome) ? '--sensitive' : '--no-sensitive'], valore);
    } catch (err) {
      // Non si riporta l'errore intero: potrebbe contenere il valore
      const motivo = String(err.stderr || '').split('\n').find((r) => /error/i.test(r)) || 'controlla di essere entrato su Vercel con l\'account Weddiny';
      throw new Error(`${nome} non salvata su Vercel: ${motivo.replaceAll(valore, '…')}`);
    }
    console.log(`  ${nome} salvata su Vercel`);
  }
}
