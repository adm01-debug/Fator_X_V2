import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { createClient } from '@supabase/supabase-js';
import { MemoryRouter } from 'react-router-dom';

const invoke = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: AIStudioPage } = await import('@/pages/AIStudioPage');

beforeEach(() => {
  invoke.mockReset();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async () => new Response(new Uint8Array([1, 2, 3]))),
  );
});

describe('AI Studio — TTS', () => {
  it('o Content-Type da edge chega ao client como binário, não como texto', async () => {
    const fonte = readFileSync(
      resolve(process.cwd(), 'supabase/functions/text-to-speech/index.ts'),
      'utf-8',
    );
    const tipo = /'Content-Type': '([^']+)',\s*'Content-Length'/.exec(fonte)?.[1] ?? '';
    expect(tipo).not.toBe('');
    const audio = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0xff, 0xfe]);
    const client = createClient('https://x.supabase.co', 'anon', {
      global: {
        fetch: async () => new Response(audio, { headers: { 'Content-Type': tipo } }),
      },
    });

    const { data } = await client.functions.invoke('text-to-speech', { body: { text: 'olá' } });

    expect(typeof data).not.toBe('string');
    expect((data as Blob).size).toBe(audio.length);
  });
});

describe('AI Studio — TTS na tela', () => {
  it('o Play usa uma origem de áudio que a CSP de produção libera', async () => {
    const csp = readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf-8');
    const liberadas = /media-src ([^;]+);/.exec(csp)?.[1].split(' ') ?? [];
    const tocados: string[] = [];
    vi.stubGlobal(
      'Audio',
      class {
        constructor(src: string) {
          tocados.push(src);
        }
        play() {
          return Promise.resolve();
        }
      },
    );
    URL.createObjectURL = vi.fn(() => 'blob:audio');
    const blob = new Blob([new Uint8Array([1, 2, 3])]);
    // O Blob do jsdom não implementa arrayBuffer(); o do navegador sim.
    blob.arrayBuffer = async () => new Uint8Array([1, 2, 3]).buffer;
    invoke.mockResolvedValue({ data: blob, error: null });
    render(
      <MemoryRouter>
        <AIStudioPage />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('tab', { name: /tts/i }));
    await userEvent.type(screen.getByPlaceholderText('Digite o texto...'), 'olá');
    await userEvent.click(screen.getByRole('button', { name: /gerar áudio/i }));
    await userEvent.click(await screen.findByRole('button', { name: /play/i }));

    expect(tocados).toHaveLength(1);
    expect(liberadas).toContain(`${tocados[0].split(':')[0]}:`);
  });
});

describe('AI Studio — Mockup na edge', () => {
  it('a imagem de saída não é convertida com spread, que estoura a pilha acima de ~125 KB', () => {
    const fonte = readFileSync(
      resolve(process.cwd(), 'supabase/functions/product-mockup/index.ts'),
      'utf-8',
    );
    expect(fonte).not.toMatch(/fromCharCode\(\.\.\./);
  });
});

describe('AI Studio — Transcrever e classificar', () => {
  const preencherEClicar = async (botao: RegExp) => {
    render(
      <MemoryRouter>
        <AIStudioPage />
      </MemoryRouter>,
    );
    await userEvent.type(
      screen.getByPlaceholderText('https://example.com/audio.mp3'),
      'https://x/a.wav',
    );
    await userEvent.click(screen.getByRole('button', { name: botao }));
  };

  it('classifica o texto transcrito pela nlp-pipeline e mostra o resultado', async () => {
    invoke.mockImplementation(async (fn: string) =>
      fn === 'audio-transcribe'
        ? { data: { text: 'preciso urgente' }, error: null }
        : { data: { sentiment: { label: 'urgent', score: 0.95 } }, error: null },
    );

    await preencherEClicar(/transcrever e classificar/i);

    expect(await screen.findByText('Sentimento: Urgente')).toBeInTheDocument();
    expect(screen.getByText('preciso urgente')).toBeInTheDocument();
    expect(invoke).toHaveBeenLastCalledWith('nlp-pipeline', {
      body: { text: 'preciso urgente', pipeline: ['sentiment'] },
    });
  });

  it('só transcrever não chama a classificação', async () => {
    invoke.mockResolvedValue({ data: { text: 'bom dia' }, error: null });

    await preencherEClicar(/transcrever \(whisper\)/i);

    expect(await screen.findByText('bom dia')).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
