/**
 * ContactDialog — ver, marcar "não contatar" e excluir contato do CRM.
 *
 * O cadastro do contato é do Singu (docs/agentes/regras-dominio.md): aqui é espelho, então nome,
 * e-mail, telefone, cargo e empresa são só leitura.
 * `opted_out` é o consentimento de contato: quando marcado, cadências e
 * disparos devem ignorar o registro.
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
import { Switch } from '@/components/ui/switch';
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
  updateContact,
  softDeleteContact,
  type CrmContact,
  type CrmCompany,
} from '@/services/crmService';

interface ContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` = criar; objeto = editar. */
  contact: CrmContact | null;
  companies: CrmCompany[];
}

const NONE = 'none';

export function ContactDialog({ open, onOpenChange, contact, companies }: ContactDialogProps) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(contact);

  const [optedOut, setOptedOut] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOptedOut(contact?.opted_out ?? false);
  }, [open, contact]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['crm'] });

  const saveContact = useMutation({
    mutationFn: async () => {
      if (!contact) return;
      await updateContact(contact.id, { opted_out: optedOut });
    },
    onSuccess: () => {
      toast({
        title: 'Contato atualizado',
        description: contact?.full_name ?? '',
      });
      invalidate();
      onOpenChange(false);
    },
    onError: (error: unknown) =>
      toast({
        title: 'Falha ao salvar contato',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  const removeContact = useMutation({
    mutationFn: async () => {
      if (!contact) return;
      await softDeleteContact(contact.id);
    },
    onSuccess: () => {
      toast({ title: 'Contato excluído', description: contact?.full_name ?? '' });
      invalidate();
      onOpenChange(false);
    },
    onError: (error: unknown) =>
      toast({
        title: 'Falha ao excluir contato',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Contato' : 'Novo contato'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'O cadastro do contato vem do Singu. Aqui você só marca quem não quer ser contatado.'
              : 'O cadastro de contato é feito no Singu. O CRM não cria contato por aqui.'}
          </DialogDescription>
        </DialogHeader>

        {isEdit && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-2">
            <Label htmlFor="contact-name">Nome completo</Label>
            <Input
              id="contact-name"
              value={contact?.full_name ?? ''}
              readOnly
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="contact-email">E-mail</Label>
            <Input
              id="contact-email"
              type="email"
              value={contact?.email ?? ''}
              readOnly
              maxLength={160}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="contact-phone">Telefone</Label>
            <Input
              id="contact-phone"
              value={contact?.phone ?? ''}
              readOnly
              maxLength={40}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="contact-job">Cargo</Label>
            <Input
              id="contact-job"
              value={contact?.job_title ?? ''}
              readOnly
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="contact-company">Empresa</Label>
            <Select value={contact?.company_id ?? NONE} disabled>
              <SelectTrigger id="contact-company" aria-label="Empresa do contato">
                <SelectValue placeholder="Nenhuma" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Nenhuma</SelectItem>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-2 flex items-center justify-between rounded-lg border border-border p-3">
            <div>
              <p className="text-body-sm font-medium">Não contatar</p>
              <p className="text-meta text-muted-foreground">
                Marque quando o contato pediu para não receber mensagens.
              </p>
            </div>
            <Switch
              checked={optedOut}
              onCheckedChange={setOptedOut}
              aria-label="Marcar contato como não permitido"
            />
          </div>
        </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {isEdit ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" className="gap-2" disabled={removeContact.isPending}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Excluir
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Excluir este contato?</AlertDialogTitle>
                  <AlertDialogDescription>
                    O contato sai das listagens e das cadências. Os negócios vinculados são
                    preservados.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={() => removeContact.mutate()}>
                    Excluir contato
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
            {isEdit && (
              <Button
                onClick={() => saveContact.mutate()}
                disabled={saveContact.isPending}
                className="gap-2"
              >
                {saveContact.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                Salvar
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
