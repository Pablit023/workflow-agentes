// Vista de escenario: un solo SVG con una tarjeta por agente activo, el tablero de corcho,
// los roles en espera y los mensajes que viajan entre ellos (puro: devuelve strings).
// Solo se animan transform y opacity con CSS; sin scripts ni referencias externas.

import type { EstiloPersonajes } from './vista'

export type PoseEscena = 'llegando' | 'trabajando' | 'preguntando' | 'entregando' | 'fallando' | 'quieto' | 'durmiendo'

export type TarjetaEscena = {
  /** Id del agente, o 'claude' para la conversación principal. */
  id: string
  /** Rol del plugin (`programador`...), 'claude' u otro texto para agentes ajenos. */
  rol: string
  nombre: string
  pose: PoseEscena
  /** Modelo corto (`opus`, `sonnet`, `haiku`...). */
  modelo?: string
  esfuerzo?: string
  tarea: string
  /** Tiempo ya formateado (`2m 10s`). */
  tiempo: string
  /** Edita un archivo que otro agente activo también editó. */
  colision?: boolean
  /** Ms desde que empezó la pose: continúa las animaciones de una sola vez. */
  transcurridoMs: number
  /** Tarjeta que le dio el encargo y recibe su informe o su pregunta (por defecto, Claude). */
  padre?: string
}

export type NotaEscena = {
  /** Rol de quien la escribió (`explorador`, `claude`...). */
  autor: string
  texto: string
  /** Ms desde que se escribió. */
  edadMs: number
  /** Tarjeta de quien la escribió, para que el pósit salga de ella. */
  desde?: string
}

export type DatosEscena = {
  estilo: EstiloPersonajes
  tarjetas: TarjetaEscena[]
  notas: NotaEscena[]
  /** Notas que hay en el tablero (por defecto, las que se pasan). */
  totalNotas?: number
  /** Roles del equipo que no trabajan ahora. */
  enEspera: string[]
  /** Tarjetas por fila, de 2 a 6 (por defecto 3): el panel la elige según su ancho. */
  columnas?: number
  /** Ancho del SVG en píxeles: el del panel (por defecto, 1,3 veces el viewBox). */
  anchoPx?: number
}

const TINTA = '#23262D'
const VIOLETA = '#8B5CF6'
const VERDE = '#3FB68B'
const ROJO = '#E5484D'
const RAYO = '#FFB020'
const NEUTRO = '#9AA0A6'
const FONDO = '#1B1D22'
const TARJETA = '#262931'
const FUENTE = "ui-sans-serif,system-ui,'Segoe UI',sans-serif"
const MONO = "ui-monospace,'Cascadia Mono',Consolas,monospace"

export const COLOR_ESCENA: Record<string, string> = {
  claude: '#D97757',
  director: '#F2C14E',
  planificador: '#5B8DEF',
  programador: '#3FB68B',
  tester: '#E8833A',
  revisor: '#B07CE8',
  investigador: '#E06C9F',
  explorador: '#3BB8C4',
  documentador: '#D4A373',
}

/** Lo que dura cada mensaje de una sola vez (deben caber en SOBRE_MS y DESPEDIDA_MS). */
export const DURACION_SOBRE_MS = 1500
export const DURACION_AVION_MS = 2200
export const DURACION_POSTIT_MS = 2200
/** Más tarjetas no caben en el tamaño máximo del SVG: el resto sale como «+N». */
export const MAX_TARJETAS = 12
export const MIN_COLUMNAS = 2
export const MAX_COLUMNAS = 6
/** Notas que caben en el tablero, como mucho. */
export const MAX_NOTAS = 5

// ---------- utilidades de SVG ----------

type Attrs = Record<string, string | number | undefined>

/** Escapa & < > " ' y quita caracteres de control. */
export function escaparSvg(texto: string): string {
  return String(texto)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function at(o: Attrs): string {
  let s = ''
  for (const [k, v] of Object.entries(o)) if (v !== undefined) s += ` ${k}="${escaparSvg(String(v))}"`
  return s
}
const r = (x: number, y: number, w: number, h: number, o: Attrs = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}"${at(o)}/>`
const c = (x: number, y: number, rad: number, o: Attrs = {}) => `<circle cx="${x}" cy="${y}" r="${rad}"${at(o)}/>`
const e = (x: number, y: number, rx: number, ry: number, o: Attrs = {}) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"${at(o)}/>`
const p = (d: string, o: Attrs = {}) => `<path d="${d}"${at(o)}/>`
const g = (o: Attrs, ...h: (string | string[])[]) => `<g${at(o)}>${h.flat().join('')}</g>`
const t = (x: number, y: number, txt: string, o: Attrs = {}) => `<text x="${x}" y="${y}"${at(o)}>${escaparSvg(txt)}</text>`
const L: Attrs = { stroke: TINTA, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }

/** Aclara (k > 0) u oscurece (k < 0) un color hex de 6 cifras. */
export function tono(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v =>
    Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)))),
  )
  return '#' + ch.map(v => v.toString(16).padStart(2, '0')).join('')
}

function colorDe(rol: string): string {
  return COLOR_ESCENA[rol] ?? NEUTRO
}

/** Recorta a `max` caracteres con puntos suspensivos. */
function recorte(texto: string, max: number): string {
  const limpio = texto.replace(/\s+/g, ' ').trim()
  return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio
}

/** Parte un texto en `n` líneas de `max` caracteres como mucho, por palabras. */
export function partirLineas(texto: string, max: number, n: number): string[] {
  const palabras = texto.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const lineas: string[] = []
  let actual = ''
  let i = 0
  for (; i < palabras.length && lineas.length < n; i++) {
    const pal = palabras[i]!
    const junto = actual ? `${actual} ${pal}` : pal
    if (junto.length <= max) {
      actual = junto
      continue
    }
    if (actual) {
      lineas.push(actual)
      actual = pal.length > max ? recorte(pal, max) : pal
    } else {
      lineas.push(recorte(pal, max))
      actual = ''
    }
  }
  if (actual && lineas.length < n) lineas.push(actual)
  else if (actual || i < palabras.length) {
    const ultima = lineas[n - 1] ?? ''
    lineas[n - 1] = ultima.endsWith('…') ? ultima : `${recorte(ultima, max - 1)}…`
  }
  return lineas.slice(0, n)
}

// ---------- caras y herramientas ----------

function ojos(x1: number, x2: number, y: number, pose: PoseEscena, tam = 1): string[] {
  if (pose === 'durmiendo')
    return [p(`M${x1 - 3} ${y}q3 2.4 6 0`, { ...L, fill: 'none' }), p(`M${x2 - 3} ${y}q3 2.4 6 0`, { ...L, fill: 'none' })]
  if (pose === 'entregando')
    return [p(`M${x1 - 3} ${y + 1}q3-3.4 6 0`, { ...L, fill: 'none' }), p(`M${x2 - 3} ${y + 1}q3-3.4 6 0`, { ...L, fill: 'none' })]
  if (pose === 'fallando')
    return [p(`M${x1 - 2.5} ${y - 2.5}l5 5m0-5l-5 5`, L), p(`M${x2 - 2.5} ${y - 2.5}l5 5m0-5l-5 5`, L)]
  const ojo = (x: number) => [
    c(x, y, 3.6 * tam, { fill: '#fff', stroke: TINTA, 'stroke-width': 1.2 }),
    c(x + 0.5, y + (pose === 'preguntando' ? -0.8 : 0.4), 2 * tam, { fill: TINTA }),
    c(x + 1.3, y - 0.9, 0.7 * tam, { fill: '#fff' }),
  ]
  return [g({ class: 'ea-parpado' }, ojo(x1), ojo(x2))]
}

