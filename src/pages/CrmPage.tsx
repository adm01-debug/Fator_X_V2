/**
 * CrmPage — Vendas (Fase 1 do Sales Automation).
 *
 * Lista negócios, contatos e empresas do modelo canônico `crm_*`, com resumo
 * de funil calculado a partir da probabilidade de cada estágio.
 */
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CrmSummaryCards } from '@/components/crm/CrmSummaryCards';
import { DealsTable } from '@/components/crm/DealsTable';
import { DealDialog } from '@/components/crm/DealDialog';
import { ContactsTable } from '@/components/crm/ContactsTable';
import { ContactDialog } from '@/components/crm/ContactDialog';
import { CompaniesTable } from '@/components/crm/CompaniesTable';
import { CompanyDialog } from '@/components/crm/CompanyDialog';
import { IcpProfilePanel } from '@/components/crm/IcpProfilePanel';
import { CadencesPanel } from '@/components/crm/CadencesPanel';
import { CadenceRunsPanel } from '@/components/crm/CadenceRunsPanel';
import { CrmEventAutomationPanel } from '@/components/crm/CrmEventAutomationPanel';
import { useDebounce } from '@/hooks/use-debounce';
import { Search, Layers, Gauge, Sparkles, Plus, MoreHorizontal } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  listDeals,
  listStages,
  listContacts,
  listCompanies,
  ensureDefaultPipeline,
  summarizeDeals,
  enrichCompanies,
  type DealStatus,
  type CrmDeal,
  type CrmContact,
  type CrmCompany,
} from '@/services/crmService';
import { toast } from 'sonner';
import {
  ensureDefaultIcpProfile,
  rescoreDeal,
  rescoreOpenDeals,
  TIER_LABELS,
} from '@/services/crmScoringService';

