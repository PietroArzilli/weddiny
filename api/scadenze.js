/*
  Weddiny · GET /api/scadenze: cancella le coppie arrivate alla fine del periodo di conservazione

  Lo promette l'informativa privacy: fino a 24 mesi dopo il matrimonio, oppure dall'iscrizione se la data non c'è.
  Del matrimonio si conosce solo il mese, quindi si conta dal giorno 1: così non si va mai oltre i 24 mesi.
  La durata è MESI_CONSERVAZIONE, in js/regole.js.

  La chiama Vercel una volta al giorno (vercel.json, "crons") con la chiave CRON_SECRET. Cancella prima da Brevo e poi dal
  database, insieme a note e consensi. Se Brevo non risponde la coppia resta e si riprova il giorno dopo.
*/
import { chiamaSupabase } from './_database.js';
import { crmAttivo, eliminaContatto } from './_crm.js';
import { chiamataDaVercel } from './_firma.js';
import { MESI_CONSERVAZIONE } from '../js/regole.js';

const PER_VOLTA = 40;
const risposta = (stato, dati) => Response.json(dati, { status: stato, headers: { 'cache-control': 'no-store' } });

function filtroScadute(oggi = new Date()) {
  const limite = new Date(oggi);
  limite.setUTCMonth(limite.getUTCMonth() - MESI_CONSERVAZIONE);
  const giorno = limite.toISOString().slice(0, 10);
  return `or=(data_matrimonio.lte.${giorno},and(data_matrimonio.is.null,creata_il.lte.${giorno}))`;
}

export async function GET(request) {
  if (!chiamataDaVercel(request)) return risposta(401, { ok: false });
  try {
    const scadute = filtroScadute();
    const coppie = await chiamaSupabase('GET', `/rest/v1/coppie?select=id,email&${scadute}&order=creata_il&limit=${PER_VOLTA}`);
    let cancellate = 0;
    for (const c of coppie) {
      try {
        if (crmAttivo()) await eliminaContatto(c.email);
        // Il filtro si ripete: se intanto la coppia si è iscritta di nuovo con un'altra data, resta
        await chiamaSupabase('DELETE', `/rest/v1/coppie?id=eq.${c.id}&${scadute}`);
        cancellate += 1;
      } catch (err) {
        console.error('[Weddiny] Coppia scaduta non cancellata:', err.message);
      }
    }
    if (coppie.length) console.info(`[Weddiny] Conservazione scaduta: cancellate ${cancellate} coppie su ${coppie.length}`);
    return risposta(200, { ok: true, cancellate });
  } catch (err) {
    console.error('[Weddiny] Errore scadenze:', err.message);
    return risposta(502, { ok: false });
  }
}
