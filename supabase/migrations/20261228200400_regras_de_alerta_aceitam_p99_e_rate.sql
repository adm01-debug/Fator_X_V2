-- L08-003 (complemento do avaliador, 20261228300600): a tela oferece as
-- agregacoes p99 e rate (`src/services/alertRulesService.ts`), mas o CHECK
-- recusava as duas na gravacao, entao essas regras nunca chegavam a existir.
-- Apenas amplia a lista.

-- Volta: docs/db/voltas/20261228200400_regras_de_alerta_aceitam_p99_e_rate.sql
ALTER TABLE public.alert_rules DROP CONSTRAINT IF EXISTS alert_rules_aggregation_check;
ALTER TABLE public.alert_rules ADD CONSTRAINT alert_rules_aggregation_check
  CHECK (aggregation = ANY (ARRAY['avg','sum','max','min','p95','p99','count','rate']));
