import { env, isEnvValid } from '@/config/env';
import { Link } from 'react-router-dom';
import { Copy, Smartphone } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/shared/PageHeader';
import { toast } from 'sonner';

const BASE_URL =
  import.meta.env.VITE_EXTERNAL_SUPABASE_URL ||
  (isEnvValid ? env.SUPABASE_URL : '') ||
  '<url-do-projeto>';

// Contrato real da edge `agent-invoke` (supabase/functions/agent-invoke/contrato.ts).
const REQUEST_EXAMPLE = `POST ${BASE_URL}/functions/v1/agent-invoke
Authorization: Bearer <jwt-do-colaborador>
x-api-key: <chave-do-sistema>        # opcional
Content-Type: application/json

{
  "agente": "<id ou nome do agente>",
  "colaborador": "<e-mail do dono do token>",
  "sistema_origem": "app-mobile",
  "mensagem": "<pergunta>"
}`;

export default function MobileSDKPage() {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(REQUEST_EXAMPLE);
      toast.success('Exemplo copiado');
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Mobile SDK"
        description="Como usar um agente Nexus em um aplicativo móvel."
      />

      <Card>
        <CardContent className="flex items-start gap-3 pt-6">
          <Smartphone className="h-6 w-6 shrink-0 text-muted-foreground" />
          <div>
            <h2 className="text-body-sm font-semibold">Ainda não há SDK móvel publicado</h2>
            <p className="text-meta text-muted-foreground mt-1">
              Não existem pacotes para iOS, Android, React Native ou Flutter. Hoje um aplicativo
              conversa com o agente por HTTP, pela porta agent-invoke.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between">
          <CardTitle className="text-body-sm">Chamada HTTP</CardTitle>
          <Button size="sm" variant="outline" onClick={() => void copy()}>
            <Copy className="h-3.5 w-3.5 mr-1" />
            Copiar
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <pre className="text-meta bg-muted/30 p-4 rounded font-mono overflow-x-auto">
            {REQUEST_EXAMPLE}
          </pre>
          <p className="text-meta text-muted-foreground">
            O agente precisa estar em produção ou em monitoramento.{' '}
            <Link to="/portal/agente" className="text-primary underline">
              Testar no Portal do Agente
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
