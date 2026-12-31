import { useState, useEffect } from "react";
import { MapPin, Lock, Database, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/PageHeader";
import {
  getResidencia,
  salvarResidencia,
  listarTenants,
  type DataRegion,
  type TenantResidencia,
} from "@/services/dataResidencyService";
import { toast } from "sonner";

const REGIOES: Array<{
  code: DataRegion;
  name: string;
  flag: string;
  lgpd: boolean;
  gdpr: boolean;
  sovereign: boolean;
}> = [
  { code: "br-sa-east-1", name: "Brasil — São Paulo", flag: "🇧🇷", lgpd: true, gdpr: false, sovereign: true },
  { code: "us-east-1", name: "EUA — Virginia", flag: "🇺🇸", lgpd: false, gdpr: false, sovereign: false },
  { code: "eu-west-1", name: "Irlanda — Dublin", flag: "🇮🇪", lgpd: false, gdpr: true, sovereign: false },
  { code: "eu-central-1", name: "Alemanha — Frankfurt", flag: "🇩🇪", lgpd: false, gdpr: true, sovereign: true },
  { code: "ap-southeast-1", name: "Singapura", flag: "🇸🇬", lgpd: false, gdpr: false, sovereign: false },
];

const nomeDaRegiao = (code: string) => REGIOES.find((r) => r.code === code)?.name ?? code;

export default function DataResidencyPage() {
  const [primaryRegion, setPrimaryRegion] = useState<DataRegion>("br-sa-east-1");
  const [encryptionAtRest, setEncryptionAtRest] = useState(true);
  const [byok, setByok] = useState(false);
  const [dataExportBlock, setDataExportBlock] = useState(true);
  const [aplicado, setAplicado] = useState(false);
  const [tenants, setTenants] = useState<TenantResidencia[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [config, lista] = await Promise.all([getResidencia(), listarTenants()]);
        if (!vivo) return;
        setPrimaryRegion(config.primary_region);
        setEncryptionAtRest(config.encryption_at_rest);
        setByok(config.byok_enabled);
        setDataExportBlock(config.export_blocked);
        setAplicado(config.applied);
        setTenants(lista);
      } catch (e) {
        if (vivo) setErro(e instanceof Error ? e.message : "Falha ao carregar a residência de dados");
      } finally {
        if (vivo) setCarregando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const salvar = async (mudanca: {
    primary_region?: DataRegion;
    encryption_at_rest?: boolean;
    byok_enabled?: boolean;
    export_blocked?: boolean;
  }) => {
    const proximo = {
      primary_region: mudanca.primary_region ?? primaryRegion,
      encryption_at_rest: mudanca.encryption_at_rest ?? encryptionAtRest,
      byok_enabled: mudanca.byok_enabled ?? byok,
      export_blocked: mudanca.export_blocked ?? dataExportBlock,
    };
    try {
      await salvarResidencia(proximo);
      setPrimaryRegion(proximo.primary_region);
      setEncryptionAtRest(proximo.encryption_at_rest);
      setByok(proximo.byok_enabled);
      setDataExportBlock(proximo.export_blocked);
      toast.success("Configuração de residência salva.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a configuração");
    }
  };

  const regiaoPrimaria = REGIOES.find((r) => r.code === primaryRegion);
  const regioesEmUso = new Set(tenants.map((t) => t.region));

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Data Residency & Multi-Tenant"
        description="Soberania de dados, isolamento por tenant e compliance regional (LGPD, GDPR, residency requirements)."
      />

      {erro && (
        <p className="text-body-sm text-destructive" role="alert">
          {erro}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-meta text-muted-foreground">Região primária</div>
            <div className="text-title-sm font-bold mt-1">
              {regiaoPrimaria?.flag} {regiaoPrimaria?.name ?? primaryRegion}
            </div>
            <div className="text-meta text-muted-foreground mt-1">
              {aplicado ? "Dados já migrados" : "Migração não aplicada"}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-meta text-muted-foreground">Tenants ativos</div>
            <div className="text-2xl font-bold">{carregando ? "…" : tenants.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-meta text-muted-foreground">Regiões em uso</div>
            <div className="text-2xl font-bold">{carregando ? "…" : regioesEmUso.size}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-meta text-muted-foreground">Compliance</div>
            <div className="flex gap-1 mt-1">
              <Badge className="text-meta bg-nexus-green/15 text-nexus-green border-nexus-green/30">LGPD</Badge>
              <Badge className="text-meta bg-nexus-blue/15 text-nexus-blue border-nexus-blue/30">GDPR</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-title-sm flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Regiões disponíveis
            </CardTitle>
            <CardDescription>Escolha onde seus dados são armazenados e processados</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {REGIOES.map((r) => (
              <button
                key={r.code}
                onClick={() => salvar({ primary_region: r.code })}
                className={`w-full text-left p-3 rounded-md border transition-all ${
                  primaryRegion === r.code
                    ? "border-primary bg-primary/8"
                    : "border-border/50 hover:border-border"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{r.flag}</span>
                    <div>
                      <div className="text-body-sm font-medium">{r.name}</div>
                      <div className="text-meta text-muted-foreground font-mono">{r.code}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {r.lgpd && (
                      <Badge variant="outline" className="text-meta h-5 bg-nexus-green/10 text-nexus-green border-nexus-green/30">
                        LGPD
                      </Badge>
                    )}
                    {r.gdpr && (
                      <Badge variant="outline" className="text-meta h-5 bg-nexus-blue/10 text-nexus-blue border-nexus-blue/30">
                        GDPR
                      </Badge>
                    )}
                    {r.sovereign && (
                      <Badge variant="outline" className="text-meta h-5 bg-nexus-purple/10 text-nexus-purple border-nexus-purple/30">
                        Sovereign
                      </Badge>
                    )}
                    {primaryRegion === r.code && <CheckCircle2 className="h-4 w-4 text-primary ml-1" />}
                  </div>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-title-sm flex items-center gap-2">
              <Lock className="h-4 w-4" />
              Criptografia & Controles
            </CardTitle>
            <CardDescription>Proteção em repouso, em trânsito e BYOK</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-body-sm">Encryption at Rest (AES-256)</Label>
                <p className="text-meta text-muted-foreground mt-0.5">Todos os dados em disco são cifrados</p>
              </div>
              <Switch
                checked={encryptionAtRest}
                onCheckedChange={(v) => salvar({ encryption_at_rest: v })}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-body-sm">BYOK (Bring Your Own Key)</Label>
                <p className="text-meta text-muted-foreground mt-0.5">
                  Registrar aqui a intenção; a chave em si fica no cofre
                </p>
              </div>
              <Switch checked={byok} onCheckedChange={(v) => salvar({ byok_enabled: v })} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-body-sm">Bloquear export entre regiões</Label>
                <p className="text-meta text-muted-foreground mt-0.5">Dados não saem da região primária</p>
              </div>
              <Switch
                checked={dataExportBlock}
                onCheckedChange={(v) => salvar({ export_blocked: v })}
              />
            </div>
            <p className="text-meta text-muted-foreground pt-3 border-t border-border/40 leading-relaxed">
              O modelo de isolamento é definido pela plataforma (RLS por workspace), não por tela:
              não existe escolha de schema ou database por tenant no sistema.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-title-sm flex items-center gap-2">
            <Database className="h-4 w-4" />
            Tenants
          </CardTitle>
          <CardDescription>Workspaces a que você tem acesso e a região de cada um</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="border-b border-border/40 text-left text-meta text-muted-foreground">
                  <th className="pb-2 pr-4">Tenant</th>
                  <th className="pb-2 pr-4">Região</th>
                  <th className="pb-2 pr-4">Isolamento</th>
                  <th className="pb-2">Migração</th>
                </tr>
              </thead>
              <tbody>
                {carregando && (
                  <tr>
                    <td colSpan={4} className="py-4 text-meta text-muted-foreground text-center">
                      Carregando…
                    </td>
                  </tr>
                )}
                {!carregando && tenants.length === 0 && !erro && (
                  <tr>
                    <td colSpan={4} className="py-4 text-meta text-muted-foreground text-center">
                      Nenhum workspace acessível.
                    </td>
                  </tr>
                )}
                {tenants.map((t) => (
                  <tr key={t.id} className="border-b border-border/20">
                    <td className="py-3 pr-4">
                      <div className="font-medium">{t.name}</div>
                      <div className="text-meta text-muted-foreground font-mono">{t.id.slice(0, 8)}</div>
                    </td>
                    <td className="py-3 pr-4 text-meta">{nomeDaRegiao(t.region)}</td>
                    <td className="py-3 pr-4">
                      <Badge variant="outline" className="text-meta">
                        RLS por workspace
                      </Badge>
                    </td>
                    <td className="py-3">
                      {t.applied ? (
                        <Badge className="text-meta bg-nexus-green/15 text-nexus-green border-nexus-green/30">
                          <CheckCircle2 className="h-3 w-3 mr-0.5" />
                          Aplicada
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-meta bg-nexus-amber/10 text-nexus-amber border-nexus-amber/30">
                          Pendente
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card className="border-nexus-amber/30 bg-nexus-amber/5">
        <CardContent className="p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-nexus-amber shrink-0 mt-0.5" />
          <div>
            <div className="text-body-sm font-medium">Migração entre regiões requer aprovação</div>
            <div className="text-meta text-muted-foreground mt-1">
              Escolher outra região registra a intenção. O dado só passa a residir nela depois que a
              infraestrutura confirmar — até lá a tabela de tenants mostra “Pendente”. Mover dados
              exige autorização do Workspace Owner.
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}