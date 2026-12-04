-- Etapa 128 (DATA-01): marca a origem de cada linha de prompt_experiment_runs.
--
-- A tabela foi desenhada com uma unica porta de escrita (medicao real), mas o
-- botao "Simular 50 runs" (removido na PR #235) gravou metricas fabricadas por
-- essa mesma porta. Sem coluna de origem, nao havia como separar medicao real
-- de simulada -- e o numero que autoriza promover um prompt saia dessa mistura.
--
-- O DEFAULT e 'unknown', nao 'measured': as linhas anteriores a esta migration
-- nao tem como ser classificadas, e marcar o passado como medido seria escolher
-- a hipotese otimista justamente onde o dado decide a promocao. O valor
-- 'unknown' fica no CHECK de proposito (existe para o historico); quem impede
-- gravar 'unknown' daqui para frente e o tipo em TypeScript
-- (src/services/promptExperimentService.ts, origin obrigatorio).
--
-- ADD COLUMN com default constante nao reescreve a tabela.
ALTER TABLE public.prompt_experiment_runs
  ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'unknown'
    CHECK (origin IN ('measured','simulated','unknown'));

COMMENT ON COLUMN public.prompt_experiment_runs.origin IS
  'measured = gravado pelo caminho de medicao real; simulated = metricas fabricadas; unknown = historico anterior a etapa 128.';
