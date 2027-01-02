/**
 * Regressões que as ondas 2 a 10 do plano de design chegaram a introduzir em peças
 * compartilhadas. Cada caso falha se o defeito voltar.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { MetricCard } from '@/components/shared/MetricCard';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Progress } from '@/components/ui/progress';
import { handleKeyboardClick } from '@/lib/a11y';
import { toastError } from '@/lib/feedback';
import { formatDate, formatDateShort } from '@/lib/format';

describe('peças compartilhadas do design', () => {
  it('MetricCard mostra o elemento recebido, não "[object Object]"', () => {
    const { container } = render(<MetricCard title="Agentes" value={<b>42</b>} />);
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('[object');
  });

  it('confirmar ou cancelar não aciona a linha clicável que contém o diálogo', () => {
    const abrirLinha = vi.fn();
    const excluir = vi.fn();
    render(
      <div role="button" tabIndex={0} onClick={abrirLinha} onKeyDown={handleKeyboardClick}>
        <ConfirmDialog open onOpenChange={() => {}} title="Excluir?" onConfirm={excluir} />
      </div>,
    );
    const confirmar = screen.getByRole('button', { name: 'Confirmar' });
    const naoCancelado = fireEvent.keyDown(confirmar, { key: 'Enter' });
    fireEvent.click(confirmar);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(naoCancelado).toBe(true);
    expect(excluir).toHaveBeenCalledTimes(1);
    expect(abrirLinha).not.toHaveBeenCalled();
  });

  it('tecla em um botão interno não é tomada pela linha', () => {
    const abrirLinha = vi.fn();
    render(
      <div
        data-testid="linha"
        tabIndex={0}
        role="button"
        onClick={abrirLinha}
        onKeyDown={handleKeyboardClick}
      >
        <button type="button">Interno</button>
      </div>,
    );
    fireEvent.keyDown(screen.getByText('Interno'), { key: 'Enter' });
    expect(abrirLinha).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId('linha'), { key: 'Enter' });
    expect(abrirLinha).toHaveBeenCalledTimes(1);
  });

  it('barra cheia só fica vermelha onde encher é problema', () => {
    const { container, rerender } = render(<Progress value={100} />);
    expect(container.querySelector('.bg-destructive')).toBeNull();
    rerender(<Progress value={100} alertaNoLimite />);
    expect(container.querySelector('.bg-destructive')).not.toBeNull();
  });

  it('data sem hora não volta um dia', () => {
    expect(formatDate('2026-12-01')).toBe('01/12/2026');
    expect(formatDateShort('2026-12-01')).toBe('01/12/26');
  });

  it('aviso de erro mostra a mensagem do sistema e esconde a do banco', () => {
    const aviso = vi.spyOn(toast, 'error').mockReturnValue('id');
    toastError('ativar o 2FA', new Error('Código inválido'));
    expect(aviso).toHaveBeenLastCalledWith(
      'Não foi possível ativar o 2FA',
      expect.objectContaining({ description: 'Código inválido' }),
    );
    toastError('salvar', new Error('duplicate key value violates unique constraint'));
    expect(aviso.mock.lastCall?.[1]?.description).toBe(
      'Revise os campos preenchidos e tente de novo.',
    );
    aviso.mockRestore();
  });
});
