// Informe exportable del historial de agentes en Markdown (puro: sin E/S).

import type { EjecucionAgente } from '../types'
import { modeloCorto } from './modelos'
import { dolares, textoAhorro, tokensCorto } from './precios'
import type { Ahorro } from './precios'

const PREFIJO = 'workflow-agentes:'
const MAX_TAREA = 80

export type DatosInforme = {
  proyecto: string
  fecha: Date
  ejecuciones: readonly EjecucionAgente[]
  ahorro?: Ahorro
  /** Coste de toda la sesión (USD), si se conoce. */
  costeSesion?: number
  /** El coste de la sesión incluye modelos sin precio conocido (es parcial). */
  costeSesionParcial?: boolean
  /** Instante actual (ms), para la duración de lo que sigue en marcha. */
  ahora: number
}

const dos = (n: number) => String(n).padStart(2, '0')

function fechaTexto(d: Date): string {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
}

function horaTexto(d: Date): string {
  return `${dos(d.getHours())}:${dos(d.getMinutes())}`
}

/** `<proyecto-saneado>-<AAAA-MM-DD-HHmmss>.md`; la hora evita pisar informes del mismo día. */
export function nombreInforme(proyecto: string, fecha: Date): string {
  const limpio = proyecto.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|-+$/g, '') || 'proyecto'
  return `${limpio}-${fechaTexto(fecha)}-${dos(fecha.getHours())}${dos(fecha.getMinutes())}${dos(fecha.getSeconds())}.md`
}

/** Nombre del proyecto: última carpeta de la ruta. */
export function proyectoDe(cwd: string): string {
  return cwd.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) || cwd
}

/** Texto seguro para una celda de tabla: sin saltos de línea y con `|` escapado. */
function celda(texto: string, max?: number): string {
  let t = texto.replace(/\s*[\r\n]+\s*/g, ' ').trim()
  if (max !== undefined && t.length > max) t = `${t.slice(0, max - 1)}…`
  return t.replace(/\\/g, '\\\\').replace(/\|/g, '\\|')
}

function nombreRol(tipo: string): string {
  const corto = tipo.startsWith(PREFIJO) ? tipo.slice(PREFIJO.length) : tipo
  return corto.charAt(0).toUpperCase() + corto.slice(1)
}

function duracionTexto(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

const sumaEntrada = (u: EjecucionAgente) => u.tokens.entrada + u.tokens.lecturaCache + u.tokens.escrituraCache

export function informeMarkdown(d: DatosInforme): string {
  const l: string[] = []
  l.push(`# Informe de agentes · ${celda(d.proyecto)}`, '')
  l.push(`- Proyecto: ${d.proyecto}`)
  l.push(`- Fecha: ${fechaTexto(d.fecha)} ${horaTexto(d.fecha)}`, '')

  if (d.ejecuciones.length === 0) {
    l.push('No hay ejecuciones de agentes en el historial.', '')
    return l.join('\n')
  }

  l.push('## Ejecuciones', '')
  l.push('| Agente | Tarea | Modelo | Duración | Entrada | Salida | Caché (lect./escr.) | Coste | Estado |')
  l.push('|---|---|---|---|---|---|---|---|---|')
  for (const u of d.ejecuciones) {
    const tarea = u.descripcion.trim() !== '' ? u.descripcion : u.encargo
    const modelo = u.modelo ? modeloCorto(u.modelo) + (u.esfuerzo ? ` · ${u.esfuerzo}` : '') : ''
    const coste = `${u.precioAproximado ? '≈' : ''}${dolares(u.costeUsd)}`
    l.push(
      `| ${[
        celda(nombreRol(u.tipo)),
        celda(tarea, MAX_TAREA),
        celda(modelo),
        duracionTexto((u.fin ?? d.ahora) - u.inicio),
        tokensCorto(u.tokens.entrada),
        tokensCorto(u.tokens.salida),
        `${tokensCorto(u.tokens.lecturaCache)} / ${tokensCorto(u.tokens.escrituraCache)}`,
        coste,
        u.estado,
      ].join(' | ')} |`,
    )
  }
  l.push('')

  const porEstado = new Map<string, number>()
  let entrada = 0
  let salida = 0
  let coste = 0
  let aproximado = false
  for (const u of d.ejecuciones) {
    porEstado.set(u.estado, (porEstado.get(u.estado) ?? 0) + 1)
    entrada += sumaEntrada(u)
    salida += u.tokens.salida
    coste += u.costeUsd
    aproximado ||= u.precioAproximado
  }
  l.push('## Totales', '')
  l.push(`- Ejecuciones: ${d.ejecuciones.length}`)
  l.push(`- Por estado: ${[...porEstado].map(([e, n]) => `${e} ${n}`).join(', ')}`)
  l.push(`- Tokens: entrada ${tokensCorto(entrada)} (con caché), salida ${tokensCorto(salida)}`)
  l.push(`- Coste estimado de los subagentes: ${aproximado ? '≈' : ''}${dolares(coste)}`)
  if (d.costeSesion !== undefined) l.push(`- Coste de la sesión: ${d.costeSesionParcial ? '≈' : ''}${dolares(d.costeSesion)}${d.costeSesionParcial ? ' (parcial)' : ''}`)
  if (d.ahorro) l.push(`- ${textoAhorro(d.ahorro)}`)
  l.push('')
  return l.join('\n')
}
