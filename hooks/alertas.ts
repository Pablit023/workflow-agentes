/**
 * Alertas de coste y de "Opus para poco": lógica pura que decide cuándo avisar
 * y con qué texto. Los umbrales están aquí arriba para cambiarlos fácilmente.
 */
import { dolares, tokensCorto } from './precios'
import { MODELO_FRONTMATTER, modeloCorto, rolDelPlugin } from './modelos'

/** Coste (USD) de un agente a partir del cual se avisa. */
export const UMBRAL_COSTE_AVISO = 1
/** Coste (USD) a partir del cual la alerta es de las graves. */
export const UMBRAL_COSTE_ALERTA = 3
/** Salida (tokens) por debajo de la cual Opus es casi seguro un exceso. */
export const OPUS_SALIDA_PEQUENA = 2000
/** Salida (tokens) por debajo de la cual Opus sobra si además el encargo era corto. */
export const OPUS_SALIDA_MEDIA = 5000
/** Largo (caracteres) del encargo por debajo del cual se considera corto. */
export const OPUS_BRIEF_CORTO = 300
/** Salida (tokens) por debajo de la cual un rol con Opus de serie sobra, si además el encargo era corto. */
export const OPUS_SALIDA_MINIMA = 800

export type NivelAlerta = 'aviso' | 'alerta'

/** Nivel que corresponde a un coste: <1 nada, [1,3) aviso, >=3 alerta. */
export function nivelCoste(
  usd?: number,
  umbralAviso = UMBRAL_COSTE_AVISO,
  umbralAlerta = UMBRAL_COSTE_ALERTA,
): NivelAlerta | undefined {
  if (usd === undefined || !(usd >= umbralAviso)) return undefined
  return usd >= umbralAlerta ? 'alerta' : 'aviso'
}

const ORDEN: Record<NivelAlerta, number> = { aviso: 1, alerta: 2 }

/** Nivel nuevo solo si es mayor que el ya avisado; si no, undefined (no repetir avisos). */
export function subeAlerta(
  previa: NivelAlerta | undefined,
  usd: number,
  umbralAviso = UMBRAL_COSTE_AVISO,
  umbralAlerta = UMBRAL_COSTE_ALERTA,
): NivelAlerta | undefined {
  const nivel = nivelCoste(usd, umbralAviso, umbralAlerta)
  if (!nivel) return undefined
  if (previa && ORDEN[nivel] <= ORDEN[previa]) return undefined
  return nivel
}

/**
 * Heurística de "Opus para poco": agente del plugin que no sea el director,
 * en Opus y sin que el usuario lo eligiera en el panel.
 * - Si Opus viene del frontmatter del rol (hoy solo el revisor) y nadie lo pidió,
 *   es lo esperado: solo se avisa con salida < OPUS_SALIDA_MINIMA y encargo < OPUS_BRIEF_CORTO.
 * - En el resto (Opus pedido explícitamente, o roles sin Opus de serie) se avisa con salida
 *   < OPUS_SALIDA_PEQUENA, o < OPUS_SALIDA_MEDIA con un encargo < OPUS_BRIEF_CORTO.
 */
export function esOpusParaPoco(p: {
  modelo?: string
  tipo?: string
  salida: number
  largoEncargo?: number
  origenModelo?: 'panel' | 'pedido'
}): boolean {
  if (!p.modelo || modeloCorto(p.modelo) !== 'opus') return false
  const rol = rolDelPlugin(p.tipo)
  if (!rol || rol === 'director') return false
  if (p.origenModelo === 'panel') return false
  if (p.origenModelo === undefined && MODELO_FRONTMATTER[rol] === 'opus') {
    return p.salida < OPUS_SALIDA_MINIMA && p.largoEncargo !== undefined && p.largoEncargo < OPUS_BRIEF_CORTO
  }
  if (p.salida < OPUS_SALIDA_PEQUENA) return true
  return p.largoEncargo !== undefined && p.largoEncargo < OPUS_BRIEF_CORTO && p.salida < OPUS_SALIDA_MEDIA
}

/** "Revisor ha gastado ~$1,20 (coste alto)" / "(coste muy alto)". */
export function textoAlertaCoste(nombre: string, usd: number, nivel: NivelAlerta): string {
  return `${nombre} ha gastado ~${dolares(usd)} (${nivel === 'alerta' ? 'coste muy alto' : 'coste alto'})`
}

/** "Revisor usa Opus para una tarea pequeña (850 tokens de salida): ¿basta Sonnet?". */
export function textoOpusParaPoco(nombre: string, salida: number): string {
  return `${nombre} usa Opus para una tarea pequeña (${tokensCorto(salida)} tokens de salida): ¿basta Sonnet?`
}

/** Color del panel para cada nivel. */
export const COLOR_ALERTA = { aviso: 'warning', alerta: 'error' } as const

/** Marcas para la línea del agente en el panel: cada una con su texto y color. */
export function marcaAlerta(una: {
  alertaCoste?: NivelAlerta
  opusDeMas?: true
}): Array<{ texto: string; color: 'warning' | 'error' }> {
  const marcas: Array<{ texto: string; color: 'warning' | 'error' }> = []
  if (una.alertaCoste) {
    marcas.push({
      texto: una.alertaCoste === 'alerta' ? ' · coste muy alto' : ' · coste alto',
      color: COLOR_ALERTA[una.alertaCoste],
    })
  }
  if (una.opusDeMas) marcas.push({ texto: ' · opus para poco', color: 'warning' })
  return marcas
}
