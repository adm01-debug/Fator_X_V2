/**
 * Re-export da simulacao deterministica da biblioteca de skills.
 *
 * A logica vive em `@/lib/skills/skillsSimulation` (camada pura, sem I/O) -
 * mesmo padrao de `promptSimulation` e `observability`. Este modulo existe
 * para os consumidores que ja importavam daqui.
 */
export * from '@/lib/skills/skillsSimulation';