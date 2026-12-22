import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Terminal, HardDrive, Wifi, WifiOff, AlertTriangle } from 'lucide-react';
import type { SandboxConfig } from '@/components/workflows/sandbox/sandboxTypes';
import {
  RUNTIME_OPTIONS,
  SECURITY_LEVEL_COLORS,
} from '@/components/workflows/sandbox/sandboxTypes';
import { ToggleField } from '@/components/workflows/sandbox/SandboxFields';
import { useId } from 'react';

interface SandboxSecurityTabProps {
  config: SandboxConfig;
  onUpdate: (updates: Partial<SandboxConfig>) => void;
}

export function SandboxSecurityTab({ config, onUpdate }: SandboxSecurityTabProps) {
  const dominiosId = useId();
  const selectedRuntime = RUNTIME_OPTIONS.find((r) => r.id === config.runtime);

  return (
    <Card className="bg-card border-border">
      <CardContent className="pt-4 space-y-3">
        <ToggleField
          label="Acesso à Rede"
          description="Permitir que o código acesse a internet"
          checked={config.networkEnabled}
          onChange={(v) => onUpdate({ networkEnabled: v })}
          icon={config.networkEnabled ? Wifi : WifiOff}
        />
        <ToggleField
          label="Escrita em Disco"
          description="Permitir que o código crie/edite arquivos no workspace"
          checked={config.writeAccess}
          onChange={(v) => onUpdate({ writeAccess: v })}
          icon={HardDrive}
        />
        <ToggleField
          label="Acesso ao Shell"
          description="Permitir execução de comandos shell (bash/sh)"
          checked={config.shellAccess}
          onChange={(v) => onUpdate({ shellAccess: v })}
          icon={Terminal}
        />

        {config.networkEnabled && (
          <div className="space-y-1">
            <label htmlFor={dominiosId} className="text-meta text-muted-foreground">
              Domínios Permitidos
            </label>
            <textarea
              id={dominiosId}
              value={config.allowedDomains.join('\n')}
              onChange={(e) =>
                onUpdate({ allowedDomains: e.target.value.split('\n').filter(Boolean) })
              }
              className="w-full h-20 p-2 bg-background border border-border rounded text-meta font-mono text-muted-foreground resize-none focus:border-primary focus:outline-none"
              placeholder={'api.exemplo.com\ngithub.com\npypi.org'}
            />
          </div>
        )}

        <div className="p-3 rounded-lg bg-background border border-border">
          <p className="text-meta font-medium text-foreground mb-2">Resumo de Segurança</p>
          <div className="space-y-1 text-meta">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Runtime</span>
              <span className="text-foreground">{selectedRuntime?.name ?? 'N/A'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Isolamento</span>
              <Badge
                className="text-[9px]"
                style={{
                  backgroundColor: `${SECURITY_LEVEL_COLORS[selectedRuntime?.securityLevel ?? 'none']}20`,
                  color: SECURITY_LEVEL_COLORS[selectedRuntime?.securityLevel ?? 'none'],
                }}
              >
                {selectedRuntime?.securityLevel ?? 'N/A'}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Rede</span>
              <span className={config.networkEnabled ? 'text-nexus-amber' : 'text-nexus-emerald'}>
                {config.networkEnabled
                  ? `Habilitada (${config.allowedDomains.length} domínios)`
                  : 'Bloqueada'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Shell</span>
              <span className={config.shellAccess ? 'text-destructive' : 'text-nexus-emerald'}>
                {config.shellAccess ? 'Habilitado ⚠️' : 'Bloqueado'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Linguagens</span>
              <span className="text-foreground">{config.allowedLanguages.join(', ')}</span>
            </div>
          </div>
        </div>

        {(config.shellAccess || config.runtime === 'local') && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30">
            <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
            <div>
              <p className="text-meta font-medium text-destructive">
                Atenção: Configuração de Risco
              </p>
              <p className="text-meta text-destructive/80 mt-1">
                {config.runtime === 'local'
                  ? 'Runtime local não tem isolamento. Use apenas em ambiente de desenvolvimento.'
                  : 'Acesso ao shell permite execução arbitrária de comandos. Use com cautela.'}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
