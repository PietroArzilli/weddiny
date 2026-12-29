-- Weddiny · database dell'area privata
--
-- coppie    una riga per coppia iscritta (l'email è unica)
-- consensi  registro dei consensi: ogni sì e ogni revoca, con data e testo mostrato
-- note      appunti del team su una coppia
-- membri    chi può entrare nell'area privata
--
-- Il form della landing scrive solo con le due funzioni registra_*, chiamate dal server.
-- Dal browser si legge e si scrive solo se si è in "membri" (regole RLS in fondo).

create table public.membri (
  utente uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 60),
  email text not null,
  creato_il timestamptz not null default now()
);

create table public.coppie (
  id uuid primary key default gen_random_uuid(),
  creata_il timestamptz not null default now(),
  ultimo_invio_il timestamptz not null default now(),

  -- passo 1
  nome text not null,
  cognome text not null,
  email text not null unique check (email = lower(email)),
  telefono text not null,

  -- passo 2: i codici di invitati, budget, location e stili sono i "value" di js/regole.js
  passo2_il timestamptz,
  data_matrimonio date,                       -- sempre il giorno 1 del mese scelto
  data_non_decisa boolean not null default false,
  citta text,
  invitati text,
  budget text,
  location text,
  stili text[] not null default '{}',

  -- situazione attuale dei consensi; la storia è in "consensi"
  consenso_email boolean not null default false,
  consenso_ricontatto boolean not null default false,
  consenso_fornitori boolean not null default false,

  stato text not null default 'nuova' check (stato in ('nuova', 'contattata', 'in_corso', 'chiusa'))
);
create index coppie_creata_il on public.coppie (creata_il desc);

create table public.consensi (
  id bigint generated always as identity primary key,
  coppia uuid not null references public.coppie (id) on delete cascade,
  tipo text not null check (tipo in ('privacy', 'email', 'ricontatto', 'fornitori')),
  dato boolean not null,                      -- vero = dato, falso = revocato
  testo text not null,                        -- il testo della casella, oppure il motivo della revoca
  registrato_il timestamptz not null default now(),
  registrato_da uuid references public.membri (utente) on delete set null -- vuoto = arrivato dal form
);
create index consensi_coppia on public.consensi (coppia, registrato_il desc);

create table public.note (
  id bigint generated always as identity primary key,
  coppia uuid not null references public.coppie (id) on delete cascade,
  autore uuid default auth.uid() references public.membri (utente) on delete set null,
  testo text not null check (length(trim(testo)) between 1 and 4000),
  creata_il timestamptz not null default now()
);
create index note_coppia on public.note (coppia, creata_il desc);

-- ---------- Funzioni usate dal server della landing ----------

