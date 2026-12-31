-- =====================================================================
-- Volta de 20261230170000_carteira_leitura_do_proprio_colaborador.sql
-- =====================================================================
-- Devolve o banco ao estado anterior: sem as tres policies "_self", como a
-- 20261229100000 deixou. Use somente se a correcao precisar ser desfeita.
-- ATENCAO: desfazer aqui devolve o defeito - o colaborador comum volta a nao
-- enxergar o proprio saldo, lancamentos e pedidos.
-- =====================================================================

DROP POLICY IF EXISTS ia_credito_colaborador_self  ON public.ia_credito_colaborador;
DROP POLICY IF EXISTS ia_credito_lancamento_self   ON public.ia_credito_lancamento;
DROP POLICY IF EXISTS ia_credito_pedido_extra_self ON public.ia_credito_pedido_extra;