export default function CrmPage() {
  const [tab, setTab] = useState('deals');
  const [status, setStatus] = useState<DealStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const queryClient = useQueryClient();

  const [dealDialogOpen, setDealDialogOpen] = useState(false);
  const [selectedDeal, setSelectedDeal] = useState<CrmDeal | null>(null);
  const [contactDialogOpen, setContactDialogOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<CrmContact | null>(null);
  const [companyDialogOpen, setCompanyDialogOpen] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<CrmCompany | null>(null);

  const stagesQuery = useQuery({
    queryKey: ['crm', 'stages'],
    queryFn: () => listStages(),
    staleTime: 60_000,
  });

  const dealsQuery = useQuery({
    queryKey: ['crm', 'deals', status, debouncedSearch],
    queryFn: () => listDeals({ status, search: debouncedSearch || undefined }),
    staleTime: 30_000,
  });

  const contactsQuery = useQuery({
    queryKey: ['crm', 'contacts', debouncedSearch],
    queryFn: () => listContacts(debouncedSearch || undefined),
    // O diálogo de negócio escolhe contato: precisa da lista mesmo fora da aba.
    enabled: tab === 'contacts' || dealDialogOpen,
    staleTime: 30_000,
  });

  const companiesQuery = useQuery({
    queryKey: ['crm', 'companies', debouncedSearch],
    queryFn: () => listCompanies(debouncedSearch || undefined),
    staleTime: 30_000,
  });

  const seedPipeline = useMutation({
    mutationFn: ensureDefaultPipeline,
    onSuccess: () => {
      toast.success('Funil padrão pronto', { description: 'Estágios criados com sucesso.' });
      queryClient.invalidateQueries({ queryKey: ['crm'] });
    },
    onError: (error: unknown) =>
      toast.error('Falha ao criar funil', {
        description: error instanceof Error ? error.message : String(error),
      }),
  });

  const enrich = useMutation({
    mutationFn: () => enrichCompanies(),
    onSuccess: (outcome) => {
      toast.success('Enriquecimento concluído', {
        description: `${outcome.updated}/${outcome.evaluated} empresa(s) atualizada(s) · ${outcome.layers.llm} via IA.`,
      });
      queryClient.invalidateQueries({ queryKey: ['crm', 'companies'] });
    },
    onError: (error: unknown) =>
      toast.error('Falha no enriquecimento', {
        description: error instanceof Error ? error.message : String(error),
      }),
  });

  const rescore = useMutation({
    mutationFn: async () => {
      // Garante o perfil antes de pontuar: sem ICP não existe critério de corte.
      const profile = await ensureDefaultIcpProfile();
      return rescoreOpenDeals(profile);
    },
    onSuccess: (outcome) => {
      toast.success('Scores recalculados', {
        description: `${outcome.updated} negócio(s) pontuados · ${outcome.tierChanges.length} mudança(s) de faixa.`,
      });
      queryClient.invalidateQueries({ queryKey: ['crm', 'deals'] });
    },
    onError: (error: unknown) =>
      toast.error('Falha ao recalcular scores', {
        description: error instanceof Error ? error.message : String(error),
      }),
  });

  const rescoreOne = useMutation({
    mutationFn: async (deal: CrmDeal) => {
      const profile = await ensureDefaultIcpProfile();
      return rescoreDeal(deal.id, profile);
    },
    onSuccess: ({ result, previousTier }, deal) => {
      const novo = TIER_LABELS[result.tier];
      const mudou = previousTier !== null && previousTier !== result.tier;
      toast.success(`Score de "${deal.title}" recalculado`, {
        description: mudou
          ? `${result.score} pontos · faixa ${TIER_LABELS[previousTier]} → ${novo}.`
          : `${result.score} pontos · faixa ${novo}${previousTier === null ? ' (primeira pontuação)' : ''}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['crm', 'deals'] });
    },
    onError: (error: unknown) =>
      toast.error('Falha ao recalcular o score', {
        description: error instanceof Error ? error.message : String(error),
      }),
  });

  const deals = useMemo(() => dealsQuery.data ?? [], [dealsQuery.data]);
  const stages = useMemo(() => stagesQuery.data ?? [], [stagesQuery.data]);
  const summary = useMemo(() => summarizeDeals(deals, stages), [deals, stages]);

  const errorMessage =
    dealsQuery.error instanceof Error
      ? dealsQuery.error.message
      : stagesQuery.error instanceof Error
        ? stagesQuery.error.message
        : null;

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Vendas"
        description="Funil comercial nativo do Nexus — negócios, contatos e empresas são o dado oficial de vendas e disparam a automação com agentes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="gradient"
              onClick={() => {
                setSelectedDeal(null);
                setDealDialogOpen(true);
              }}
              className="gap-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Novo negócio
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Mais ações">
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => rescore.mutate()} disabled={rescore.isPending}>
                  <Gauge className="h-4 w-4" aria-hidden="true" />
                  {rescore.isPending ? 'Pontuando…' : 'Recalcular scores'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => enrich.mutate()} disabled={enrich.isPending}>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {enrich.isPending ? 'Enriquecendo…' : 'Enriquecer empresas'}
                </DropdownMenuItem>
                {stages.length === 0 && (
                  <DropdownMenuItem
                    onSelect={() => seedPipeline.mutate()}
                    disabled={seedPipeline.isPending}
                  >
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    Criar funil padrão
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {errorMessage && (
        <Card>
          <CardContent className="p-6 text-body-sm text-destructive">
            Falha ao carregar dados de vendas: {errorMessage}
          </CardContent>
        </Card>
      )}

      {(dealsQuery.isError || contactsQuery.isError || companiesQuery.isError) && (
        <div className="mb-4">
          <QueryErrorState
            error={dealsQuery.error ?? contactsQuery.error ?? companiesQuery.error}
            onRetry={() => {
              if (dealsQuery.isError) void dealsQuery.refetch();
              if (contactsQuery.isError) void contactsQuery.refetch();
              if (companiesQuery.isError) void companiesQuery.refetch();
            }}
            title="Não foi possível carregar uma parte do CRM"
          />
        </div>
      )}

      <CrmSummaryCards summary={summary} isLoading={dealsQuery.isLoading} />

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <TabsList className="w-full overflow-x-auto lg:w-auto">
            <TabsTrigger value="deals">Negócios</TabsTrigger>
            <TabsTrigger value="contacts">Contatos</TabsTrigger>
            <TabsTrigger value="companies">Empresas</TabsTrigger>
            <TabsTrigger value="icp">ICP &amp; Score</TabsTrigger>
            <TabsTrigger value="cadences">Cadências</TabsTrigger>
            <TabsTrigger value="automation">Automação</TabsTrigger>
          </TabsList>
          <div className="flex items-center gap-2 lg:w-[420px]">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome..."
                aria-label="Buscar registros de vendas"
                className="h-9 pl-9"
              />
            </div>
            {tab === 'deals' && (
              <Select value={status} onValueChange={(v) => setStatus(v as DealStatus | 'all')}>
                <SelectTrigger className="w-40" aria-label="Filtrar por situação">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as situações</SelectItem>
                  <SelectItem value="open">Abertos</SelectItem>
                  <SelectItem value="won">Ganhos</SelectItem>
                  <SelectItem value="lost">Perdidos</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        <TabsContent value="deals">
          <DealsTable
            deals={deals}
            stages={stages}
            isLoading={dealsQuery.isLoading}
            onCreate={() => {
              setSelectedDeal(null);
              setDealDialogOpen(true);
            }}
            onSelect={(deal) => {
              setSelectedDeal(deal);
              setDealDialogOpen(true);
            }}
            onRescore={(deal) => rescoreOne.mutate(deal)}
            rescoringId={rescoreOne.isPending ? (rescoreOne.variables?.id ?? null) : null}
          />
        </TabsContent>

        <TabsContent value="contacts">
          <ContactsTable
            contacts={contactsQuery.data ?? []}
            companies={companiesQuery.data ?? []}
            isLoading={contactsQuery.isLoading}
            onCreate={() => {
              setSelectedContact(null);
              setContactDialogOpen(true);
            }}
            onSelect={(contact) => {
              setSelectedContact(contact);
              setContactDialogOpen(true);
            }}
          />
        </TabsContent>

        <TabsContent value="companies">
          <CompaniesTable
            companies={companiesQuery.data ?? []}
            isLoading={companiesQuery.isLoading}
            onCreate={() => {
              setSelectedCompany(null);
              setCompanyDialogOpen(true);
            }}
            onSelect={(company) => {
              setSelectedCompany(company);
              setCompanyDialogOpen(true);
            }}
          />
        </TabsContent>

        <TabsContent value="icp">
          {/* Montagem tardia: o painel busca o perfil e só faz sentido na aba ativa. */}
          {tab === 'icp' && <IcpProfilePanel />}
        </TabsContent>

        <TabsContent value="automation">
          {/* Montagem tardia: o painel faz queries próprias; só montar na aba ativa. */}
          {tab === 'automation' && <CrmEventAutomationPanel />}
        </TabsContent>

        <TabsContent value="cadences" className="space-y-4">
          {/* Idem: cadências disparam várias queries; só montar quando visível. */}
          {tab === 'cadences' && (
            <>
              <CadencesPanel />
              <CadenceRunsPanel />
            </>
          )}
        </TabsContent>
      </Tabs>

      <DealDialog
        open={dealDialogOpen}
        onOpenChange={setDealDialogOpen}
        deal={selectedDeal}
        stages={stages}
        companies={companiesQuery.data ?? []}
        contacts={contactsQuery.data ?? []}
      />

      <ContactDialog
        open={contactDialogOpen}
        onOpenChange={setContactDialogOpen}
        contact={selectedContact}
        companies={companiesQuery.data ?? []}
      />

      <CompanyDialog
        open={companyDialogOpen}
        onOpenChange={setCompanyDialogOpen}
        company={selectedCompany}
      />
    </div>
  );
}
