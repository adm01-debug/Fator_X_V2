-- E766 — fecha a leitura direta das tabelas de parâmetro de IA.
--
-- A 20261229181100 deixou `ia_parametro` e `ia_parametro_estado` legíveis para
-- `authenticated` pela regra `ia_credito_ve_painel()`. Essa regra não fala de inquilino:
-- o que ela confere é o PAPEL de quem chama, não a qual workspace a linha pertence —
-- e as tabelas são de configuração global (não têm `workspace_id`). O banco passou a
-- acusar isso como regra de leitura sem separação de inquilino.
--
-- Aqui não se reescreve a migration antiga: ela já rodou em produção. Esta tira só as duas
-- regras e o GRANT que as sustentava. A leitura continua pelos caminhos que já existem,
-- todos `SECURITY DEFINER` e com `SET search_path = ''`:
--   * `ia_parametro_vigente(text)` e `ia_parametro_cargos()` — leitura, para gestor da carteira;
--   * `ia_parametros_salvar(...)` e `ia_parametros_ligar(...)` — escrita, para gestor de TI.
-- Nenhum painel lê essas tabelas direto: o de consumo usa `usage_records`, e o de parâmetro
-- chama as funções acima.

DROP POLICY IF EXISTS ia_parametro_leitura ON public.ia_parametro;
DROP POLICY IF EXISTS ia_parametro_estado_leitura ON public.ia_parametro_estado;

REVOKE SELECT ON public.ia_parametro, public.ia_parametro_estado FROM authenticated;

COMMENT ON TABLE public.ia_parametro IS
  'E766: parâmetros de comportamento da IA (cargos, pesos da maestria, procedimentos da Visão, teto de alertas). Cada mudança é versão nova; só vale a mais recente com origem real, e só depois de ligar em ia_parametro_estado. Sem leitura direta: usa ia_parametro_vigente / ia_parametro_cargos.';
COMMENT ON TABLE public.ia_parametro_estado IS
  'E766: os parâmetros nascem desligados. Ligar exige gestor_ti e motivo. Desligado, ia_parametro_vigente devolve NULL e quem chama usa o padrão embutido. Sem leitura direta: usa ia_parametro_vigente.';
