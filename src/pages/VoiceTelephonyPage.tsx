import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/shared/EmptyState';
import { Phone, PhoneCall, Volume2, Clock, DollarSign } from 'lucide-react';

// Não há provedor de telefonia integrado: a tela não tem o que medir nem o que salvar.
const METRICS = [
  { label: 'Chamadas hoje', icon: Phone },
  { label: 'Duração média', icon: Clock },
  { label: 'Custo do mês', icon: DollarSign },
  { label: 'Taxa sucesso', icon: Volume2 },
];

const TABS = [
  { value: 'calls', label: 'Chamadas', title: 'Nenhuma chamada registrada', icon: PhoneCall },
  {
    value: 'config',
    label: 'Configuração',
    title: 'Configuração de voz indisponível',
    icon: Volume2,
  },
  { value: 'numbers', label: 'Números', title: 'Nenhum número conectado', icon: Phone },
];

export default function VoiceTelephonyPage() {
  return (
    <div className="container mx-auto p-6 space-y-6 animate-fade-in">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <PhoneCall className="h-8 w-8 text-primary" />
          <h1 className="text-title-lg font-bold text-foreground">Voz e telefonia</h1>
        </div>
        <p className="text-muted-foreground">
          Agentes que falam — atendimento por voz, SDR outbound e cobrança automática.
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {METRICS.map(({ label, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-body-sm text-muted-foreground">{label}</p>
                  <p className="text-title-lg font-bold">—</p>
                </div>
                <Icon className="h-8 w-8 text-primary opacity-50" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="calls">
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {TABS.map((t) => (
          <TabsContent key={t.value} value={t.value}>
            <Card>
              <CardContent>
                <EmptyState
                  icon={t.icon}
                  title={t.title}
                  description="Nenhum provedor de telefonia está conectado a esta plataforma."
                />
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
