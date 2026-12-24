-- Recupera tabelas ia_creditos que existiam apenas em producao (nenhuma migration do repo as criava).
-- Origem: introspecao de pg_class/pg_attribute/pg_constraint/pg_indexes/pg_policy.

create table if not exists public.ia_credito_colaborador (
  "dp_colaborador_id" text not null,
  "user_id" uuid,
  "email_corporativo" text not null,
  "cargo" text,
  "ativo" boolean default true not null,
  "origem_evento_id" text,
  "identificado_por" text default 'evento_email'::text not null,
  "criado_em" timestamp with time zone default now() not null,
  "atualizado_em" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_colaborador_identificado_por_check' and conrelid = 'public.ia_credito_colaborador'::regclass) then
    alter table public.ia_credito_colaborador add constraint "ia_credito_colaborador_identificado_por_check" CHECK ((identificado_por = ANY (ARRAY['evento_email'::text, 'manual'::text])));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_colaborador_pkey' and conrelid = 'public.ia_credito_colaborador'::regclass) then
    alter table public.ia_credito_colaborador add constraint "ia_credito_colaborador_pkey" PRIMARY KEY (dp_colaborador_id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_colaborador_user_id_fkey' and conrelid = 'public.ia_credito_colaborador'::regclass) then
    alter table public.ia_credito_colaborador add constraint "ia_credito_colaborador_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
  end if;
end $mig$;
create unique index if not exists ux_ia_credito_colaborador_user ON public.ia_credito_colaborador USING btree (user_id) WHERE (user_id IS NOT NULL);
create unique index if not exists ux_ia_credito_colaborador_email_ativo ON public.ia_credito_colaborador USING btree (lower(email_corporativo)) WHERE ativo;
alter table public.ia_credito_colaborador enable row level security;
drop policy if exists "ia_credito_colaborador_admin" on public.ia_credito_colaborador;
create policy "ia_credito_colaborador_admin" on public.ia_credito_colaborador for select to "authenticated" using (is_workspace_admin(auth.uid()));
drop policy if exists "ia_credito_colaborador_self" on public.ia_credito_colaborador;
create policy "ia_credito_colaborador_self" on public.ia_credito_colaborador for select to "authenticated" using ((user_id = auth.uid()));
grant select, insert, update, delete on public.ia_credito_colaborador to authenticated;
grant all on public.ia_credito_colaborador to service_role;

create table if not exists public.ia_credito_evento_processado (
  "evento_id" text not null,
  "tipo" text not null,
  "efeito" jsonb default '{}'::jsonb not null,
  "processado_em" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_evento_processado_pkey' and conrelid = 'public.ia_credito_evento_processado'::regclass) then
    alter table public.ia_credito_evento_processado add constraint "ia_credito_evento_processado_pkey" PRIMARY KEY (evento_id);
  end if;
end $mig$;
alter table public.ia_credito_evento_processado enable row level security;
drop policy if exists "ia_credito_evento_processado_nada" on public.ia_credito_evento_processado;
create policy "ia_credito_evento_processado_nada" on public.ia_credito_evento_processado for select to "authenticated" using (false);
grant select, insert, update, delete on public.ia_credito_evento_processado to authenticated;
grant all on public.ia_credito_evento_processado to service_role;

create table if not exists public.ia_credito_lancamento (
  "seq" bigint not null,
  "id" uuid default gen_random_uuid() not null,
  "dp_colaborador_id" text not null,
  "tipo" text not null,
  "tokens" bigint not null,
  "sistema_origem" text,
  "funcao" text,
  "agente_id" uuid,
  "referencia" text,
  "modelo" text,
  "custo_usd" numeric(14,6),
  "competencia" date,
  "hash_anterior" text,
  "hash" text,
  "criado_em" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_lancamento_dp_colaborador_id_fkey' and conrelid = 'public.ia_credito_lancamento'::regclass) then
    alter table public.ia_credito_lancamento add constraint "ia_credito_lancamento_dp_colaborador_id_fkey" FOREIGN KEY (dp_colaborador_id) REFERENCES ia_credito_colaborador(dp_colaborador_id) ON DELETE RESTRICT;
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_lancamento_pkey' and conrelid = 'public.ia_credito_lancamento'::regclass) then
    alter table public.ia_credito_lancamento add constraint "ia_credito_lancamento_pkey" PRIMARY KEY (id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_lancamento_seq_key' and conrelid = 'public.ia_credito_lancamento'::regclass) then
    alter table public.ia_credito_lancamento add constraint "ia_credito_lancamento_seq_key" UNIQUE (seq);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_lancamento_tipo_check' and conrelid = 'public.ia_credito_lancamento'::regclass) then
    alter table public.ia_credito_lancamento add constraint "ia_credito_lancamento_tipo_check" CHECK ((tipo = ANY (ARRAY['renovacao_mensal'::text, 'venda'::text, 'estorno_venda'::text, 'consumo'::text, 'credito_extra'::text, 'ajuste'::text])));
  end if;
end $mig$;
create unique index if not exists ux_ia_credito_lancamento_idempotencia ON public.ia_credito_lancamento USING btree (tipo, dp_colaborador_id, referencia) WHERE (referencia IS NOT NULL);
create index if not exists ix_ia_credito_lancamento_extrato ON public.ia_credito_lancamento USING btree (dp_colaborador_id, criado_em DESC);
create index if not exists ix_ia_credito_lancamento_sistema ON public.ia_credito_lancamento USING btree (sistema_origem, funcao, criado_em DESC);
alter table public.ia_credito_lancamento enable row level security;
drop policy if exists "ia_credito_lancamento_admin" on public.ia_credito_lancamento;
create policy "ia_credito_lancamento_admin" on public.ia_credito_lancamento for select to "authenticated" using (is_workspace_admin(auth.uid()));
drop policy if exists "ia_credito_lancamento_self" on public.ia_credito_lancamento;
create policy "ia_credito_lancamento_self" on public.ia_credito_lancamento for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM ia_credito_colaborador c
  WHERE ((c.dp_colaborador_id = ia_credito_lancamento.dp_colaborador_id) AND (c.user_id = auth.uid())))));
grant select, insert, update, delete on public.ia_credito_lancamento to authenticated;
grant all on public.ia_credito_lancamento to service_role;

create table if not exists public.ia_credito_pedido_extra (
  "id" uuid default gen_random_uuid() not null,
  "dp_colaborador_id" text not null,
  "tokens_solicitados" bigint not null,
  "motivo" text not null,
  "situacao" text default 'pendente'::text not null,
  "decidido_por" uuid,
  "decidido_em" timestamp with time zone,
  "decisao_motivo" text,
  "lancamento_id" uuid,
  "criado_em" timestamp with time zone default now() not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_pedido_extra_decidido_por_fkey' and conrelid = 'public.ia_credito_pedido_extra'::regclass) then
    alter table public.ia_credito_pedido_extra add constraint "ia_credito_pedido_extra_decidido_por_fkey" FOREIGN KEY (decidido_por) REFERENCES auth.users(id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_pedido_extra_dp_colaborador_id_fkey' and conrelid = 'public.ia_credito_pedido_extra'::regclass) then
    alter table public.ia_credito_pedido_extra add constraint "ia_credito_pedido_extra_dp_colaborador_id_fkey" FOREIGN KEY (dp_colaborador_id) REFERENCES ia_credito_colaborador(dp_colaborador_id) ON DELETE RESTRICT;
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_pedido_extra_lancamento_id_fkey' and conrelid = 'public.ia_credito_pedido_extra'::regclass) then
    alter table public.ia_credito_pedido_extra add constraint "ia_credito_pedido_extra_lancamento_id_fkey" FOREIGN KEY (lancamento_id) REFERENCES ia_credito_lancamento(id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_pedido_extra_pkey' and conrelid = 'public.ia_credito_pedido_extra'::regclass) then
    alter table public.ia_credito_pedido_extra add constraint "ia_credito_pedido_extra_pkey" PRIMARY KEY (id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_pedido_extra_situacao_check' and conrelid = 'public.ia_credito_pedido_extra'::regclass) then
    alter table public.ia_credito_pedido_extra add constraint "ia_credito_pedido_extra_situacao_check" CHECK ((situacao = ANY (ARRAY['pendente'::text, 'aprovado'::text, 'recusado'::text])));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_pedido_extra_tokens_solicitados_check' and conrelid = 'public.ia_credito_pedido_extra'::regclass) then
    alter table public.ia_credito_pedido_extra add constraint "ia_credito_pedido_extra_tokens_solicitados_check" CHECK ((tokens_solicitados > 0));
  end if;
end $mig$;
create index if not exists ix_ia_credito_pedido_extra_pendente ON public.ia_credito_pedido_extra USING btree (situacao, criado_em DESC);
alter table public.ia_credito_pedido_extra enable row level security;
drop policy if exists "ia_credito_pedido_extra_admin" on public.ia_credito_pedido_extra;
create policy "ia_credito_pedido_extra_admin" on public.ia_credito_pedido_extra for select to "authenticated" using (is_workspace_admin(auth.uid()));
drop policy if exists "ia_credito_pedido_extra_self" on public.ia_credito_pedido_extra;
create policy "ia_credito_pedido_extra_self" on public.ia_credito_pedido_extra for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM ia_credito_colaborador c
  WHERE ((c.dp_colaborador_id = ia_credito_pedido_extra.dp_colaborador_id) AND (c.user_id = auth.uid())))));
grant select, insert, update, delete on public.ia_credito_pedido_extra to authenticated;
grant all on public.ia_credito_pedido_extra to service_role;

create table if not exists public.ia_credito_regra (
  "id" uuid default gen_random_uuid() not null,
  "carteira_ativa" boolean default false not null,
  "cota_mensal_padrao_tokens" bigint default 0 not null,
  "cota_por_cargo" jsonb default '{}'::jsonb not null,
  "excecoes" jsonb default '{}'::jsonb not null,
  "venda_x_reais" numeric(14,2) default 0 not null,
  "venda_closer_tokens" bigint default 0 not null,
  "venda_sdr_tokens" bigint default 0 not null,
  "provedor" text,
  "modelo" text,
  "teto_acumulo_tokens" bigint,
  "criado_por" uuid,
  "criado_em" timestamp with time zone default now() not null,
  "motivo" text default 'versao inicial'::text not null
);
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_regra_cota_mensal_padrao_tokens_check' and conrelid = 'public.ia_credito_regra'::regclass) then
    alter table public.ia_credito_regra add constraint "ia_credito_regra_cota_mensal_padrao_tokens_check" CHECK ((cota_mensal_padrao_tokens >= 0));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_regra_criado_por_fkey' and conrelid = 'public.ia_credito_regra'::regclass) then
    alter table public.ia_credito_regra add constraint "ia_credito_regra_criado_por_fkey" FOREIGN KEY (criado_por) REFERENCES auth.users(id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_regra_pkey' and conrelid = 'public.ia_credito_regra'::regclass) then
    alter table public.ia_credito_regra add constraint "ia_credito_regra_pkey" PRIMARY KEY (id);
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_regra_teto_acumulo_tokens_check' and conrelid = 'public.ia_credito_regra'::regclass) then
    alter table public.ia_credito_regra add constraint "ia_credito_regra_teto_acumulo_tokens_check" CHECK (((teto_acumulo_tokens IS NULL) OR (teto_acumulo_tokens >= 0)));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_regra_venda_closer_tokens_check' and conrelid = 'public.ia_credito_regra'::regclass) then
    alter table public.ia_credito_regra add constraint "ia_credito_regra_venda_closer_tokens_check" CHECK ((venda_closer_tokens >= 0));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_regra_venda_sdr_tokens_check' and conrelid = 'public.ia_credito_regra'::regclass) then
    alter table public.ia_credito_regra add constraint "ia_credito_regra_venda_sdr_tokens_check" CHECK ((venda_sdr_tokens >= 0));
  end if;
end $mig$;
do $mig$ begin
  if not exists (select 1 from pg_constraint where conname = 'ia_credito_regra_venda_x_reais_check' and conrelid = 'public.ia_credito_regra'::regclass) then
    alter table public.ia_credito_regra add constraint "ia_credito_regra_venda_x_reais_check" CHECK ((venda_x_reais >= (0)::numeric));
  end if;
end $mig$;
create index if not exists ix_ia_credito_regra_vigente ON public.ia_credito_regra USING btree (criado_em DESC);
alter table public.ia_credito_regra enable row level security;
drop policy if exists "ia_credito_regra_admin" on public.ia_credito_regra;
create policy "ia_credito_regra_admin" on public.ia_credito_regra for select to "authenticated" using (is_workspace_admin(auth.uid()));
grant select, insert, update, delete on public.ia_credito_regra to authenticated;
grant all on public.ia_credito_regra to service_role;
