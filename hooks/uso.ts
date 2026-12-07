// Uso de contexto y límites de la suscripción para la cabecera del panel (puro, sin motor).

import type { SessionContextUsage, SessionRateLimit } from 'claude-code'

import { tokensCorto } from './precios'

export type Nivel = 'normal' | 'aviso' | 'critico'

/** Claves de tema: ámbar = warning, rojo = error. */
export const COLOR_NIVEL: Record<Nivel, string> = {
  normal: 'success',
  aviso: 'warning',
  critico: 'error',
}

export function nivelUso(pct: number, umbralAviso = 80, umbralCritico = 95): Nivel {
  if (pct >= umbralCritico) return 'critico'
  if (pct >= umbralAviso) return 'aviso'
  return 'normal'
}

/** Barra de `ancho` caracteres: '━' llenos y '─' vacíos; pct recortado a 0-100. */
export function barra(pct: number, ancho = 12): string {
  const n = Math.max(0, Math.floor(ancho))
  const p = Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0
  const llenos = Math.min(n, Math.round((p / 100) * n))
  return '━'.repeat(llenos) + '─'.repeat(n - llenos)
}

/** HH:MM en hora local. */
export function horaCorta(ms: number): string {
  const d = new Date(ms)
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${dos(d.getHours())}:${dos(d.getMinutes())}`
}

/** Duración corta: "3d 4h", "2h 10m", "5m"; menos de un minuto, "<1m". */
export function duracionCorta(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000)
  if (m < 1) return '<1m'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

/**
 * Límite de contexto con el que trabaja el plugin: 400k tokens. Coincide con el umbral de
 * autocompactación de Claude Code configurado por el usuario, así que el aviso (80 %) y el
 * relevo (95 %) saltan antes de llegar a él aunque la ventana del modelo sea mayor (1M).
 */
export const LIMITE_CONTEXTO = 400_000

/** Ventana efectiva: la del modelo, recortada a LIMITE_CONTEXTO. */
export function ventanaContexto(c: SessionContextUsage, limite = LIMITE_CONTEXTO): number {
  return c.window > 0 ? Math.min(c.window, limite) : limite
}

/** Porcentaje de contexto usado sobre la ventana efectiva (`percent` reescalado, o tokens). */
export function pctContexto(c?: SessionContextUsage, limite = LIMITE_CONTEXTO): number | undefined {
  if (!c) return undefined
  const ventana = ventanaContexto(c, limite)
  if (c.percent !== undefined) return c.window > 0 ? (c.percent * c.window) / ventana : c.percent
  if (c.tokens !== undefined) return (c.tokens / ventana) * 100
  return undefined
}

export type FilaUso = { etiqueta: string; pct?: number; nivel: Nivel; detalle: string }

const LIMITES: Array<{ kind: string; etiqueta: string }> = [
  { kind: 'five_hour', etiqueta: '5 h' },
  { kind: 'seven_day', etiqueta: 'Semana' },
  { kind: 'spend_limit', etiqueta: 'Gasto' },
]

function detalleReinicio(resetsAt: string | undefined, ahora: number): string {
  if (!resetsAt) return ''
  const t = Date.parse(resetsAt)
  if (Number.isNaN(t)) return ''
  return `reinicia en ${duracionCorta(t - ahora)}`
}

/** Filas de la sección "Uso": límites (5 h, Semana, Gasto) y contexto. */
export function filasUso(
  u: { context?: SessionContextUsage; rateLimits?: SessionRateLimit[] },
  ahora: number,
  ajustes: { limiteContexto?: number; umbralAvisoPct?: number; umbralRelevoPct?: number } = {},
): FilaUso[] {
  const { limiteContexto = LIMITE_CONTEXTO, umbralAvisoPct = 80, umbralRelevoPct = 95 } = ajustes
  const filas: FilaUso[] = []

  const limites = u.rateLimits ?? []
  const conocidos = LIMITES.flatMap(({ kind, etiqueta }) => {
    const l = limites.find(x => x.kind === kind)
    return l ? [{ etiqueta, l }] : []
  })
  if (conocidos.length === 0) {
    filas.push({
      etiqueta: 'Límites',
      nivel: 'normal',
      detalle: 'sin datos (solo con suscripción, tras la primera respuesta)',
    })
  } else {
    for (const { etiqueta, l } of conocidos) {
      filas.push({
        etiqueta,
        pct: l.percentUsed,
        nivel: nivelUso(l.percentUsed), // límites de suscripción: 80/95 fijos
        detalle: detalleReinicio(l.resetsAt, ahora),
      })
    }
  }

  const c = u.context
  const pct = pctContexto(c, limiteContexto)
  if (c && pct !== undefined) {
    filas.push({
      etiqueta: 'Contexto',
      pct,
      nivel: nivelUso(pct, umbralAvisoPct, umbralRelevoPct),
      detalle:
        c.tokens !== undefined ? `${tokensCorto(c.tokens)}/${tokensCorto(ventanaContexto(c, limiteContexto))}` : '',
    })
  } else {
    filas.push({ etiqueta: 'Contexto', nivel: 'normal', detalle: 'sin datos' })
  }

  return filas
}
