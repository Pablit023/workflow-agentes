/**
 * Precios de la API de Anthropic en dólares por millón de tokens.
 *
 * Fuente: tabla de precios públicos de Anthropic (consultada el 2026-12-04).
 * Son precios de la API de primera parte; con Bedrock, Vertex o un plan de
 * suscripción el coste real es otro. Por eso el panel los muestra siempre
 * como **estimación**: la factura del proveedor es la que manda.
 */
export type Precio = {
  /** Entrada sin caché. */
  entrada: number
  /** Salida (incluye el pensamiento). */
  salida: number
  /** Entrada servida desde la caché. */
  lecturaCache: number
}

/** Escritura en caché: 1,25 veces la entrada a 5 minutos y 2 veces a 1 hora. */
const FACTOR_CACHE_5M = 1.25
const FACTOR_CACHE_1H = 2

// Del id más concreto al más general: gana el primero cuyo prefijo coincide.
const TABLA: ReadonlyArray<readonly [string, Precio]> = [
  ['claude-fable-5-2', { entrada: 8, salida: 40, lecturaCache: 0.2 }],
  ['claude-mythos-5-2', { entrada: 8, salida: 40, lecturaCache: 0.2 }],
  ['claude-fable-5', { entrada: 10, salida: 50, lecturaCache: 1 }],
  ['claude-mythos-5', { entrada: 10, salida: 50, lecturaCache: 1 }],
  ['claude-opus-5-5', { entrada: 4, salida: 20, lecturaCache: 0.2 }],
  ['claude-opus-5', { entrada: 5, salida: 25, lecturaCache: 0.5 }],
  ['claude-opus-4-8', { entrada: 5, salida: 25, lecturaCache: 0.5 }],
  ['claude-opus-4-7', { entrada: 5, salida: 25, lecturaCache: 0.5 }],
  ['claude-opus-4-6', { entrada: 5, salida: 25, lecturaCache: 0.5 }],
  ['claude-opus-4-5', { entrada: 5, salida: 25, lecturaCache: 0.5 }],
  ['claude-opus-4', { entrada: 15, salida: 75, lecturaCache: 1.5 }],
  ['claude-sonnet-5-5', { entrada: 2, salida: 10, lecturaCache: 0.1 }],
  ['claude-sonnet-5', { entrada: 2, salida: 10, lecturaCache: 0.2 }],
  ['claude-sonnet-4', { entrada: 3, salida: 15, lecturaCache: 0.3 }],
  ['claude-haiku-5-5', { entrada: 0.1, salida: 0.5, lecturaCache: 0.01 }],
  ['claude-haiku-4-5', { entrada: 1, salida: 5, lecturaCache: 0.1 }],
]

// Si el id no está en la tabla, se usa el modelo actual de su familia.
const POR_FAMILIA: ReadonlyArray<readonly [string, string]> = [
  ['opus', 'claude-opus-5-5'],
  ['sonnet', 'claude-sonnet-5-5'],
  ['haiku', 'claude-haiku-5-5'],
  ['fable', 'claude-fable-5-2'],
  ['mythos', 'claude-mythos-5-2'],
]

/**
 * Busca el precio de un modelo por su id. Admite prefijos de proveedor
 * (`us.anthropic.claude-…`), sufijos de fecha y alias (`sonnet`).
 * `exacto` es false cuando el precio sale de la familia y no del id.
 */
export function precioDe(modelo: string): { precio: Precio; exacto: boolean } | undefined {
  const minusculas = modelo.toLowerCase()
  const desde = minusculas.indexOf('claude-')
  const id = desde >= 0 ? minusculas.slice(desde) : minusculas
  for (const [prefijo, precio] of TABLA) {
    if (id.startsWith(prefijo)) return { precio, exacto: true }
  }
  for (const [familia, referencia] of POR_FAMILIA) {
    if (id.includes(familia)) {
      const fila = TABLA.find(([prefijo]) => prefijo === referencia)
      if (fila) return { precio: fila[1], exacto: false }
    }
  }
  return undefined
}

/** Tokens de una llamada o de un turno, como los da la API. */
export type Consumo = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  ephemeral_5m_input_tokens?: number
  ephemeral_1h_input_tokens?: number
}

