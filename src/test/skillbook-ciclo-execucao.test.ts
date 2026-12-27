/**
 * Etapas 186/187 — o skillbook participa do ciclo de execução do agente:
 * é lido para o prompt (187), escrito ao aprender e ao registrar resultado (186).
 *
 * Prova negativa: sem `appendSkillsAndSkillbookToPrompt` nas functions e sem a RPC
 * no service, os testes de ligação falham (o skillbook nunca chega ao prompt).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync as read } from 'node:fs';
import { resolve } from 'node:path';
import {
  appendSkillsAndSkillbookToPrompt,
  buildSkillbookSection,
  loadAgentSkillbook,
  recordSkillUsageOutcome,
  MAX_PROMPT_SKILLS,
  MAX_SKILLBOOK_LINES,
} from '../../supabase/functions/_shared/skills';

const root = resolve(__dirname, '../..');
const src = (p: string) => read(resolve(root, p), 'utf8');

const installed = [
  { id: '1', name: 'Busca CRM', description: 'Consulta leads', category: 'tools' },
];
const learned = [
  {
    skill_name: 'resumo_objecao',
    pattern: 'sempre confirmar prazo antes de responder',
    confidence: 0.8,
  },
  { skill_name: 'baixa_confianca', pattern: 'não deve aparecer', confidence: 0.2 },
];

describe('187 — skillbook no prompt', () => {
  it('monta a seção só com o que veio do banco (piso aplicado pela RPC)', () => {
    const section = buildSkillbookSection(learned.slice(0, 1));
    expect(section).toContain('## Habilidades aprendidas');
    expect(section).toContain('resumo_objecao');
    expect(section).toContain('80%');
  });

  it('vazio sem entradas', () => {
    expect(buildSkillbookSection([])).toBe('');
    expect(buildSkillbookSection(null)).toBe('');
  });

  it('respeita o teto de linhas e deduplica', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      skill_name: `s${i}`,
      pattern: 'p',
      confidence: 0.9,
    }));
    const lines = buildSkillbookSection(many)
      .split('\n')
      .filter((l) => l.startsWith('- '));
    expect(lines.length).toBe(MAX_SKILLBOOK_LINES);
    const dup = buildSkillbookSection([learned[0], learned[0]]);
    expect(dup.match(/resumo_objecao/g)?.length).toBe(1);
  });

  it('skills instaladas vêm antes e o total nunca passa de MAX_PROMPT_SKILLS', () => {
    const half = Array.from({ length: 10 }, (_, i) => ({
      id: `i${i}`,
      name: `Instalada ${i}`,
      description: 'd',
    }));
    const withBook = appendSkillsAndSkillbookToPrompt('Você é A.', half, learned);
    expect(withBook.indexOf('## Skills disponíveis')).toBeLessThan(
      withBook.indexOf('## Habilidades aprendidas'),
    );
    const used = withBook.split('\n').filter((l) => l.startsWith('- ')).length;
    expect(used).toBeLessThanOrEqual(MAX_PROMPT_SKILLS);
  });

  it('catálogo cheio: skillbook não desloca nenhuma skill do usuário', () => {
    const full = Array.from({ length: MAX_PROMPT_SKILLS }, (_, i) => ({
      id: `i${i}`,
      name: `Instalada ${i}`,
      description: 'd',
    }));
    expect(appendSkillsAndSkillbookToPrompt('Você é A.', full, learned)).not.toContain(
      '## Habilidades aprendidas',
    );
  });

  it('loadAgentSkillbook lê pela RPC única e falha suave', async () => {
    const calls: Array<{ fn: string; args: unknown }> = [];
    const supa = {
      rpc: (fn: string, args: unknown) => {
        calls.push({ fn, args });
        return Promise.resolve({ data: learned.slice(0, 1), error: null });
      },
    };
    await expect(loadAgentSkillbook(supa, 'ag-1')).resolves.toHaveLength(1);
    // Outro agente ou piso de confiança zero trariam o aprendizado errado para o prompt.
    expect(calls).toEqual([
      {
        fn: 'read_skillbook',
        args: { p_agent_id: 'ag-1', p_min_confidence: 0.5, p_limit: MAX_SKILLBOOK_LINES },
      },
    ]);

    const broken = { rpc: () => Promise.reject(new Error('down')) };
    await expect(loadAgentSkillbook(broken, 'ag-1')).resolves.toEqual([]);
  });

  it('as três pontas de execução injetam o skillbook', () => {
    const runner = src('supabase/functions/agent-workflow-runner/index.ts');
    const graph = src('supabase/functions/graph-execute/index.ts');
    expect(runner).toContain('loadAgentSkillbook(');
    expect(runner).toContain('appendSkillsAndSkillbookToPrompt(');
    expect(graph).toContain('loadAgentSkillbook(');
    expect(graph).toContain('appendSkillsAndSkillbookToPrompt(');
  });
});

describe('186 — skillbook escrito pela execução', () => {
  it('registra sucesso por skill instalada', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const supa = {
      rpc: (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, ...args });
        return Promise.resolve({ data: null, error: null });
      },
    };
    const n = await recordSkillUsageOutcome(supa, 'ag-1', installed, true);
    expect(n).toBe(1);
    expect(calls[0]).toMatchObject({
      fn: 'record_agent_skill_outcome',
      p_agent_id: 'ag-1',
      p_skill_name: 'Busca CRM',
      p_success: true,
    });
  });

  it('não escreve sem agente ou sem skill (execução sem skill não infla confiança)', async () => {
    let touched = 0;
    const supa = { rpc: () => (touched++, Promise.resolve({ error: null })) };
    expect(await recordSkillUsageOutcome(supa, '', installed, true)).toBe(0);
    expect(await recordSkillUsageOutcome(supa, 'ag-1', [], true)).toBe(0);
    expect(touched).toBe(0);
  });

  it('falha de uma skill não interrompe as demais', async () => {
    const supa = {
      rpc: (_fn: string, args: { p_skill_name: string }) =>
        args.p_skill_name === 'quebrada'
          ? Promise.reject(new Error('boom'))
          : Promise.resolve({ error: null }),
    };
    const n = await recordSkillUsageOutcome(
      supa,
      'ag-1',
      [{ name: 'quebrada' }, { name: 'ok' }],
      true,
    );
    expect(n).toBe(1);
  });

  it('as functions registram o resultado em linha, sem chamada HTTP nova', () => {
    const runner = src('supabase/functions/agent-workflow-runner/index.ts');
    const graph = src('supabase/functions/graph-execute/index.ts');
    // As duas listas: a confiança do que o agente aprendeu também tem de mudar com o resultado.
    expect(runner).toMatch(/usadas = \[\.\.\.agentSkills, \.\.\.skillbook\]/);
    expect(runner).toMatch(/recordSkillUsageOutcome\(supa, agentId, usadas/);
    expect(graph).toMatch(/recordSkillUsageOutcome\(supabase, node\.agent_id \?\? '', usadas/);
    expect(runner).not.toMatch(/functions\/v1\/.*skill/);
  });

  it('o service do front usa as RPCs atômicas', () => {
    const service = src('src/services/agentEvolutionService.ts');
    expect(service).toContain("rpc('learn_agent_skill'");
    expect(service).toContain("rpc('record_agent_skill_outcome'");
    expect(service).not.toMatch(/onConflict: 'agent_id,skill_name'/);
  });

  it('a migration garante o índice único que o ciclo pressupõe', () => {
    const migration = src('supabase/migrations/20261204150000_skillbook_ciclo_aprendizado.sql');
    expect(migration).toMatch(/UNIQUE INDEX IF NOT EXISTS agent_skills_agent_nome_uidx/);
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toMatch(/SET search_path = public/);
  });
});
