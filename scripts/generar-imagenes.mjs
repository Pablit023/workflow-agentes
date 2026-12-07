// Genera docs/images/arbol.svg y docs/images/personajes.svg con el código real de hooks/dibujo.ts.
// Uso (node >= 22.6 con soporte de TypeScript):  node scripts/generar-imagenes.mjs
// En node 22.6-23.5 añade --experimental-strip-types.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { personajeSvg, COLOR_SVG, escapar } from '../hooks/dibujo.ts'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const salida = join(raiz, 'docs', 'images')
mkdirSync(salida, { recursive: true })

const FONDO = '#14161A'
const TEXTO = '#E6E8EB'
const TENUE = '#8A8F98'
const FUENTE = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"
const T = 1200 // transcurridoMs fijo: salida determinista

const NOMBRES = {
  director: 'Director',
  planificador: 'Planificador',
  revisor: 'Revisor',
  programador: 'Programador',
  tester: 'Tester',
  investigador: 'Investigador',
  explorador: 'Explorador',
  documentador: 'Documentador',
}

function pj(rol, fase, x, y, tam) {
  const svg = personajeSvg({ rol, fase, color: COLOR_SVG[rol], transcurridoMs: T, tamano: tam, titulo: `${NOMBRES[rol]} (${fase})` })
  return svg.replace('<svg ', `<svg x="${x}" y="${y}" `)
}

const texto = (x, y, s, o = {}) =>
  `<text x="${x}" y="${y}" font-family="${FUENTE}" font-size="${o.size ?? 14}" fill="${o.fill ?? TEXTO}"${o.bold ? ' font-weight="700"' : ''}${o.anchor ? ` text-anchor="${o.anchor}"` : ''}>${escapar(s)}</text>`

// ---- arbol.svg ----
const filas = [
  { rol: 'planificador', fase: 'trabajando', tarea: 'Diseñar el plan del issue #50', modelo: 'opus' },
  { rol: 'programador', fase: 'preguntando', tarea: '¿Mantengo la API pública?', modelo: 'sonnet' },
  { rol: 'tester', fase: 'entregando', tarea: 'Tests de la vista del árbol', modelo: 'haiku' },
  { rol: 'revisor', fase: 'fallando', tarea: 'Revisión de la rama feat/47', modelo: 'sonnet' },
  { rol: 'explorador', fase: 'llegando', tarea: 'Buscar usos de personajeSvg', modelo: 'haiku' },
]
const W = 760
const altoFila = 52
const y0 = 96
const H = y0 + filas.length * altoFila + 20
const partes = [
  `<rect width="${W}" height="${H}" rx="10" fill="${FONDO}"/>`,
  texto(20, 28, 'Ahora', { bold: true, size: 15 }),
  texto(W - 20, 28, '5 agentes', { fill: TENUE, anchor: 'end', size: 12 }),
  pj('director', 'trabajando', 20, 38, 48),
  texto(78, 60, 'Director', { bold: true, fill: COLOR_SVG.director }),
  texto(78, 78, 'Coordina el equipo · opus', { fill: TENUE, size: 12 }),
]
const lineaX = 40
partes.push(`<line x1="${lineaX}" y1="88" x2="${lineaX}" y2="${y0 + (filas.length - 1) * altoFila + 24}" stroke="#3A3F47" stroke-width="1.5"/>`)
filas.forEach((f, i) => {
  const y = y0 + i * altoFila
  partes.push(
    `<line x1="${lineaX}" y1="${y + 24}" x2="62" y2="${y + 24}" stroke="#3A3F47" stroke-width="1.5"/>`,
    pj(f.rol, f.fase, 66, y, 48),
    texto(124, y + 20, NOMBRES[f.rol], { bold: true, fill: COLOR_SVG[f.rol] }),
    texto(124, y + 38, f.tarea, { fill: TENUE, size: 12 }),
    texto(W - 20, y + 20, f.modelo, { fill: TENUE, anchor: 'end', size: 12 }),
    texto(W - 20, y + 38, f.fase, { fill: TENUE, anchor: 'end', size: 12 }),
  )
})
const arbol = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Árbol de agentes del panel: el Director con cinco subagentes en distintas fases"><title>Árbol de agentes del panel</title>${partes.join('')}</svg>\n`

// ---- personajes.svg ----
const roles = Object.keys(NOMBRES)
const cw = 150
const ch = 120
const cols = 4
const W2 = cols * cw + 20
const H2 = Math.ceil(roles.length / cols) * ch + 20
const p2 = [`<rect width="${W2}" height="${H2}" rx="10" fill="${FONDO}"/>`]
roles.forEach((rol, i) => {
  const cx = 10 + (i % cols) * cw
  const cy = 10 + Math.floor(i / cols) * ch
  p2.push(pj(rol, 'trabajando', cx + (cw - 72) / 2, cy + 4, 72), texto(cx + cw / 2, cy + 98, NOMBRES[rol], { anchor: 'middle', fill: COLOR_SVG[rol], bold: true }))
})
const personajes = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W2} ${H2}" width="${W2}" height="${H2}" role="img" aria-label="Los ocho personajes del equipo, uno por rol"><title>Personajes del equipo</title>${p2.join('')}</svg>\n`

writeFileSync(join(salida, 'arbol.svg'), arbol)
writeFileSync(join(salida, 'personajes.svg'), personajes)
console.log('Escritos docs/images/arbol.svg y docs/images/personajes.svg')
