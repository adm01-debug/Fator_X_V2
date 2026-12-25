-- Recupera 3 tabelas que existiam apenas em producao. As demais (evento_inbox,
-- datahub_sync_state, edge_invocations, ia_credito_*) ja voltam na #641.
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
    alter table public.agent_configs add constraint "agent_configs_agent_id_fkey" FOREIGN KEY (agent_id) REFERENCES public.agents(id) ON DELETE SET NULL;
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
    alter table public.agent_configs add constraint "agent_configs_workspace_id_fkey" FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;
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

create table if not exists public.security_config (
  "config_key" text not null,
  "config_value" jsonb default '{}'::jsonb not null,
  "updated_at" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'security_config_pkey' and conrelid = 'public.security_config'::regclass) then
    alter table public.security_config add constraint "security_config_pkey" PRIMARY KEY (config_key);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'security_config_value_is_object' and conrelid = 'public.security_config'::regclass) then
    alter table public.security_config add constraint "security_config_value_is_object" CHECK ((jsonb_typeof(config_value) = 'object'::text));
  end if;
end $mig$;
alter table public.security_config enable row level security;
grant select, insert, update, delete on public.security_config to authenticated;
grant all on public.security_config to service_role;

create table if not exists public.semantic_dictionary (
  "object_key" text not null,
  "object_kind" text not null,
  "schema_name" text not null,
  "relation_name" text,
  "attribute_name" text,
  "owner_name" text,
  "description" text not null,
  "existing_comment" text,
  "catalog_metadata" jsonb default '{}'::jsonb not null,
  "captured_at" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'semantic_dictionary_check' and conrelid = 'public.semantic_dictionary'::regclass) then
    alter table public.semantic_dictionary add constraint "semantic_dictionary_check" CHECK ((((object_kind = 'schema'::text) AND (relation_name IS NULL) AND (attribute_name IS NULL)) OR ((object_kind = 'table'::text) AND (relation_name IS NOT NULL) AND (attribute_name IS NULL)) OR ((object_kind = 'column'::text) AND (relation_name IS NOT NULL) AND (attribute_name IS NOT NULL))));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'semantic_dictionary_object_kind_check' and conrelid = 'public.semantic_dictionary'::regclass) then
    alter table public.semantic_dictionary add constraint "semantic_dictionary_object_kind_check" CHECK ((object_kind = ANY (ARRAY['schema'::text, 'table'::text, 'column'::text])));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'semantic_dictionary_pkey' and conrelid = 'public.semantic_dictionary'::regclass) then
    alter table public.semantic_dictionary add constraint "semantic_dictionary_pkey" PRIMARY KEY (object_key);
  end if;
end $mig$;
alter table public.semantic_dictionary enable row level security;
drop policy if exists "admin_read_dictionary" on public.semantic_dictionary;
create policy "admin_read_dictionary" on public.semantic_dictionary for select to "authenticated" using (is_workspace_admin(auth.uid()));
grant select, insert, update, delete on public.semantic_dictionary to authenticated;
grant all on public.semantic_dictionary to service_role;
