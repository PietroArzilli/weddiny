/*
  Weddiny · controlla che un indirizzo email possa essere vero, senza scrivere a nessuno

  Chiede al DNS se il dominio (la parte dopo la @) ha un servizio di posta e rifiuta i servizi di email temporanee.
  Non può sapere se la casella esiste né se è di chi compila il form: per quello servirebbe un'email di verifica.
  Gli errori di battitura più comuni (gmial.com, gmail.it…) li segnala già la pagina: js/regole.js, suggerisciEmail.

  Al DNS arriva solo il dominio, mai l'indirizzo intero.
*/
import { Resolver } from 'node:dns/promises';

export const risolutore = new Resolver({ timeout: 1500, tries: 2 });

// Caselle che si aprono senza registrarsi e spariscono dopo pochi minuti
const TEMPORANEE = [
  '10minutemail.com', 'discard.email', 'dispostable.com', 'emailondeck.com', 'fakeinbox.com', 'getnada.com', 'guerrillamail.com',
  'guerrillamail.info', 'guerrillamail.net', 'guerrillamail.org', 'maildrop.cc', 'mailinator.com', 'mailnesia.com', 'mintemail.com', 'moakt.com',
  'mohmal.com', 'sharklasers.com', 'temp-mail.io', 'temp-mail.org', 'tempail.com', 'tempmail.com', 'throwawaymail.com', 'trashmail.com',
  'yopmail.com', 'yopmail.fr', 'yopmail.net',
];

/** Restituisce il messaggio da mostrare alla coppia, oppure null se l'indirizzo va bene */
export async function problemaIndirizzo(email) {
  const dominio = email.slice(email.lastIndexOf('@') + 1);
  if (TEMPORANEE.some((t) => dominio === t || dominio.endsWith(`.${t}`))) return 'Usate un indirizzo che leggete di solito, non uno temporaneo';
  try {
    const servizi = await risolutore.resolveMx(dominio);
    // Un solo servizio senza nome vuol dire "qui la posta non arriva" (RFC 7505)
    if (servizi.some((s) => s.exchange)) return null;
  } catch (err) {
    // Il DNS non ha risposto: nel dubbio l'iscrizione vale, meglio un indirizzo da ricontrollare che una coppia persa
    if (!['ENOTFOUND', 'ENODATA'].includes(err.code)) {
      console.warn('[Weddiny] Dominio email non controllato:', err.code);
      return null;
    }
  }
  return 'Questo indirizzo non può ricevere email: controllate la parte dopo la @';
}
