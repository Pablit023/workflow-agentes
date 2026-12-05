// Figuras de texto de cada rol según su fase (puro, sin motor).

import type { Fase } from './fases'

const PREFIJO = 'workflow-agentes:'

/** Glifo de la herramienta que lleva cada rol (ancho 1 y sin variante emoji, para no descuadrar el padEnd). */
export const HERRAMIENTA: Record<string, string> = {
  director: '»',
  planificador: '✎',
  revisor: '⌕',
  programador: '≡',
  tester: '∆',
  investigador: '☰',
  explorador: '⌖',
  documentador: '§',
}

export const HERRAMIENTA_NEUTRA = '•'

/** Rol corto de un tipo de agente: "workflow-agentes:tester" → "tester". */
export function rolDe(tipo: string): string {
  return tipo.startsWith(PREFIJO) ? tipo.slice(PREFIJO.length) : tipo
}

const ANCHO = 7

/** Dos líneas de ancho fijo (7) con el muñequito del rol en la fase dada. */
export function figuraTexto(rol: string, fase: Fase): [string, string] {
  const h = HERRAMIENTA[rol] ?? HERRAMIENTA_NEUTRA
  let a: string
  let b: string
  switch (fase) {
    case 'reposo':
      a = '(-_-)z'
      b = ' ╯▂╰'
      break
    case 'llegando':
      a = '(•_•)⊠'
      b = '/█\\'
      break
    case 'preguntando':
      a = '[•o•]?'
      b = '\\█'
      break
    case 'entregando':
      a = '(^‿^)'
      b = '/█\\→✓'
      break
    case 'fallando':
      a = '(×_×)✗'
      b = `_█_${h}`
      break
    default:
      a = '(•_•)'
      b = `/█\\${h}`
  }
  return [a.padEnd(ANCHO), b.padEnd(ANCHO)]
}
