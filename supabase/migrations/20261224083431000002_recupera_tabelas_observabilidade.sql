-- Recupera tabelas observabilidade que existiam apenas em producao (nenhuma migration do repo as criava).
-- Origem: introspecao de pg_class/pg_attribute/pg_constraint/pg_indexes/pg_policy.

create table if not exists public.edge_invocations (
  "id" bigint not null,
  "function_name" text not null,
  "ok" boolean default true not null,
  "status_code" integer,
  "latency_ms" integer,
  "workspace_id" uuid,
  "user_id" uuid,
  "agent_id" uuid,
  "trace_id" text,
  "error_message" text,
  "created_at" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'edge_invocations_pkey' and conrelid = 'public.edge_invocations'::regclass) then
    alter table public.edge_invocations add constraint "edge_invocations_pkey" PRIMARY KEY (id);
  end if;
end $mig$;
create index if not exists idx_edge_invocations_fn_created ON public.edge_invocations USING btree (function_name, created_at DESC);
create index if not exists idx_edge_invocations_user_created ON public.edge_invocations USING btree (user_id, created_at DESC);
create index if not exists idx_edge_invocations_falhas ON public.edge_invocations USING btree (function_name, created_at DESC) WHERE (ok IS FALSE);
alter table public.edge_invocations enable row level security;
drop policy if exists "edge_invocations do proprio usuario" on public.edge_invocations;
create policy "edge_invocations do proprio usuario" on public.edge_invocations for select to "authenticated" using ((user_id = ( SELECT auth.uid() AS uid)));
grant select, insert, update, delete on public.edge_invocations to authenticated;
grant all on public.edge_invocations to service_role;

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
