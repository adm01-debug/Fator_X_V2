import { useState, useEffect } from 'react';
import {
  Building2,
  KeyRound,
  UserPlus,
  Link2,
  Copy,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';

import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared/PageHeader';
import {
  getSsoConfig,
  salvarSsoConfig,
  listSsoDomains,
  adicionarSsoDominio,
  removerSsoDominio,
  type SsoProvider,
  type SsoDomain,
} from '@/services/ssoService';
import { toast } from 'sonner';

const PROVIDERS: Array<{ key: SsoProvider; name: string; color: string }> = [
  { key: 'okta', name: 'Okta', color: 'bg-nexus-blue' },
  { key: 'azure-ad', name: 'Azure AD / Entra ID', color: 'bg-nexus-cyan' },
  { key: 'google', name: 'Google Workspace', color: 'bg-nexus-green' },
  { key: 'onelogin', name: 'OneLogin', color: 'bg-nexus-amber' },
  { key: 'auth0', name: 'Auth0', color: 'bg-nexus-purple' },
  { key: 'custom', name: 'Custom SAML 2.0', color: 'bg-muted' },
];

export default function EnterpriseSSOPage() {
  const [provider, setProvider] = useState<SsoProvider>('okta');
  const [enforced, setEnforced] = useState(false);
  const [scimEnabled, setScimEnabled] = useState(false);
  const [metadataUrl, setMetadataUrl] = useState('');
  const [entityId, setEntityId] = useState('');
  const [acsUrl] = useState('https://nexus.fatorx.app/auth/saml/callback');
  const [scimEndpoint] = useState('https://nexus.fatorx.app/scim/v2');
  const [domains, setDomains] = useState<SsoDomain[]>([]);
  const [newDomain, setNewDomain] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [config, lista] = await Promise.all([getSsoConfig(), listSsoDomains()]);
        if (!vivo) return;
        setProvider(config.provider);
        setEnforced(config.enforced);
        setScimEnabled(config.scim_enabled);
        setMetadataUrl(config.metadata_url);
        setEntityId(config.entity_id);
        setDomains(lista);
      } catch (e) {
        if (vivo) setErro(e instanceof Error ? e.message : 'Falha ao carregar a configuração de SSO');
      } finally {
        if (vivo) setCarregando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const salvarConfiguracao = async () => {
    setSalvando(true);
    try {
      await salvarSsoConfig({ provider, metadata_url: metadataUrl, entity_id: entityId, enforced, scim_enabled: scimEnabled });
      toast.success('Configuração de SSO salva.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível salvar a configuração de SSO');
    } finally {
      setSalvando(false);
    }
  };

  const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

  const handleAddDomain = async () => {
    const domain = newDomain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    if (!DOMAIN_RE.test(domain)) {
      toast.error('Informe um domínio válido, por exemplo: empresa.com.br');
      return;
    }
    if (domains.some((d) => d.domain === domain)) {
      toast.error('Este domínio já foi adicionado.');
      return;
    }
    try {
      const criado = await adicionarSsoDominio(domain);
      setDomains((prev) => [...prev, criado]);
      setNewDomain('');
      toast.success(`${domain} adicionado. Configure o registro DNS para verificar.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível adicionar o domínio');
    }
  };

  const handleRemoveDomain = async (id: string, domain: string) => {
    try {
      await removerSsoDominio(id);
      setDomains((prev) => prev.filter((d) => d.id !== id));
      toast.success(`${domain} removido.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível remover o domínio');
    }
  };

  const copy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado`);
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="SSO Enterprise"
        description="SAML 2.0 + SCIM 2.0 — provisione e desprovisione usuários automaticamente via Okta, Azure AD, Google Workspace e mais."
      />

      <Card className="border-nexus-amber/30 bg-nexus-amber/5">
        <CardContent className="p-4 flex items-start gap-3">
          <AlertCircle className="h-4 w-4 text-nexus-amber mt-0.5 shrink-0" />
          <div className="space-y-1">
            <p className="text-body-sm font-bold text-foreground">Configuracao nao persistida</p>
            <p className="text-meta text-muted-foreground">
              Esta tela ainda nao grava a configuracao de SSO. Os campos abaixo servem como
              referencia dos valores que seu provedor de identidade vai precisar; nada e salvo e
              nenhum login federado e processado hoje.
            </p>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="saml">
        <TabsList>
          <TabsTrigger value="saml">
            <KeyRound className="h-4 w-4 mr-1" />
            SAML 2.0
          </TabsTrigger>
          <TabsTrigger value="scim">
            <UserPlus className="h-4 w-4 mr-1" />
            SCIM Provisioning
          </TabsTrigger>
          <TabsTrigger value="domain">
            <Building2 className="h-4 w-4 mr-1" />
            Domínios verificados
          </TabsTrigger>
        </TabsList>

        <TabsContent value="saml" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm flex items-center gap-2">
                Provider de Identidade
              </CardTitle>
              <CardDescription>Selecione seu IdP e configure o SAML SSO</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {PROVIDERS.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => setProvider(p.key)}
                    className={`p-3 rounded-lg border-2 text-left transition-all ${provider === p.key ? 'border-primary bg-primary/8 shadow-nexus-md' : 'border-border/50 hover:border-border'}`}
                  >
                    <div className={`w-8 h-8 rounded-md ${p.color} mb-2`} />
                    <div className="text-body-sm font-medium">{p.name}</div>
                    {provider === p.key && <CheckCircle2 className="h-4 w-4 text-primary mt-1" />}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-body-sm">1. Configure no seu IdP</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-meta">ACS URL (Assertion Consumer Service)</Label>
                  <div className="flex gap-2">
                    <Input value={acsUrl} readOnly className="font-mono text-meta" />
                    <Button size="icon" variant="outline" onClick={() => copy(acsUrl, 'ACS URL')}>
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-meta">Entity ID / Audience</Label>
                  <div className="flex gap-2">
                    <Input value="urn:nexus:fatorx:saml" readOnly className="font-mono text-meta" />
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => copy('urn:nexus:fatorx:saml', 'Entity ID')}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-meta">Name ID Format</Label>
                  <Input
                    value="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress"
                    readOnly
                    className="font-mono text-meta"
                  />
                </div>
                <div className="text-meta text-muted-foreground p-3 bg-muted/30 rounded-md">
                  Atributos requeridos: <code>email</code>, <code>firstName</code>,{' '}
                  <code>lastName</code>, <code>groups</code> (opcional)
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-body-sm">2. Cole metadata do IdP</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-meta">Metadata URL</Label>
                  <Input
                    value={metadataUrl}
                    onChange={(e) => setMetadataUrl(e.target.value)}
                    placeholder="https://your-idp.com/metadata.xml"
                    className="text-meta"
                  />
                </div>
                <div className="text-center text-meta text-muted-foreground py-1">— ou —</div>
                <div className="space-y-1.5">
                  <Label className="text-meta">SAML Entity ID do IdP</Label>
                  <Input
                    value={entityId}
                    onChange={(e) => setEntityId(e.target.value)}
                    placeholder="http://www.okta.com/exk..."
                    className="text-meta"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-meta">Certificate (X.509 PEM)</Label>
                  <Textarea
                    placeholder="-----BEGIN CERTIFICATE-----&#10;..."
                    className="text-meta font-mono h-24"
                  />
                </div>
                <Button className="w-full" onClick={salvarConfiguracao} disabled={salvando || carregando}>
                  {salvando ? 'Salvando…' : 'Salvar configuração'}
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <div className="text-body-sm font-medium">Forçar SSO para todo o workspace</div>
                <div className="text-meta text-muted-foreground">
                  Usuários só conseguem entrar via SAML — desabilita login por senha
                </div>
              </div>
              <Switch checked={enforced} onCheckedChange={setEnforced} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="scim" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">SCIM 2.0 Provisioning</CardTitle>
              <CardDescription>
                Sincronize usuários e grupos automaticamente do seu IdP
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between p-3 border border-border/50 rounded-md">
                <div>
                  <div className="text-body-sm font-medium">Habilitar SCIM</div>
                  <div className="text-meta text-muted-foreground">
                    Cria/atualiza/desativa usuários automaticamente
                  </div>
                </div>
                <Switch checked={scimEnabled} onCheckedChange={setScimEnabled} />
              </div>

              {scimEnabled && (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-meta">SCIM Base URL</Label>
                    <div className="flex gap-2">
                      <Input value={scimEndpoint} readOnly className="font-mono text-meta" />
                      <Button
                        size="icon"
                        variant="outline"
                        onClick={() => copy(scimEndpoint, 'SCIM URL')}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-meta">Bearer Token</Label>
                    <div className="flex gap-2">
                      <Input
                        value=""
                        placeholder="Nenhum token emitido"
                        readOnly
                        className="font-mono text-meta"
                        disabled
                      />
                    </div>
                    <div className="text-meta text-muted-foreground">
                      Nenhum token foi emitido: a emissao depende do provisionamento SCIM, que ainda
                      nao existe no backend.
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-2">
                    <Card>
                      <CardContent className="p-3">
                        <div className="text-meta text-muted-foreground">
                          Usuários sincronizados
                        </div>
                        <div className="text-2xl font-bold">0</div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-3">
                        <div className="text-meta text-muted-foreground">Grupos</div>
                        <div className="text-2xl font-bold">0</div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-3">
                        <div className="text-meta text-muted-foreground">Última sync</div>
                        <div className="text-body-sm font-medium pt-1">—</div>
                      </CardContent>
                    </Card>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="domain" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-title-sm">Domínios verificados</CardTitle>
              <CardDescription>Apenas emails destes domínios podem usar SSO</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input
                  placeholder="empresa.com.br"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddDomain();
                  }}
                  aria-label="Novo domínio SSO"
                />
                <Button onClick={handleAddDomain} disabled={!newDomain.trim()}>
                  Adicionar
                </Button>
              </div>
              {erro && (
                <p className="text-body-sm text-destructive py-2" role="alert">
                  {erro}
                </p>
              )}
              {domains.length === 0 ? (
                <p className="text-body-sm text-muted-foreground py-4 text-center">
                  Nenhum domínio configurado.
                </p>
              ) : (
                domains.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-3 border border-border/50 rounded-md"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="text-body-sm font-mono truncate">{d.domain}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {d.verified ? (
                        <Badge
                          variant="outline"
                          className="text-nexus-green border-nexus-green/30 bg-nexus-green/10"
                        >
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          Verificado
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-nexus-amber border-nexus-amber/30 bg-nexus-amber/10"
                        >
                          <AlertCircle className="h-3 w-3 mr-1" />
                          Pendente DNS
                        </Badge>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        onClick={() => handleRemoveDomain(d.id, d.domain)}
                        aria-label={`Remover ${d.domain}`}
                        title={`Remover ${d.domain}`}
                      >
                        <span aria-hidden="true" className="text-meta">
                          ×
                        </span>
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
