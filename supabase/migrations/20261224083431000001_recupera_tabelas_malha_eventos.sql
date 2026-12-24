-- Recupera tabelas malha_eventos que existiam apenas em producao (nenhuma migration do repo as criava).
-- Origem: introspecao de pg_class/pg_attribute/pg_constraint/pg_indexes/pg_policy.

create table if not exists public.agent_configs (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "description" text,
  "system_prompt" text,
  "model" text,
  "provider" text,
  "temperature" numeric default 0.7,
  "max_tokens" integer default 2000,
  "tools" jsonb default '[]'::jsonb,
  "metadata" jsonb default '{}'::jsonb,
  "status" text default 'active'::text,
  "workspace_id" uuid,
  "created_by" uuid,
  "agent_id" uuid,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'agent_configs_agent_id_fkey' and conrelid = 'public.agent_configs'::regclass) then
    alter table public.agent_configs add constraint "agent_configs_agent_id_fkey" FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL;
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'agent_configs_created_by_fkey' and conrelid = 'public.agent_configs'::regclass) then
    alter table public.agent_configs add constraint "agent_configs_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'agent_configs_pkey' and conrelid = 'public.agent_configs'::regclass) then
    alter table public.agent_configs add constraint "agent_configs_pkey" PRIMARY KEY (id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'agent_configs_workspace_id_fkey' and conrelid = 'public.agent_configs'::regclass) then
    alter table public.agent_configs add constraint "agent_configs_workspace_id_fkey" FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
  end if;
end $mig$;
create index if not exists idx_agent_configs_agent_id_fk ON public.agent_configs USING btree (agent_id);
create index if not exists idx_agent_configs_created_by_fk ON public.agent_configs USING btree (created_by);
create index if not exists idx_agent_configs_workspace_id_fk ON public.agent_configs USING btree (workspace_id);
alter table public.agent_configs enable row level security;
drop policy if exists "agent_configs_all" on public.agent_configs;
create policy "agent_configs_all" on public.agent_configs for all to "authenticated" using ((workspace_id IN ( SELECT workspaces.id
   FROM workspaces
  WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))) with check ((workspace_id IN ( SELECT workspaces.id
   FROM workspaces
  WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid)))));
grant select, insert, update, delete on public.agent_configs to authenticated;
grant all on public.agent_configs to service_role;

create table if not exists public.datahub_sync_state (
  "id" uuid default gen_random_uuid() not null,
  "source_db" text not null,
  "source_table" text not null,
  "records_total" integer default 0 not null,
  "records_synced" integer default 0 not null,
  "last_sync_at" timestamp with time zone,
  "next_sync_at" timestamp with time zone,
  "status" text default 'pending'::text not null,
  "enabled" boolean default true not null,
  "error" text,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'datahub_sync_state_origem_unica' and conrelid = 'public.datahub_sync_state'::regclass) then
    alter table public.datahub_sync_state add constraint "datahub_sync_state_origem_unica" UNIQUE (source_db, source_table);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'datahub_sync_state_pkey' and conrelid = 'public.datahub_sync_state'::regclass) then
    alter table public.datahub_sync_state add constraint "datahub_sync_state_pkey" PRIMARY KEY (id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'datahub_sync_state_status_check' and conrelid = 'public.datahub_sync_state'::regclass) then
    alter table public.datahub_sync_state add constraint "datahub_sync_state_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'syncing'::text, 'synced'::text, 'failed'::text, 'partial'::text])));
  end if;
end $mig$;
create index if not exists datahub_sync_state_agenda_idx ON public.datahub_sync_state USING btree (enabled, next_sync_at) WHERE enabled;
drop trigger if exists "datahub_sync_state_touch" on public.datahub_sync_state;
CREATE TRIGGER datahub_sync_state_touch BEFORE UPDATE ON public.datahub_sync_state FOR EACH ROW EXECUTE FUNCTION tg_datahub_sync_state_touch();
alter table public.datahub_sync_state enable row level security;
drop policy if exists "datahub_sync_state_leitura" on public.datahub_sync_state;
create policy "datahub_sync_state_leitura" on public.datahub_sync_state for select to "authenticated" using (true);
grant select, insert, update, delete on public.datahub_sync_state to authenticated;
grant all on public.datahub_sync_state to service_role;

create table if not exists public.evento_inbox (
  "evento_id" uuid not null,
  "tipo" text not null,
  "origem" text,
  "ocorrido_em" timestamp with time zone,
  "ids" jsonb default '{}'::jsonb not null,
  "dados" jsonb default '{}'::jsonb not null,
  "recebido_em" timestamp with time zone default now() not null,
  "processado_em" timestamp with time zone
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'evento_inbox_pkey' and conrelid = 'public.evento_inbox'::regclass) then
    alter table public.evento_inbox add constraint "evento_inbox_pkey" PRIMARY KEY (evento_id);
  end if;
end $mig$;
create index if not exists evento_inbox_tipo_idx ON public.evento_inbox USING btree (tipo, recebido_em);
alter table public.evento_inbox enable row level security;
grant select, insert, update, delete on public.evento_inbox to authenticated;
grant all on public.evento_inbox to service_role;
