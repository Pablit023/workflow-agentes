// Ajustes del usuario (userConfig de plugin.json): lectura validada y valores por defecto (puro).

export type Ajustes = {
  /** Coste (USD) de un agente a partir del cual se avisa. */
  costeAvisoUsd: number
  /** Coste (USD) a partir del cual la alerta es grave. */
  costeAlertaUsd: number
  /** Límite de contexto (tokens) sobre el que se calcula el porcentaje. */
  limiteContexto: number
  /** Minutos sin señales tras los que un agente 'trabajando' se da por fantasma. */
  inactividadFantasmasMin: number
  /** Si false, nunca se lanza el relevo automático (el manual sigue funcionando). */
  relevoAutomatico: boolean
  /** Porcentaje de contexto que muestra el aviso. */
  umbralAvisoPct: number
  /** Porcentaje de contexto que dispara el relevo. */
  umbralRelevoPct: number
  /** Si true, el panel del equipo se abre solo al empezar cada sesión. */
  abrirPanelAlEmpezar: boolean
}

export const AJUSTES_POR_DEFECTO: Readonly<Ajustes> = {
  costeAvisoUsd: 1,
  costeAlertaUsd: 3,
  limiteContexto: 400_000,
  inactividadFantasmasMin: 30,
  relevoAutomatico: true,
  umbralAvisoPct: 80,
  umbralRelevoPct: 95,
  abrirPanelAlEmpezar: true,
}

const RANGOS = {
  costeAvisoUsd: [0.01, 1000],
  costeAlertaUsd: [0.01, 1000],
  limiteContexto: [10_000, 10_000_000],
  inactividadFantasmasMin: [1, 1440],
  umbralAvisoPct: [1, 100],
  umbralRelevoPct: [1, 100],
} as const

function booleano(v: unknown, porDefecto: boolean): boolean {
  if (typeof v === 'boolean') return v
  if (v === 'true' || v === 'false') return v === 'true'
  return porDefecto
}

function numero(v: unknown, clave: keyof typeof RANGOS): number {
  const [min, max] = RANGOS[clave]
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? n : AJUSTES_POR_DEFECTO[clave]
}

/**
 * Valida las opciones del plugin: un valor de tipo o rango no válido vuelve a su valor por
 * defecto, y una pareja incoherente (alerta <= aviso de coste, relevo <= aviso de contexto)
 * vuelve a los valores por defecto de la pareja.
 */
export function leerAjustes(options?: Readonly<Record<string, unknown>>): Ajustes {
  const o = options ?? {}
  const a: Ajustes = {
    costeAvisoUsd: numero(o.costeAvisoUsd, 'costeAvisoUsd'),
    costeAlertaUsd: numero(o.costeAlertaUsd, 'costeAlertaUsd'),
    limiteContexto: numero(o.limiteContexto, 'limiteContexto'),
    inactividadFantasmasMin: numero(o.inactividadFantasmasMin, 'inactividadFantasmasMin'),
    relevoAutomatico: booleano(o.relevoAutomatico, AJUSTES_POR_DEFECTO.relevoAutomatico),
    umbralAvisoPct: numero(o.umbralAvisoPct, 'umbralAvisoPct'),
    umbralRelevoPct: numero(o.umbralRelevoPct, 'umbralRelevoPct'),
    abrirPanelAlEmpezar: booleano(o.abrirPanelAlEmpezar, AJUSTES_POR_DEFECTO.abrirPanelAlEmpezar),
  }
  if (!(a.costeAlertaUsd > a.costeAvisoUsd)) {
    a.costeAvisoUsd = AJUSTES_POR_DEFECTO.costeAvisoUsd
    a.costeAlertaUsd = AJUSTES_POR_DEFECTO.costeAlertaUsd
  }
  if (!(a.umbralRelevoPct > a.umbralAvisoPct)) {
    a.umbralAvisoPct = AJUSTES_POR_DEFECTO.umbralAvisoPct
    a.umbralRelevoPct = AJUSTES_POR_DEFECTO.umbralRelevoPct
  }
  return a
}

let actuales: Ajustes = { ...AJUSTES_POR_DEFECTO }

/** Ajustes de esta activación del plugin (los fija register al arrancar). */
export function ajustesActuales(): Ajustes {
  return actuales
}

export function fijarAjustes(a: Ajustes): void {
  actuales = a
}
