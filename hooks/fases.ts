// Fases visuales de un agente según su estado y el tiempo (puro, sin motor).

import type { AgentStatus } from 'claude-code'

import type { EjecucionAgente, EstadoAgente } from '../types'

export type Fase = 'reposo' | 'llegando' | 'trabajando' | 'preguntando' | 'entregando' | 'fallando'

/** Lo que dura la animación del sobre al llegar. */
export const SOBRE_MS = 1500
/** Lo que se queda en el árbol un agente que acaba de entregar. */
export const DESPEDIDA_MS = 2500
/** Tiempo máximo que una pregunta sin respuesta sigue visible. */
export const PREGUNTA_MAX_MS = 30 * 60_000
/** Sin señales de vida durante este tiempo, un agente 'trabajando' se considera fantasma. */
export const INACTIVIDAD_MAX_MS = 30 * 60_000
/** Margen antes de cerrar un agente que el motor da por terminado o desconocido (informe en camino). */
export const GRACIA_MS = 2 * 60_000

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
    if (una.sinInforme) return undefined // un cierre del plugin nunca sale como «entregando»
    return una.fin !== undefined && ahora - una.fin < DESPEDIDA_MS ? 'entregando' : undefined
  }
  if (una.estado === 'preguntando') return preguntaVigente(una, lista, ahora) ? 'preguntando' : undefined
  // fallido o detenido: se muestra un momento, salvo cierres del plugin sin informe.
  if (!una.sinInforme && una.fin !== undefined && ahora - una.fin < DESPEDIDA_MS) return 'fallando'
  return undefined
}

/** Ms desde el origen de la fase (inicio o fin), nunca negativo. */
export function transcurrido(una: EjecucionAgente, fase: Fase, ahora: number): number {
  const origen =
    fase === 'entregando' || fase === 'preguntando' || fase === 'fallando' ? (una.fin ?? una.inicio) : una.inicio
  return Math.max(0, ahora - origen)
}

/**
 * Última señal de vida de `una`: máximo de su inicio, su última actividad y la de
 * sus descendientes que siguen trabajando.
 */
export function ultimaSenal(una: EjecucionAgente, lista: readonly EjecucionAgente[]): number {
  const visitados = new Set<string>()
  const rec = (u: EjecucionAgente): number => {
    visitados.add(u.id)
    let max = Math.max(u.inicio, u.ultimaActividad ?? 0)
    for (const h of lista) {
      if (h.padre === u.id && h.estado === 'trabajando' && !visitados.has(h.id)) {
        max = Math.max(max, rec(h))
      }
    }
    return max
  }
  return rec(una)
}

/**
 * True si `una` sigue 'trabajando' pero lleva INACTIVIDAD_MAX_MS sin señales. Es la regla de
 * respaldo de cerrarFantasmas (sin lista del motor, o agentes de Workflow que no salen en ella).
 */
export function esFantasma(
  una: EjecucionAgente,
  lista: readonly EjecucionAgente[],
  ahora: number,
  inactividadMaxMs = INACTIVIDAD_MAX_MS,
): boolean {
  return una.estado === 'trabajando' && ahora - ultimaSenal(una, lista) >= inactividadMaxMs
}

/**
 * Cierra como 'detenido' (sin informe) los fantasmas, o todos los 'trabajando' si `todos`.
 * Con `estados` (la lista del motor, id → estado) manda el motor: los vivos no se tocan y los
 * terminados o ausentes se cierran pasada GRACIA_MS desde su última señal. Sin `estados`, o para
 * un agente de Workflow ausente de la lista, vale la regla de inactividad (esFantasma).
 * Devuelve undefined si no cambia nada.
 */
export function cerrarFantasmas(
  lista: readonly EjecucionAgente[],
  ahora: number,
  todos = false,
  estados?: ReadonlyMap<string, AgentStatus>,
  inactividadMaxMs = INACTIVIDAD_MAX_MS,
): EjecucionAgente[] | undefined {
  let cambio = false
  const nueva = lista.map(una => {
    if (una.estado !== 'trabajando') return una
    if (todos) {
      cambio = true
      return { ...una, estado: 'detenido' as const, fin: ahora, sinInforme: true as const }
    }
    const senal = ultimaSenal(una, lista)
    if (estados) {
      const st = estados.get(una.id)
      if (st !== undefined) {
        if (st === 'completed' || st === 'failed' || st === 'killed') {
          if (ahora - senal < GRACIA_MS) return una
          cambio = true
          const estado = st === 'completed' ? 'completado' : st === 'failed' ? 'fallido' : 'detenido'
          return { ...una, estado: estado as EstadoAgente, fin: senal, sinInforme: true as const }
        }
        return una // running, waiting, pending, idle: sigue vivo
      }
      if (!una.workflow) {
        if (ahora - senal < GRACIA_MS) return una
        cambio = true
        return { ...una, estado: 'detenido' as const, fin: senal, sinInforme: true as const }
      }
    }
    if (ahora - senal < inactividadMaxMs) return una
    cambio = true
    return { ...una, estado: 'detenido' as const, fin: senal, sinInforme: true as const }
  })
  return cambio ? nueva : undefined
}
