/**
 * Cadastro do DataHub aceita CNPJ invalido?
 *
 * `src/lib/validations/brazilianDocuments.ts` existe desde antes com a instrucao
 * explicita "uso obrigatorio em formularios de cadastro, billing e onboarding" e
 * nenhum formulario importava o arquivo. O CreateRecordDialog criava cliente,
 * fornecedor e transportadora com o CNPJ como `type: 'text'` — qualquer string
 * passava e ia para a base externa. Documento errado no cadastro trava NF-e,
 * conciliacao e o espelhamento do Singu.
 *
 * CNPJ continua OPCIONAL (nao era required): campo vazio nao bloqueia. O que
 * muda e que valor preenchido e invalido passa a bloquear o envio.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CreateRecordDialog } from '@/components/datahub/CreateRecordDialog';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (name: string, opts: unknown) => invoke(name, opts) } },
}));

const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: (m: string) => toastError(m) },
}));

// Radix Select depende de APIs de ponteiro que o jsdom nao implementa.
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

const CNPJ_VALIDO = '11.222.333/0001-81';
const CNPJ_INVALIDO = '11.111.111/1111-11';

function renderDialog() {
  return render(
    <CreateRecordDialog
      open
      onOpenChange={() => {}}
      entityId="cliente"
      entityName="Cliente"
      onSuccess={() => {}}
    />,
  );
}

function preencher(placeholder: string, valor: string) {
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value: valor } });
}

describe('DataHub — cadastro de cliente valida CNPJ', () => {
  beforeEach(() => {
    invoke.mockReset();
    toastError.mockReset();
    invoke.mockResolvedValue({ data: null, error: null });
  });

  it('bloqueia envio e explica o erro quando o CNPJ e invalido', async () => {
    renderDialog();
    preencher('Ex: Empresa ABC Ltda', 'Empresa ABC Ltda');
    preencher('00.000.000/0000-00', CNPJ_INVALIDO);

    expect(await screen.findByText('CNPJ inválido')).toBeInTheDocument();
    const botao = screen.getByRole('button', { name: /Criar Cliente/i });
    expect(botao).toBeDisabled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('libera envio com CNPJ valido e nao mostra erro', async () => {
    renderDialog();
    preencher('Ex: Empresa ABC Ltda', 'Empresa ABC Ltda');
    preencher('00.000.000/0000-00', CNPJ_VALIDO);

    expect(screen.queryByText('CNPJ inválido')).not.toBeInTheDocument();
    const botao = screen.getByRole('button', { name: /Criar Cliente/i });
    await waitFor(() => expect(botao).toBeEnabled());

    fireEvent.click(botao);
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    expect(invoke.mock.calls[0][0]).toBe('datahub-query');
  });

  it('CNPJ vazio continua permitido (campo nao era obrigatorio)', async () => {
    renderDialog();
    preencher('Ex: Empresa ABC Ltda', 'Empresa ABC Ltda');

    expect(screen.queryByText('CNPJ inválido')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Criar Cliente/i })).toBeEnabled();
  });
});
