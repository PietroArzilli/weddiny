/* Weddiny · copia una coppia dal database a Brevo e segna che è aggiornata */
import { chiamaSupabase } from './_database.js';
import { crmAttivo, salvaContatto } from './_crm.js';
import { tipoDellaRiga } from '../js/regole.js';

export async function allineaCoppia(id) {
  if (!crmAttivo()) return;
  const [c] = await chiamaSupabase('GET', `/rest/v1/coppie?select=*&id=eq.${id}`);
  if (!c) return;
  const tipo = tipoDellaRiga(c);
  await salvaContatto(c, tipo);
  // Se intanto la coppia ha rimandato il form non si segna: ci pensa l'invio più recente
  await chiamaSupabase('PATCH', `/rest/v1/coppie?id=eq.${id}&ultimo_invio_il=eq.${encodeURIComponent(c.ultimo_invio_il)}`, { brevo_tipo: tipo });
}
