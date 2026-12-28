import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Users, Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { listCompanyNames, type CrmContact, type CrmCompany } from '@/services/crmService';

interface ContactsTableProps {
  contacts: CrmContact[];
  companies: CrmCompany[];
  isLoading: boolean;
  onSelect?: (contact: CrmContact) => void;
  onCreate?: () => void;
}

export function ContactsTable({
  contacts,
  companies,
  isLoading,
  onSelect,
  onCreate,
}: ContactsTableProps) {
  const companyName = new Map(companies.map((c) => [c.id, c.name]));
  // `companies` chega filtrada pela busca da tela: o nome que faltar é buscado pelo id.
  const faltando = [
    ...new Set(contacts.flatMap((c) => (c.company_id ? [c.company_id] : []))),
  ]
    .filter((id) => !companyName.has(id))
    .sort();
  const nomes = useQuery({
    queryKey: ['crm', 'company-names', faltando],
    queryFn: () => listCompanyNames(faltando),
    enabled: faltando.length > 0,
    staleTime: 60_000,
  });
  for (const c of nomes.data ?? []) companyName.set(c.id, c.name);
  const semNome = nomes.isLoading ? 'Carregando…' : nomes.isError ? 'Não carregou' : 'Sem acesso';

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (contacts.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="Nenhum contato cadastrado"
        description="O cadastro de contato vem do Singu, e essa sincronização ainda não está ligada. A automação de CRM (gatilho crm_event) também traz registros."
        actionLabel={onCreate ? 'Novo contato' : undefined}
        onAction={onCreate}
      />
    );
  }

  return (
    <div className="space-y-2">
      {onCreate && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={onCreate} className="gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo contato
          </Button>
        </div>
      )}
      <div className="rounded-lg border border-border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Empresa</TableHead>
              <TableHead>Cargo</TableHead>
              <TableHead>E-mail</TableHead>
              <TableHead>Telefone</TableHead>
              <TableHead>Contato permitido</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contacts.map((contact) => (
              <TableRow
                key={contact.id}
                className="cursor-pointer"
                onClick={() => onSelect?.(contact)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSelect?.(contact);
                }}
              >
                <TableCell className="font-medium">{contact.full_name}</TableCell>
                <TableCell className="text-muted-foreground">
                  {contact.company_id ? (companyName.get(contact.company_id) ?? semNome) : '—'}
                </TableCell>
                <TableCell className="text-muted-foreground">{contact.job_title ?? '—'}</TableCell>
                <TableCell className="text-muted-foreground">{contact.email ?? '—'}</TableCell>
                <TableCell className="text-muted-foreground">{contact.phone ?? '—'}</TableCell>
                <TableCell>
                  {contact.opted_out ? (
                    <Badge variant="destructive">Opt-out</Badge>
                  ) : (
                    <Badge variant="secondary">Sim</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
