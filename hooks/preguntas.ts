// Detección de informes de subagentes que, en vez de terminar, hacen una pregunta.

const ADORNO_INICIAL = /^(?:#{1,6}\s*|>\s*|\*\*|__|\*|_)+/
const MARCADOR = /^(PREGUNTAS?|QUESTIONS?)\b/
// Encabezado que es exactamente "Pregunta(s)"/"Question(s)", con ":" y texto detrás si se quiere.
const ENCABEZADO = /^#{1,6}\s*(?:preguntas?|questions?)\s*(?:[:：].*)?$/i
// Los subagentes del plugin devuelven "**Falta información**" cuando necesitan preguntar.
const FALTA_INFO = /^falta\s+informaci[oó]n\b/i
const BLOQUE_DIRECTOR = /^#{1,6}\s*Pregunta para el usuario\b/i
const ENCABEZADO_CUALQUIERA = /^#{1,6}\s/

function primeraNoVacia(texto: string): string | undefined {
  return texto.split('\n').find(l => l.trim() !== '')
}

function limpiar(linea: string): string {
  return linea.trim().replace(ADORNO_INICIAL, '').trim()
}

function esMarcadorPrimera(primera: string): boolean {
  return (
    MARCADOR.test(limpiar(primera)) ||
    FALTA_INFO.test(limpiar(primera)) ||
    ENCABEZADO.test(primera.trim())
  )
}

/** Índice del bloque "## Pregunta para el usuario" si es la última sección del texto. */
function indiceBloqueDirector(lineas: string[]): number {
  let idx = -1
  lineas.forEach((l, i) => {
    if (BLOQUE_DIRECTOR.test(l.trim())) idx = i
  })
  if (idx < 0) return -1
  return lineas.slice(idx + 1).some(l => ENCABEZADO_CUALQUIERA.test(l.trim())) ? -1 : idx
}

/**
 * True si el informe empieza con "PREGUNTA", "Falta información" o un encabezado de preguntas,
 * o (solo si es del Director) acaba con el bloque "Pregunta para el usuario".
 */
export function esPregunta(texto: string, esDirector = false): boolean {
  const primera = primeraNoVacia(texto)
  if (primera !== undefined && esMarcadorPrimera(primera)) return true
  return esDirector && indiceBloqueDirector(texto.split('\n')) >= 0
}

function recortar(linea: string, max: number): string {
  return linea.length > max ? `${linea.slice(0, max - 1)}…` : linea
}

/** Primera línea útil de la pregunta, recortada a `max`; undefined si el texto no es una pregunta. */
export function extraerPregunta(texto: string, max = 160, esDirector = false): string | undefined {
  if (!esPregunta(texto, esDirector)) return undefined
  const lineas = texto.split('\n')
  const quitarMarca = (l: string) =>
    limpiar(l)
      .replace(
        /^(?:Pregunta para el usuario|PREGUNTAS?|QUESTIONS?|falta\s+informaci[oó]n)\b[\s*_:：.\-–—]*/i,
        '',
      )
      .replace(/^(?:\*\*|__|\*|_)+\s*/, '')
      .trim()

  // Índice de la línea marcador: la primera no vacía o el bloque del Director.
  let idx = lineas.findIndex(l => l.trim() !== '')
  if (!esMarcadorPrimera(lineas[idx] ?? '')) idx = indiceBloqueDirector(lineas)
  if (idx < 0) return undefined

  const resto = quitarMarca(lineas[idx]!)
  if (resto !== '') return recortar(resto, max)
  for (const l of lineas.slice(idx + 1)) {
    if (l.trim() === '') continue
    const limpia = l.trim().replace(/^(?:#{1,6}\s*|>\s*)+/, '').trim()
    if (limpia !== '') return recortar(limpia, max)
  }
  return undefined
}
