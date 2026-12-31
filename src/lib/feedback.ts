import { toast } from 'sonner';
import { logger } from '@/lib/logger';

type TipoDeErro = 'rede' | 'permissao' | 'dado' | 'servidor' | 'desconhecido';

const ORIENTACAO: Record<TipoDeErro, string> = {
  rede: 'Confira sua conexão e tente de novo.',
  permissao: 'Peça acesso a um administrador e tente de novo.',
  dado: 'Revise os campos preenchidos e tente de novo.',
  servidor: 'Foi uma falha do servidor. Tente de novo em alguns instantes.',
  desconhecido: 'Tente de novo em alguns instantes. Se continuar, avise o suporte.',
};

function textoDoErro(erro: unknown): string {
  if (erro instanceof Error) return erro.message ?? '';
  if (typeof erro === 'string') return erro;
  if (erro && typeof erro === 'object' && 'message' in erro) {
    return String((erro as { message: unknown }).message ?? '');
  }
  return '';
}

export function classificarErro(erro: unknown): TipoDeErro {
  const texto = textoDoErro(erro).toLowerCase();
  const codigo =
    typeof erro === 'object' && erro !== null && 'status' in erro
      ? Number((erro as { status: unknown }).status)
      : NaN;

  if (
    /failed to fetch|networkerror|network error|load failed|econnrefused|timeout|timed out/.test(
      texto,
    )
  ) {
    return 'rede';
  }
  if (
    codigo === 401 ||
    codigo === 403 ||
    /permission denied|row-level security|unauthorized|forbidden|jwt|\b401\b|\b403\b/.test(texto)
  ) {
    return 'permissao';
  }
  if (
    /invalid input|violates|constraint|not-null|invalid syntax|22p02|23502|23503|23505|duplicate key/.test(
      texto,
    )
  ) {
    return 'dado';
  }
  if (
    codigo >= 500 ||
    /internal server error|bad gateway|service unavailable|\b5\d\d\b/.test(texto)
  ) {
    return 'servidor';
  }
  return 'desconhecido';
}

/**
 * Aviso de erro para o usuário: diz qual ação não deu certo e o que fazer.
 * `acao` é um verbo com objeto ("criar o workflow"): completa "Não foi possível …".
 * A mensagem técnica fica no log/Sentry e no botão "Detalhes".
 */
export function toastError(acao: string, erro?: unknown, orientacao?: string) {
  const tipo = classificarErro(erro);
  const titulo = /^(n[ãa]o|imposs[íi]vel)\b/i.test(acao.trim())
    ? acao.trim()
    : `Não foi possível ${acao}`;
  const detalhe = textoDoErro(erro);
  logger.error(titulo, { erro: detalhe, tipo });

  // Mensagem escrita pelo próprio sistema (em português) explica melhor que a genérica;
  // a do banco e a da rede vêm em inglês e ficam só em "Detalhes".
  const doSistema = tipo === 'desconhecido' && /[à-ÿ]/i.test(detalhe) ? detalhe : undefined;

  toast.error(titulo, {
    description: orientacao ?? doSistema ?? ORIENTACAO[tipo],
    // O detalhe técnico fica acessível para copiar no relato de suporte,
    // sem ocupar o espaço do aviso.
    action: detalhe ? { label: 'Detalhes', onClick: () => toast.message(detalhe) } : undefined,
  });
}