-- Registra i consensi dati: p_consensi è { "tipo": "testo della casella" }, solo per le caselle spuntate.
-- Chi non spunta non cancella un sì dato in passato.
create function public.registra_consensi(p_coppia uuid, p_consensi jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.consensi (coppia, tipo, dato, testo)
  select p_coppia, c.key, true, c.value from jsonb_each_text(coalesce(p_consensi, '{}')) c;

  update public.coppie set
    consenso_email = consenso_email or p_consensi ? 'email',
    consenso_ricontatto = consenso_ricontatto or p_consensi ? 'ricontatto',
    consenso_fornitori = consenso_fornitori or p_consensi ? 'fornitori'
  where id = p_coppia;
end $$;

create function public.registra_iscrizione(p_nome text, p_cognome text, p_email text, p_telefono text, p_consensi jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.coppie (nome, cognome, email, telefono)
  values (p_nome, p_cognome, lower(p_email), p_telefono)
  on conflict (email) do update set
    nome = excluded.nome, cognome = excluded.cognome, telefono = excluded.telefono, ultimo_invio_il = now()
  returning id into v_id;

  perform public.registra_consensi(v_id, p_consensi);
  return v_id;
end $$;

-- Le risposte lasciate vuote (null) non cancellano quelle già salvate
create function public.registra_dettagli(
  p_email text, p_data date, p_data_non_decisa boolean, p_citta text, p_invitati text,
  p_budget text, p_location text, p_stili text[], p_consensi jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  update public.coppie set
    passo2_il = now(),
    ultimo_invio_il = now(),
    data_matrimonio = case when p_data_non_decisa then null else coalesce(p_data, data_matrimonio) end,
    data_non_decisa = case when p_data_non_decisa then true when p_data is not null then false else data_non_decisa end,
    citta = coalesce(nullif(p_citta, ''), citta),
    invitati = coalesce(p_invitati, invitati),
    budget = coalesce(p_budget, budget),
    location = coalesce(p_location, location),
    stili = case when cardinality(coalesce(p_stili, '{}')) > 0 then p_stili else stili end
  where email = lower(p_email)
  returning id into v_id;

  if v_id is null then raise exception 'coppia non trovata' using errcode = 'P0002'; end if;
  perform public.registra_consensi(v_id, p_consensi);
  return v_id;
end $$;

-- ---------- Funzioni usate dall'area privata ----------

create schema if not exists privato;
grant usage on schema privato to authenticated;

-- Vero se chi chiama è nel team. "security definer" serve a leggere "membri" senza passare dalle sue stesse regole.
create function privato.e_membro()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membri where utente = (select auth.uid()));
$$;

-- Una coppia chiede di non essere più contattata: spegne il consenso e lo scrive nel registro
create function public.revoca_consenso(p_coppia uuid, p_tipo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not privato.e_membro() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if p_tipo not in ('email', 'ricontatto', 'fornitori') then raise exception 'consenso non valido' using errcode = '22023'; end if;

  update public.coppie set
    consenso_email = consenso_email and p_tipo <> 'email',
    consenso_ricontatto = consenso_ricontatto and p_tipo <> 'ricontatto',
    consenso_fornitori = consenso_fornitori and p_tipo <> 'fornitori'
  where id = p_coppia;
  if not found then raise exception 'coppia non trovata' using errcode = 'P0002'; end if;

  insert into public.consensi (coppia, tipo, dato, testo, registrato_da)
  values (p_coppia, p_tipo, false, 'Revocato su richiesta della coppia', auth.uid());
end $$;

-- ---------- Permessi ----------
-- Si parte da zero e si concede solo quello che serve.

revoke all on public.membri, public.coppie, public.consensi, public.note from public, anon, authenticated;
revoke all on function
  public.registra_consensi(uuid, jsonb),
  public.registra_iscrizione(text, text, text, text, jsonb),
  public.registra_dettagli(text, date, boolean, text, text, text, text, text[], jsonb),
  public.revoca_consenso(uuid, text),
  privato.e_membro()
from public, anon, authenticated;

grant select, insert, update, delete on public.membri, public.coppie, public.consensi, public.note to service_role;
grant execute on function
  public.registra_consensi(uuid, jsonb),
  public.registra_iscrizione(text, text, text, text, jsonb),
  public.registra_dettagli(text, date, boolean, text, text, text, text, text[], jsonb)
to service_role;

grant select on public.membri, public.consensi to authenticated;
grant select, delete on public.coppie to authenticated;
grant update (stato) on public.coppie to authenticated;
grant select, delete on public.note to authenticated;
grant insert (coppia, testo) on public.note to authenticated;
grant execute on function public.revoca_consenso(uuid, text), privato.e_membro() to authenticated;

alter table public.membri enable row level security;
alter table public.coppie enable row level security;
alter table public.consensi enable row level security;
alter table public.note enable row level security;

create policy "il team vede il team" on public.membri for select to authenticated using ((select privato.e_membro()));
create policy "il team vede le coppie" on public.coppie for select to authenticated using ((select privato.e_membro()));
create policy "il team cambia lo stato" on public.coppie for update to authenticated using ((select privato.e_membro())) with check ((select privato.e_membro()));
create policy "il team cancella le coppie" on public.coppie for delete to authenticated using ((select privato.e_membro()));
create policy "il team vede i consensi" on public.consensi for select to authenticated using ((select privato.e_membro()));
create policy "il team vede le note" on public.note for select to authenticated using ((select privato.e_membro()));
create policy "il team scrive note a proprio nome" on public.note for insert to authenticated with check ((select privato.e_membro()) and autore = (select auth.uid()));
create policy "ognuno cancella le sue note" on public.note for delete to authenticated using ((select privato.e_membro()) and autore = (select auth.uid()));
