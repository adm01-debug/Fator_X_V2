/**
 * CompanyDialog — criar, editar e excluir empresa do CRM.
 *
 * Os campos alimentam o cálculo de ICP: `industry`, `size_band` e `country`
 * entram no score após o enriquecimento.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { Trash2, Loader2 } from 'lucide-react';
import {
  createCompany,
  updateCompany,
  softDeleteCompany,
  type CrmCompany,
  type CompanySizeBand,
} from '@/services/crmService';

interface CompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` = criar; objeto = editar. */
  company: CrmCompany | null;
}

const NONE = 'none';

const SIZE_LABEL: Record<CompanySizeBand, string> = {
  micro: 'Micro',
  small: 'Pequena',
  medium: 'Média',
  large: 'Grande',
  enterprise: 'Enterprise',
};

export function CompanyDialog({ open, onOpenChange, company }: CompanyDialogProps) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(company);

  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [industry, setIndustry] = useState('');
  const [country, setCountry] = useState('');
  const [sizeBand, setSizeBand] = useState<string>(NONE);

  useEffect(() => {
    if (!open) return;
    setName(company?.name ?? '');
    setDomain(company?.domain ?? '');
    setIndustry(company?.industry ?? '');
    setCountry(company?.country ?? '');
    setSizeBand(company?.size_band ?? NONE);
  }, [open, company]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['crm'] });

  const saveCompany = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        domain: domain.trim() || null,
        industry: industry.trim() || null,
        country: country.trim().toUpperCase() || null,
        size_band: sizeBand === NONE ? null : (sizeBand as CompanySizeBand),
      };
      if (company) {
        await updateCompany(company.id, payload);
        return;
      }
      await createCompany(payload);
    },
    onSuccess: () => {
      toast({
        title: isEdit ? 'Empresa atualizada' : 'Empresa criada',
        description: name.trim(),
      });
      invalidate();
      onOpenChange(false);
    },
    onError: (error: unknown) =>
      toast({
        title: isEdit ? 'Falha ao salvar empresa' : 'Falha ao criar empresa',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  const removeCompany = useMutation({
    mutationFn: async () => {
      if (!company) return;
      await softDeleteCompany(company.id);
    },
    onSuccess: () => {
      toast({ title: 'Empresa excluída', description: company?.name ?? '' });
      invalidate();
      onOpenChange(false);
    },
    onError: (error: unknown) =>
      toast({
        title: 'Falha ao excluir empresa',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar empresa' : 'Nova empresa'}</DialogTitle>
          <DialogDescription>
            Empresas concentram contatos e negócios e recebem o score de ICP.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-2">
            <Label htmlFor="company-name">Nome</Label>
            <Input
              id="company-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={160}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-domain">Domínio</Label>
            <Input
              id="company-domain"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="empresa.com.br"
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-industry">Setor</Label>
            <Input
              id="company-industry"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-country">País (ISO-2)</Label>
            <Input
              id="company-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="BR"
              maxLength={2}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-size">Porte</Label>
            <Select value={sizeBand} onValueChange={setSizeBand}>
              <SelectTrigger id="company-size" aria-label="Porte da empresa">
                <SelectValue placeholder="Não informado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Não informado</SelectItem>
                {(Object.keys(SIZE_LABEL) as CompanySizeBand[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {SIZE_LABEL[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {isEdit ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" className="gap-2" disabled={removeCompany.isPending}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Excluir
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Excluir esta empresa?</AlertDialogTitle>
                  <AlertDialogDescription>
                    A empresa sai das listagens e do enriquecimento. Contatos e negócios vinculados
                    são preservados.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={() => removeCompany.mutate()}>
                    Excluir empresa
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => saveCompany.mutate()}
              disabled={!name.trim() || saveCompany.isPending}
              className="gap-2"
            >
              {saveCompany.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {isEdit ? 'Salvar' : 'Criar empresa'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
