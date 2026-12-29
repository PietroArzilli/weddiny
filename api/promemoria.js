/*
  Weddiny · GET /api/promemoria: un solo promemoria a chi non ha confermato l'indirizzo entro 24 ore

  La chiama Vercel a orari fissi (vercel.json, "crons") con la chiave CRON_SECRET. È spento finché EMAIL_PROMEMORIA
  non è "si": prima va confermato con il consulente privacy.
*/
import { chiamaSupabase } from './_database.js';
import { manda, promemoriaAttivo } from './_posta.js';
import { uguali } from './_firma.js';

const PER_VOLTA = 40;
const risposta = (stato, dati) => Response.json(dati, { status: stato, headers: { 'cache-control': 'no-store' } });

export async function GET(request) {
  if (!promemoriaAttivo()) return risposta(200, { ok: true, spento: true });
  const chiave = (process.env.CRON_SECRET || '').trim();
  if (!chiave || !uguali(request.headers.get('authorization') || '', `Bearer ${chiave}`)) return risposta(401, { ok: false });

  try {
    const coppie = await chiamaSupabase('POST', '/rest/v1/rpc/prenota_promemoria', { p_quanti: PER_VOLTA });
    let mandati = 0;
    for (const c of coppie) {
      try {
        await manda('promemoria', c);
        mandati += 1;
      } catch (err) {
        console.error('[Weddiny] Promemoria non partito:', err.message);
        // Non è partito: si riprova al prossimo giro
        await chiamaSupabase('PATCH', `/rest/v1/coppie?id=eq.${c.id}`, { promemoria_inviato_il: null });
      }
    }
    return risposta(200, { ok: true, mandati });
  } catch (err) {
    console.error('[Weddiny] Errore promemoria:', err.message);
    return risposta(502, { ok: false });
  }
}
