-- E766 — a leitura direta das tabelas de parâmetro de IA não ficou fechada em produção.
--
-- Situação medida em 30/12/2026 (consulta de leitura ao banco real):
--   * o SELECT de `authenticated` foi retirado (o GRANT não está mais na tabela);
--   * as regras `ia_parametro_leitura` e `ia_parametro_estado_leitura` CONTINUAM lá.
--
-- Por que ainda estão: a `20261229181100` foi registrada como APLICADA em produção, mas as
-- regras não existem no registro dela (`supabase_migrations.schema_migrations`): o `db push`
-- não as executou. Resultado: o `20261230010050` rodou, tirou o GRANT, não achou as regras
-- para tirar e foi registrado como aplicado — então nunca mais roda.
--
-- Esta migration fecha o que ficou aberto. Não reescreve nada que já rodou: só tira as duas
-- regras, que hoje não dão leitura a ninguém (sem GRANT, a regra não abre acesso), e deixa
-- registrado para o próximo `db push` terminar. A leitura continua pelas funções que já
-- existem, todas `SECURITY DEFINER` com `SET search_path = ''`:
--   * `ia_parametro_vigente(text)` e `ia_parametro_cargos()` — leitura;
--   * `ia_parametros_salvar(...)` e `ia_parametros_ligar(...)` — escrita.

DROP POLICY IF EXISTS ia_parametro_leitura ON public.ia_parametro;
DROP POLICY IF EXISTS ia_parametro_estado_leitura ON public.ia_parametro_estado;

-- Se alguma execução futura devolver o GRANT, a regra não volta com ele: confere e limpa de novo.
REVOKE SELECT ON public.ia_parametro, public.ia_parametro_estado FROM authenticated;