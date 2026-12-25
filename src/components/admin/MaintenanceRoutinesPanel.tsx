/**
 * MaintenanceRoutinesPanel — primeira entrada de UI para as rotinas de manutenção
 * que o schema declara e que nenhuma tela chamava (medido em 17/12/2026).
 *
 * A auditoria mediu 0 jobs agendados ativos com 11 declarados em migrations
 * (`ESTADO-ATUAL.md` §2.2): sem esta tela, rodar retenção, limpeza ou refresh de
 * métrica exigia SQL no painel do Supabase.
 *
 * Rotina que apaga dado passa por `DangerousActionDialog` (motivo obrigatório +
 * registro em audit_log). Rotina de leitura/refresh roda com um clique.
 */
import { useState } from 'react';
import { AlertTriangle, Loader2, Play, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerousActionDialog } from '@/components/rbac';
import { mensagemErro } from '@/lib/postgrestAvailability';
import {
  ROTINAS_MANUTENCAO,
  descreverResultado,
  executarRotina,
  type GrupoRotina,
  type ResultadoRotina,
  type RotinaManutencao,
} from '@/services/maintenanceRoutinesService';

const TITULO_GRUPO: Record<GrupoRotina, string> = {
  retencao: 'Retenção e LGPD',
  seguranca: 'Segurança',
  metricas: 'Métricas',
  diagnostico: 'Diagnóstico',
};

const ORDEM_GRUPOS: readonly GrupoRotina[] = [
  'retencao',
  'seguranca',
  'metricas',
  'diagnostico',
] as const;

export function MaintenanceRoutinesPanel() {
  const [rodando, setRodando] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState<Record<string, ResultadoRotina>>({});

  const rodar = async (rotina: RotinaManutencao) => {
    setRodando(rotina.rpc);
    try {
      const resultado = await executarRotina(rotina);
      setUltimo((prev) => ({ ...prev, [rotina.rpc]: resultado }));
      const msg = descreverResultado(resultado);
      if (resultado.disponibilidade === 'ok') toast.success(msg);
      else toast.warning(msg);
    } catch (err) {
      toast.error(`${rotina.rpc} falhou: ${mensagemErro(err)}`);
    } finally {
      setRodando(null);
    }
  };

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Wrench className="h-4 w-4" className="h-4 w-4 text-nexus-cyan" /> Rotinas de manutenção
          <Badge variant="outline" className="text-meta">
            {ROTINAS_MANUTENCAO.length}
          </Badge>
        </h3>
        <p className="text-meta text-muted-foreground">
          Execução sob demanda. O agendamento é separado — ver saúde dos jobs acima.
        </p>
      </div>

      <div className="space-y-5">
        {ORDEM_GRUPOS.map((grupo) => {
          const doGrupo = ROTINAS_MANUTENCAO.filter((r) => r.grupo === grupo);
          if (doGrupo.length === 0) return null;
          return (
            <section key={grupo}>
              <h4 className="text-meta font-semibold text-muted-foreground uppercase mb-1">
                {TITULO_GRUPO[grupo]}
              </h4>
              <ul className="divide-y divide-border">
                {doGrupo.map((rotina) => {
                  const resultado = ultimo[rotina.rpc];
                  const ocupado = rodando === rotina.rpc;
                  const botao = (onClick?: () => void) => (
                    <Button
                      variant={rotina.apagaDado ? 'outline' : 'ghost'}
                      size="sm"
                      disabled={ocupado}
                      onClick={onClick}
                      aria-label={`Executar ${rotina.titulo}`}
                    >
                      {ocupado ? (
                        <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                      <span className="ml-1">Executar</span>
                    </Button>
                  );

                  return (
                    <li
                      key={rotina.rpc}
                      className="flex flex-wrap items-center justify-between gap-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium text-foreground flex items-center gap-2">
                          {rotina.titulo}
                          {rotina.apagaDado && (
                            <Badge variant="destructive" className="text-meta">
                              <AlertTriangle className="h-4 w-4" className="h-3 w-3 mr-1" /> apaga dado
                            </Badge>
                          )}
                        </p>
                        <p className="text-meta text-muted-foreground">
                          {rotina.efeito}
                          {rotina.diasPadrao !== undefined
                            ? ` Janela: ${rotina.diasPadrao} dias.`
                            : ''}
                        </p>
                        {resultado && (
                          <p className="text-meta text-muted-foreground mt-0.5">
                            Último: {descreverResultado(resultado)}
                          </p>
                        )}
                      </div>

                      {rotina.apagaDado ? (
                        <DangerousActionDialog
                          trigger={botao()}
                          title={rotina.titulo}
                          description={`${rotina.efeito} Não há desfazer.`}
                          action="data_erasure"
                          resourceType="maintenance_routine"
                          resourceName={rotina.rpc}
                          confirmLabel="Executar rotina"
                          onConfirm={() => rodar(rotina)}
                        />
                      ) : (
                        botao(() => void rodar(rotina))
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
