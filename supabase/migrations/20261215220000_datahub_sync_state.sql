-- DataHub > aba "Sync": estado da sincronizacao de cada tabela de origem.
--
-- O que estava errado, medido no codigo (nao em suposicao):
--   src/components/datahub/DataHubSyncTab.tsx:75,104,120 chama as acoes
--   `sync_status`, `sync_to_cerebro` e `toggle_sync` da edge `datahub-query`.
--   A edge nao tem nenhuma das tres (grep das 15 acoes em
--   supabase/functions/datahub-query/index.ts). Resultado: a aba abria com
--   relatorio vazio e os dois botoes devolviam 400.
--
-- Esta tabela e o estado que a aba le. Uma linha por (origem, tabela).
-- `records_total`/`records_synced` sao medidos na hora por quem escreve
-- (edge ou cron), nao guardados a mao.

create table if not exists public.datahub_sync_state (
  id             uuid primary key default gen_random_uuid(),
  source_db      text not null,
  source_table   text not null,
  records_total  integer not null default 0,
  records_synced integer not null default 0,
  last_sync_at   timestamptz,
  next_sync_at   timestamptz,
  status         text not null default 'pending'
                 check (status in ('pending','syncing','synced','failed','partial')),
  enabled        boolean not null default true,
  error          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint datahub_sync_state_origem_unica unique (source_db, source_table)
);

comment on table public.datahub_sync_state is
  'Estado da sincronizacao de cada tabela de origem lida pelo DataHub (aba Sync).';

create index if not exists datahub_sync_state_agenda_idx
  on public.datahub_sync_state (enabled, next_sync_at)
  where enabled;

create or replace function public.tg_datahub_sync_state_touch()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists datahub_sync_state_touch on public.datahub_sync_state;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
create trigger datahub_sync_state_touch
  before update on public.datahub_sync_state
  for each row execute function public.tg_datahub_sync_state_touch();

alter table public.datahub_sync_state enable row level security;

-- Leitura: qualquer sessao logada (a aba e tela de operacao, nao de segredo).
-- Escrita: so service_role (edge com a chave de servico e cron). Nenhuma policy
-- de INSERT/UPDATE/DELETE para authenticated, entao a escrita nega por padrao.
drop policy if exists datahub_sync_state_leitura on public.datahub_sync_state;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
create policy datahub_sync_state_leitura
  on public.datahub_sync_state
  for select
  to authenticated
  using (true);

grant select on public.datahub_sync_state to authenticated;
<<<<<<< HEAD

grant all on public.datahub_sync_state to service_role;
=======
grant all on public.datahub_sync_state to service_role;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
