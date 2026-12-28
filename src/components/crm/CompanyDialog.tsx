/**
 * CompanyDialog — ver e excluir empresa do CRM.
 *
 * O cadastro de empresa é do Singu (docs/agentes/regras-dominio.md): aqui é espelho, então os
 * campos são só leitura. Eles alimentam o cálculo de ICP: `industry`, `size_band` e `country`
 * entram no score após o enriquecimento.
 */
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
import { Trash2 } from 'lucide-react';
import {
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

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['crm'] });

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
          <DialogTitle>{isEdit ? 'Empresa' : 'Nova empresa'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'O cadastro de empresa vem do Singu. Para corrigir um dado, altere lá.'
              : 'O cadastro de empresa é feito no Singu. O CRM não cria empresa por aqui.'}
          </DialogDescription>
        </DialogHeader>

        {isEdit && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-2">
            <Label htmlFor="company-name">Nome</Label>
            <Input
              id="company-name"
              value={company?.name ?? ''}
              readOnly
              maxLength={160}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-domain">Domínio</Label>
            <Input
              id="company-domain"
              value={company?.domain ?? ''}
              readOnly
              placeholder="empresa.com.br"
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-industry">Setor</Label>
            <Input
              id="company-industry"
              value={company?.industry ?? ''}
              readOnly
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-country">País (ISO-2)</Label>
            <Input
              id="company-country"
              value={company?.country ?? ''}
              readOnly
              placeholder="BR"
              maxLength={2}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="company-size">Porte</Label>
            <Select value={company?.size_band ?? NONE} disabled>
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
        )}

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
              Fechar
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
