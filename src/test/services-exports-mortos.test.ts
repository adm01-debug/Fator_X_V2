/**
 * Exports de `src/services/` sem consumidor externo, limpos nesta etapa: não voltam a ser
 * exportados sem um importador. O total geral é medido por `scripts/services-dead-exports.mjs`.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const LIMPOS: Record<string, string[]> = {
  agentDraftVersionsService: ['clearDraftVersions'],
  basesService: ['discoverColumns'],
  e2eeAutoSync: ['getAutoSyncStatus', 'E2EE_AUTOSYNC_DEFAULTS'],
  kanbanService: ['moveNoteToColumn', 'DEFAULT_COLUMNS'],
  noteVersionsService: ['listVersions'],
  savedTestRunsStore: ['renameRun'],
  shareService: ['encodeSnapshot'],
  sketchService: ['SKETCH_EVENT'],
  skillEnrichmentService: ['describeSkillWithLlm'],
  skillLibraryService: ['REVIEW_CONFIDENCE_THRESHOLD'],
  skillReclassificationReviewService: ['REVIEW_ERROR_LABEL'],
  skillReclassificationService: ['classifyReclassifyError', 'classifySkillWithLlm'],
};

describe('exports mortos em src/services', () => {
  it.each(Object.entries(LIMPOS))('%s não volta a exportar o que ninguém importa', (mod, nomes) => {
    const src = readFileSync(resolve(process.cwd(), `src/services/${mod}.ts`), 'utf8');
    for (const nome of nomes) {
      expect(src).not.toMatch(
        new RegExp(`^export\\s+(?:async\\s+)?(?:function|const)\\s+${nome}\\b`, 'm'),
      );
    }
  });
});
