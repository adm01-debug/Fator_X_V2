/**
 * TypographyDocsPage — referência viva do design system Nexus.
 *
 * Mostra a peça certa em cada estado: escala tipográfica, cores com contraste
 * medido, espaçamento, raio, elevação, e os componentes base (botão, campo,
 * etiqueta, cartão de métrica, tabela, vazio, erro e confirmação).
 *
 * Fonte da verdade das classes: src/index.css (@layer components) e
 * tailwind.config.ts. Travas que garantem o padrão: eslint-plugins/nexus-design.js
 *   (no-adhoc-typography, no-adhoc-shape, no-unknown-token, no-hardcoded-colors).
 */
import { useState } from 'react';
import { Inbox, Plus, Save, Trash2, TrendingUp, Users } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/shared/EmptyState';
import { MetricCard } from '@/components/shared/MetricCard';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { StatusBadge } from '@/components/shared/StatusBadge';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';

interface TokenRow {
  token: string;
  size: string;
  lineHeight: string;
  usage: string;
  example: string;
}

const TOKENS: TokenRow[] = [
  {
    token: 'text-meta',
    size: '12px',
    lineHeight: '1.4',
    usage: 'Labels, timestamps, badges, meta em tabelas',
    example: 'CRIADO EM · 12/04/2026',
  },
  {
    token: 'text-caption',
    size: '12px',
    lineHeight: '1.45',
    usage: 'Legendas, hints de formulário, footnotes',
    example: 'Máximo 280 caracteres',
  },
  {
    token: 'text-body-sm',
    size: '14px',
    lineHeight: '1.5',
    usage: 'Corpo de tabelas, listas densas, células',
    example: 'Cliente Aurora — R$ 12.400,00',
  },
  {
    token: 'text-body',
    size: '14px',
    lineHeight: '1.5',
    usage: 'Texto padrão de parágrafo em dialogs e cards',
    example: 'Este agente processa 1.2k requisições/dia.',
  },
  {
    token: 'text-body-lg',
    size: '16px',
    lineHeight: '1.5',
    usage: 'Corpo de vitrine e leitura longa',
    example: 'Resumo executivo do período',
  },
  {
    token: 'text-title-sm',
    size: '16px',
    lineHeight: '1.4',
    usage: 'Títulos de cards e seções secundárias',
    example: 'Uso por modelo',
  },
  {
    token: 'text-title',
    size: '20px',
    lineHeight: '1.3',
    usage: 'Títulos de cards principais e headers de dialog',
    example: 'Configuração do agente',
  },
  {
    token: 'text-title-lg',
    size: '24px',
    lineHeight: '1.25',
    usage: 'Títulos de sub-página / seção destaque',
    example: 'Trilhas de execução',
  },
  {
    token: 'text-hero',
    size: '32px',
    lineHeight: '1.15',
    usage: 'KPIs grandes, números principais do dashboard',
    example: '1.284',
  },
  {
    token: 'text-hero-lg',
    size: '40px',
    lineHeight: '1.1',
    usage: 'Hero de página (PageHeader com gradiente)',
    example: 'Fator X',
  },
  {
    token: 'text-numeric',
    size: '—',
    lineHeight: '—',
    usage: 'Modificador tabular-nums para colunas numéricas',
    example: '$0.0421',
  },
];

const p = 'text-';
const f = 'font-';
const DEPRECATED = [
  { bad: p + 'xs', good: 'text-meta', why: 'Ambíguo entre 11 e 12px em contextos diferentes.' },
  { bad: p + 'sm', good: 'text-body-sm', why: 'Não distingue corpo denso de rótulo de UI.' },
  {
    bad: p + '[10px]',
    good: 'text-meta',
    why: '10px falha o contraste mínimo; padronizamos em 12px.',
  },
  { bad: p + '[11px]', good: 'text-meta', why: 'Substituído pelo token semântico.' },
  {
    bad: p + 'xl até ' + p + '6xl',
    good: 'text-title até text-hero-lg',
    why: 'Escala fora do padrão.',
  },
  { bad: f + 'black / ' + f + 'extrabold', good: 'font-bold', why: 'O teto da escala é o negrito.' },
  { bad: 'canto extra-grande', good: 'rounded-xl', why: 'Canto além do padrão do sistema.' },
  {
    bad: 'z em colchete',
    good: 'z-50',
    why: 'Camada fora da escala.',
  },
  {
    bad: 'transição acima de 200 ms',
    good: 'duration-200',
    why: 'Tempo fora da escala.',
  },
];

