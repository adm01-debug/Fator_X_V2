/**
 * PortalAgentePage — /portal/agente
 *
 * O "Assistente" como o resto do ecossistema o vê: uma página do Fator X que
 * usa a mesma porta (`agent-invoke`) e o mesmo componente que os outros
 * sistemas embutem. Serve para provar a ponta a ponta dentro de casa — e para
 * qualquer colaborador consultar um agente publicado sem sair do portal.
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { AgentKnowledgePanel } from '@/components/agent-builder/AgentKnowledgePanel';
import { AssistenteAgent } from '@/components/assistant/AssistenteAgent';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { listAgents } from '@/lib/agentService';

/** Slugs dos sistemas que já podem chamar a porta única. */
const SISTEMAS = ['portal-fatorx', 'zapp-web', 'promo-gifts', 'singu', 'departamento-pessoal'];

export default function PortalAgentePage() {
  const [agenteEscolhido, setAgenteEscolhido] = useState<string>('');
  const [sistema, setSistema] = useState<string>('portal-fatorx');

  const {
    data: agentes,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['agents', 'publicados'],
    queryFn: () => listAgents('production'),
    staleTime: 60_000,
  });

  const publicados = useMemo(
    () => (agentes ?? []).filter((agente) => agente.status === 'production'),
    [agentes],
  );
  const agenteAtual = publicados.find((agente) => agente.id === agenteEscolhido);

  const copiarContrato = async () => {
    const exemplo = {
      agente: agenteAtual?.name ?? 'vendedor',
      colaborador: 'colaborador@promobrindes.com.br',
      sistema_origem: sistema,
      contexto: { cliente_id: 'exemplo' },
      mensagem: 'Qual o próximo passo desta negociação?',
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(exemplo, null, 2));
      toast.success('Contrato copiado');
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  return (
    <div className="container mx-auto max-w-6xl space-y-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Assistente</h1>
          <p className="text-body-sm text-muted-foreground">
            Uma porta só para todos os sistemas falarem com os agentes do Fator X. O agente sugere;
            quem age é o sistema de origem, com aprovação humana.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={sistema} onValueChange={setSistema}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Sistema de origem" />
            </SelectTrigger>
            <SelectContent>
              {SISTEMAS.map((slug) => (
                <SelectItem key={slug} value={slug}>
                  {slug}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
            <span className="sr-only">Atualizar agentes</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-body">
              <Bot className="h-4 w-4" /> Agentes publicados
              <Badge variant="outline">{publicados.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading && <p className="text-body-sm text-muted-foreground">Carregando…</p>}
            {isError && (
              <QueryErrorState
                error={error}
                onRetry={() => refetch()}
                title="Não foi possível carregar os agentes"
              />
            )}
            {!isLoading && !isError && publicados.length === 0 && (
              <p className="text-body-sm text-muted-foreground">
                Nenhum agente publicado neste workspace. Publique um agente para ele aparecer aqui.
              </p>
            )}
            {publicados.map((agente) => (
              <button
                key={agente.id}
                type="button"
                onClick={() => setAgenteEscolhido(agente.id)}
                className={`w-full rounded-md border px-3 py-2 text-left text-body-sm transition ${
                  agenteEscolhido === agente.id ? 'border-primary bg-primary/5' : 'hover:bg-muted'
                }`}
              >
                <div className="font-medium">{agente.name}</div>
                <div className="text-meta text-muted-foreground">
                  {agente.model ?? 'modelo padrão'}
                </div>
              </button>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-3">
          {agenteAtual ? (
            <AssistenteAgent
              // Outra instância por agente e sistema: a conversa e o custo são de cada um.
              key={`${agenteAtual.id}-${sistema}`}
              agente={agenteAtual.id}
              sistemaOrigem={sistema}
              contexto={{ tela: 'portal/agente', agente: agenteAtual.name }}
              titulo={agenteAtual.name}
              className="h-[520px]"
            />
          ) : (
            <Card className="flex h-[520px] items-center justify-center">
              <p className="text-body-sm text-muted-foreground">
                Escolha um agente publicado à esquerda para começar.
              </p>
            </Card>
          )}

          {agenteAtual && <AgentKnowledgePanel key={agenteAtual.id} agentId={agenteAtual.id} />}

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-body-sm">Contrato para integrar outro sistema</CardTitle>
              <Button variant="outline" size="sm" onClick={() => void copiarContrato()}>
                <Copy className="mr-2 h-3 w-3" /> Copiar
              </Button>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded bg-muted p-3 text-meta">
                {`POST /functions/v1/agent-invoke
Authorization: Bearer <jwt-do-colaborador>
x-api-key: <chave-do-sistema>        # opcional
{
  "agente": "${agenteAtual?.name ?? 'vendedor'}",
  "colaborador": "colaborador@promobrindes.com.br",
  "sistema_origem": "${sistema}",
  "contexto": { "cliente_id": "exemplo" },
  "mensagem": "Qual o próximo passo desta negociação?"
}`}
              </pre>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
