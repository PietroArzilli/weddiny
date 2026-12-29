-- Weddiny · tiene il conto di quali coppie sono aggiornate su Brevo
--
-- brevo_tipo   il tipo (calda o tiepida) con cui la coppia è stata mandata a Brevo l'ultima volta.
--              Vuoto = da mandare. Se è diverso dal tipo di oggi, l'area privata la rimanda.

alter table public.coppie add column brevo_tipo text check (brevo_tipo in ('calda', 'tiepida'));

-- Quando cambia un dato che sta anche su Brevo, la coppia torna "da mandare". Stato e note non ci vanno.
create function privato.da_mandare_a_brevo()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.brevo_tipo := null;
  return new;
end $$;
revoke all on function privato.da_mandare_a_brevo() from public, anon, authenticated;

create trigger da_mandare_a_brevo before update on public.coppie
for each row when (
  (old.nome, old.cognome, old.telefono, old.data_matrimonio, old.data_non_decisa, old.citta, old.invitati, old.budget,
   old.location, old.stili, old.consenso_email, old.consenso_ricontatto, old.consenso_fornitori)
  is distinct from
  (new.nome, new.cognome, new.telefono, new.data_matrimonio, new.data_non_decisa, new.citta, new.invitati, new.budget,
   new.location, new.stili, new.consenso_email, new.consenso_ricontatto, new.consenso_fornitori)
) execute function privato.da_mandare_a_brevo();