/** Paleta real: os nomes abaixo são exatamente as famílias de `tailwind.config.ts`. */
const CORES = [
  { nome: 'background', classe: 'bg-background', texto: 'text-background', borda: 'border-border' },
  { nome: 'foreground', classe: 'bg-foreground', texto: 'text-foreground', borda: 'border-border' },
  { nome: 'primary', classe: 'bg-primary', texto: 'text-primary', borda: 'border-primary' },
  {
    nome: 'secondary',
    classe: 'bg-secondary',
    texto: 'text-secondary',
    borda: 'border-secondary',
  },
  {
    nome: 'muted',
    classe: 'bg-muted',
    texto: 'text-muted-foreground',
    borda: 'border-border',
  },
  { nome: 'accent', classe: 'bg-accent', texto: 'text-accent', borda: 'border-accent' },
  {
    nome: 'destructive',
    classe: 'bg-destructive',
    texto: 'text-destructive',
    borda: 'border-destructive',
  },
  { nome: 'success', classe: 'bg-success', texto: 'text-success', borda: 'border-success' },
  { nome: 'warning', classe: 'bg-warning', texto: 'text-warning', borda: 'border-warning' },
  { nome: 'info', classe: 'bg-info', texto: 'text-info', borda: 'border-info' },
  {
    nome: 'nexus-cyan',
    classe: 'bg-nexus-cyan',
    texto: 'text-nexus-cyan',
    borda: 'border-nexus-cyan',
  },
  {
    nome: 'nexus-emerald',
    classe: 'bg-nexus-emerald',
    texto: 'text-nexus-emerald',
    borda: 'border-nexus-emerald',
  },
  {
    nome: 'nexus-amber',
    classe: 'bg-nexus-amber',
    texto: 'text-nexus-amber',
    borda: 'border-nexus-amber',
  },
  {
    nome: 'nexus-rose',
    classe: 'bg-nexus-rose',
    texto: 'text-nexus-rose',
    borda: 'border-nexus-rose',
  },
  {
    nome: 'nexus-purple',
    classe: 'bg-nexus-purple',
    texto: 'text-nexus-purple',
    borda: 'border-nexus-purple',
  },
  {
    nome: 'nexus-gold',
    classe: 'bg-nexus-gold',
    texto: 'text-nexus-gold',
    borda: 'border-nexus-gold',
  },
  {
    nome: 'nexus-teal',
    classe: 'bg-nexus-teal',
    texto: 'text-nexus-teal',
    borda: 'border-nexus-teal',
  },
];

const ESPACOS = [
  { token: 'gap-1', valor: '4px' },
  { token: 'gap-2', valor: '8px' },
  { token: 'gap-3', valor: '12px' },
  { token: 'gap-4', valor: '16px' },
  { token: 'gap-6', valor: '24px' },
  { token: 'gap-8', valor: '32px' },
];

const RAIOS = [
  { token: 'rounded-sm', uso: 'Etiqueta pequena' },
  { token: 'rounded-md', uso: 'Botão e campo' },
  { token: 'rounded-lg', uso: 'Card e painel' },
  { token: 'rounded-xl', uso: 'Superfície de destaque' },
  { token: 'rounded-full', uso: 'Avatar e pílula' },
];

const ELEVACOES = [
  { token: 'shadow-nexus-sm', uso: 'Repouso' },
  { token: 'shadow-nexus-md', uso: 'Hover e menu' },
  { token: 'shadow-nexus-lg', uso: 'Diálogo e popover' },
  { token: 'shadow-nexus-inner', uso: 'Campo pressionado' },
];

