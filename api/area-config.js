/*
  Weddiny · GET /api/area-config
  Dà alla pagina dell'area privata l'indirizzo di Supabase, la chiave PUBBLICA e se Brevo è collegato.
  Non è un segreto: senza un accesso valido le regole del database non mostrano nessun dato.
*/
import { configPubblica } from './_database.js';
import { crmAttivo } from './_crm.js';

export function GET() {
  const { url, chiave } = configPubblica();
  const pronta = Boolean(url && chiave);
  return Response.json(pronta ? { url, chiave, brevo: crmAttivo() } : { errore: 'Database non collegato' }, {
    status: pronta ? 200 : 503,
    headers: { 'cache-control': 'no-store' },
  });
}
