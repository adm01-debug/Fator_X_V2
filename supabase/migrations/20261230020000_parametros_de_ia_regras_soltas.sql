-- E766 — as duas regras de leitura dos parametros de IA que sobraram em producao.
--
-- Situacao medida no banco de producao em 30/12/2026 (consulta somente leitura):
--   * a 20261229181100 esta registrada como aplicada, mas o registro dela NAO contem os
--     CREATE POLICY: o db push executou parte dela;
--   * o GRANT de leitura ja foi retirado pela 20261230010050 (registrada);
--   * as regras ia_parametro_leitura e ia_parametro_estado_leitura continuavam no banco.
--
-- Esta migration tira as duas regras. Nao reescreve a 20261229181100: ela ja rodou.
-- A leitura continua pelas funcoes SECURITY DEFINER que ja existem:
--   ia_parametro_vigente(text), ia_parametro_cargos(),
--   ia_parametros_salvar(...) e ia_parametros_ligar(...).

DROP POLICY IF EXISTS ia_parametro_leitura ON public.ia_parametro;
DROP POLICY IF EXISTS ia_parametro_estado_leitura ON public.ia_parametro_estado;

-- Garantia: se um dia o GRANT voltar com as regras, esta linha o tira de novo.
REVOKE SELECT ON public.ia_parametro, public.ia_parametro_estado FROM authenticated;