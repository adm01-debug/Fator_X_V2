/**
 * Marketplace Monetizado — Revenue Share real
 * Lê skill_registry (DB externo) + skill_marketplace_meta/purchases/reviews (Cloud).
 */
import { useState, useMemo } from 'react';
import {
  Store,
  DollarSign,
  TrendingUp,
  Star,
  Download,
  Upload,
  BarChart3,
  Wallet,
  Shield,
  Search,
  Loader2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { InfoHint } from '@/components/shared/InfoHint';
import { EmptyState } from '@/components/shared/EmptyState';
import { CardGridSkeleton } from '@/components/shared/PageSkeleton';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  listSkills,
  getSkill,
  purchaseSkill,
  listReviews,
  submitReview,
  getMyPurchases,
  getCreatorEarnings,
  getCreatorSales,
  formatPrice,
  type MarketplaceSkill,
  type ListSkillsFilters,
} from '@/services/marketplaceService';
import { MetricCard } from '@/components/shared/MetricCard';

export default function MarketplaceMonetizedPage() {
  const [tab, setTab] = useState('browse');
  const [filters, setFilters] = useState<ListSkillsFilters>({ pricing: 'all', sort: 'popular' });
  const [search, setSearch] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);

  const {
    data: skills = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['mkt-skills', filters, search],
    queryFn: () => listSkills({ ...filters, search: search || undefined }),
  });

  const { data: earnings } = useQuery({ queryKey: ['mkt-earnings'], queryFn: getCreatorEarnings });
  const { data: purchases = [] } = useQuery({
    queryKey: ['mkt-purchases'],
    queryFn: getMyPurchases,
  });
  const { data: sales = [] } = useQuery({ queryKey: ['mkt-sales'], queryFn: getCreatorSales });

  const totalInstalls = useMemo(() => skills.reduce((s, k) => s + k.install_count, 0), [skills]);

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Marketplace Monetizado"
        description="Publique skills e receba revenue share. Free, one-time ou subscription."
      />

      <InfoHint title="Como funciona">
        Criadores recebem <strong>70%</strong> de cada venda, plataforma fica com{' '}
        <strong>30%</strong> — padrão da plataforma, definido por skill em{' '}
        <code>skill_marketplace_meta.creator_payout_pct</code>. Pagamento mock nesta versão — Stripe
        Connect na próxima iteração.
      </InfoHint>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        <MetricCard
          compact
          icon={DollarSign}
          title="Receita marketplace"
          value={formatPrice((earnings?.total_revenue_cents ?? 0) + 0)}
        />
        <MetricCard
          compact
          icon={Wallet}
          title="Seus ganhos"
          value={formatPrice(earnings?.total_payout_cents ?? 0)}
        />
        <MetricCard
          compact
          icon={Download}
          title="Total instalações"
          value={totalInstalls.toLocaleString('pt-BR')}
        />
        <MetricCard compact icon={TrendingUp} title="Revenue share" value="70 / 30 (padrão)" />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="browse">
            <Store className="h-3.5 w-3.5 mr-1.5" />
            Marketplace
          </TabsTrigger>
          <TabsTrigger value="purchases">
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Minhas compras
          </TabsTrigger>
          <TabsTrigger value="creator">
            <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
            Modo Creator
          </TabsTrigger>
        </TabsList>

        <TabsContent value="browse" className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar skills..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 bg-secondary/50"
              />
            </div>
            <Select
              value={filters.category ?? 'all'}
              onValueChange={(v) => setFilters((f) => ({ ...f, category: v }))}
            >
              <SelectTrigger
                className="w-[150px] bg-secondary/50"
                aria-label="Filtro de categorias"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas categorias</SelectItem>
                <SelectItem value="tools">Ferramentas</SelectItem>
                <SelectItem value="knowledge">Conhecimento</SelectItem>
                <SelectItem value="prompts">Prompts</SelectItem>
                <SelectItem value="workflows">Workflows</SelectItem>
                <SelectItem value="integrations">Integrações</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.pricing ?? 'all'}
              onValueChange={(v) =>
                setFilters((f) => ({ ...f, pricing: v as 'all' | 'free' | 'paid' }))
              }
            >
              <SelectTrigger className="w-[130px] bg-secondary/50" aria-label="Filtro de preços">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos preços</SelectItem>
                <SelectItem value="free">Grátis</SelectItem>
                <SelectItem value="paid">Pagos</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.sort ?? 'popular'}
              onValueChange={(v) =>
                setFilters((f) => ({ ...f, sort: v as 'popular' | 'newest' | 'top_rated' }))
              }
            >
              <SelectTrigger className="w-[150px] bg-secondary/50" aria-label="Ordenar por">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="popular">Mais populares</SelectItem>
                <SelectItem value="newest">Novos</SelectItem>
                <SelectItem value="top_rated">Melhor avaliados</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {isLoading ? (
            <CardGridSkeleton count={9} cols={3} />
          ) : isError ? (
            <QueryErrorState
              error={error}
              onRetry={() => refetch()}
              title="Não foi possível carregar o marketplace"
            />
          ) : skills.length === 0 ? (
            <EmptyState
              icon={Store}
              title="Nenhuma skill encontrada"
              description="Tente outros filtros."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {skills.map((s) => (
                <SkillCard key={s.id} skill={s} onOpen={() => setSelectedSkillId(s.id)} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="purchases">
          <Card>
            <CardHeader>
              <CardTitle className="text-body-sm">Histórico de compras</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {purchases.length === 0 ? (
                <EmptyState
                  icon={Download}
                  title="Nenhuma compra ainda"
                  description="Explore o marketplace para descobrir skills."
                />
              ) : (
                purchases.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between p-3 bg-muted/30 rounded text-body-sm"
                  >
                    <div>
                      <div className="font-mono text-meta">{p.skill_id.slice(0, 8)}…</div>
                      <div className="text-meta text-muted-foreground flex items-center gap-1.5">
                        {new Date(p.created_at).toLocaleDateString('pt-BR')} · {p.payment_provider}
                        {p.payment_provider === 'mock' && MOCK_BADGE}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-medium">{formatPrice(p.amount_cents)}</div>
                      <Badge variant="outline" className="text-meta">
                        {p.status}
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="creator" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <MetricCard
              compact
              icon={DollarSign}
              title="Receita total"
              value={formatPrice(earnings?.total_revenue_cents ?? 0)}
            />
            <MetricCard
              compact
              icon={Wallet}
              title="Seu repasse"
              value={formatPrice(earnings?.total_payout_cents ?? 0)}
            />
            <MetricCard
              compact
              icon={BarChart3}
              title="Vendas"
              value={String(earnings?.total_sales ?? 0)}
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-body-sm">Vendas recentes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {sales.length === 0 ? (
                <EmptyState
                  icon={Upload}
                  title="Nenhuma venda ainda"
                  description="Publique skills no painel de Loja de skills para começar a vender."
                />
              ) : (
                sales.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-3 bg-muted/30 rounded text-body-sm"
                  >
                    <div>
                      <div className="font-mono text-meta">{s.skill_id.slice(0, 8)}…</div>
                      <div className="text-meta text-muted-foreground">
                        {new Date(s.created_at).toLocaleDateString('pt-BR')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-medium text-nexus-green">
                        +{formatPrice(s.creator_payout_cents)}
                      </div>
                      <div className="text-meta text-muted-foreground">
                        de {formatPrice(s.amount_cents)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {selectedSkillId && (
        <SkillDetailDialog skillId={selectedSkillId} onClose={() => setSelectedSkillId(null)} />
      )}
    </div>
  );
}

function SkillCard({ skill, onOpen }: { skill: MarketplaceSkill; onOpen: () => void }) {
  return (
    <Card className="hover:shadow-nexus-md transition-shadow cursor-pointer" onClick={onOpen}>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="truncate rounded text-left font-semibold text-body-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen();
                }}
              >
                {skill.name}
              </button>
              {skill.verified && <Shield className="h-3.5 w-3.5 text-nexus-emerald shrink-0" />}
            </div>
            <div className="text-meta text-muted-foreground mt-0.5 truncate">
              por {skill.author}
            </div>
          </div>
          <Badge variant="outline" className="text-meta shrink-0">
            {skill.category}
          </Badge>
        </div>
        <p className="text-meta text-muted-foreground line-clamp-2">{skill.description}</p>
        <div className="flex items-center gap-3 text-meta">
          <span className="flex items-center gap-1">
            <Star className="h-3 w-3 fill-nexus-amber text-nexus-amber" />
            {skill.avg_rating > 0 ? skill.avg_rating.toFixed(1) : '—'}
            {skill.review_count > 0 && (
              <span className="text-muted-foreground">({skill.review_count})</span>
            )}
          </span>
          <span className="text-muted-foreground">
            {skill.install_count.toLocaleString('pt-BR')} installs
          </span>
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-border/40">
          <div>
            <div className="text-title-sm font-bold">{formatPrice(skill.price_cents)}</div>
            <div className="text-meta text-muted-foreground capitalize">
              {skill.pricing_model.replace('_', ' ')}
            </div>
          </div>
          <Button
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
          >
            Ver detalhes
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Etapa 182: a RPC `purchase_skill` grava `status='completed'` e
 * `payment_provider='mock'` — não existe gateway de pagamento ligado. Sem este
 * selo a tela afirma uma venda que não aconteceu; com ele, o estado do banco e o
 * que o usuário lê coincidem. Mesma forma de AlertRuleEditor.tsx:38-41.
 */
const MOCK_BADGE = (
  <Badge variant="outline" className="text-meta h-4 border-nexus-amber/40 text-nexus-amber">
    cobrança simulada
  </Badge>
);

function SkillDetailDialog({ skillId, onClose }: { skillId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const { data: skill, isLoading } = useQuery({
    queryKey: ['mkt-skill', skillId],
    queryFn: () => getSkill(skillId),
  });
  const { data: reviews = [] } = useQuery({
    queryKey: ['mkt-reviews', skillId],
    queryFn: () => listReviews(skillId),
  });

  const buyMut = useMutation({
    mutationFn: () => purchaseSkill(skillId),
    onSuccess: (r) => {
      toast.success(
        r.amount_cents === 0
          ? 'Skill instalada!'
          : `Compra registrada — ${formatPrice(r.amount_cents)}. Cobrança simulada: nenhum valor foi debitado.`,
      );
      qc.invalidateQueries({ queryKey: ['mkt-purchases'] });
      qc.invalidateQueries({ queryKey: ['mkt-skills'] });
      qc.invalidateQueries({ queryKey: ['mkt-earnings'] });
      qc.invalidateQueries({ queryKey: ['mkt-skill', skillId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reviewMut = useMutation({
    mutationFn: () => submitReview(skillId, rating, comment),
    onSuccess: () => {
      toast.success('Avaliação enviada');
      setComment('');
      qc.invalidateQueries({ queryKey: ['mkt-reviews', skillId] });
      qc.invalidateQueries({ queryKey: ['mkt-skill', skillId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        {isLoading || !skill ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {skill.name}
                {skill.verified && <Shield className="h-4 w-4 text-nexus-emerald" />}
              </DialogTitle>
              <DialogDescription>
                v{skill.version} · por {skill.author} · {skill.category}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <p className="text-body-sm">{skill.description}</p>

              <div className="flex items-center gap-4 text-body-sm">
                <span className="flex items-center gap-1">
                  <Star className="h-4 w-4 fill-nexus-amber text-nexus-amber" />
                  <strong>{skill.avg_rating > 0 ? skill.avg_rating.toFixed(1) : '—'}</strong>
                  <span className="text-muted-foreground">({skill.review_count} avaliações)</span>
                </span>
                <span className="text-muted-foreground">
                  {skill.install_count.toLocaleString('pt-BR')} instalações
                </span>
              </div>

              <div className="flex items-center justify-between p-4 rounded-lg bg-muted/40 border border-border/40">
                <div>
                  <div className="text-title-lg font-bold">{formatPrice(skill.price_cents)}</div>
                  <div className="text-meta text-muted-foreground capitalize">
                    {skill.pricing_model.replace('_', ' ')}
                  </div>
                </div>
                <Button
                  onClick={() => buyMut.mutate()}
                  disabled={buyMut.isPending}
                  loading={buyMut.isPending}
                >
                  {skill.price_cents === 0
                    ? 'Instalar grátis'
                    : `Comprar ${formatPrice(skill.price_cents)}`}
                  {skill.price_cents > 0 && MOCK_BADGE}
                </Button>
              </div>

              <div className="space-y-3">
                <h4 className="text-body-sm font-semibold">Deixar uma avaliação</h4>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
                      onClick={() => setRating(n)}
                      className="p-0.5"
                    >
                      <Star
                        className={`h-5 w-5 ${n <= rating ? 'fill-nexus-amber text-nexus-amber' : 'text-muted-foreground'}`}
                      />
                    </button>
                  ))}
                </div>
                <Textarea
                  placeholder="Comentário (opcional)"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={2}
                />
                <Button size="sm" onClick={() => reviewMut.mutate()} disabled={reviewMut.isPending}>
                  Enviar avaliação
                </Button>
              </div>

              <div className="space-y-2 max-h-[200px] overflow-y-auto">
                <h4 className="text-body-sm font-semibold">Avaliações ({reviews.length})</h4>
                {reviews.length === 0 ? (
                  <p className="text-meta text-muted-foreground">Seja o primeiro a avaliar.</p>
                ) : (
                  reviews.map((r) => (
                    <div key={r.id} className="p-3 rounded bg-muted/30 text-body-sm">
                      <div className="flex items-center gap-1 mb-1">
                        {Array.from({ length: r.rating }).map((_, i) => (
                          <Star key={i} className="h-3 w-3 fill-nexus-amber text-nexus-amber" />
                        ))}
                        <span className="text-meta text-muted-foreground ml-2">
                          {new Date(r.created_at).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                      {r.comment && <p className="text-meta">{r.comment}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
