/** Kbps por índice de bitrate, Layer III: MPEG-1 e MPEG-2/2.5. */
const KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const HZ_V1 = [44_100, 48_000, 32_000];

/**
 * Duração de um MP3, somando os quadros. Nulo quando não há quadro reconhecível: a conta por tamanho
 * do arquivo supunha uma taxa fixa e mostrava um tempo errado no player.
 */
export function duracaoDoMp3(bytes: Uint8Array): number | null {
  let i = 0;
  // Cabeçalho ID3v2: o tamanho vem em 4 bytes de 7 bits.
  const pularId3 = () => {
    if (bytes[i] !== 0x49 || bytes[i + 1] !== 0x44 || bytes[i + 2] !== 0x33) return;
    i += 10 + ((bytes[i + 6] << 21) | (bytes[i + 7] << 14) | (bytes[i + 8] << 7) | bytes[i + 9]);
  };
  let segundos = 0;
  while (i + 4 <= bytes.length) {
    pularId3();
    const versao = (bytes[i + 1] >> 3) & 3; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
    const camada = (bytes[i + 1] >> 1) & 3; // 1 = Layer III
    const kbps = (versao === 3 ? KBPS_V1 : KBPS_V2)[bytes[i + 2] >> 4];
    const hzBase = HZ_V1[(bytes[i + 2] >> 2) & 3];
    const ehQuadro =
      bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0 && versao !== 1 && camada === 1;
    if (!ehQuadro || !kbps || !hzBase) {
      i++;
      continue;
    }
    const hz = versao === 3 ? hzBase : versao === 2 ? hzBase / 2 : hzBase / 4;
    const amostras = versao === 3 ? 1152 : 576;
    segundos += amostras / hz;
    i += Math.floor(((amostras / 8) * kbps * 1000) / hz) + ((bytes[i + 2] >> 1) & 1);
  }
  return segundos > 0 ? Math.round(segundos) : null;
}
