// Muñequitos SVG animados por rol y fase (puro: devuelve strings, sin motor).
// Solo se animan transform y opacity con CSS; sin scripts ni referencias externas.

import type { Fase } from './fases'
import type { EstadoAgente } from '../types'

export const VIOLETA = '#8B5CF6'
export const GRIS_SVG = '#8A8F98'
export const ROJO = '#E5484D'
const VERDE = '#3FB68B'
const TINTA = '#2B2F36'

export const COLOR_SVG: Record<string, string> = {
  director: '#D97757',
  planificador: '#5B8DEF',
  revisor: '#B07CE8',
  programador: '#3FB68B',
  tester: '#E0A030',
  investigador: '#E06C9F',
  explorador: '#3BB8C4',
  documentador: '#9AA5B1',
}

type Attrs = Record<string, string | number | undefined>

function atributos(attrs: Attrs = {}): string {
  let s = ''
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined) continue
    s += ` ${k}="${escapar(String(v))}"`
  }
  return s
}

/** Escapa & < > " ' para usar en texto o atributos. */
export function escapar(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function rect(x: number, y: number, w: number, h: number, attrs: Attrs = {}): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}"${atributos(attrs)}/>`
}

export function circulo(cx: number, cy: number, r: number, attrs: Attrs = {}): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}"${atributos(attrs)}/>`
}

