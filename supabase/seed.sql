-- Coppie INVENTATE, solo per il database locale (npm run db:azzera). Non finiscono mai online.
do $$
declare
  nomi text[] := array['Giulia','Sara','Martina','Chiara','Elena','Francesca','Alice','Anna','Valentina','Laura','Marco','Luca','Davide','Andrea','Matteo','Simone','Elisa','Irene','Paolo','Silvia','Giorgia','Nicola','Marta','Stefano'];
  cognomi text[] := array['Prova','Esempio','Finta','Demo'];
  citta text[] := array['Lago di Como','Puglia','Toscana','Umbria',null,'Verona'];
  i int; v uuid; c jsonb;
begin
  for i in 1..24 loop
    v := public.registra_iscrizione(nomi[i], cognomi[1 + i % 4], 'coppia' || i || '@example.com', '+3933300000' || lpad(i::text, 2, '0'),
      jsonb_build_object('privacy', 'Testo di prova') || case when i % 2 = 0 then jsonb_build_object('email', 'Testo di prova') else '{}' end);
    if i % 5 <> 0 then
      c := case when i % 3 <> 0 then jsonb_build_object('ricontatto', 'Testo di prova') else '{}'::jsonb end
        || case when i % 4 = 0 then jsonb_build_object('fornitori', 'Testo di prova') else '{}'::jsonb end;
      perform public.registra_dettagli('coppia' || i || '@example.com',
        case when i % 7 = 0 then null else (date_trunc('month', now()) + make_interval(months => 3 + i))::date end, i % 7 = 0,
        citta[1 + i % 6], (array['meno-50','50-100','100-150','oltre-150'])[1 + i % 4], (array['meno-15','15-30','30-50','oltre-50'])[1 + i % 4],
        (array['scelta','cercando','non-ancora'])[1 + i % 3], case i % 3 when 0 then array['classico','mare'] when 1 then array['boho','rustico'] else array['minimal','citta'] end, c);
    end if;
    update public.coppie set creata_il = now() - make_interval(days => i, hours => i * 3) where id = v;
  end loop;
end $$;
