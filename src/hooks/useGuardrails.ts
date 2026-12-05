import { useState, useCallback } from 'react';
import { checkInput, checkOutput, type GuardrailResponse } from '@/services/guardrailsMLService';
import { logger } from '@/lib/logger';

/**
 * Resultado de uma verificação de guardrail — três estados, não dois.
 *
 * `Promise<boolean>` não tem como expressar "não sei se passou". Com dois
 * estados só, a indisponibilidade do serviço tinha de virar `true` ou `false`,
 * e as duas opções mentem: `true` faz tudo passar e `false` faz o painel dizer
 * "Bloqueado: 0 violação(ões)" quando nada foi avaliado. O objeto obriga quem
 * chama a tratar o terceiro caso — nenhuma barreira futura herda aprovação por
 * omissão.
 *
 * Etapa 246 do `docs/qa/04-PLANO.md` (achado HK-GUARD-01).
 */
export type GuardrailVerdict =
  | { status: 'allowed'; result: GuardrailResponse }
  | { status: 'blocked'; result: GuardrailResponse }
  | { status: 'unavailable'; error: string };

function mensagemDoErro(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function useGuardrails() {
  const [lastCheck, setLastCheck] = useState<GuardrailResponse | null>(null);
  const [checking, setChecking] = useState(false);

  const executar = useCallback(
    async (
      chamada: () => Promise<GuardrailResponse>,
      texto: string,
      agent_id?: string,
      mode?: string,
    ): Promise<GuardrailVerdict> => {
      setChecking(true);
      try {
        const result = await chamada();
        setLastCheck(result);
        return { status: result.allowed ? 'allowed' : 'blocked', result };
      } catch (e) {
        // O veredito anterior NÃO É o atual: limpar evita a UI exibir o
        // resultado da verificação passada como se fosse desta.
        setLastCheck(null);
        logger.error('Guardrail indisponível — não foi possível avaliar', {
          error: mensagemDoErro(e),
          agent_id,
          mode,
          trecho: texto.slice(0, 80),
        });
        return { status: 'unavailable', error: mensagemDoErro(e) };
      } finally {
        setChecking(false);
      }
    },
    [],
  );

  const validateInput = useCallback(
    (text: string, agent_id?: string, mode?: string): Promise<GuardrailVerdict> =>
      executar(() => checkInput(text, agent_id, mode), text, agent_id, mode),
    [executar],
  );

  const validateOutput = useCallback(
    (text: string, agent_id?: string, mode?: string): Promise<GuardrailVerdict> =>
      executar(() => checkOutput(text, agent_id, mode), text, agent_id, mode),
    [executar],
  );

  return { validateInput, validateOutput, lastCheck, checking };
}
