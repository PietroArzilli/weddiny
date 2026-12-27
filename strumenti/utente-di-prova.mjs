/*
  Weddiny · crea l'utente di prova per l'area privata, SOLO sul database locale (npm run dev:utente)
  Online il primo accesso si crea dalla dashboard di Supabase: vedi README, "Area privata".
*/
import { chiamaSupabase } from '../api/_database.js';

const PROVA = { email: 'prova@example.com', password: 'solo-in-locale', nome: 'Utente di prova' };

if (!['127.0.0.1', 'localhost'].includes(new URL(process.env.SUPABASE_URL || 'http://assente').hostname)) {
  console.error('Fermo: questo comando funziona solo con il database locale. Controlla SUPABASE_URL in .env');
  process.exit(1);
}

const [gia] = await chiamaSupabase('GET', `/rest/v1/membri?select=utente&email=eq.${encodeURIComponent(PROVA.email)}`);
if (!gia) {
  const utente = await chiamaSupabase('POST', '/auth/v1/admin/users', { email: PROVA.email, password: PROVA.password, email_confirm: true });
  await chiamaSupabase('POST', '/rest/v1/membri', { utente: utente.id, nome: PROVA.nome, email: PROVA.email });
}
console.log(`Pronto. Email e password sono in strumenti/utente-di-prova.mjs`);
