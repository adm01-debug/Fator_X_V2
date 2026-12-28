import { describe, it, expect, vi, beforeEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import {
  startSession,
  endSession,
  transcribeAudio,
  synthesizeReply,
} from '@/services/voiceAgentService';

describe('voiceAgentService - edges reais do estudo de voz', () => {
  beforeEach(() => invoke.mockReset());

  it('abre a sessao na edge voice-session', async () => {
    invoke.mockResolvedValue({ data: { id: 'sess-1' }, error: null });
    const s = await startSession(null);
    expect(s.id).toBe('sess-1');
    expect(invoke).toHaveBeenCalledWith('voice-session', {
      body: { action: 'start', agent_id: null },
    });
  });

  it('encerra a sessao pelo id', async () => {
    invoke.mockResolvedValue({ data: { id: 'sess-1', ended: true }, error: null });
    await endSession('sess-1');
    expect(invoke).toHaveBeenCalledWith('voice-session', {
      body: { action: 'end', session_id: 'sess-1' },
    });
  });

  it('transcreve o audio na edge voice-transcribe', async () => {
    invoke.mockResolvedValue({ data: { text: 'ola', duration_seconds: 1.2 }, error: null });
    const blob = {
      type: 'audio/webm',
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as Blob;
    const r = await transcribeAudio(blob, 'sess-1');
    expect(r.text).toBe('ola');
    expect(invoke).toHaveBeenCalledWith('voice-transcribe', {
      body: expect.objectContaining({ session_id: 'sess-1', mime_type: 'audio/webm' }),
    });
  });

  it('busca a resposta na edge voice-synthesize', async () => {
    invoke.mockResolvedValue({ data: { reply: 'tudo certo', cost_cents: 3 }, error: null });
    const r = await synthesizeReply('oi', 'sess-1', null);
    expect(r.reply).toBe('tudo certo');
    expect(invoke).toHaveBeenCalledWith('voice-synthesize', {
      body: { user_text: 'oi', session_id: 'sess-1', agent_id: null },
    });
  });

  it('propaga erro da edge em vez de devolver resposta inventada', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'stt off' } });
    await expect(synthesizeReply('oi', 's', null)).rejects.toThrow('stt off');
  });
});
