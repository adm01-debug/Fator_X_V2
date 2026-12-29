/** Vision: a edge não alcança a URL `blob:` do preview; a imagem vai em base64. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const analyzeImage = vi.fn().mockResolvedValue({ analysis: 'um gato' });
vi.mock('@/services/visionService', () => ({ analyzeImage: (o: unknown) => analyzeImage(o) }));
vi.mock('@/services/productMockupService', () => ({
  imageToBase64: () => Promise.resolve('QUJD'),
}));

import VisionAgentsPage from '@/pages/VisionAgentsPage';

describe('VisionAgentsPage', () => {
  it('envia imageBase64 e mostra o texto do modelo', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    const { container } = render(
      <MemoryRouter>
        <VisionAgentsPage />
      </MemoryRouter>,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['abc'], 'gato.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analisar com Vision/ }));

    await waitFor(() => expect(screen.getByText('um gato')).toBeInTheDocument());
    expect(analyzeImage).toHaveBeenCalledWith(expect.objectContaining({ imageBase64: 'QUJD' }));
    expect(analyzeImage.mock.calls[0][0]).not.toHaveProperty('imageUrl');
  });
});
