-- Adoção da metade de ENTRADA da malha de eventos do kit
-- (Promo_Tarefas_Integra-o_Sistemas 0.19.1, `sql/promo_eventos_modelo.sql` §3, §4 e §5).
--
-- Por que: o coordenador pediu no mural (14/12 22:03) a URL de `eventos-inbox` de
-- cada sistema, porque o DP V3 tem "0 destinos" — ninguém informou onde entregar.
-- O Fator X precisa desses eventos para abrir e encerrar a cota de IA por
-- colaborador (ESPEC-CREDITOS-E-AGENTES-POR-CARGO §3.4). Sem esta caixa, o
-- `eventos-inbox` que vem no commit anterior desta série não tem onde gravar.
--
-- Escopo: só o recebedor. `outbox`, `outbox_entregas`, `evento_destinos`,
-- `evento_publicacao_falha`, o despachante e as RPCs de reenfileirar ficam fora
-- desta migration porque o Fator X consome evento nesta etapa, não emite. Se
-- depois precisar publicar, entra o restante do modelo, sem alterar o que está aqui.
--
-- Copiado sem mudança de comportamento: dedup é o `evento_id` único e o
-- recebedor responde 200 sem gravar quando o evento já entrou (`return found`).

create table if not exists public.evento_inbox (
  evento_id     uuid primary key,                      -- trava contra duplicata
  tipo          text not null,
  origem        text,
  ocorrido_em   timestamptz,
  ids           jsonb not null default '{}'::jsonb,
  dados         jsonb not null default '{}'::jsonb,
  recebido_em   timestamptz not null default now(),
  processado_em timestamptz
);
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
create index if not exists evento_inbox_tipo_idx on public.evento_inbox (tipo, recebido_em);

comment on table public.evento_inbox is
  'Caixa de entrada da malha de eventos (kit promo-tarefas). Só service_role grava, via public.eventos_receber. As ações por tipo (cota de IA) entram na migration da carteira de créditos.';

-- Receber (edge `eventos-inbox`, depois de conferir a assinatura HMAC):
-- true = evento novo, false = repetido (a edge responde 200 e não faz nada).
create or replace function public.eventos_receber(
  p_evento_id uuid,
  p_tipo text,
  p_origem text,
  p_ocorrido_em timestamptz,
  p_ids jsonb,
  p_dados jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.evento_inbox (evento_id, tipo, origem, ocorrido_em, ids, dados)
  values (p_evento_id, p_tipo, p_origem, p_ocorrido_em, coalesce(p_ids, '{}'::jsonb), coalesce(p_dados, '{}'::jsonb))
  on conflict (evento_id) do nothing;
  return found;
end;
$$;
<<<<<<< HEAD

revoke all on function public.eventos_receber(uuid, text, text, timestamptz, jsonb, jsonb) from public, anon, authenticated;

=======
revoke all on function public.eventos_receber(uuid, text, text, timestamptz, jsonb, jsonb) from public, anon, authenticated;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
grant execute on function public.eventos_receber(uuid, text, text, timestamptz, jsonb, jsonb) to service_role;

-- Só service_role (edges e gatilhos). O app não lê nem escreve a caixa; um painel
-- de saúde da fila, se vier, entra com o promo-acessos.
alter table public.evento_inbox enable row level security;
<<<<<<< HEAD

revoke all on public.evento_inbox from anon, authenticated;

grant all on public.evento_inbox to service_role;

-- Sem policy para anon/authenticated = nenhuma linha (deny por padrão); service_role ignora RLS.;
=======
revoke all on public.evento_inbox from anon, authenticated;
grant all on public.evento_inbox to service_role;
-- Sem policy para anon/authenticated = nenhuma linha (deny por padrão); service_role ignora RLS.
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
