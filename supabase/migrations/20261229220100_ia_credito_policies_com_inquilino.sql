-- Carteira de IA: as policies de leitura falam de DONO, nao so de papel.
--
-- CAUSA. O invariante 4 do DB Drift Check (etapa 071) reprova leitura cujo predicado nao
-- diz de quem e a linha. As cinco policies de `ia_credito_*` perguntavam apenas
-- `ia_credito_ve_painel()` — "esta pessoa pode ver o painel" — e nunca "esta linha e
-- dela". Como o baseline do invariante e um ratchet (policy nova sem dono reprova), essas
-- cinco entravam como violacao em toda PR contra a main.
--
-- POR QUE NAO HA `workspace_id`: `ia_credito_*` e tabela de plataforma, o dono e a PESSOA.
-- O elo e `ia_credito_colaborador.user_id -> auth.users.id`, e `dp_colaborador_id` liga a
-- pessoa aos lancamentos, pedidos e acertos. `ia_credito_regra` e registro unico de
-- plataforma e guarda quem a criou em `criado_por`; `ia_credito_pedido_extra` guarda quem
-- decidiu em `decidido_por`.
--
-- O QUE NAO MUDA: `ia_credito_ve_painel()` continua exigido em todas as cinco. Linha sem
-- dono reconhecido (registro de sistema, `criado_por`/`decidido_por` nulo) segue visivel a
-- quem tem papel — e o que o painel precisa para somar. Quem nao e gestor continua sem ler
-- nada, nem a propria linha: o proprio dado vem por `ia_creditos_meus()`, que e
-- SECURITY DEFINER e devolve so a carteira de quem chamou.
--
-- O painel nao e afetado: `ia_creditos_painel()` e `ia_creditos_meus()` sao SECURITY
-- DEFINER e leem as tabelas como dono delas, sem passar por estas policies.
--
-- Reversao: `supabase/rollbacks/20261229220100_ia_credito_policies_com_inquilino.volta.sql`.
-- Idempotente e so de leitura: nenhum dado e alterado e nenhum grant muda.
--
-- ENTRADA NO BASELINE: enquanto esta migration nao chega a producao, o DB Drift Check
-- mede as policies ANTIGAS no banco e as cinco ficam registradas em
-- `scripts/ci/policy-tenant-baseline.json` -> `legado`. Depois do deploy elas ganham o
-- predicado de dono e o proprio invariante avisa para remover a linha (excecao do
-- baseline que nao existe mais no banco reprova).

DROP POLICY IF EXISTS ia_credito_colaborador_admin ON public.ia_credito_colaborador;
CREATE POLICY ia_credito_colaborador_admin ON public.ia_credito_colaborador
  FOR SELECT TO authenticated
  USING ((SELECT public.ia_credito_ve_painel()) AND user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS ia_credito_lancamento_admin ON public.ia_credito_lancamento;
CREATE POLICY ia_credito_lancamento_admin ON public.ia_credito_lancamento
  FOR SELECT TO authenticated
  USING (
    (SELECT public.ia_credito_ve_painel())
    AND dp_colaborador_id IN (
      SELECT c.dp_colaborador_id FROM public.ia_credito_colaborador c
       WHERE c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra;
CREATE POLICY ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra
  FOR SELECT TO authenticated
  USING (
    (SELECT public.ia_credito_ve_painel())
    AND (
      decidido_por IS NULL OR decidido_por = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS ia_credito_acerto_de_venda_painel ON public.ia_credito_acerto_de_venda;
CREATE POLICY ia_credito_acerto_de_venda_painel ON public.ia_credito_acerto_de_venda
  FOR SELECT TO authenticated
  USING (
    (SELECT public.ia_credito_ve_painel())
    AND dp_colaborador_id IN (
      SELECT c.dp_colaborador_id FROM public.ia_credito_colaborador c
       WHERE c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS ia_credito_regra_admin ON public.ia_credito_regra;
CREATE POLICY ia_credito_regra_admin ON public.ia_credito_regra
  FOR SELECT TO authenticated
  USING (
    (SELECT public.ia_credito_ve_painel())
    AND (criado_por IS NULL OR criado_por = (SELECT auth.uid()))
  );