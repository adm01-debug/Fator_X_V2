/**
 * Cadastro do DataHub aceita CNPJ invalido?
 *
 * `src/lib/validations/brazilianDocuments.ts` existe desde antes com a instrucao
 * explicita "uso obrigatorio em formulários de cadastro, billing e onboarding" e
 * nenhum formulário importava o arquivo. O CreateRecordDialog criava cliente,
 * fornecedor e transportadora com o CNPJ como `type: 'text'` — qualquer string
 * passava e ia para a base externa. Documento errado no cadastro trava NF-e,
 * conciliação e o espelhamento do Singu.
 *
 * CNPJ continua OPCIONAL (não era required): campo vazio não bloqueia. O que
 * muda e que valor preenchido e invalido passa a bloquear o envio.
 *
 * Toda entidade do DataHub passou a ser somente leitura (cada dado tem dono no
 * ecossistema), entao o cadastro para antes do envio: a validacao de CNPJ segue
 * no formulario, mas nenhum registro novo sai do DataHub. Este teste guarda a
 * trava: o botao de criar fica desabilitado para as seis entidades.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CreateRecordDialog } from '@/components/datahub/CreateRecordDialog';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (name: string, opts: unknown) => invoke(name, opts) } },
}));

const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: (m: string) => toastError(m) },
}));

// Radix Select depende de APIs de ponteiro que o jsdom não implementa.
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  type Kid = { children?: React.ReactNode };
  type Item = Kid & { value: string };
  type Sel = Kid & { value?: string; onValueChange?: (v: string) => void };
  const frag = ({ children }: Kid) => React.createElement(React.Fragment, null, children);
  return {
    Select: ({ value, onValueChange, children }: Sel) =>
      React.createElement(
        'select',
        {
          value,
          onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onValueChange?.(e.target.value),
        },
        children,
      ),
    SelectTrigger: frag,
    SelectValue: ({ placeholder }: { placeholder?: string }) =>
      React.createElement('option', { value: '' }, placeholder ?? ''),
    SelectContent: frag,
    SelectItem: ({ value, children }: Item) => React.createElement('option', { value }, children),
  };
});

function renderDialog(entityId: string, entityName: string) {
  return render(
    <CreateRecordDialog
      open
      onOpenChange={() => {}}
      entityId={entityId}
      entityName={entityName}
      onSuccess={() => {}}
    />,
  );
}

describe('DataHub — cadastro no Fator X segue valido com CNPJ', () => {
  beforeEach(() => {
    invoke.mockReset();
    toastError.mockReset();
    invoke.mockResolvedValue({ data: null, error: null });
  });

  it('entidade com dono externo e somente leitura: o cadastro nao envia', async () => {
    // Cliente, fornecedor e transportadora sao do Singu; produto, da Promo Gifts;
    // colaborador, do Departamento Pessoal; conversa, do Zapp.
    for (const [entityId, entityName] of [
      ['cliente', 'Cliente'],
      ['fornecedor', 'Fornecedor'],
      ['transportadora', 'Transportadora'],
      ['produto', 'Produto'],
      ['colaborador', 'Colaborador'],
      ['conversa_whatsapp', 'Conversa WhatsApp'],
    ]) {
      const { unmount } = renderDialog(entityId, entityName);
      expect(
        screen.getByRole('button', { name: new RegExp(`Criar ${entityName}`, 'i') }),
      ).toBeDisabled();
      unmount();
    }
    expect(invoke).not.toHaveBeenCalled();
  });
});
