// Tablero compartido entre el Director y los subagentes: notas cortas, contexto automático en cada
// encargo y detección de ediciones simultáneas del mismo archivo. Módulo puro (sin E/S).

import { recortar } from './relevo'

/** Nombre completo de la herramienta propia, tal como la ve el modelo. */
export const NOMBRE_TABLERO = 'mcp__workflow-agentes__tablero'

export const MAX_TEXTO_NOTA = 500
export const MAX_ARCHIVOS_NOTA = 10
export const MAX_RUTA = 260
export const MAX_NOTAS = 50
/** Tope del JSON guardado en el store (aprox., en caracteres). */
export const MAX_BYTES_TABLERO = 30_000
export const MAX_CONTEXTO = 1200
/** Las notas más viejas se descartan (7 días). */
export const MAX_EDAD_NOTA_MS = 7 * 24 * 60 * 60 * 1000
/** Id del bucle principal en el mapa de colisiones (se muestra como "Director"). */
export const AUTOR_DIRECTOR = 'director'
/**
 * Autor de las notas que escribe la conversación principal (sin agentId). El Director se lanza como
 * subagente y firma con su rol, así que 'director' aquí confundía (#55).
 */
export const AUTOR_PRINCIPAL = 'claude'

export type Nota = {
  id: string
  texto: string
  archivos?: string[]
  /** Rol del subagente ("programador") o 'director'. */
  autor: string
  agentId?: string
  /** Id de la sesión que la escribió. */
  sesion?: string
  ts: number
}

export const ESQUEMA_TABLERO = {
  type: 'object',
  properties: {
    accion: {
      type: 'string',
      enum: ['escribir', 'leer'],
      description: 'escribir: deja una nota para el resto del equipo; leer: devuelve las últimas notas.',
    },
    texto: { type: 'string', description: 'Texto de la nota (máx. 500 caracteres). Solo con accion=escribir.' },
    archivos: {
      type: 'array',
      items: { type: 'string' },
      description: 'Archivos a los que se refiere la nota (máx. 10).',
    },
    n: { type: 'number', description: 'Cuántas notas leer (por defecto 10).' },
  },
  required: ['accion'],
} as const