export function linea(x1: number, y1: number, x2: number, y2: number, attrs: Attrs = {}): string {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${atributos(attrs)}/>`
}

export function ruta(d: string, attrs: Attrs = {}): string {
  return `<path d="${d}"${atributos(attrs)}/>`
}

export function grupo(attrs: Attrs, hijos: string | string[]): string {
  return `<g${atributos(attrs)}>${Array.isArray(hijos) ? hijos.join('') : hijos}</g>`
}

const TRAZO = { stroke: TINTA, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }

/** Herramienta del rol, dibujada alrededor del origen (unos 16x16). */
function herramienta(rol: string, color: string): string {
  switch (rol) {
    case 'director':
      return [
        ruta('M-6-3L4-8V8L-6 3Z', { fill: color, ...TRAZO }),
        rect(-9, -3, 4, 6, { fill: '#fff', ...TRAZO }),
        linea(7, -4, 10, -6, TRAZO),
        linea(7, 4, 10, 6, TRAZO),
      ].join('')
    case 'planificador':
      return [
        rect(-7, -8, 11, 15, { rx: 1.5, fill: '#fff', ...TRAZO }),
        linea(-4, -4, 1, -4, TRAZO),
        linea(-4, 0, 1, 0, TRAZO),
        ruta('M2 7L9-6L11-5L4 8Z', { fill: color, ...TRAZO }),
      ].join('')
    case 'revisor':
      return [circulo(-1, -2, 6, { fill: '#fff', ...TRAZO }), linea(3, 3, 9, 9, { ...TRAZO, 'stroke-width': 2.6 })].join('')
    case 'programador':
      return [
        rect(-8, -7, 16, 10, { rx: 1.5, fill: '#fff', ...TRAZO }),
        ruta('M-3-3L-5-1L-3 1M3-3L5-1L3 1', { fill: 'none', ...TRAZO }),
        ruta('M-10 6H10', TRAZO),
      ].join('')
    case 'tester':
      return [
        ruta('M-3-9V-1L-7 7Q-8 9-6 9H6Q8 9 7 7L3-1V-9', { fill: '#fff', ...TRAZO }),
        ruta('M-5 4H5L7 7Q8 9 6 9H-6Q-8 9-7 7Z', { fill: color, stroke: 'none' }),
        linea(-4, -9, 4, -9, TRAZO),
      ].join('')
    case 'investigador':
      return [
        rect(-9, -7, 9, 14, { rx: 1, fill: color, ...TRAZO }),
        rect(0, -7, 9, 14, { rx: 1, fill: '#fff', ...TRAZO }),
        linea(3, -3, 7, -3, TRAZO),
        linea(3, 1, 7, 1, TRAZO),
      ].join('')
    case 'explorador':
      return [
        circulo(0, 0, 8, { fill: '#fff', ...TRAZO }),
        ruta('M0-6L2.5 0L0 6L-2.5 0Z', { fill: color, stroke: 'none' }),
        circulo(0, 0, 1, { fill: TINTA }),
      ].join('')
    case 'documentador':
      return [
        ruta('M-6 8Q-8-4 8-9Q8 4-4 6Z', { fill: color, ...TRAZO }),
        linea(-7, 9, 2, 0, TRAZO),
      ].join('')
    default:
      return rect(-7, -6, 14, 12, { rx: 2, fill: '#fff', ...TRAZO })
  }
}

function claseSegura(texto: string): string {
  return texto.toLowerCase().replace(/[^a-z0-9]/g, '') || 'x'
}

/** Muñequito SVG (viewBox 0 0 64 64) del rol en la fase dada. */
export function personajeSvg(o: {
  rol: string
  fase: Fase
  color: string
  transcurridoMs: number
  tamano?: number
  titulo?: string
}): string {
  const { rol, fase, color } = o
  const t = Number.isFinite(o.transcurridoMs) ? Math.max(0, o.transcurridoMs) : 0
  const tam = o.tamano ?? 32
  const delay = `-${(t / 1000).toFixed(1)}s`
  // Las animaciones infinitas (rebote, trabajo, "?") llevan prefijo fijo por rol+fase y delay 0,
  // así el source es idéntico entre repintados. Solo las de una vez (sobre, avión, check)
  // dependen del instante: prefijo con el tiempo y delay negativo para continuar donde iban.
  const p = `pj-${claseSegura(rol)}-${fase}`
  const pt = `${p}-${Math.round(t / 100)}`
  const anima = `animation-delay:${delay}`

  const reposo = fase === 'reposo'
  const activo = fase === 'trabajando' || fase === 'llegando'
  const dy = reposo ? 8 : 0
  const cuerpoColor = reposo ? GRIS_SVG : color

  const css: string[] = []
  const kf: string[] = []
  if (activo) {
    css.push(`.${p}-b{animation:${p}-rebote 1.2s ease-in-out infinite}`)
    kf.push(`@keyframes ${p}-rebote{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}`)
    css.push(
      `.${p}-h{transform-box:fill-box;transform-origin:center;animation:${p}-trabajo 1.6s ease-in-out infinite}`,
    )
    kf.push(
      `@keyframes ${p}-trabajo{0%,100%{transform:rotate(-12deg) translateY(0)}50%{transform:rotate(12deg) translateY(-2px)}}`,
    )
  }
  if (fase === 'llegando') {
    css.push(`.${pt}-s{animation:${pt}-sobre 1.5s ease-in forwards;${anima}}`)
    kf.push(
      `@keyframes ${pt}-sobre{0%{transform:translateY(-34px);opacity:1}70%{transform:translateY(0);opacity:1}100%{transform:translateY(0);opacity:0}}`,
    )
  }
  if (fase === 'preguntando') {
    css.push(`.${p}-q{animation:${p}-pregunta 1.4s ease-in-out infinite}`)
    kf.push(`@keyframes ${p}-pregunta{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}`)
  }
  if (fase === 'entregando') {
    css.push(`.${pt}-a{animation:${pt}-avion 1.6s ease-out forwards;${anima}}`)
    kf.push(
      `@keyframes ${pt}-avion{0%{transform:translate(0,0);opacity:1}100%{transform:translate(16px,-20px);opacity:0}}`,
    )
    css.push(
      `.${pt}-c{transform-box:fill-box;transform-origin:center;animation:${pt}-check .5s ease-out forwards;${anima}}`,
    )
    kf.push(`@keyframes ${pt}-check{0%{transform:scale(0);opacity:0}100%{transform:scale(1);opacity:1}}`)
  }
  if (fase === 'fallando') {
    css.push(`.${pt}-k{animation:${pt}-sacude .6s ease-in-out forwards;${anima}}`)
    kf.push(
      `@keyframes ${pt}-sacude{0%{transform:translateX(0)}20%{transform:translateX(-2px)}40%{transform:translateX(2px)}60%{transform:translateX(-2px)}80%{transform:translateX(2px)}100%{transform:translateX(0)}}`,
    )
    css.push(
      `.${pt}-x{transform-box:fill-box;transform-origin:center;animation:${pt}-x .5s ease-out forwards;${anima}}`,
    )
    kf.push(`@keyframes ${pt}-x{0%{transform:scale(0);opacity:0}100%{transform:scale(1);opacity:1}}`)
  }
  if (reposo) {
    // Estática: sin animación.
  }

  const piezas: string[] = []

  if (reposo) {
    piezas.push(
      rect(18, 52, 28, 4, { rx: 2, fill: '#B8BCC4' }),
      linea(22, 56, 20, 62, { stroke: '#B8BCC4', 'stroke-width': 2, 'stroke-linecap': 'round' }),
      linea(42, 56, 44, 62, { stroke: '#B8BCC4', 'stroke-width': 2, 'stroke-linecap': 'round' }),
    )
  }

  // Cuerpo: gota redondeada con antena y ojos.
  const cuerpo: string[] = [
    linea(32, 10 + dy, 32, 18 + dy, { stroke: TINTA, 'stroke-width': 1.6, 'stroke-linecap': 'round' }),
    circulo(32, 9 + dy, 3, { fill: cuerpoColor, stroke: TINTA, 'stroke-width': 1.4 }),
    ruta(`M32 ${16 + dy}C46 ${16 + dy} 50 ${30 + dy} 48 ${40 + dy}C46 ${50 + dy} 40 ${52 + dy} 32 ${52 + dy}C24 ${52 + dy} 18 ${50 + dy} 16 ${40 + dy}C14 ${30 + dy} 18 ${16 + dy} 32 ${16 + dy}Z`, {
      fill: cuerpoColor,
      stroke: TINTA,
      'stroke-width': 1.6,
    }),
  ]
  if (reposo) {
    cuerpo.push(
      linea(24, 33 + dy, 29, 33 + dy, TRAZO),
      linea(35, 33 + dy, 40, 33 + dy, TRAZO),
    )
  } else if (fase === 'fallando') {
    const aspa = { stroke: TINTA, 'stroke-width': 1.6, 'stroke-linecap': 'round' }
    cuerpo.push(
      ruta('M24.5 30L28.5 34M28.5 30L24.5 34', aspa),
      ruta('M35.5 30L39.5 34M39.5 30L35.5 34', aspa),
    )
  } else {
    cuerpo.push(circulo(26.5, 32, 2.2, { fill: TINTA }), circulo(37.5, 32, 2.2, { fill: TINTA }))
  }
  piezas.push(
    activo
      ? grupo({ class: `${p}-b` }, cuerpo)
      : fase === 'fallando'
        ? grupo({ class: `${pt}-k` }, cuerpo)
        : grupo({}, cuerpo),
  )

  // Brazo y herramienta / gestos.
  if (activo) {
    piezas.push(
      linea(46, 40, 52, 36, { stroke: TINTA, 'stroke-width': 2, 'stroke-linecap': 'round' }),
      grupo({ transform: 'translate(54 32)' }, grupo({ class: `${p}-h` }, herramienta(rol, color))),
    )
  } else if (fase === 'preguntando') {
    piezas.push(
      linea(46, 38, 53, 24, { stroke: TINTA, 'stroke-width': 2, 'stroke-linecap': 'round' }),
      circulo(53, 23, 2.2, { fill: cuerpoColor, stroke: TINTA, 'stroke-width': 1.2 }),
    )
  } else if (fase === 'entregando') {
    piezas.push(
      linea(46, 40, 52, 36, { stroke: TINTA, 'stroke-width': 2, 'stroke-linecap': 'round' }),
      grupo({ transform: 'translate(54 32) scale(.8)' }, herramienta(rol, color)),
    )
  } else if (fase === 'fallando') {
    piezas.push(
      linea(46, 40, 50, 48, { stroke: TINTA, 'stroke-width': 2, 'stroke-linecap': 'round' }),
      grupo({ transform: 'translate(52 56) rotate(80) scale(.6)' }, herramienta(rol, color)),
    )
  } else {
    piezas.push(grupo({ transform: 'translate(52 52) scale(.6)', opacity: 0.55 }, herramienta(rol, color)))
  }

  if (reposo) {
    piezas.push(
      `<text x="46" y="14" font-family="sans-serif" font-size="11" font-weight="700" fill="${GRIS_SVG}" opacity=".6">z</text>`,
      `<text x="52" y="8" font-family="sans-serif" font-size="8" font-weight="700" fill="${GRIS_SVG}" opacity=".4">z</text>`,
    )
  }

  if (fase === 'llegando') {
    // Estático: oculto. La animación lo baja hasta la mano y lo desvanece.
    piezas.push(
      grupo(
        { class: `${pt}-s`, opacity: 0 },
        grupo({ transform: 'translate(46 22)' }, [
          rect(0, 0, 14, 10, { rx: 1.5, fill: '#fff', stroke: TINTA, 'stroke-width': 1.4 }),
          ruta('M0.5 1L7 6L13.5 1', { fill: 'none', ...TRAZO, 'stroke-width': 1.2 }),
        ]),
      ),
    )
  }

  if (fase === 'preguntando') {
    piezas.push(
      grupo(
        { class: `${p}-q` },
        `<text x="56" y="16" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="800" fill="${VIOLETA}">?</text>`,
      ),
    )
  }

  if (fase === 'entregando') {
    piezas.push(
      // Avión de papel: estático oculto; la animación lo lanza en diagonal.
      grupo(
        { class: `${pt}-a`, opacity: 0 },
        ruta('M44 22L58 16L50 28L48 24Z', { fill: '#fff', stroke: TINTA, 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
      ),
      // Check: estático visible.
      grupo(
        { class: `${pt}-c` },
        [
          circulo(14, 14, 9, { fill: VERDE }),
          ruta('M9.5 14.5L12.8 18L19 10.5', {
            fill: 'none',
            stroke: '#fff',
            'stroke-width': 2.4,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }),
        ],
      ),
    )
  }

  if (fase === 'fallando') {
    // Insignia roja: estático visible (sin opacity 0); la animación la hace crecer.
    piezas.push(
      grupo({ class: `${pt}-x` }, [
        circulo(14, 14, 9, { fill: ROJO }),
        ruta('M10 10L18 18M18 10L10 18', { stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round' }),
      ]),
    )
  }

  const style =
    css.length > 0
      ? `<style>${css.join('')}${kf.join('')}@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style>`
      : ''
  const titulo = o.titulo ? `<title>${escapar(o.titulo)}</title>` : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${tam}" height="${tam}">${titulo}${style}${piezas.join('')}</svg>`
}

/** Texto alternativo en español para el muñequito. */
export function altPersonaje(nombre: string, fase: Fase, tarea?: string, estado?: EstadoAgente): string {
  switch (fase) {
    case 'reposo':
      return `${nombre} en reposo`
    case 'llegando':
      return tarea ? `${nombre} recibe una tarea: ${tarea}` : `${nombre} recibe una tarea`
    case 'trabajando':
      return tarea ? `${nombre} trabajando: ${tarea}` : `${nombre} trabajando`
    case 'preguntando':
      return `${nombre} pregunta`
    case 'entregando':
      return `${nombre} entregó su informe`
    case 'fallando':
      return estado === 'detenido' ? `${nombre} se detuvo` : `${nombre} falló`
  }
}