/** Coste estimado en dólares de un consumo con un modelo; undefined si no se conoce el precio. */
export function costeEstimado(
  modelo: string,
  uso: Consumo,
): { usd: number; exacto: boolean } | undefined {
  const encontrado = precioDe(modelo)
  if (!encontrado) return undefined
  const { precio, exacto } = encontrado
  const escritura1h = uso.ephemeral_1h_input_tokens ?? 0
  // Lo que no dice su duración se cobra como escritura a 5 minutos, igual que /cost.
  const escritura5m = Math.max(0, uso.cache_creation_input_tokens - escritura1h)
  const usd =
    (uso.input_tokens * precio.entrada +
      uso.output_tokens * precio.salida +
      uso.cache_read_input_tokens * precio.lecturaCache +
      escritura5m * precio.entrada * FACTOR_CACHE_5M +
      escritura1h * precio.entrada * FACTOR_CACHE_1H) /
    1_000_000
  return { usd, exacto }
}

/** Modelo de referencia para el ahorro: el actual de la familia Opus. */
export const MODELO_REFERENCIA: string = POR_FAMILIA.find(([familia]) => familia === 'opus')![1]

export type Ahorro = {
  real: number
  opus: number
  ahorro: number
  pct: number
  aproximado: boolean
  sinPrecio: number
}

type GastoModelo = {
  modelo?: string
  tokens: { entrada: number; salida: number; lecturaCache: number; escrituraCache: number }
  costeUsd: number
  precioAproximado: boolean
}

/** Cuánto se ahorra frente a haber hecho todo con Opus; undefined si no hay base de comparación. */
export function ahorroFrenteAOpus(lista: readonly GastoModelo[]): Ahorro | undefined {
  const referencia = precioDe(MODELO_REFERENCIA)
  let real = 0
  let opus = 0
  let sinPrecio = 0
  let aproximado = false
  for (const una of lista) {
    const t = una.tokens
    if (t.entrada === 0 && t.salida === 0 && t.lecturaCache === 0 && t.escrituraCache === 0) continue
    const suyo = una.modelo ? precioDe(una.modelo) : undefined
    if (!suyo) {
      sinPrecio++
      continue
    }
    real += una.costeUsd
    aproximado ||= una.precioAproximado
    if (referencia && suyo.precio === referencia.precio) {
      opus += una.costeUsd
    } else {
      opus +=
        costeEstimado(MODELO_REFERENCIA, {
          input_tokens: t.entrada,
          output_tokens: t.salida,
          cache_read_input_tokens: t.lecturaCache,
          cache_creation_input_tokens: t.escrituraCache,
        })?.usd ?? 0
    }
  }
  if (sinPrecio > 0) aproximado = true
  if (opus === 0) return undefined
  const ahorro = opus - real
  return { real, opus, ahorro, pct: (ahorro / opus) * 100, aproximado, sinPrecio }
}

/** Texto de una línea para el panel. */
export function textoAhorro(a: Ahorro): string {
  let texto: string
  const aprox = a.aproximado ? '~' : ''
  if (a.ahorro >= 0.005) {
    texto = `Ahorro estimado frente a todo en Opus: ${aprox}${dolares(a.ahorro)} (${Math.round(a.pct)} %)`
  } else if (a.ahorro > -0.005) {
    texto = 'Sin ahorro apreciable frente a Opus'
  } else {
    texto = `Coste extra frente a todo en Opus: ${aprox}${dolares(-a.ahorro)} (${Math.round(-a.pct)} %)`
  }
  if (a.sinPrecio > 0) {
    texto += ` · sin contar ${a.sinPrecio} agente(s) de modelo desconocido`
  }
  return texto
}

/** Tokens en corto: 950 → "950", 12345 → "12,3k", 2500000 → "2,5M". */
export function tokensCorto(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1).replace('.', ',')}k`
  return `${(n / 1_000_000).toFixed(1).replace('.', ',')}M`
}

/** Dólares con la precisión que tiene sentido: 0,004 → "<$0,01", 1,234 → "$1,23". */
export function dolares(usd: number): string {
  if (usd > 0 && usd < 0.01) return '<$0,01'
  return `$${usd.toFixed(2).replace('.', ',')}`
}