function ojoGrande(x: number, y: number, pose: PoseEscena): string[] {
  if (pose === 'durmiendo') return [p(`M${x - 5} ${y}q5 3.4 10 0`, { ...L, fill: 'none' })]
  if (pose === 'entregando') return [p(`M${x - 5} ${y + 1}q5-5 10 0`, { ...L, fill: 'none' })]
  if (pose === 'fallando') return [p(`M${x - 4} ${y - 4}l8 8m0-8l-8 8`, L)]
  return [
    g(
      { class: 'ea-parpado' },
      c(x, y, 6, { fill: '#fff', ...L }),
      c(x + 0.8, y + (pose === 'preguntando' ? -1 : 0.6), 3.4, { fill: TINTA }),
      c(x + 2.2, y - 1.6, 1.2, { fill: '#fff' }),
    ),
  ]
}

function boca(x: number, y: number, pose: PoseEscena): string {
  if (pose === 'durmiendo') return c(x, y + 1, 1.2, { fill: TINTA, opacity: 0.6 })
  if (pose === 'preguntando') return e(x, y + 1, 1.6, 2, { fill: TINTA })
  if (pose === 'entregando') return p(`M${x - 4} ${y}q4 4 8 0z`, { fill: TINTA })
  if (pose === 'fallando') return p(`M${x - 3} ${y + 2}q3-2.6 6 0`, { ...L, fill: 'none', 'stroke-width': 1.5 })
  return p(`M${x - 2.6} ${y}q2.6 2.4 5.2 0`, { ...L, fill: 'none', 'stroke-width': 1.5 })
}

const mejillas = (x1: number, x2: number, y: number) => [
  e(x1, y, 2.6, 1.6, { fill: '#FF8FA3', opacity: 0.45 }),
  e(x2, y, 2.6, 1.6, { fill: '#FF8FA3', opacity: 0.45 }),
]

/** Herramienta del rol alrededor del origen (unos 18x18). */
function herramienta(rol: string, color: string): string[] {
  switch (rol) {
    case 'claude':
      return [
        p('M-8-7h16a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-8l-5 4v-4h-3a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z', { fill: '#fff', ...L }),
        c(-4, -0.5, 1.2, { fill: color }),
        c(0, -0.5, 1.2, { fill: color }),
        c(4, -0.5, 1.2, { fill: color }),
      ]
    case 'director':
      return [
        p('M-7-3L5-9V9L-7 3Z', { fill: color, ...L }),
        r(-10, -3.5, 4, 7, { rx: 1, fill: '#fff', ...L }),
        p('M8-5l3-2M9 0h3.5M8 5l3 2', L),
      ]
    case 'planificador':
      return [
        r(-8, -9, 13, 17, { rx: 2, fill: '#fff', ...L }),
        r(-4.5, -10.5, 6, 3, { rx: 1, fill: color, ...L }),
        p('M-5-3h7M-5 1h7M-5 5h4', L),
      ]
    case 'programador':
      return [
        r(-9, -8, 18, 12, { rx: 2, fill: TINTA, ...L }),
        p('M-5-4.5l-2.5 2.5 2.5 2.5M5-4.5l2.5 2.5-2.5 2.5', { ...L, stroke: color, fill: 'none' }),
        p('M-12 6h24', { ...L, 'stroke-width': 2.4 }),
      ]
    case 'tester':
      return [
        p('M-3-10V-2L-8 7Q-9 10-6 10H6Q9 10 8 7L3-2V-10', { fill: '#fff', ...L }),
        p('M-6 3H6L8 7Q9 10 6 10H-6Q-9 10-8 7Z', { fill: color }),
        p('M-4.5-10h9', L),
      ]
    case 'revisor':
      return [
        c(-2, -3, 7, { fill: '#E8F4FF', ...L }),
        p('M3 2l7 7', { ...L, 'stroke-width': 3.2 }),
        p('M-5-6a4 4 0 0 1 4-2', { ...L, stroke: '#fff', 'stroke-width': 1.4 }),
      ]
    case 'investigador':
      return [
        r(-10, -8, 10, 16, { rx: 1, fill: color, ...L }),
        r(0, -8, 10, 16, { rx: 1, fill: '#fff', ...L }),
        p('M3-4h4.5M3 0h4.5M3 4h3', L),
      ]
    case 'explorador':
      return [r(-10, -3, 13, 7, { rx: 2, fill: '#5A606B', ...L }), p('M3-5l6-3v15l-6-3z', { fill: '#FFE08A', ...L })]
    case 'documentador':
      return [p('M-6 9Q-9-4 9-10Q9 4-4 7Z', { fill: color, ...L }), p('M-8 10L3-1', L)]
    default:
      return [r(-7, -6, 14, 12, { rx: 2, fill: '#fff', ...L }), p('M-4-2h8M-4 2h5', L)]
  }
}

/** En los personajes nuevos, la herramienta no repite la silueta del cuerpo. */
function herramientaNuevos(rol: string, color: string): string[] {
  if (rol === 'programador')
    return [
      t(0, 5, '{ }', {
        'font-family': MONO,
        'font-size': 15,
        'font-weight': 900,
        fill: color,
        stroke: TINTA,
        'stroke-width': 0.8,
        'text-anchor': 'middle',
      }),
    ]
  if (rol === 'claude')
    return [
      r(-9, -6.5, 18, 13, { rx: 2, fill: '#fff', ...L, 'stroke-width': 1.4 }),
      p('M-8.5-5.5L0 1L8.5-5.5', { fill: 'none', ...L, 'stroke-width': 1.3 }),
    ]
  return herramienta(rol, color)
}

