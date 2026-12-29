-- Volta de 20261229220100_ia_credito_policies_com_inquilino.sql.
-- Fica fora de supabase/migrations de proposito: desfazer nunca entra na pasta que o
-- fluxo aplica. Devolve as cinco policies ao texto da migration 20261229100000
-- (so `ia_credito_ve_painel()`, sem dono), linha por linha.
-- Ensaida em banco descartavel em 29/12/2026: aplicar, repetir, voltar, aplicar de novo.

DROP POLICY IF EXISTS ia_credito_colaborador_admin ON public.ia_credito_colaborador;
CREATE POLICY ia_credito_colaborador_admin ON public.ia_credito_colaborador
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));

DROP POLICY IF EXISTS ia_credito_lancamento_admin ON public.ia_credito_lancamento;
CREATE POLICY ia_credito_lancamento_admin ON public.ia_credito_lancamento
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));

DROP POLICY IF EXISTS ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra;
CREATE POLICY ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));

DROP POLICY IF EXISTS ia_credito_acerto_de_venda_painel ON public.ia_credito_acerto_de_venda;
CREATE POLICY ia_credito_acerto_de_venda_painel ON public.ia_credito_acerto_de_venda
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));

DROP POLICY IF EXISTS ia_credito_regra_admin ON public.ia_credito_regra;
CREATE POLICY ia_credito_regra_admin ON public.ia_credito_regra
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));