/* Weddiny · fa una domanda nel terminale. Con "nascosta" la risposta non si vede mentre la si scrive */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

export async function chiedi(domanda, { nascosta = false } = {}) {
  if (nascosta) process.stdout.write(domanda);
  const uscita = nascosta ? new Writable({ write: (_, __, fatto) => fatto() }) : process.stdout;
  const rl = createInterface({ input: process.stdin, output: uscita, terminal: Boolean(process.stdin.isTTY) });
  const testo = await rl.question(nascosta ? '' : domanda);
  rl.close();
  if (nascosta) process.stdout.write('\n');
  return testo.trim();
}