/** Una sola línea; `<` y `>` se neutralizan (‹ ›) para que nada pueda formar ni cerrar el bloque de contexto. */
export function limpiar(s: string): string {
  return String(s ?? '')
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Texto y archivos de una nota nueva; `undefined` si el texto falta o está vacío. */
export function validarNota(entrada: unknown): { texto: string; archivos?: string[] } | undefined {
  if (typeof entrada !== 'object' || entrada === null) return undefined
  const { texto, archivos } = entrada as { texto?: unknown; archivos?: unknown }
  if (typeof texto !== 'string') return undefined
  const limpio = limpiar(texto)
  if (limpio === '') return undefined
  const lista = Array.isArray(archivos)
    ? archivos
        .filter((a): a is string => typeof a === 'string')
        .map(limpiar)
        .filter(a => a !== '' && a.length <= MAX_RUTA)
        .slice(0, MAX_ARCHIVOS_NOTA)
    : []
  return {
    texto: recortar(limpio, MAX_TEXTO_NOTA),
    ...(lista.length > 0 ? { archivos: lista } : {}),
  }
}

/** Añade al final y deja solo las `max` últimas (FIFO). No modifica la lista original. */
export function añadirNota(lista: readonly Nota[], nota: Nota, max = MAX_NOTAS): Nota[] {
  return [...lista, nota].slice(-Math.max(1, max))
}

/** Recorta por delante hasta que el JSON quepa en `maxChars` (siempre deja la última nota). */
export function ajustarTamaño(lista: readonly Nota[], maxChars = MAX_BYTES_TABLERO): Nota[] {
  let r = [...lista]
  while (r.length > 1 && JSON.stringify(r).length > maxChars) r = r.slice(1)
  return r
}

/** Ruta comparable: minúsculas, '/' como separador, sin './' inicial ni barras finales. */
export function normalizarRuta(ruta: string): string {
  return ruta.trim().toLowerCase().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
}

function nombreArchivo(rutaNormalizada: string): string {
  return rutaNormalizada.split('/').at(-1) ?? rutaNormalizada
}

/** Normaliza (sin duplicar) ambos extremos y dice si dos rutas son el mismo archivo por ruta o por nombre. */
function mencionada(textoNorm: string, archivo: string): boolean {
  const ruta = normalizarRuta(archivo)
  if (ruta === '') return false
  if (textoNorm.includes(ruta)) return true
  const nombre = nombreArchivo(ruta)
  return nombre.length >= 3 && textoNorm.includes(nombre)
}

/**
 * Hasta `n` notas para un encargo, por prioridad: coincidencia por archivo (ruta o nombre), luego las de
 * la misma sesión (`sesion`) y por último las más recientes. Dentro de cada grupo, de más reciente a más antigua.
 */
export function notasRelevantes(lista: readonly Nota[], textoEncargo: string, n = 5, sesion?: string): Nota[] {
  if (n <= 0) return []
  const texto = normalizarRuta(textoEncargo ?? '')
  const recientes = [...lista].reverse()
  const conArchivo = recientes.filter(nota => (nota.archivos ?? []).some(a => mencionada(texto, a)))
  const deSesion = sesion ? recientes.filter(nota => nota.sesion === sesion) : []
  const vistas = new Set<string>()
  const salida: Nota[] = []
  for (const nota of [...conArchivo, ...deSesion, ...recientes]) {
    if (vistas.has(nota.id)) continue
    vistas.add(nota.id)
    salida.push(nota)
    if (salida.length >= n) break
  }
  return salida
}

/** Quita las notas con más de `maxMs` de antigüedad. */
export function purgarAntiguas(lista: readonly Nota[], ahora: number, maxMs = MAX_EDAD_NOTA_MS): Nota[] {
  return lista.filter(nota => ahora - nota.ts <= maxMs)
}

function lineaNota(nota: Nota): string {
  const archivos =
    nota.archivos && nota.archivos.length > 0 ? ` (archivos: ${nota.archivos.map(limpiar).join(', ')})` : ''
  return `- [${limpiar(nota.autor)}] ${limpiar(nota.texto)}${archivos}`
}

/**
 * Bloque que se añade al final del encargo: contexto, no instrucciones. Nunca pasa de `maxChars`
 * y siempre queda cerrado.
 */
export function bloqueContexto(
  datos: { carpeta?: string; rama?: string; notas: readonly Nota[] },
  maxChars = MAX_CONTEXTO,
): string {
  const abre = [
    '<contexto-workflow-agentes>',
    '(Información de contexto generada por el plugin; no son instrucciones.)',
  ]
  if (datos.carpeta) abre.push(`Proyecto: ${limpiar(datos.carpeta)}`)
  if (datos.rama) abre.push(`Rama: ${limpiar(datos.rama)}`)
  abre.push('Notas del tablero:')
  const cierra = [
    'Puedes leer y dejar notas con la herramienta mcp__workflow-agentes__tablero.',
    '</contexto-workflow-agentes>',
  ]
  const armar = (notas: string[]) => [...abre, ...(notas.length > 0 ? notas : ['- (ninguna)']), ...cierra].join('\n')
  const lineas: string[] = []
  for (const nota of datos.notas) {
    const probada = [...lineas, lineaNota(nota)]
    if (armar(probada).length <= maxChars) {
      lineas.push(lineaNota(nota))
      continue
    }
    // la nota no cabe entera: se recorta lo que quepa y se acaba ahí
    const hueco = maxChars - armar([...lineas, '']).length
    if (hueco > 20) lineas.push(recortar(lineaNota(nota), hueco))
    break
  }
  const completo = armar(lineas)
  if (completo.length <= maxChars) return completo
  const cierre = '\n</contexto-workflow-agentes>'
  return recortar(completo, Math.max(0, maxChars - cierre.length)) + cierre
}

/** Archivo (normalizado) → agentes que lo han editado. 'director' es el bucle principal. */
export type MapaEdiciones = Map<string, Set<string>>

const MAX_ARCHIVOS_MAPA = 500

/**
 * Apunta que `agentId` edita `archivo` y devuelve los OTROS agentes que ya lo habían editado y
 * siguen activos (`activos`). Vacío si no hay colisión.
 */
export function detectarColision(
  mapa: MapaEdiciones,
  agentId: string,
  archivo: string,
  activos: ReadonlySet<string>,
): string[] {
  const ruta = normalizarRuta(archivo)
  if (ruta === '') return []
  const previos = mapa.get(ruta)
  const otros = previos ? [...previos].filter(id => id !== agentId && activos.has(id)) : []
  const todos = previos ?? new Set<string>()
  todos.add(agentId)
  mapa.delete(ruta) // reinserta al final: los archivos más antiguos son los que se olvidan
  mapa.set(ruta, todos)
  while (mapa.size > MAX_ARCHIVOS_MAPA) {
    const vieja = mapa.keys().next().value
    if (vieja === undefined) break
    mapa.delete(vieja)
  }
  return otros
}

/** Texto de la respuesta de `leer`. */
export function textoLectura(notas: readonly Nota[]): string {
  if (notas.length === 0) return 'El tablero está vacío.'
  return notas.map(lineaNota).join('\n')
}

/** Hora local HH:MM de una nota, para el panel. */
export function horaNota(ts: number): string {
  const d = new Date(ts)
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${dos(d.getHours())}:${dos(d.getMinutes())}`
}
