# Schemas

Schemas internos do Supabase ficam fora da introspecção geral (`_analytics, _realtime, _supavisor, auth, cron, extensions, graphql, graphql_public, net, pg_stat_statements, pgbouncer, pgmq, pgsodium, pgsodium_masks, pgtle, realtime, repack, storage, supabase_functions, supabase_migrations, vault`).

| schema | owner | USAGE para roles da API | comentário |
|---|---|---|---|
| arquivo | postgres | service_role |  |
| internal | postgres | service_role | DICIONARIO_SEMANTICO_SCHEMA_V1 Schema de suporte interno da aplicação. Contém metadados de snapshots WAL e rollback; o procedimento efetivo de recuperação depende da aplicação e não é inferido pelo nome. Base: nome do schema, ownership e objetos presentes no catálogo. |
| public | pg_database_owner | anon, authenticated, service_role | DICIONARIO_SEMANTICO_SCHEMA_V1 Schema principal da aplicação. Contém tabelas e rotinas do produto; o catálogo e as políticas RLS de cada objeto definem seus relacionamentos e acesso. Base: nome do schema, ownership e objetos presentes no catálogo. |
