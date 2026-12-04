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

export function nivelUso(pct: number): Nivel {
  if (pct >= 95) return 'critico'
  if (pct >= 80) return 'aviso'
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

/** Porcentaje de contexto usado: `percent` si lo hay, o tokens/window*100. */
export function pctContexto(c?: SessionContextUsage): number | undefined {
  if (!c) return undefined
  if (c.percent !== undefined) return c.percent
  if (c.tokens !== undefined && c.window > 0) return (c.tokens / c.window) * 100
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
): FilaUso[] {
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
        nivel: nivelUso(l.percentUsed),
        detalle: detalleReinicio(l.resetsAt, ahora),
      })
    }
  }

  const c = u.context
  const pct = pctContexto(c)
  if (c && pct !== undefined) {
    filas.push({
      etiqueta: 'Contexto',
      pct,
      nivel: nivelUso(pct),
      detalle: c.tokens !== undefined ? `${tokensCorto(c.tokens)}/${tokensCorto(c.window)}` : '',
    })
  } else {
    filas.push({ etiqueta: 'Contexto', nivel: 'normal', detalle: 'sin datos' })
  }

  return filas
}
