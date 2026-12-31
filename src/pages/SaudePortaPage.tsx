/**
 * SaudePortaPage — painel de saude da porta de modelo (etapa 026 do Plano de IA).
 *
 * Consome `GET /functions/v1/llm-gateway/saude`, que devolve no ar, taxa de erro,
 * tempo de resposta e estado do disjuntor por provedor — so agregado, sem prompt,
 * resposta ou dado de cliente. A funcao exige sessao e papel de gestao, e devolve
 * apenas o consumo do workspace de quem pediu.
 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/shared/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

interface SaudeProvedor {
  provedor: string;
  chamadas: number;
  erros: number;
  taxa_erro: number;
  latencia_media_ms: number;
  latencia_p95_ms: number;
  disjuntor: string;
}

interface SaudePorta {
  no_ar: boolean;
  janela_min: number;
  gerado_em: string;
  travas_degradadas: string[];
  total: { chamadas: number; erros: number; taxa_erro: number; latencia_media_ms: number };
  provedores: SaudeProvedor[];
}

const JANELAS: Record<string, number> = { '15m': 15, '1h': 60, '24h': 1440 };

const disjuntorTom = (estado: string) =>
  estado === 'closed'
    ? 'bg-nexus-emerald/15 text-nexus-emerald border-nexus-emerald/30'
    : estado === 'half-open'
      ? 'bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30'
      : estado === 'open'
        ? 'bg-destructive/15 text-destructive border-destructive/30'
        : 'bg-muted text-muted-foreground';

export default function SaudePortaPage() {
  const [saude, setSaude] = useState<SaudePorta | null>(null);
  const [loading, setLoading] = useState(true);
  const [janela, setJanela] = useState<keyof typeof JANELAS>('1h');

  const carregar = useCallback(async () => {
    setLoading(true);
    // `functions.invoke` nao aceita query string no nome da funcao: chamamos a URL direto.
    // Quando a porta esta fora do ar o endpoint responde 503 com o mesmo corpo agregado,
    // entao lemos o JSON nos dois casos em vez de tratar 503 como falha.
    const { data, error } = await supabaseExternal.functions.invoke<SaudePorta>(
      `llm-gateway/saude?janela_min=${JANELAS[janela]}`,
      { method: 'GET' },
    );
    if (data) {
      setSaude(data);
    } else if (error) {
      const msg = error.message || '';
      toast.error(
        /403|Forbidden/.test(msg)
          ? 'So administrador ve a saude da porta'
          : 'Falha ao consultar a saude da porta',
        {
          description: /403|Forbidden/.test(msg)
            ? 'Peca acesso de gestao ao administrador do workspace.'
            : msg,
        },
      );
      setSaude(null);
    }
    setLoading(false);
  }, [janela]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    const t = setInterval(() => void carregar(), 60_000);
    return () => clearInterval(t);
  }, [carregar]);

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Saude da porta de modelo"
        description="No ar, taxa de erro e tempo de resposta do llm-gateway, por provedor"
        actions={
          <div className="flex items-center gap-2">
            <Select value={janela} onValueChange={(v) => setJanela(v as keyof typeof JANELAS)}>
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.keys(JANELAS).map((k) => (
                  <SelectItem key={k} value={k}>
                    {k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={() => void carregar()} disabled={loading}>
              Atualizar
            </Button>
          </div>
        }
      />

      {loading && !saude ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : !saude ? (
        <EmptyState
          title="Sem resposta da porta"
          description="A consulta de saude falhou. Verifique se a funcao llm-gateway esta publicada."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-body-sm font-medium text-muted-foreground">
                  Estado
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge className={saude.no_ar ? disjuntorTom('closed') : disjuntorTom('open')}>
                  {saude.no_ar ? 'No ar' : 'Fora do ar'}
                </Badge>
                {saude.travas_degradadas.length > 0 && (
                  <p className="mt-2 text-meta text-nexus-amber">
                    Travas degradadas: {saude.travas_degradadas.join(', ')}
                  </p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-body-sm font-medium text-muted-foreground">
                  Taxa de erro
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">
                  {(saude.total.taxa_erro * 100).toFixed(1)}%
                </p>
                <p className="text-meta text-muted-foreground">
                  {saude.total.erros} de {saude.total.chamadas} chamadas
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-body-sm font-medium text-muted-foreground">
                  Tempo de resposta
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{saude.total.latencia_media_ms} ms</p>
                <p className="text-meta text-muted-foreground">media na janela</p>
              </CardContent>
            </Card>
          </div>

          <p className="text-meta text-muted-foreground">
            Ultimos {saude.janela_min} min · atualizado em{' '}
            {new Date(saude.gerado_em).toLocaleString('pt-BR')} · renova sozinho a cada minuto
          </p>

          {saude.provedores.length === 0 ? (
            <EmptyState
              title="Nenhuma chamada na janela"
              description="Nao houve chamada registrada neste periodo."
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-body">Por provedor</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-body-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-2 pr-4">Provedor</th>
                      <th className="py-2 pr-4">Chamadas</th>
                      <th className="py-2 pr-4">Erros</th>
                      <th className="py-2 pr-4">Taxa de erro</th>
                      <th className="py-2 pr-4">Media</th>
                      <th className="py-2 pr-4">p95</th>
                      <th className="py-2">Disjuntor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {saude.provedores.map((p) => (
                      <tr key={p.provedor} className="border-t">
                        <td className="py-2 pr-4 font-medium">{p.provedor}</td>
                        <td className="py-2 pr-4">{p.chamadas}</td>
                        <td className="py-2 pr-4">{p.erros}</td>
                        <td className="py-2 pr-4">{(p.taxa_erro * 100).toFixed(1)}%</td>
                        <td className="py-2 pr-4">{p.latencia_media_ms} ms</td>
                        <td className="py-2 pr-4">{p.latencia_p95_ms} ms</td>
                        <td className="py-2">
                          <Badge className={disjuntorTom(p.disjuntor)}>{p.disjuntor}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
