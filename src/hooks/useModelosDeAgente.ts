import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AGENT_TEMPLATES, enrichTemplate, type AgentTemplateRaw } from '@/data/agentTemplates';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

/** Squad gravado em `agent_templates.category` → categoria da galeria. */
const CATEGORIA_DO_SQUAD: Record<string, string> = {
  commercial: 'Vendas & Atendimento',
  core: 'IA & Automação',
  executive: 'Gestão & Estratégia',
  finance: 'Financeiro & Controladoria',
  it: 'TI & Infraestrutura',
  marketing: 'Marketing',
  operations: 'Suprimentos & Logística',
  people: 'RH & Gestão',
  utility: 'Produtividade',
};

/**
 * Catálogo único: os modelos publicados no banco mais os que vêm com o sistema. A galeria só via
 * os do sistema e o assistente de criação só os do banco. Nome repetido: vale o do banco, que é o
 * que o administrador edita.
 */
export function useModelosDeAgente() {
  const consulta = useQuery({
    queryKey: ['agent_templates', 'publicos'],
    queryFn: async () => {
      const { data, error } = await supabaseExternal
        .from('agent_templates')
        .select('*')
        .eq('is_public', true);
      if (error) throw error;
      return (data as unknown as AgentTemplateRaw[]).map((linha) =>
        enrichTemplate({
          ...linha,
          tags: linha.tags ?? [],
          category: CATEGORIA_DO_SQUAD[linha.category] ?? linha.category,
        }),
      );
    },
    staleTime: 5 * 60_000,
  });

  const modelos = useMemo(() => {
    const doBanco = consulta.data ?? [];
    const nomes = new Set(doBanco.map((t) => t.name));
    return [...doBanco, ...AGENT_TEMPLATES.filter((t) => !nomes.has(t.name))];
  }, [consulta.data]);

  return { modelos, erro: consulta.error, recarregar: consulta.refetch };
}
