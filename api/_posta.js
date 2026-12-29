/*
  Weddiny · le email che partono da sole: conferma dell'indirizzo e, se acceso, un promemoria

  Le spedisce Brevo. Finché manca EMAIL_MITTENTE non parte niente e la pagina non parla di email da controllare.

  Variabili d'ambiente (le salva "npm run posta:prepara"):
  EMAIL_MITTENTE     chi risulta come mittente, es. ciao@weddiny.com. Il dominio dev'essere autenticato su Brevo
  EMAIL_RISPOSTE     dove arrivano le risposte
  EMAIL_PROMEMORIA   "si" accende il promemoria a chi non conferma entro 24 ore (api/promemoria.js)
  SITO_URL           indirizzo del sito nei link, es. https://weddiny.com
*/
import { chiamaBrevo, crmAttivo } from './_crm.js';
import { chiamaSupabase } from './_database.js';
import { creaCodice } from './_firma.js';

const env = (nome) => (process.env[nome] || '').trim();

// L'indirizzo viene sempre dalle impostazioni, mai dalla richiesta: altrimenti qualcuno potrebbe far partire link verso un altro sito
const sito = () => (env('SITO_URL') || (env('VERCEL_PROJECT_PRODUCTION_URL') && `https://${env('VERCEL_PROJECT_PRODUCTION_URL')}`)).replace(/\/$/, '');

export const postaAttiva = () => Boolean(crmAttivo() && env('EMAIL_MITTENTE') && sito());
export const promemoriaAttivo = () => postaAttiva() && env('EMAIL_PROMEMORIA').toLowerCase() === 'si';

// Il nome lo scrive chi compila il form e l'indirizzo può essere di un altro: si usa solo se è davvero un nome,
// così nessuno può far arrivare a uno sconosciuto un messaggio o un link suo con la firma di Weddiny
const saluto = (nome) => (/^\p{L}[\p{L}' -]{0,39}$/u.test(nome) ? `Ciao ${nome},` : 'Ciao,');
const html = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const TESTI = {
  conferma: {
    oggetto: 'Confermate il vostro indirizzo email',
    righe: ['grazie per esservi iscritti al club. Manca un passaggio: confermate che questo indirizzo è vostro.'],
    pulsante: 'Confermate l\'indirizzo',
    piede: 'Il link vale 7 giorni. Se non vi siete iscritti voi, ignorate questa email: senza conferma non vi scriviamo consigli e proposte.',
  },
  promemoria: {
    oggetto: 'Il vostro indirizzo è ancora da confermare',
    righe: ['vi siete iscritti al club ma l\'indirizzo non è ancora confermato. Basta un clic.'],
    pulsante: 'Confermate l\'indirizzo',
    piede: 'È l\'unico promemoria che mandiamo. Il link vale 7 giorni. Se non vi siete iscritti voi, ignorate questa email.',
  },
  giaConfermata: {
    oggetto: 'Siete già iscritti a Weddiny',
    righe: ['qualcuno ha appena compilato il form del club con questo indirizzo, che è già iscritto e confermato. Non dovete fare altro.'],
    piede: 'Se non siete stati voi, ignorate questa email.',
  },
};

function componi(tipo, c) {
  const t = TESTI[tipo];
  const ciao = saluto(c.nome);
  // Il codice sta dopo il "#" così non finisce nei log dei server
  const link = t.pulsante ? `${sito()}/conferma/#c=${creaCodice('conferma', c.id)}` : '';
  const stile = 'font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#3E120E';
  return {
    subject: t.oggetto,
    textContent: [ciao, '', ...t.righe, '', ...(link ? [`${t.pulsante}: ${link}`, ''] : []), t.piede, '', 'Weddiny', `Informativa privacy: ${sito()}/privacy/`].join('\n'),
    htmlContent: `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>${html(t.oggetto)}</title></head>
<body style="margin:0;background:#FFFBED"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;${stile}"><tr><td>
<p style="margin:0 0 32px;font-family:Georgia,serif;font-size:28px;color:#6B163E">Weddiny</p>
<p style="margin:0 0 16px">${html(ciao)}</p>
${t.righe.map((r) => `<p style="margin:0 0 24px">${html(r)}</p>`).join('\n')}
${link ? `<p style="margin:0 0 24px"><a href="${html(link)}" style="display:inline-block;padding:16px 28px;border-radius:26px;background:#6B163E;color:#FFFBED;font-weight:bold;text-decoration:none">${html(t.pulsante)}</a></p>
<p style="margin:0 0 24px;font-size:14px;color:#6A4743">Se il pulsante non funziona copiate questo indirizzo nel browser:<br><a href="${html(link)}" style="color:#6B163E;word-break:break-all">${html(link)}</a></p>` : ''}
<p style="margin:0;padding-top:24px;border-top:1px solid #E6D8C8;font-size:14px;color:#6A4743">${html(t.piede)}<br><a href="${html(sito())}/privacy/" style="color:#6A4743">Informativa privacy</a></p>
</td></tr></table></td></tr></table></body></html>`,
  };
}

export const manda = (tipo, c) => chiamaBrevo('POST', '/smtp/email', {
  sender: { name: 'Weddiny', email: env('EMAIL_MITTENTE') },
  ...(env('EMAIL_RISPOSTE') ? { replyTo: { email: env('EMAIL_RISPOSTE') } } : {}),
  to: [{ email: c.email }],
  tags: [tipo],
  ...componi(tipo, c),
});

/**
 * Dopo il passo 1: manda l'email di conferma. Restituisce vero se la coppia deve controllare la posta.
 * Se Brevo non risponde l'iscrizione resta valida: la prossima volta che rimandano il form si riprova.
 */
export async function chiediConferma(id) {
  if (!postaAttiva()) return false;
  try {
    const [c] = await chiamaSupabase('POST', '/rest/v1/rpc/prenota_conferma', { p_coppia: id });
    if (!c) return true; // ne è partita una da meno di un'ora
    try {
      await manda(c.confermata ? 'giaConfermata' : 'conferma', c);
      return true;
    } catch (err) {
      await chiamaSupabase('PATCH', `/rest/v1/coppie?id=eq.${id}`, { conferma_inviata_il: null });
      throw err;
    }
  } catch (err) {
    console.error('[Weddiny] Email di conferma non partita:', err.message);
    return false;
  }
}
