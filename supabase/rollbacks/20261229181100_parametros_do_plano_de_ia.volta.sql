-- Volta de 20261229181100_parametros_do_plano_de_ia.sql (E766).
-- Fica fora de supabase/migrations de proposito: desfazer nunca entra na pasta que o fluxo aplica.
-- Ensaida em banco descartavel, em 29/12/2026: aplicar, repetir, voltar, aplicar de novo - sem sobra.

DROP POLICY IF EXISTS ia_parametro_leitura ON public.ia_parametro;
DROP POLICY IF EXISTS ia_parametro_estado_leitura ON public.ia_parametro_estado;
DROP FUNCTION IF EXISTS public.ia_parametros_ligar(boolean, text);
DROP FUNCTION IF EXISTS public.ia_parametros_salvar(text, jsonb, text, text);
DROP FUNCTION IF EXISTS public.ia_parametro_cargos();
DROP FUNCTION IF EXISTS public.ia_parametro_vigente(text);
DROP FUNCTION IF EXISTS public.ia_parametro_teto_valido(jsonb);
DROP FUNCTION IF EXISTS public.ia_parametro_visao_valido(jsonb);
DROP FUNCTION IF EXISTS public.ia_parametro_maestria_valido(jsonb);
DROP FUNCTION IF EXISTS public.ia_parametro_cargos_valido(jsonb);
DROP TABLE IF EXISTS public.ia_parametro;
DROP TABLE IF EXISTS public.ia_parametro_estado;