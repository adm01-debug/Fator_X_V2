-- Tabelas com RLS ligado e nenhuma policy já negam tudo a anon/authenticated, mas isso é
-- implícito: não dá para distinguir de "esqueceram a policy". A negação passa a ser declarada.
-- Não muda acesso: service_role e o dono das tabelas continuam ignorando RLS.
do $$
declare
  alvo text;
  rel regclass;
begin
  foreach alvo in array array[
    'evento_destino', 'evento_entrega', 'evento_inbox', 'evento_outbox', 'platform_admins',
    'rate_limit_hits', 'security_config', 'trace_events_v2', 'user_filter_preferences_old'
  ] loop
    rel := to_regclass('public.' || alvo);
    if rel is not null
       and (select c.relrowsecurity from pg_class c where c.oid = rel)
       and not exists (select 1 from pg_policy p where p.polrelid = rel) then
      execute format(
        'create policy sem_acesso_pela_api on %s for all to anon, authenticated using (false) with check (false)',
        rel
      );
    end if;
  end loop;
end $$;
