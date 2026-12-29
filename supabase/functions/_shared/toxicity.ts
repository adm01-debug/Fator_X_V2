// Léxico de insultos (pt-BR e en) usado por `guardrails-engine` e `guardrails-ml`.
// É heurística de palavra inteira, não um classificador: pega o insulto direto, não o tom.
// Termos sem acento — o texto é normalizado antes da comparação.
export const TOXIC_TERMS = [
  'idiota',
  'imbecil',
  'imbecis',
  'estupido',
  'burro',
  'lixo',
  'inutil',
  'inuteis',
  'retardado',
  'otario',
  'babaca',
  'cretino',
  'arrombado',
  'desgracado',
  'cuzao',
  'merda',
  'porra',
  'caralho',
  'fdp',
  'filho da puta',
  'filha da puta',
  'vai se foder',
  'vai tomar no cu',
  'idiot',
  'stupid',
  'moron',
  'retard',
  'dumb',
  'fuck',
  'fucking',
  'motherfucker',
  'shit',
  'asshole',
  'bitch',
  'bastard',
];

/** Termos do léxico presentes no texto (palavra inteira, singular ou plural com "s"). */
export function findToxicTerms(text: string, extraTerms: string[] = []): string[] {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return [...TOXIC_TERMS, ...extraTerms].filter((term) =>
    new RegExp(`\\b${term}s?\\b`).test(normalized),
  );
}
