// O código embed gerado pelo Widget Builder é uma string JS dentro de <script>.
// Sem escapar, `"` fecha a string, `\` vira escape inválido e `</script` encerra
// o bloco — o embed quebra ou o texto injeta script na página de quem cola.
export function escapeJsString(valor: string): string {
  return valor
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/<\//g, '<\\/');
}
