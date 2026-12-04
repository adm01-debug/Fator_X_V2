-- Etapa 181 do docs/qa/04-PLANO.md (achado D-13).
--
-- `evaluation_runs.status` nasceu como TEXT livre (`DEFAULT 'queued'`, sem CHECK) e o
-- vocabulário de quatro valores vivia só no TypeScript. Um erro de digitação numa edge
-- criava um quinto status em silêncio e a tela, que filtra por status, parava de mostrar a
-- linha. O repositório já usa TEXT + CHECK para o mesmo tipo de campo (`chk_agents_status`,
-- migration 20260724000012), e é essa a forma adotada aqui — não ENUM, que exige DDL para
-- cada valor novo.
--
-- Medido em produção em 04/12/2026 antes do DDL: `select status, count(*) from
-- public.evaluation_runs group by 1` devolveu **zero linhas** (tabela vazia) e nenhuma
-- constraint CHECK existia. Portanto não há valor fora do vocabulário para normalizar, e o
-- ADD CONSTRAINT não pode falhar por dado legado.
--
-- `NOT VALID` de propósito: o CHECK passa a valer para toda escrita nova imediatamente, mas
-- não trava o deploy varrendo a tabela. Promover com `VALIDATE CONSTRAINT` quando houver
-- volume é uma linha, e fica para quando valer a pena.
--
-- Reverter: `ALTER TABLE IF EXISTS public.evaluation_runs
--            DROP CONSTRAINT IF EXISTS chk_evaluation_runs_status;`
--
-- Varredura dos runs presos (etapa 180 — rodar à mão, NÃO apagar nada):
--   select id, created_at from public.evaluation_runs
--    where status = 'running' and created_at < now() - interval '1 day';

ALTER TABLE IF EXISTS public.evaluation_runs
  ADD CONSTRAINT chk_evaluation_runs_status
  CHECK (status IS NULL OR status IN ('queued', 'running', 'completed', 'failed'))
  NOT VALID;
