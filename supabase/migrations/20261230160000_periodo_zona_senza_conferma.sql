-- Weddiny · due modifiche del 30/12/2026
--
-- 1. periodo e zona del matrimonio passano dal secondo al primo passo del form
-- 2. niente più email di verifica: l'indirizzo si controlla nel form (api/_indirizzo.js), senza scrivere a nessuno
--
-- zona    codice di js/regole.js. La chiede il primo passo ed è obbligatoria nel form, ma qui può essere vuota:
--         chi si è iscritto prima non l'ha mai indicata.
-- citta   il vecchio campo libero: il form non lo scrive più, resta per le coppie che l'avevano compilato.
--
-- ORDINE DI PUBBLICAZIONE: questa migrazione e poi subito il deploy. In mezzo il form dà errore.

-- ---------- 1 · Periodo e zona ----------

alter table public.coppie add column zona text;

-- Passo 1: periodo e zona valgono sempre quelli dell'ultimo invio
drop function public.registra_iscrizione(text, text, jsonb, jsonb);
create function public.registra_iscrizione(
  p_nome text, p_email text, p_data date, p_data_non_decisa boolean, p_zona text, p_consensi jsonb, p_provenienza jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.coppie as c (nome, email, data_matrimonio, data_non_decisa, zona, provenienza)
  values (p_nome, lower(p_email), case when p_data_non_decisa then null else p_data end, p_data_non_decisa, p_zona, p_provenienza)
  on conflict (email) do update set
    nome = excluded.nome, data_matrimonio = excluded.data_matrimonio, data_non_decisa = excluded.data_non_decisa, zona = excluded.zona,
    provenienza = coalesce(c.provenienza, excluded.provenienza), ultimo_invio_il = now()
  returning id into v_id;

  perform public.registra_consensi(v_id, p_consensi);
  return v_id;
end $$;

-- Passo 2: le risposte lasciate vuote (null) non cancellano quelle già salvate
drop function public.registra_dettagli(text, text, date, boolean, text, text, text, text, text[], text[], jsonb);
create function public.registra_dettagli(
  p_email text, p_telefono text, p_invitati text, p_budget text, p_location text, p_servizi text[], p_stili text[], p_consensi jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  update public.coppie set
    passo2_il = now(),
    ultimo_invio_il = now(),
    telefono = coalesce(p_telefono, telefono),
    invitati = coalesce(p_invitati, invitati),
    budget = coalesce(p_budget, budget),
    location = coalesce(p_location, location),
    servizi = case when cardinality(coalesce(p_servizi, '{}')) > 0 then p_servizi else servizi end,
    stili = case when cardinality(coalesce(p_stili, '{}')) > 0 then p_stili else stili end
  where email = lower(p_email)
  returning id into v_id;

  if v_id is null then raise exception 'coppia non trovata' using errcode = 'P0002'; end if;
  perform public.registra_consensi(v_id, p_consensi);
  return v_id;
end $$;

revoke all on function
  public.registra_iscrizione(text, text, date, boolean, text, jsonb, jsonb),
  public.registra_dettagli(text, text, text, text, text, text[], text[], jsonb)
from public, anon, authenticated;
grant execute on function
  public.registra_iscrizione(text, text, date, boolean, text, jsonb, jsonb),
  public.registra_dettagli(text, text, text, text, text, text[], text[], jsonb)
to service_role;

-- La zona sta anche su Brevo: se cambia, la coppia torna "da mandare"
drop trigger da_mandare_a_brevo on public.coppie;
create trigger da_mandare_a_brevo before update on public.coppie
for each row when (
  (old.nome, old.cognome, old.telefono, old.data_matrimonio, old.data_non_decisa, old.zona, old.citta, old.invitati, old.budget,
   old.location, old.servizi, old.stili, old.consenso_email, old.consenso_ricontatto, old.consenso_fornitori)
  is distinct from
  (new.nome, new.cognome, new.telefono, new.data_matrimonio, new.data_non_decisa, new.zona, new.citta, new.invitati, new.budget,
   new.location, new.servizi, new.stili, new.consenso_email, new.consenso_ricontatto, new.consenso_fornitori)
) execute function privato.da_mandare_a_brevo();

-- ---------- 2 · Via la verifica dell'indirizzo via email ----------
-- Online non è mai stata accesa: queste colonne sono vuote e nel registro non ci sono righe di tipo "conferma".
-- Se ce ne fossero, il controllo su "consensi" ferma la migrazione invece di perderle.

drop function public.prenota_conferma(uuid);
drop function public.prenota_promemoria(int);
drop function public.conferma_email(uuid);

alter table public.coppie
  drop column conferma_inviata_il,
  drop column email_confermata_il,
  drop column promemoria_inviato_il;

alter table public.consensi drop constraint consensi_tipo_check;
alter table public.consensi add constraint consensi_tipo_check check (tipo in ('privacy', 'email', 'ricontatto', 'fornitori'));