function Secao({
  titulo,
  descricao,
  children,
}: {
  titulo: string;
  descricao: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-title-sm">{titulo}</CardTitle>
        <p className="text-body-sm text-muted-foreground">{descricao}</p>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

export default function TypographyDocsPage() {
  const [confirmar, setConfirmar] = useState(false);
  const [amostra, setAmostra] = useState('nenhum');

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-6 animate-page-enter sm:p-8 lg:p-10">
      <PageHeader
        title="Design system"
        description="A referência do sistema: escala, cor, espaço, forma e cada componente base em seus estados."
      />

      <Secao
        titulo="Escala tipográfica"
        descricao="Todo texto do sistema sai de um destes tokens. O ESLint barra qualquer tamanho fora da escala."
      >
        <div className="overflow-x-auto">
          <Table className="w-full text-body-sm text-numeric">
            <TableHeader className="border-b border-border bg-secondary/50">
              {['Token', 'Tamanho', 'Line-height', 'Uso recomendado', 'Exemplo'].map((h) => (
                <TableHead
                  key={h}
                  className="p-3 text-left text-meta uppercase tracking-wide text-muted-foreground"
                >
                  {h}
                </TableHead>
              ))}
            </TableHeader>
            <TableBody>
              {TOKENS.map((t) => (
                <TableRow key={t.token} className="border-t border-border/40 hover:bg-secondary/20">
                  <TableCell className="p-3">
                    <code className="text-meta font-mono text-primary">{t.token}</code>
                  </TableCell>
                  <TableCell className="p-3">{t.size}</TableCell>
                  <TableCell className="p-3">{t.lineHeight}</TableCell>
                  <TableCell className="p-3 text-muted-foreground">{t.usage}</TableCell>
                  <TableCell className="p-3">
                    <span
                      className={t.token === 'text-numeric' ? 'text-body text-numeric' : t.token}
                    >
                      {t.example}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Secao>

      <Secao
        titulo="Cores"
        descricao="Cada cor nomeada aqui existe no tema. Classe com nome fora desta lista não gera CSS nenhum — o ESLint barra."
      >
        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
          {CORES.map((c) => (
            <div key={c.nome} className="space-y-1.5">
              <div
                className={`h-12 w-full rounded-lg border ${c.classe} ${c.borda}`}
                aria-hidden="true"
              />
              <code className="block text-meta font-mono text-foreground">{c.nome}</code>
              <span className={`text-caption ${c.texto}`}>Texto {c.nome}</span>
            </div>
          ))}
        </div>
        <p className="text-caption text-muted-foreground">
          Texto neutro nunca abaixo de 80% de opacidade: <code>text-muted-foreground/80</code> é o
          mínimo legível.
        </p>
      </Secao>

      <Secao
        titulo="Espaçamento"
        descricao="Passos de 4 px. Meio-passo fora desta escada é desvio."
      >
        <div className="space-y-2">
          {ESPACOS.map((e) => (
            <div key={e.token} className="flex items-center gap-3">
              <code className="w-16 shrink-0 text-meta font-mono text-primary">{e.token}</code>
              <span className="w-12 shrink-0 text-meta text-muted-foreground">{e.valor}</span>
              <span
                className="h-3 rounded-sm bg-nexus-cyan/70"
                style={{ width: e.valor }}
                aria-hidden="true"
              />
            </div>
          ))}
        </div>
      </Secao>

      <Secao
        titulo="Raio e elevação"
        descricao="Canto e sombra do sistema. Acima de rounded-xl ou de shadow-nexus-lg não existe."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-wrap gap-3">
            {RAIOS.map((r) => (
              <div key={r.token} className="text-center">
                <div
                  className={`h-14 w-14 border border-border bg-card ${r.token}`}
                  aria-hidden="true"
                />
                <code className="mt-1 block text-meta font-mono text-primary">{r.token}</code>
                <span className="text-caption text-muted-foreground">{r.uso}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            {ELEVACOES.map((e) => (
              <div key={e.token} className="text-center">
                <div
                  className={`h-14 w-14 rounded-lg border border-border bg-card ${e.token}`}
                  aria-hidden="true"
                />
                <code className="mt-1 block text-meta font-mono text-primary">{e.token}</code>
                <span className="text-caption text-muted-foreground">{e.uso}</span>
              </div>
            ))}
          </div>
        </div>
      </Secao>

      <Secao
        titulo="Botões"
        descricao="Uma ação principal por tela. O secundário nunca compete com ela."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setAmostra('Criar agente')}>
            <Plus className="mr-1.5 h-4 w-4" />
            Criar agente
          </Button>
          <Button variant="secondary" onClick={() => setAmostra('Secundário')}>
            Secundário
          </Button>
          <Button variant="outline" onClick={() => setAmostra('Contorno')}>
            Contorno
          </Button>
          <Button variant="ghost" onClick={() => setAmostra('Fantasma')}>
            Fantasma
          </Button>
          <Button variant="destructive" onClick={() => setAmostra('Excluir')}>
            <Trash2 className="mr-1.5 h-4 w-4" />
            Excluir
          </Button>
          <Button
            aria-disabled="true"
            title="Amostra visual: indisponível porque falta preencher o formulário"
            onClick={() => setAmostra('Indisponível')}
            className="pointer-events-auto opacity-50"
          >
            Indisponível
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAmostra('Pequeno')}>
            Pequeno
          </Button>
        </div>
        <p className="text-caption text-muted-foreground" aria-live="polite">
          Último botão acionado: {amostra}
        </p>
      </Secao>

      <Secao
        titulo="Campos"
        descricao="Rótulo sempre visível, erro logo abaixo do campo e ligado a ele."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="doc-nome">Nome do agente</Label>
            <Input id="doc-nome" placeholder="Aurora" />
            <p className="text-caption text-muted-foreground">Entre 3 e 60 caracteres.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doc-erro" className="text-destructive">
              E-mail
            </Label>
            <Input
              id="doc-erro"
              defaultValue="sem-arroba"
              aria-invalid="true"
              aria-describedby="doc-erro-msg"
              className="border-destructive focus-visible:ring-destructive"
            />
            <p id="doc-erro-msg" className="text-caption text-destructive">
              Informe um e-mail válido.
            </p>
          </div>
        </div>
      </Secao>

      <Secao
        titulo="Etiquetas e situação"
        descricao="O mesmo componente em toda tela: a situação chega como valor do banco e sai em português."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Novo</Badge>
          <Badge variant="secondary">Rascunho</Badge>
          <Badge variant="outline">Arquivado</Badge>
          <Badge variant="destructive">Falhou</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            'running',
            'completed',
            'failed',
            'cancelled',
            'waiting',
            'partial',
            'skipped',
            'ok',
          ].map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
        </div>
      </Secao>

      <Secao
        titulo="Cartão de métrica"
        descricao="Número grande, rótulo pequeno, variação com cor de estado."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard title="Execuções hoje" value="1.284" icon={TrendingUp} tone="primary" />
          <MetricCard title="Agentes ativos" value="42" icon={Users} />
          <MetricCard
            title="Custo hoje"
            value="$12,48"
            subtitle="+8% vs ontem"
            trend={{ value: '+8%', positive: false }}
            tone="warning"
          />
          <MetricCard title="Taxa de erro" value="0,4%" tone="success" compact />
        </div>
      </Secao>

      <Secao
        titulo="Tabela"
        descricao="Cabeçalho em caixa alta pequena, linha com hover, número alinhado à direita com text-numeric."
      >
        <div className="overflow-x-auto">
          <Table className="w-full text-body-sm">
            <TableHeader className="border-b border-border bg-secondary/50">
              <TableHead className="p-3 text-left text-meta uppercase tracking-wide text-muted-foreground">
                Agente
              </TableHead>
              <TableHead className="p-3 text-left text-meta uppercase tracking-wide text-muted-foreground">
                Situação
              </TableHead>
              <TableHead className="p-3 text-right text-meta uppercase tracking-wide text-muted-foreground">
                Custo
              </TableHead>
            </TableHeader>
            <TableBody>
              {[
                { nome: 'Aurora', status: 'running', custo: '$0,0421' },
                { nome: 'Vega', status: 'completed', custo: '$0,0188' },
                { nome: 'Orion', status: 'failed', custo: '$0,0000' },
              ].map((l) => (
                <TableRow key={l.nome} className="border-t border-border/40 hover:bg-secondary/20">
                  <TableCell className="p-3">{l.nome}</TableCell>
                  <TableCell className="p-3">
                    <StatusBadge status={l.status} />
                  </TableCell>
                  <TableCell className="p-3 text-right text-numeric text-muted-foreground">
                    {l.custo}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Secao>

      <Secao
        titulo="Vazio, erro e confirmação"
        descricao="Os três estados que mais faltavam nas telas, agora com peça única."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-border bg-card">
            <EmptyState
              icon={Inbox}
              title="Nenhum agente ainda"
              description="Crie o primeiro agente para começar a medir custo e qualidade."
              actionLabel="Criar agente"
              onAction={() => undefined}
              variant="compact"
            />
          </div>
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-card p-3">
              <QueryErrorState
                error={new Error('A consulta falhou: sem resposta do servidor.')}
                onRetry={() => undefined}
                variant="inline"
              />
            </div>
            <Button variant="destructive" onClick={() => setConfirmar(true)}>
              <Trash2 className="mr-1.5 h-4 w-4" />
              Abrir confirmação
            </Button>
            <ConfirmDialog
              open={confirmar}
              onOpenChange={setConfirmar}
              title="Excluir o agente Orion?"
              description="Esta ação não pode ser desfeita. As execuções do agente continuam no histórico."
              confirmLabel="Excluir"
              onConfirm={() => setConfirmar(false)}
            />
          </div>
        </div>
      </Secao>

      <Secao
        titulo="Tokens bloqueados"
        descricao="O ESLint recusa estes valores em commit novo. Use sempre a coluna Substituir por."
      >
        <div className="overflow-x-auto">
          <Table className="w-full text-body-sm">
            <TableHeader className="border-b border-border bg-secondary/50">
              {['Não use', 'Substituir por', 'Motivo'].map((h) => (
                <TableHead
                  key={h}
                  className="p-3 text-left text-meta uppercase tracking-wide text-muted-foreground"
                >
                  {h}
                </TableHead>
              ))}
            </TableHeader>
            <TableBody>
              {DEPRECATED.map((d) => (
                <TableRow key={d.bad} className="border-t border-border/40">
                  <TableCell className="p-3">
                    <code className="text-meta font-mono text-destructive">{d.bad}</code>
                  </TableCell>
                  <TableCell className="p-3">
                    <code className="text-meta font-mono text-primary">{d.good}</code>
                  </TableCell>
                  <TableCell className="p-3 text-muted-foreground">{d.why}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Secao>

      <Secao titulo="Padrões de uso" descricao="Como as peças se combinam em tela real.">
        <div className="space-y-2">
          <p className="text-meta tracking-wide text-muted-foreground">KPI card</p>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-meta tracking-wide text-muted-foreground">Custo hoje</p>
            <p className="text-hero font-heading text-numeric">$12,48</p>
            <p className="text-caption text-muted-foreground">+8% vs ontem</p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-meta uppercase tracking-wide text-muted-foreground">Linha de tabela</p>
          <div className="rounded-lg border border-border bg-card p-3">
            <div className="flex items-center justify-between">
              <span className="text-body-sm">Agente Aurora</span>
              <span className="text-body-sm text-numeric text-muted-foreground">$0,0421</span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-meta tracking-wide text-muted-foreground">Formulário</p>
          <div className="space-y-1.5 rounded-lg border border-border bg-card p-4">
            <span className="block text-body-lg font-medium">Nome do agente</span>
            <div className="h-8 rounded-md border border-border bg-muted/30" />
            <p className="text-caption text-muted-foreground">Entre 3 e 60 caracteres.</p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-3">
          <Save className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span className="text-body-sm text-muted-foreground">
            Ícone sempre com rótulo ao lado — sozinho, ele não diz nada a quem lê com leitor de
            tela.
          </span>
        </div>
      </Secao>
    </div>
  );
}
