/** Trecho falado como o Whisper devolve com `return_timestamps`. */
export interface TrechoFalado {
  text?: string;
  /** Segundos; o fim do último trecho pode vir nulo. */
  timestamp?: [number | null, number | null];
}

/** Tipo real pelos primeiros bytes: nem a URL nem o base64 dizem o formato. */
export function tipoDoAudio(bytes: Uint8Array): string {
  const inicio = String.fromCharCode(...bytes.subarray(0, 12));
  if (inicio.startsWith('fLaC')) return 'audio/flac';
  if (inicio.startsWith('OggS')) return 'audio/ogg';
  if (inicio.slice(4, 8) === 'ftyp') return 'audio/mp4';
  // Gravação do navegador (MediaRecorder) é WebM.
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'audio/webm';
  }
  // MP3: cabeçalho ID3 ou direto no frame MPEG layer III (0xFFFB/F3/F2...).
  if (inicio.startsWith('ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2)) {
    return 'audio/mpeg';
  }
  return 'audio/wav';
}

function marca(segundos: number, separador: ',' | '.'): string {
  const ms = Math.round(segundos * 1000);
  const p = (n: number, casas = 2) => String(n).padStart(casas, '0');
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${separador}${p(ms % 1000, 3)}`;
}

/** Legenda em SRT ou WebVTT; nula quando o modelo não devolveu os tempos. */
export function legenda(trechos: TrechoFalado[], formato: 'srt' | 'vtt'): string | null {
  const separador = formato === 'srt' ? ',' : '.';
  const blocos = trechos.flatMap((t) => {
    const [inicio, fim] = t.timestamp ?? [];
    const texto = t.text?.trim();
    if (typeof inicio !== 'number' || !texto) return [];
    // Sem fim conhecido, a legenda fica 2 s na tela.
    const ate = typeof fim === 'number' ? fim : inicio + 2;
    return [`${marca(inicio, separador)} --> ${marca(ate, separador)}\n${texto}`];
  });
  if (!blocos.length) return null;
  return formato === 'srt'
    ? blocos.map((b, i) => `${i + 1}\n${b}`).join('\n\n')
    : `WEBVTT\n\n${blocos.join('\n\n')}`;
}
