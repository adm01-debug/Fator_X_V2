-- Volta de 20261230010050_parametros_de_ia_sem_leitura_direta.sql.
-- Devolve exatamente o que a 20261229181100 tinha: leitura direta para gestor da carteira.
GRANT SELECT ON public.ia_parametro, public.ia_parametro_estado TO authenticated;

DROP POLICY IF EXISTS ia_parametro_leitura ON public.ia_parametro;
CREATE POLICY ia_parametro_leitura ON public.ia_parametro
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));

DROP POLICY IF EXISTS ia_parametro_estado_leitura ON public.ia_parametro_estado;
CREATE POLICY ia_parametro_estado_leitura ON public.ia_parametro_estado
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));
