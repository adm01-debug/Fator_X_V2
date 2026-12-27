import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WhatsAppSendDialog } from '@/components/deployments/WhatsAppSendDialog';

const enviarGrupo = vi.hoisted(() => vi.fn(() => Promise.resolve({ ok: true })));

vi.mock('@/services/whatsappOutboundService', () => ({
  sendWhatsAppMessage: vi.fn(),
  sendWhatsAppToGroup: enviarGrupo,
  sendWhatsAppImage: vi.fn(),
  sendWhatsAppDocument: vi.fn(),
  sendWhatsAppTemplate: vi.fn(),
}));

describe('WhatsAppSendDialog — grupo é só texto', () => {
  it('trocar para grupo descarta o tipo de mídia e exige texto', async () => {
    render(<WhatsAppSendDialog />);
    await userEvent.click(screen.getByRole('button', { name: /Enviar WhatsApp/ }));
    await userEvent.click(screen.getByRole('radio', { name: 'imagem' }));
    await userEvent.type(
      screen.getByLabelText('URL pública da imagem'),
      'https://exemplo.com/foto.png',
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Grupo de trabalho' }));

    expect(screen.queryByLabelText('URL pública da imagem')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Grupo do Zapp (JID)'), '5511999999999-1@g.us');
    const enviar = screen.getByRole('button', { name: 'Enviar Mensagem' });
    expect(enviar).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Mensagem'), 'bom dia');
    await userEvent.click(enviar);
    expect(enviarGrupo).toHaveBeenCalledWith('5511999999999-1@g.us', 'bom dia');
  });
});