/** Accesorio de las gotas, encima de la cabeza o la cara. */
function accesorio(rol: string, color: string): string[] {
  const oscuro = tono(color, -0.35)
  const estrella = 'l1.3 2.6 2.8.4-2 2 .5 2.8-2.6-1.4-2.6 1.4.5-2.8-2-2 2.8-.4z'
  switch (rol) {
    case 'claude':
      return [
        p('M17 30Q17 12 32 12Q47 12 47 30', { fill: 'none', stroke: TINTA, 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
        r(13, 26, 6, 10, { rx: 3, fill: oscuro, ...L }),
        r(45, 26, 6, 10, { rx: 3, fill: oscuro, ...L }),
        p('M16 35q0 8 8 9', { fill: 'none', ...L }),
        c(25, 44, 1.8, { fill: TINTA }),
      ]
    case 'director':
      return [
        p('M19 19Q20 9 32 9Q44 9 45 19Z', { fill: TINTA, ...L }),
        r(18, 17, 28, 4.5, { rx: 2, fill: color, ...L }),
        p('M16 21.5Q32 25 48 21.5', { fill: 'none', ...L, 'stroke-width': 2.4 }),
        p(`M32 11.5${estrella}`, { fill: color }),
      ]
    case 'planificador':
      return [
        g(
          { transform: 'rotate(-35 44 18)' },
          r(38, 16, 14, 4, { rx: 1, fill: '#FFD166', ...L }),
          p('M52 16l3 2-3 2', { fill: '#F4D6A0', ...L }),
          r(36, 16, 3, 4, { fill: '#FF8FA3', ...L }),
        ),
      ]
    case 'programador':
      return [
        p('M18 21Q19 10 32 10Q45 10 46 21Z', { fill: oscuro, ...L }),
        p('M18 21Q11 21 9 24Q16 25 22 22', { fill: oscuro, ...L }),
        c(32, 11, 1.6, { fill: color, ...L }),
      ]
    case 'tester':
      return [
        p('M15 22Q32 17 49 22', { fill: 'none', stroke: TINTA, 'stroke-width': 3 }),
        c(25, 21, 5, { fill: '#BDE9F5', ...L }),
        c(39, 21, 5, { fill: '#BDE9F5', ...L }),
      ]
    case 'revisor':
      return [
        c(26, 32, 5.2, { fill: 'none', ...L, 'stroke-width': 1.6 }),
        c(38, 32, 5.2, { fill: 'none', ...L, 'stroke-width': 1.6 }),
        p('M31.2 32h1.6', L),
        p('M27 51l5-3 5 3-5 3z', { fill: oscuro, ...L }),
      ]
    case 'investigador':
      return [
        e(32, 20, 19, 4, { fill: '#C8A26A', ...L }),
        p('M20 19Q21 7 32 7Q43 7 44 19Z', { fill: '#E2C48E', ...L }),
        p('M21 16Q32 19 43 16', { fill: 'none', stroke: '#8B5E3C', 'stroke-width': 2.4 }),
      ]
    case 'explorador':
      return [
        p('M16 22Q32 16 48 22', { fill: 'none', stroke: TINTA, 'stroke-width': 3 }),
        c(32, 18, 4.4, { fill: '#FFE08A', ...L }),
        c(32, 18, 1.8, { fill: '#fff' }),
      ]
    case 'documentador':
      return [p('M19 18Q16 9 30 8Q46 7 46 15Q46 19 32 19Z', { fill: '#8E3B46', ...L }), c(31, 8, 1.6, { fill: '#8E3B46', ...L })]
    default:
      return []
  }
}

// ---------- cuerpos ----------

const BRILLO: Attrs = { fill: 'none', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.55 }

/** Gota con pies, brillo, mejillas y accesorio. */
function cuerpoGota(rol: string, color: string, pose: PoseEscena): string[] {
  const relleno = pose === 'durmiendo' ? '#8A8F98' : color
  return [
    e(32, 58, 14, 2.6, { fill: '#000', opacity: 0.25 }),
    e(25, 55, 4.6, 2.8, { fill: tono(relleno, -0.3), ...L, 'stroke-width': 1.4 }),
    e(39, 55, 4.6, 2.8, { fill: tono(relleno, -0.3), ...L, 'stroke-width': 1.4 }),
    p('M32 15C47 15 51 30 49 41C47 51 41 54 32 54C23 54 17 51 15 41C13 30 17 15 32 15Z', { fill: relleno, ...L }),
    p('M22 24Q26 18 32 18', { ...BRILLO, 'stroke-width': 2.2 }),
    e(32, 44, 9, 6, { fill: '#fff', opacity: 0.16 }),
    ...ojos(26.5, 37.5, 32, pose),
    ...mejillas(22, 42, 38),
    boca(32, 39.5, pose),
    ...(pose === 'durmiendo' ? [] : accesorio(rol, color)),
  ]
}

/** Una silueta distinta por rol. */
function cuerpoNuevo(rol: string, color: string, pose: PoseEscena): string[] {
  const f = pose === 'durmiendo' ? '#8A8F98' : color
  const os = tono(f, -0.3)
  const dormido = pose === 'durmiendo'
  const sombra = e(32, 58, 14, 2.6, { fill: '#000', opacity: 0.25 })
  const pies = [
    e(25, 55, 4.6, 2.8, { fill: os, ...L, 'stroke-width': 1.4 }),
    e(39, 55, 4.6, 2.8, { fill: os, ...L, 'stroke-width': 1.4 }),
  ]
  const cara = (y = 32, x1 = 26.5, x2 = 37.5) => [
    ...ojos(x1, x2, y, pose),
    ...mejillas(x1 - 4.5, x2 + 4.5, y + 6),
    boca((x1 + x2) / 2, y + 7.5, pose),
  ]
  const estrella = 'l1.3 2.6 2.8.4-2 2 .5 2.8-2.6-1.4-2.6 1.4.5-2.8-2-2 2.8-.4z'
  switch (rol) {
    case 'claude': // bocadillo de conversación
      return [
        sombra,
        ...pies,
        p('M14 22a8 8 0 0 1 8-8h20a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H26l-7 5v-5.4A8 8 0 0 1 14 42Z', { fill: f, ...L }),
        p('M19 20q2-3 6-3', BRILLO),
        ...cara(31),
        dormido ? '' : p('M44 8l1.4 3.2 3.2 1.4-3.2 1.4L44 17.2l-1.4-3.2-3.2-1.4 3.2-1.4z', { fill: '#FFE08A', ...L, 'stroke-width': 1.2 }),
      ]
    case 'director': // cápsula alta con gorra de mando
      return [
        sombra,
        ...pies,
        r(18, 13, 28, 42, { rx: 14, fill: f, ...L }),
        p('M23 22q2-4 7-5', BRILLO),
        ...cara(31),
        ...(dormido
          ? []
          : [
              p('M19 17Q20 6 32 6Q44 6 45 17Z', { fill: TINTA, ...L }),
              r(17, 14.5, 30, 4.5, { rx: 2, fill: f, ...L }),
              p(`M32 8.5${estrella}`, { fill: f }),
            ]),
      ]
    case 'planificador': // hexágono con lápiz
      return [
        sombra,
        ...pies,
        p('M32 13L50 23.5V44.5L32 55L14 44.5V23.5Z', { fill: f, ...L }),
        p('M32 17L46.5 25.5', BRILLO),
        ...cara(33),
        dormido
          ? ''
          : g(
              { transform: 'rotate(-30 46 14)' },
              r(40, 12, 14, 4, { rx: 1, fill: '#FFD166', ...L }),
              p('M54 12l3 2-3 2', { fill: '#F4D6A0', ...L }),
            ),
      ]
    case 'programador': // monitor con cara de terminal
      return [
        sombra,
        r(28, 46, 8, 6, { fill: os, ...L }),
        r(20, 51, 24, 5, { rx: 2.5, fill: os, ...L }),
        r(12, 14, 40, 33, { rx: 6, fill: f, ...L }),
        r(16, 18, 32, 25, { rx: 3, fill: TINTA }),
        ...(dormido
          ? [p('M22 29q3 2 6 0M36 29q3 2 6 0', { fill: 'none', stroke: '#9AA0A6', 'stroke-width': 1.6, 'stroke-linecap': 'round' })]
          : pose === 'entregando'
            ? [p('M22 30q3-3.4 6 0M36 30q3-3.4 6 0', { fill: 'none', stroke: tono(f, 0.5), 'stroke-width': 1.8, 'stroke-linecap': 'round' })]
            : pose === 'fallando'
              ? [p('M22 25l5 5m0-5l-5 5M37 25l5 5m0-5l-5 5', { stroke: ROJO, 'stroke-width': 1.8, 'stroke-linecap': 'round' })]
              : [g({ class: 'ea-parpado' }, r(22, 25, 5, 6, { rx: 1, fill: tono(f, 0.5) }), r(37, 25, 5, 6, { rx: 1, fill: tono(f, 0.5) }))]),
        t(25, 40, '>_', {
          'font-family': MONO,
          'font-size': 7,
          'font-weight': 700,
          fill: tono(f, 0.5),
          class: dormido ? undefined : 'ea-cursor',
        }),
      ]
    case 'tester': // matraz con burbujas
      return [
        sombra,
        ...pies,
        p('M27 10H37V22L48 38Q52 47 45 52H19Q12 47 16 38L27 22Z', { fill: '#E9F6FB', ...L }),
        p('M19.5 36H44.5L47 40Q49 48 44 50H20Q15 48 17 40Z', { fill: f }),
        p('M25 10h14', { ...L, 'stroke-width': 2.6 }),
        ...ojos(27.5, 36.5, 30, pose),
        boca(32, 39, pose),
        ...(dormido
          ? []
          : [
              c(26, 45, 1.6, { fill: '#fff', class: 'ea-burbuja' }),
              c(36, 47, 1.2, { fill: '#fff', class: 'ea-burbuja ea-b2' }),
              c(31, 44, 1, { fill: '#fff', class: 'ea-burbuja ea-b3' }),
            ]),
      ]
    case 'revisor': // búho con gafas grandes
      return [
        sombra,
        ...pies,
        p('M18 22L16 11L25 17Q32 14 39 17L48 11L46 22Q51 32 48 43Q44 54 32 54Q20 54 16 43Q13 32 18 22Z', { fill: f, ...L }),
        e(32, 44, 9, 7, { fill: '#fff', opacity: 0.2 }),
        ...ojos(25.5, 38.5, 31, pose, 1.15),
        ...(dormido ? [] : [c(25.5, 31, 6, { fill: 'none', ...L }), c(38.5, 31, 6, { fill: 'none', ...L }), p('M31.5 31h1', L)]),
        p('M30 38l2 3 2-3z', { fill: '#FFB547', ...L, 'stroke-width': 1.2 }),
      ]
    case 'investigador': // detective con sombrero
      return [
        sombra,
        ...pies,
        p('M32 17C46 17 50 30 48 41C46 51 40 54 32 54C24 54 18 51 16 41C14 30 18 17 32 17Z', { fill: f, ...L }),
        p('M20 50L32 42L44 50', { fill: '#C8A26A', ...L }),
        ...cara(33),
        ...(dormido
          ? []
          : [
              e(32, 19, 20, 4, { fill: '#4A4E57', ...L }),
              p('M21 18Q21 6 32 6Q43 6 43 18Z', { fill: '#5A606B', ...L }),
              p('M21.5 15Q32 18 42.5 15', { fill: 'none', stroke: '#2F3238', 'stroke-width': 3 }),
            ]),
      ]
    case 'explorador': // bolita con periscopio y luz
      return [
        sombra,
        ...pies,
        c(32, 38, 16, { fill: f, ...L }),
        p('M22 31q2-5 7-6', BRILLO),
        r(30, 10, 4, 14, { rx: 2, fill: tono(f, -0.25), ...L }),
        c(32, 9, 5, { fill: dormido ? '#B8BCC4' : '#FFE08A', ...L }),
        ...ojoGrande(32, 36, pose),
        boca(32, 46, pose),
      ]
    case 'documentador': // libro abierto
      return [
        sombra,
        ...pies,
        p('M32 18Q24 12 13 14V50Q24 48 32 53Q40 48 51 50V14Q40 12 32 18Z', { fill: '#FFF8EC', ...L }),
        p('M32 18V53', L),
        p('M13 14V50Q24 48 32 53', { fill: 'none', stroke: f, 'stroke-width': 3.4, 'stroke-linecap': 'round' }),
        p('M51 14V50Q40 48 32 53', { fill: 'none', stroke: f, 'stroke-width': 3.4, 'stroke-linecap': 'round' }),
        p('M17 42h10M37 42h10M17 46h8M37 46h8', { stroke: '#C9BFAF', 'stroke-width': 1.2, 'stroke-linecap': 'round' }),
        ...cara(29),
        dormido ? '' : p('M47 4Q58 3 56 12Q52 16 46 15Z', { fill: f, ...L }),
      ]
    default:
      return cuerpoGota(rol, color, pose)
  }
}

/** Personaje en una caja de 64x64 con su pose. Las animaciones van por clases `ea-*`. */
export function personajeEscena(estilo: EstiloPersonajes, rol: string, pose: PoseEscena, conInsignia = true): string {
  const color = colorDe(rol)
  const cuerpo = estilo === 'nuevos' ? cuerpoNuevo(rol, color, pose) : cuerpoGota(rol, color, pose)
  const brazo: Attrs = { stroke: TINTA, 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' }
  const partes: string[] = []
  if (pose === 'trabajando' || pose === 'llegando') {
    const ancho = estilo === 'nuevos' && rol === 'programador'
    const herr = estilo === 'nuevos' ? herramientaNuevos(rol, color) : herramienta(rol, color)
    partes.push(
      g(
        { class: 'ea-rebote' },
        cuerpo,
        ancho ? p('M51 38Q55 38 57 35', brazo) : p('M48 42Q53 41 55 37', brazo),
        g({ transform: ancho ? 'translate(61 31)' : 'translate(57 33)' }, g({ class: 'ea-herramienta' }, herr)),
      ),
    )
  } else if (pose === 'preguntando') {
    partes.push(g({}, cuerpo, p('M48 38Q54 32 54 22', brazo), c(54, 20.5, 2.6, { fill: color, ...L, 'stroke-width': 1.4 })))
    partes.push(
      g(
        { class: 'ea-pregunta' },
        t(57, 14, '?', { 'font-family': FUENTE, 'font-size': 17, 'font-weight': 800, fill: VIOLETA, 'text-anchor': 'middle' }),
      ),
    )
  } else if (pose === 'entregando') {
    partes.push(g({}, cuerpo, p('M48 40Q53 36 54 30', brazo)))
    if (conInsignia) {
      partes.push(
        g(
          {},
          c(12, 14, 8, { fill: VERDE, stroke: '#fff', 'stroke-width': 1.5 }),
          p('M8 14.5l3 3 5.5-6', { fill: 'none', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
        ),
      )
    }
    partes.push(
      g(
        { class: 'ea-confeti' },
        r(6, 30, 3, 3, { fill: '#FFD166', transform: 'rotate(20 7 31)' }),
        r(54, 26, 3, 3, { fill: '#5B8DEF', transform: 'rotate(-15 55 27)' }),
        c(58, 44, 1.6, { fill: '#E06C9F' }),
        c(4, 44, 1.4, { fill: VERDE }),
      ),
    )
  } else if (pose === 'fallando') {
    partes.push(g({ class: 'ea-sacude' }, cuerpo, p('M48 42Q52 46 52 50', brazo)))
  } else if (pose === 'durmiendo') {
    partes.push(g({ transform: 'translate(0 3)' }, cuerpo))
    partes.push(
      g(
        { class: 'ea-zeta' },
        t(50, 14, 'z', { 'font-family': FUENTE, 'font-size': 11, 'font-weight': 800, fill: NEUTRO }),
        t(56, 7, 'z', { 'font-family': FUENTE, 'font-size': 8, 'font-weight': 800, fill: NEUTRO }),
      ),
    )
  } else {
    partes.push(g({}, cuerpo))
  }
  return partes.join('')
}

// ---------- escenario ----------

const CW = 128
const CH = 150
const GAP = 10
const GAPY = 22
const PAD = 9
const ARRIBA = 12
/** Tamaño de dibujo por defecto frente al viewBox; el panel lo encoge hasta su hueco. */
const ESCALA = 1.3

/** Tarjetas por fila, entre MIN_COLUMNAS y MAX_COLUMNAS. */
export function normalizarColumnas(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n)) return 3
  return Math.max(MIN_COLUMNAS, Math.min(MAX_COLUMNAS, Math.floor(n)))
}

/** Ancho del viewBox para `cols` tarjetas por fila. */
export function anchoEscena(cols: number): number {
  return 2 * PAD + cols * CW + (cols - 1) * GAP
}

/** Notas del tablero que se ven con `cols` tarjetas por fila. */
export function notasVisibles(cols: number): number {
  return Math.max(2, Math.min(MAX_NOTAS, cols))
}

const CSS = [
  '.ea-rebote{animation:ea-rebote 1.1s ease-in-out infinite}',
  '@keyframes ea-rebote{0%,100%{transform:translateY(0)}50%{transform:translateY(-2.5px)}}',
  '.ea-herramienta{transform-box:fill-box;transform-origin:20% 80%;animation:ea-herr 1.4s ease-in-out infinite}',
  '@keyframes ea-herr{0%,100%{transform:rotate(-14deg)}50%{transform:rotate(14deg)}}',
  '.ea-pregunta{animation:ea-preg 1.3s ease-in-out infinite}',
  '@keyframes ea-preg{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}',
  '.ea-confeti{animation:ea-confeti 2.2s ease-out forwards}',
  '@keyframes ea-confeti{0%{opacity:0;transform:translateY(6px)}15%{opacity:1}70%{opacity:1;transform:translateY(-4px)}100%{opacity:0;transform:translateY(-6px)}}',
  '.ea-zeta{animation:ea-zeta 2.6s ease-in-out infinite}',
  '@keyframes ea-zeta{0%,100%{opacity:.3;transform:translateY(2px)}50%{opacity:1;transform:translateY(-2px)}}',
  '.ea-parpado{transform-box:fill-box;transform-origin:center;animation:ea-parpado 4.5s infinite}',
  '@keyframes ea-parpado{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}',
  '.ea-cursor{animation:ea-cursor 1s steps(1) infinite}',
  '@keyframes ea-cursor{50%{opacity:0}}',
  '.ea-burbuja{animation:ea-burbuja 1.8s ease-in infinite}.ea-b2{animation-delay:.6s}.ea-b3{animation-delay:1.2s}',
  '@keyframes ea-burbuja{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(-12px);opacity:0}}',
  '.ea-sacude{animation:ea-sacude .6s ease-in-out 2}',
  '@keyframes ea-sacude{0%,100%{transform:translateX(0)}25%{transform:translateX(-2px)}75%{transform:translateX(2px)}}',
  '.ea-barra{animation:ea-barra 1.6s linear infinite}',
  '@keyframes ea-barra{0%{transform:translateX(-40px)}100%{transform:translateX(74px)}}',
  '.ea-latido{animation:ea-latido 1.3s ease-in-out infinite}',
  '@keyframes ea-latido{0%,100%{opacity:.4}50%{opacity:1}}',
  '.ea-rayo{animation:ea-rayo .9s ease-in-out infinite}',
  '@keyframes ea-rayo{0%,100%{opacity:1}50%{opacity:.55}}',
].join('')

type Punto = { x: number; y: number }

function posicion(i: number, cols: number): Punto {
  return { x: PAD + (i % cols) * (CW + GAP), y: ARRIBA + Math.floor(i / cols) * (CH + GAPY) }
}

const NIVELES: Record<string, number> = { low: 1, bajo: 1, medium: 2, medio: 2, high: 3, alto: 3, xhigh: 4, max: 5 }

function tarjetaSvg(estilo: EstiloPersonajes, i: number, a: TarjetaEscena, cols: number): string {
  const { x, y } = posicion(i, cols)
  const color = colorDe(a.rol)
  const borde =
    a.pose === 'preguntando' ? VIOLETA : a.pose === 'entregando' ? VERDE : a.pose === 'fallando' ? ROJO : a.pose === 'quieto' ? '#4A4E57' : color
  const partes: string[] = [
    `<title>${escaparSvg(`${a.nombre}: ${a.tarea}`)}</title>`,
    r(x, y, CW, CH, { rx: 14, fill: TARJETA, stroke: borde, 'stroke-width': 2 }),
    r(x + 1, y + 1, CW - 2, 34, { rx: 13, fill: color, opacity: 0.08 }),
  ]
  if (a.modelo) {
    partes.push(
      t(x + 11, y + 19, recorte(a.modelo.toUpperCase(), 12), {
        'font-family': MONO,
        'font-size': 9.5,
        'font-weight': 700,
        fill: tono(color, 0.35),
        'letter-spacing': 0.6,
      }),
    )
  }
  const nivel = a.esfuerzo ? (NIVELES[a.esfuerzo.toLowerCase()] ?? 0) : 0
  if (a.esfuerzo) {
    for (let k = 0; k < 5; k++) partes.push(c(x + 13 + k * 6, y + 27, 1.8, { fill: k < nivel ? tono(color, 0.2) : '#41454F' }))
  }
  const ex = x + CW - 16
  const ey = y + 16
  if (a.pose === 'entregando') {
    partes.push(
      c(ex, ey, 8, { fill: VERDE }),
      p(`M${ex - 4} ${ey + 0.5}l3 3 5.5-6`, { fill: 'none', stroke: '#fff', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    )
  } else if (a.pose === 'fallando') {
    partes.push(c(ex, ey, 8, { fill: ROJO }), p(`M${ex - 3.5} ${ey - 3.5}l7 7m0-7l-7 7`, { stroke: '#fff', 'stroke-width': 2.2, 'stroke-linecap': 'round' }))
  } else if (a.pose === 'preguntando') {
    partes.push(
      g(
        { class: 'ea-latido' },
        c(ex, ey, 8, { fill: VIOLETA }),
        t(ex, ey + 4.5, '?', { 'font-family': FUENTE, 'font-size': 12, 'font-weight': 800, fill: '#fff', 'text-anchor': 'middle' }),
      ),
    )
  } else if (a.colision) {
    partes.push(
      p(`M${ex} ${ey - 9}L${ex + 9} ${ey + 7}H${ex - 9}Z`, { fill: RAYO, stroke: TARJETA, 'stroke-width': 1, 'stroke-linejoin': 'round' }),
      t(ex, ey + 5, '!', { 'font-family': FUENTE, 'font-size': 10, 'font-weight': 900, fill: TINTA, 'text-anchor': 'middle' }),
    )
  } else if (a.pose === 'trabajando' || a.pose === 'llegando') {
    partes.push(g({ class: 'ea-latido' }, [0, 1, 2].map(k => c(ex - 10 + k * 6, ey, 2, { fill: tono(color, 0.2) }))))
  }
  partes.push(
    g({ transform: `translate(${x + CW / 2 - 38} ${y + 28}) scale(${(76 / 64).toFixed(4)})` }, personajeEscena(estilo, a.rol, a.pose, false)),
  )
  partes.push(
    t(x + CW / 2, y + 115, recorte(a.nombre.toUpperCase(), 14), {
      'font-family': FUENTE,
      'font-size': 11,
      'font-weight': 800,
      fill: a.pose === 'preguntando' ? tono(VIOLETA, 0.35) : a.pose === 'fallando' ? tono(ROJO, 0.25) : color,
      'text-anchor': 'middle',
      'letter-spacing': 0.8,
    }),
  )
  partes.push(t(x + CW / 2, y + 128, recorte(a.tarea, 20), { 'font-family': FUENTE, 'font-size': 10.5, fill: '#A9AEB8', 'text-anchor': 'middle' }))
  const by = y + 137
  partes.push(r(x + 10, by, 60, 5, { rx: 2.5, fill: '#3A3E47' }))
  if (a.pose === 'trabajando' || a.pose === 'llegando') {
    const id = `ea-cb-${i}`
    partes.push(`<clipPath id="${id}">${r(x + 10, by, 60, 5, { rx: 2.5 })}</clipPath>`)
    partes.push(g({ 'clip-path': `url(#${id})` }, g({ transform: `translate(${x + 10} ${by})` }, r(0, 0, 40, 5, { rx: 2.5, fill: color, class: 'ea-barra' }))))
  } else if (a.pose === 'entregando') partes.push(r(x + 10, by, 60, 5, { rx: 2.5, fill: VERDE }))
  else if (a.pose === 'fallando') partes.push(r(x + 10, by, 60, 5, { rx: 2.5, fill: ROJO }))
  else if (a.pose === 'preguntando') partes.push(r(x + 10, by, 40, 5, { rx: 2.5, fill: VIOLETA }))
  partes.push(t(x + CW - 9, by + 5.5, recorte(a.tiempo, 8), { 'font-family': MONO, 'font-size': 9.5, fill: '#C3C7CE', 'text-anchor': 'end' }))
  return g({}, partes)
}

function masTarjetas(i: number, n: number, cols: number): string {
  const { x, y } = posicion(i, cols)
  return g(
    {},
    r(x, y, CW, CH, { rx: 14, fill: '#22252C', stroke: '#3A3E47', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }),
    t(x + CW / 2, y + CH / 2 + 2, `+${n}`, { 'font-family': FUENTE, 'font-size': 26, 'font-weight': 800, fill: '#8C919B', 'text-anchor': 'middle' }),
    t(x + CW / 2, y + CH / 2 + 22, 'agentes más', { 'font-family': FUENTE, 'font-size': 10, fill: '#8C919B', 'text-anchor': 'middle' }),
  )
}

const ALTO_TABLERO = 104
const ALTO_NOTA = 62

function anchoNota(cols: number): number {
  const n = notasVisibles(cols)
  return (anchoEscena(cols) - 2 * PAD - 16 - (n - 1) * 8) / n
}

/** Posición de la nota k del tablero. */
function posNota(y: number, k: number, cols: number): Punto {
  return { x: PAD + 8 + k * (anchoNota(cols) + 8), y: y + 30 }
}

const COLORES_NOTA = ['#FFF3B0', '#C8F1DF', '#CDEFF3', '#F9D6E4', '#DCE6FF']

function tableroSvg(y: number, notas: NotaEscena[], total: number, cols: number): string {
  const w = anchoEscena(cols) - 2 * PAD
  const partes = [
    r(PAD, y, w, ALTO_TABLERO, { rx: 14, fill: TARJETA, stroke: '#4A4E57', 'stroke-width': 1.5 }),
    r(PAD + 6, y + 24, w - 12, ALTO_TABLERO - 30, { rx: 8, fill: '#B98B5E', stroke: '#7A5535', 'stroke-width': 3 }),
    r(PAD + 7.5, y + 25.5, w - 15, ALTO_TABLERO - 33, { rx: 7, fill: 'url(#ea-corcho)' }),
    t(PAD + 12, y + 16, 'TABLERO', { 'font-family': FUENTE, 'font-size': 10, 'font-weight': 800, fill: '#E2C48E', 'letter-spacing': 1.2 }),
    t(PAD + w - 12, y + 16, total === 1 ? '1 nota' : `${total} notas`, {
      'font-family': MONO,
      'font-size': 10,
      fill: '#A9AEB8',
      'text-anchor': 'end',
    }),
  ]
  const visibles = notas.slice(-notasVisibles(cols))
  if (visibles.length === 0) {
    partes.push(
      t(PAD + w / 2, y + 66, 'Sin notas todavía', { 'font-family': FUENTE, 'font-size': 10, fill: '#5B3E24', 'text-anchor': 'middle', opacity: 0.8 }),
    )
  }
  const an = anchoNota(cols)
  const letras = Math.max(8, Math.floor((an - 14) / 5.8))
  visibles.forEach((n, k) => {
    const { x: nx, y: ny } = posNota(y, k, cols)
    const rot = [-2.5, 2, -1.5, 1.5, -2][k % 5]!
    const color = colorDe(n.autor)
    const [l1 = '', l2 = ''] = partirLineas(n.texto, letras, 2)
    const nota = g(
      { transform: `rotate(${rot} ${nx + an / 2} ${ny + ALTO_NOTA / 2})` },
      r(nx + 2, ny + 3, an, ALTO_NOTA, { rx: 2, fill: '#000', opacity: 0.22 }),
      r(nx, ny, an, ALTO_NOTA, { rx: 2, fill: COLORES_NOTA[k % COLORES_NOTA.length] }),
      c(nx + an / 2, ny + 6, 4, { fill: color, stroke: TINTA, 'stroke-width': 1 }),
      t(nx + 7, ny + 22, recorte(n.autor, 16), { 'font-family': FUENTE, 'font-size': 10, 'font-weight': 800, fill: tono(color, -0.45) }),
      t(nx + 7, ny + 37, l1, { 'font-family': FUENTE, 'font-size': 10.5, fill: TINTA }),
      t(nx + 7, ny + 51, l2, { 'font-family': FUENTE, 'font-size': 10.5, fill: TINTA }),
    )
    if (n.edadMs < DURACION_POSTIT_MS) {
      const retraso = -(n.edadMs / 1000).toFixed(2)
      partes.push(
        g(
          {
            class: 'ea-nota-nueva',
            style: `transform-box:fill-box;transform-origin:center;animation:ea-nota-nueva ${DURACION_POSTIT_MS / 1000}s ease-out ${retraso}s both`,
          },
          nota,
        ),
      )
    } else partes.push(nota)
  })
  return partes.join('')
}

function enEsperaSvg(estilo: EstiloPersonajes, y: number, roles: string[], cols: number): string {
  const partes = [t(PAD + 2, y + 10, 'EN ESPERA', { 'font-family': FUENTE, 'font-size': 10, 'font-weight': 800, fill: '#7D828C', 'letter-spacing': 1.2 })]
  roles.forEach((rol, i) => {
    const x = PAD + (i % cols) * (CW + GAP)
    const yy = y + 18 + Math.floor(i / cols) * 38
    partes.push(r(x, yy, CW, 30, { rx: 15, fill: '#22252C', stroke: '#33363E' }))
    partes.push(g({ transform: `translate(${x + 4} ${yy - 2}) scale(${(34 / 64).toFixed(4)})` }, personajeEscena(estilo, rol, 'durmiendo')))
    partes.push(t(x + 40, yy + 19, nombreRol(rol), { 'font-family': FUENTE, 'font-size': 10, 'font-weight': 600, fill: '#8C919B' }))
  })
  return partes.join('')
}

function nombreRol(rol: string): string {
  return rol.charAt(0).toUpperCase() + rol.slice(1)
}

function altoEnEspera(n: number, cols: number): number {
  return n === 0 ? 0 : 18 + Math.ceil(n / cols) * 38
}

// ---------- mensajes ----------

type Mensaje = {
  clase: string
  figura: string
  desde: Punto
  hasta: Punto
  duracionMs: number
  /** Ms desde que salió; undefined = en bucle. */
  transcurridoMs?: number
}

const SOBRE = g(
  {},
  r(-9, -6.5, 18, 13, { rx: 2, fill: '#fff', ...L, 'stroke-width': 1.4 }),
  p('M-8.5-5.5L0 1L8.5-5.5', { fill: 'none', ...L, 'stroke-width': 1.3 }),
  c(0, 3, 2, { fill: COLOR_ESCENA.director! }),
)
const AVION = g({}, p('M-10 2L12-8L2 10L-1 3Z', { fill: '#fff', ...L, 'stroke-width': 1.3 }), p('M-1 3L12-8', { fill: 'none', ...L, 'stroke-width': 1 }))
const GLOBO = g(
  {},
  p('M-11-9h22a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-12l-5 4v-4h-5a4 4 0 0 1-4-4v-8a4 4 0 0 1 4-4z', { fill: VIOLETA, stroke: '#fff', 'stroke-width': 1.4 }),
  t(0, 3.5, '?', { 'font-family': FUENTE, 'font-size': 11, 'font-weight': 900, fill: '#fff', 'text-anchor': 'middle' }),
)
function postit(color: string): string {
  return g(
    {},
    r(-9, -9, 18, 18, { rx: 1.5, fill: '#FFF3B0', stroke: TINTA, 'stroke-width': 1 }),
    c(0, -6, 2, { fill: color, stroke: TINTA, 'stroke-width': 0.8 }),
    p('M-5-1h10M-5 3h7', { stroke: '#7A8088', 'stroke-width': 1.2, 'stroke-linecap': 'round' }),
  )
}

const f1 = (n: number) => Math.round(n * 10) / 10

/** Keyframes de un vuelo en arco de `desde` a `hasta`. */
function vuelo(nombre: string, desde: Punto, hasta: Punto): string {
  const cima = Math.max(4, Math.min(desde.y, hasta.y) - 34)
  const mx = (desde.x + hasta.x) / 2
  const tr = (q: Punto, extra = '') => `transform:translate(${f1(q.x)}px,${f1(q.y)}px)${extra}`
  return (
    `@keyframes ${nombre}{` +
    `0%{${tr(desde, ' scale(.6)')};opacity:0}` +
    `12%{${tr({ x: desde.x, y: desde.y - 8 }, ' scale(1)')};opacity:1}` +
    `50%{${tr({ x: mx, y: cima })}}` +
    `86%{${tr(hasta, ' scale(.9)')};opacity:1}` +
    `100%{${tr(hasta, ' scale(.5)')};opacity:0}}`
  )
}

function mensajeSvg(m: Mensaje, k: number): { css: string; svg: string } {
  const nombre = `ea-m${k}`
  const s = m.duracionMs / 1000
  const animacion =
    m.transcurridoMs === undefined
      ? `${nombre} ${s}s ease-in-out infinite`
      : `${nombre} ${s}s ease-in-out ${-(m.transcurridoMs / 1000).toFixed(2)}s both`
  return {
    css: `${vuelo(nombre, m.desde, m.hasta)}.${nombre}{opacity:0;animation:${animacion}}`,
    svg: g({ class: nombre }, m.figura),
  }
}

/** Centro del personaje de la tarjeta i. */
function centro(i: number, cols: number): Punto {
  const { x, y } = posicion(i, cols)
  return { x: x + CW / 2, y: y + 62 }
}

/** Centro de la tarjeta i. */
function centroTarjeta(i: number, cols: number): Punto {
  const { x, y } = posicion(i, cols)
  return { x: x + CW / 2, y: y + CH / 2 }
}

/** Punto del hueco por el que la recta de `a` a `b` sale de la tarjeta de `a`. */
function salida(a: Punto, b: Punto): Punto {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const tx = dx === 0 ? Infinity : (CW / 2 + GAP / 2) / Math.abs(dx)
  const ty = dy === 0 ? Infinity : (CH / 2 + GAPY / 2) / Math.abs(dy)
  const k = Math.min(tx, ty, 1)
  return { x: a.x + dx * k, y: a.y + dy * k }
}

/**
 * Línea discontinua y rayo entre dos tarjetas. La línea va recta de centro a centro (detrás
 * de las tarjetas, así que solo asoma en los huecos) y el rayo cae en un hueco de una de las
 * dos: entre dos vecinas, justo en medio. Si ese hueco ya tiene rayo (`usados`), en el otro.
 */
function rayoEntre(i: number, j: number, cols: number, usados: Punto[] = []): { linea: string; rayo: string } {
  const a = centroTarjeta(i, cols)
  const b = centroTarjeta(j, cols)
  const libre = (q: Punto) => usados.every(u => Math.hypot(u.x - q.x, u.y - q.y) > 44)
  const ma = salida(a, b)
  const mb = salida(b, a)
  const m = libre(ma) ? ma : mb
  usados.push(m)
  return {
    linea: p(`M${f1(a.x)} ${f1(a.y)}L${f1(b.x)} ${f1(b.y)}`, {
      fill: 'none',
      stroke: RAYO,
      'stroke-width': 2.5,
      'stroke-dasharray': '5 4',
      class: 'ea-rayo',
    }),
    rayo: g(
      { class: 'ea-rayo' },
      c(m.x, m.y, 15, { fill: RAYO, opacity: 0.22 }),
      p(`M${f1(m.x + 3)} ${f1(m.y - 15)}l-9 16h6l-5 15 12-18h-6l5-13z`, {
        fill: RAYO,
        stroke: FONDO,
        'stroke-width': 1.5,
        'stroke-linejoin': 'round',
      }),
    ),
  }
}

// ---------- montaje ----------

export function altoEscena(d: Pick<DatosEscena, 'tarjetas' | 'enEspera' | 'columnas'>): number {
  const cols = normalizarColumnas(d.columnas)
  const n = Math.min(d.tarjetas.length, MAX_TARJETAS)
  const filas = Math.max(1, Math.ceil(n / cols))
  const espera = altoEnEspera(d.enEspera.length, cols)
  return ARRIBA + filas * CH + (filas - 1) * GAPY + 14 + ALTO_TABLERO + (espera ? 14 + espera : 0) + 6
}

/**
 * Tamaño de dibujo del escenario en píxeles: `anchoPx` (o 1,3 veces el viewBox) y el alto
 * que le toca. El panel se lo pasa también al `Svg`: sin él, el marco interactivo se queda
 * en su tamaño por defecto (unos 150 px de alto) y encoge el dibujo hasta no leerse.
 */
export function tamanoEscena(d: Pick<DatosEscena, 'tarjetas' | 'enEspera' | 'columnas' | 'anchoPx'>): { ancho: number; alto: number } {
  const W = anchoEscena(normalizarColumnas(d.columnas))
  const ancho = Math.max(1, Math.round(d.anchoPx ?? W * ESCALA))
  return { ancho, alto: Math.round((altoEscena(d) * ancho) / W) }
}

/** SVG del escenario completo. */
export function escenaSvg(d: DatosEscena): string {
  const todas = d.tarjetas
  const sobran = todas.length > MAX_TARJETAS ? todas.length - (MAX_TARJETAS - 1) : 0
  const visibles = sobran ? todas.slice(0, MAX_TARJETAS - 1) : todas
  const indice = new Map(visibles.map((a, i) => [a.id, i]))
  const cols = normalizarColumnas(d.columnas)
  const W = anchoEscena(cols)
  const H = altoEscena(d)
  const n = visibles.length + (sobran ? 1 : 0)
  const filas = Math.max(1, Math.ceil(n / cols))
  const yTablero = ARRIBA + filas * CH + (filas - 1) * GAPY + 14
  const yEspera = yTablero + ALTO_TABLERO + 14

  const partes: string[] = [
    '<defs>',
    '<pattern id="ea-corcho" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r=".8" fill="#9A6E45"/><circle cx="5" cy="4.5" r=".6" fill="#D2A877"/></pattern>',
    '</defs>',
  ]
  // Rayos entre los que editan el mismo archivo, en cadena: la línea va detrás de las
  // tarjetas (solo se ve en los huecos) y el rayo encima, entre las dos.
  const enChoque = visibles.map((a, i) => (a.colision ? i : -1)).filter(i => i >= 0)
  const rayos: string[] = []
  const usados: Punto[] = []
  for (let k = 0; k + 1 < enChoque.length; k++) {
    const { linea, rayo } = rayoEntre(enChoque[k]!, enChoque[k + 1]!, cols, usados)
    partes.push(linea)
    rayos.push(rayo)
  }
  visibles.forEach((a, i) => partes.push(tarjetaSvg(d.estilo, i, a, cols)))
  if (sobran) partes.push(masTarjetas(visibles.length, sobran, cols))
  partes.push(...rayos)

  partes.push(tableroSvg(yTablero, d.notas, Math.max(d.totalNotas ?? 0, d.notas.length), cols))
  if (d.enEspera.length) partes.push(enEsperaSvg(d.estilo, yEspera, d.enEspera, cols))

  // Mensajes en vuelo.
  const mensajes: Mensaje[] = []
  const origen = (a: TarjetaEscena) => indice.get(a.padre ?? 'claude') ?? indice.get('claude')
  visibles.forEach((a, i) => {
    const o = origen(a)
    if (o === undefined || o === i) return
    if (a.pose === 'llegando' && a.transcurridoMs < DURACION_SOBRE_MS) {
      mensajes.push({ clase: 'sobre', figura: SOBRE, desde: centro(o, cols), hasta: centro(i, cols), duracionMs: DURACION_SOBRE_MS, transcurridoMs: a.transcurridoMs })
    } else if (a.pose === 'entregando' && a.transcurridoMs < DURACION_AVION_MS) {
      mensajes.push({ clase: 'avion', figura: AVION, desde: centro(i, cols), hasta: centro(o, cols), duracionMs: DURACION_AVION_MS, transcurridoMs: a.transcurridoMs })
    } else if (a.pose === 'preguntando') {
      mensajes.push({ clase: 'globo', figura: GLOBO, desde: centro(i, cols), hasta: centro(o, cols), duracionMs: 3000 })
    }
  })
  d.notas.slice(-notasVisibles(cols)).forEach((nota, k) => {
    if (nota.edadMs >= DURACION_POSTIT_MS || nota.desde === undefined) return
    const i = indice.get(nota.desde)
    if (i === undefined) return
    const destino = posNota(yTablero, k, cols)
    mensajes.push({
      clase: 'postit',
      figura: postit(colorDe(nota.autor)),
      desde: centro(i, cols),
      hasta: { x: destino.x + anchoNota(cols) / 2, y: destino.y + ALTO_NOTA / 2 },
      duracionMs: DURACION_POSTIT_MS,
      transcurridoMs: nota.edadMs,
    })
  })
  const css: string[] = [
    CSS,
    `@keyframes ea-nota-nueva{0%,80%{opacity:0;transform:scale(.6)}90%{opacity:1;transform:scale(1.08)}100%{opacity:1;transform:scale(1)}}`,
  ]
  mensajes.forEach((m, k) => {
    const hecho = mensajeSvg(m, k)
    css.push(hecho.css)
    partes.push(hecho.svg)
  })
  css.push('@media (prefers-reduced-motion: reduce){*{animation:none!important}}')

  const { ancho, alto } = tamanoEscena(d)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${ancho}" height="${alto}"><style>${css.join('')}</style>${partes.join('')}</svg>`
}

/** Texto alternativo del escenario. */
export function altEscena(d: DatosEscena): string {
  const estado: Record<PoseEscena, string> = {
    llegando: 'recibe una tarea',
    trabajando: 'trabajando',
    preguntando: 'pregunta',
    entregando: 'entregó su informe',
    fallando: 'falló',
    quieto: 'en espera',
    durmiendo: 'en espera',
  }
  const partes = d.tarjetas.map(a => {
    const base = `${a.nombre} ${estado[a.pose]}`
    return a.tarea && a.pose !== 'quieto' ? `${base}: ${a.tarea}` : base
  })
  const total = Math.max(d.totalNotas ?? 0, d.notas.length)
  const notas = total ? ` Tablero con ${total === 1 ? '1 nota' : `${total} notas`}.` : ''
  const frases = partes.map(f => (/[.?!…]$/.test(f) ? f : `${f}.`))
  return `Equipo de agentes. ${frases.join(' ')}${notas}`
}
