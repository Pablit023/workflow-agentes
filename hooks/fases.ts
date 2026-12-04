// Fases visuales de un agente según su estado y el tiempo (puro, sin motor).

import type { EjecucionAgente } from '../types'

export type Fase = 'reposo' | 'llegando' | 'trabajando' | 'preguntando' | 'entregando'

/** Lo que dura la animación del sobre al llegar. */
export const SOBRE_MS = 1500
/** Lo que se queda en el árbol un agente que acaba de entregar. */
export const DESPEDIDA_MS = 2500
/** Tiempo máximo que una pregunta sin respuesta sigue visible. */
export const PREGUNTA_MAX_MS = 30 * 60_000

/** True si la pregunta de `una` sigue sin atender: el padre no ha seguido y no ha caducado. */
export function preguntaVigente(
  una: EjecucionAgente,
  lista: readonly EjecucionAgente[],
  ahora: number,
): boolean {
  if (una.estado !== 'preguntando') return false
  const fin = una.fin ?? una.inicio
  if (ahora - fin >= PREGUNTA_MAX_MS) return false
  // Hermano lanzado después (mismo padre, o ambos sin padre): quien preguntó ya fue atendido.
  if (lista.some(otra => otra.id !== una.id && otra.padre === una.padre && otra.inicio > fin)) {
    return false
  }
  if (una.padre) {
    const padre = lista.find(otra => otra.id === una.padre)
    if (!padre || padre.estado !== 'trabajando') return false
  }
  return true
}

/** Fase visible de un agente, o undefined si ya no se muestra. */
export function faseAgente(
  una: EjecucionAgente,
  ahora: number,
  lista: readonly EjecucionAgente[] = [],
): Fase | undefined {
  if (una.estado === 'trabajando') return ahora - una.inicio < SOBRE_MS ? 'llegando' : 'trabajando'
  if (una.estado === 'completado') {
    return una.fin !== undefined && ahora - una.fin < DESPEDIDA_MS ? 'entregando' : undefined
  }
  if (una.estado === 'preguntando') return preguntaVigente(una, lista, ahora) ? 'preguntando' : undefined
  return undefined
}

/** Ms desde el origen de la fase (inicio o fin), nunca negativo. */
export function transcurrido(una: EjecucionAgente, fase: Fase, ahora: number): number {
  const origen = fase === 'entregando' || fase === 'preguntando' ? (una.fin ?? una.inicio) : una.inicio
  return Math.max(0, ahora - origen)
}
