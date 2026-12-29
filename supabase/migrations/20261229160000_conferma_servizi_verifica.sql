-- Weddiny · allineamento al documento di revisione
--
-- 1. passo 1 con solo nome ed email: cognome e telefono non sono più obbligatori
-- 2. servizi cercati, provenienza dell'iscrizione, conferma dell'indirizzo email
-- 3. area privata: per vedere i dati serve anche la verifica in due passi
--
-- ORDINE DI PUBBLICAZIONE: prima "config push" (accende la verifica in due passi), poi questa migrazione, poi il deploy.

-- ---------- 1 e 2 · Colonne ----------

alter table public.coppie
  alter column cognome drop not null,
  alter column telefono drop not null,
  add column servizi text[] not null default '{}',           -- codici di js/regole.js
  add column provenienza jsonb,                              -- { canale, mezzo, campagna, contenuto } dal link di arrivo, solo la prima volta
  add column conferma_inviata_il timestamptz,                -- ultima email di conferma mandata. Vuoto = mai chiesta
  add column email_confermata_il timestamptz,
  add column promemoria_inviato_il timestamptz;              -- ne parte uno solo

alter table public.consensi drop constraint consensi_tipo_check;
alter table public.consensi add constraint consensi_tipo_check check (tipo in ('privacy', 'email', 'ricontatto', 'fornitori', 'conferma'));

-- ---------- Funzioni usate dal server della landing ----------

drop function public.registra_iscrizione(text, text, text, text, jsonb);
create function public.registra_iscrizione(p_nome text, p_email text, p_consensi jsonb, p_provenienza jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.coppie as c (nome, email, provenienza)
  values (p_nome, lower(p_email), p_provenienza)
  on conflict (email) do update set
    nome = excluded.nome, provenienza = coalesce(c.provenienza, excluded.provenienza), ultimo_invio_il = now()
  returning id into v_id;

  perform public.registra_consensi(v_id, p_consensi);
  return v_id;
end $$;

-- Le risposte lasciate vuote (null) non cancellano quelle già salvate
drop function public.registra_dettagli(text, date, boolean, text, text, text, text, text[], jsonb);
create function public.registra_dettagli(
  p_email text, p_telefono text, p_data date, p_data_non_decisa boolean, p_citta text, p_invitati text,
  p_budget text, p_location text, p_servizi text[], p_stili text[], p_consensi jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  update public.coppie set
    passo2_il = now(),
    ultimo_invio_il = now(),
    telefono = coalesce(p_telefono, telefono),
    data_matrimonio = case when p_data_non_decisa then null else coalesce(p_data, data_matrimonio) end,
    data_non_decisa = case when p_data_non_decisa then true when p_data is not null then false else data_non_decisa end,
    citta = coalesce(nullif(p_citta, ''), citta),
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

-- Prenota l'invio dell'email di conferma. Non restituisce niente se ne è partita una da meno di un'ora:
-- così nessuno può riempire di email la casella di un altro rimandando il form.
create function public.prenota_conferma(p_coppia uuid)
returns table (id uuid, nome text, email text, confermata boolean) language sql security invoker set search_path = '' as $$
  update public.coppie c set conferma_inviata_il = now()
  where c.id = p_coppia and (c.conferma_inviata_il is null or c.conferma_inviata_il < now() - interval '1 hour')
  returning c.id, c.nome, c.email, c.email_confermata_il is not null;
$$;

-- Prenota i promemoria: solo a chi non ha confermato dopo un giorno, una volta sola, e non oltre la scadenza del link
create function public.prenota_promemoria(p_quanti int)
returns table (id uuid, nome text, email text) language sql security invoker set search_path = '' as $$
  update public.coppie c set promemoria_inviato_il = now()
  where c.id in (
    select x.id from public.coppie x
    where x.email_confermata_il is null and x.promemoria_inviato_il is null
      and x.conferma_inviata_il between now() - interval '7 days' and now() - interval '24 hours'
    order by x.conferma_inviata_il limit p_quanti for update skip locked
  )
  returning c.id, c.nome, c.email;
$$;

-- La coppia ha aperto il link ricevuto via email. La prima volta resta scritta nel registro dei consensi.
create function public.conferma_email(p_coppia uuid)
returns table (nome text, email text, ricontatto boolean, passo2 boolean) language plpgsql security invoker set search_path = '' as $$
begin
  update public.coppie c set email_confermata_il = now() where c.id = p_coppia and c.email_confermata_il is null;
  if found then
    insert into public.consensi (coppia, tipo, dato, testo)
    values (p_coppia, 'conferma', true, 'Indirizzo confermato con il link ricevuto via email');
  end if;
  return query select c.nome, c.email, c.consenso_ricontatto, c.passo2_il is not null from public.coppie c where c.id = p_coppia;
end $$;

revoke all on function
  public.registra_iscrizione(text, text, jsonb, jsonb),
  public.registra_dettagli(text, text, date, boolean, text, text, text, text, text[], text[], jsonb),
  public.prenota_conferma(uuid),
  public.prenota_promemoria(int),
  public.conferma_email(uuid)
from public, anon, authenticated;
grant execute on function
  public.registra_iscrizione(text, text, jsonb, jsonb),
  public.registra_dettagli(text, text, date, boolean, text, text, text, text, text[], text[], jsonb),
  public.prenota_conferma(uuid),
  public.prenota_promemoria(int),
  public.conferma_email(uuid)
to service_role;

-- ---------- Brevo: anche i dati nuovi fanno tornare la coppia "da mandare" ----------
-- La conferma conta perché decide chi sta nella lista Newsletter (api/_crm.js).

drop trigger da_mandare_a_brevo on public.coppie;
create trigger da_mandare_a_brevo before update on public.coppie
for each row when (
  (old.nome, old.cognome, old.telefono, old.data_matrimonio, old.data_non_decisa, old.citta, old.invitati, old.budget,
   old.location, old.servizi, old.stili, old.consenso_email, old.consenso_ricontatto, old.consenso_fornitori,
   old.conferma_inviata_il is null, old.email_confermata_il is null)
  is distinct from
  (new.nome, new.cognome, new.telefono, new.data_matrimonio, new.data_non_decisa, new.citta, new.invitati, new.budget,
   new.location, new.servizi, new.stili, new.consenso_email, new.consenso_ricontatto, new.consenso_fornitori,
   new.conferma_inviata_il is null, new.email_confermata_il is null)
) execute function privato.da_mandare_a_brevo();

-- ---------- 3 · Verifica in due passi ----------
-- "aal2" vuol dire che in questo accesso la persona ha dato password e codice dell'app. Con la sola password non si vede niente.

create or replace function privato.e_membro()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    and exists (select 1 from public.membri where utente = (select auth.uid()));
$$;
