-- =====================================================================
-- Carteira de IA: devolve a leitura do proprio colaborador
-- =====================================================================
-- Causa (medida no DB Drift Check da main em 1df43fb, 30/12):
--   A migration 20261229100000_carteira_de_ia_conforme_decisoes.sql dropou
--   as policies abaixo e recriou SO as "_admin":
--     ia_credito_colaborador_self   (20261215234500:844)
--     ia_credito_lancamento_self    (20261215234500:857)
--     ia_credito_pedido_extra_self  (20261215234500:864)
--   Resultado: o colaborador comum perdeu a leitura do proprio cadastro,
--   dos proprios lancamentos e dos proprios pedidos de credito extra. A
--   carteira passou a funcionar so para gestor_ti/gestor_venda/admin.
--
-- Por que o DB Drift acusou: o script scripts/ci/db-policy-tenant.mjs mantem
-- essas cinco policies na lista "legado" de scripts/ci/policy-tenant-baseline.json.
-- Quando a policy some do banco, excecoesOrfas() reprova ("remova a linha").
-- As cinco "_admin" continuam no legado de proposito: elas liberam leitura por
-- ia_credito_ve_painel() e nao mencionam dono da linha (workspace_id/user_id),
-- porque a carteira NAO e multi-inquilino - o dono e dp_colaborador_id.
--
-- O que esta migration faz: recria as tres "_self" com o predicado original
-- (auth.uid() amarrado ao colaborador da propria linha). Isso devolve acesso
-- ao dono da linha sem reabrir nada: nenhuma delas usa is_workspace_admin.
-- =====================================================================

DROP POLICY IF EXISTS ia_credito_colaborador_self ON public.ia_credito_colaborador;
CREATE POLICY ia_credito_colaborador_self ON public.ia_credito_colaborador
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS ia_credito_lancamento_self ON public.ia_credito_lancamento;
CREATE POLICY ia_credito_lancamento_self ON public.ia_credito_lancamento
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.ia_credito_colaborador c
     WHERE c.dp_colaborador_id = ia_credito_lancamento.dp_colaborador_id
       AND c.user_id = (SELECT auth.uid())
  ));

DROP POLICY IF EXISTS ia_credito_pedido_extra_self ON public.ia_credito_pedido_extra;
CREATE POLICY ia_credito_pedido_extra_self ON public.ia_credito_pedido_extra
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.ia_credito_colaborador c
     WHERE c.dp_colaborador_id = ia_credito_pedido_extra.dp_colaborador_id
       AND c.user_id = (SELECT auth.uid())
  ));

-- As tres voltaram: retira do baseline para nao virarem excecao morta.
-- Script (se necessario): node scripts/ci/db-policy-tenant.mjs --rows <rows.json> --baseline-out