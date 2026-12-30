/**
 * Trava os fatos corrigidos na documentação contra o que o repositório realmente tem.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf-8');
const existe = (p: string) => existsSync(resolve(process.cwd(), p));

describe('documentação x repositório', () => {
  it('a revalidação dá veredito aos 12 achados que faltavam', () => {
    const doc = ler('docs/qa/06-REVALIDACAO.md');
    const ids = [
      'SLACK-01',
      'E2E-01',
      'WH-ORDER-01',
      'WH-PUB-01',
      'SEC-07',
      'SEC-08',
      'SEC-09',
      'RATE-01',
      'CRON-02',
      'STOR-01',
      'RBAC-01',
      'RBAC-02',
    ];
    expect(ids.filter((id) => !doc.includes(`| ${id} |`))).toEqual([]);
  });

  it('o dicionário de dados explica as tabelas com RLS e sem política', () => {
    const doc = ler('docs/DATA-DICTIONARY.md');
    const secao = doc.split('## Tabelas com RLS e sem política')[1] ?? '';
    for (const tabela of ['platform_admins', 'evento_outbox', 'security_config']) {
      expect(secao).toContain(tabela);
    }
  });

  it('páginas e services citados no mapa de funcionalidades existem', () => {
    const doc = ler('FUNCIONALIDADES-DO-SISTEMA.md');
    const nomes = new Set(doc.match(/`([A-Z]\w+Page|[a-z]\w+Service)`/g) ?? []);
    const sumidos = [...nomes]
      .map((n) => n.replace(/`/g, ''))
      .filter((n) =>
        n.endsWith('Page')
          ? !existe(`src/pages/${n}.tsx`)
          : !existe(`src/services/${n}.ts`) && !existe(`src/lib/${n}.ts`),
      );
    expect(sumidos).toEqual([]);
  });

  it('o README não anuncia uma contagem de edges muito longe da real', () => {
    const reais = readdirSync(resolve(process.cwd(), 'supabase/functions')).filter((d) =>
      existe(`supabase/functions/${d}/index.ts`),
    ).length;
    const anunciado = Number(ler('README.md').match(/~?(\d+) Edge Functions/)?.[1]);
    expect(Math.abs(anunciado - reais)).toBeLessThanOrEqual(reais * 0.1);
  });

  it('os links mem:// do índice do Lovable apontam para arquivos que existem', () => {
    const links = [...ler('.lovable/memory/index.md').matchAll(/mem:\/\/([\w/-]+)/g)];
    expect(links.map((m) => m[1]).filter((l) => !existe(`.lovable/memory/${l}.md`))).toEqual([]);
  });

  it('os documentos operacionais citados existem e não apontam para arquivo sumido', () => {
    for (const doc of ['docs/TROUBLESHOOTING.md', 'docs/SECURITY-REVIEW-CALENDAR.md']) {
      const caminhos = [...ler(doc).matchAll(/`((?:\.github|scripts|supabase|docs)\/[\w./-]+)`/g)];
      expect(caminhos.map((m) => m[1]).filter((c) => !existe(c))).toEqual([]);
    }
  });

  it('o repositório público não é descrito como privado', () => {
    expect(ler('.hermes.md')).not.toMatch(/Visibilidade:\*\* privado/);
  });
});
