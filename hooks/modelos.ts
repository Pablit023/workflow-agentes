/**
 * Modelo y esfuerzo por rol: lógica pura (sin E/S) del ajuste que el usuario
 * hace desde el panel. Guardarlo y aplicarlo en los hooks es cosa de quien llama.
 */

/** Prefijo con el que el motor nombra los agentes de este plugin. */
export const PREFIJO = 'workflow-agentes:'

/** Clave de la configuración persistida. */
export const CLAVE_MODELOS = 'modelos'

export const ROLES = [
  'director',
  'planificador',
  'programador',
  'tester',
  'revisor',
  'explorador',
  'investigador',
  'documentador',
] as const
export type Rol = (typeof ROLES)[number]

export const MODELOS = ['haiku', 'sonnet', 'opus'] as const
export type Alias = (typeof MODELOS)[number]

export const ESFUERZOS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type Esfuerzo = (typeof ESFUERZOS)[number]

/** Modelo que cada rol trae en el frontmatter de agents/*.md. Si cambias el frontmatter de agents/*.md, cambia esto. */
export const MODELO_FRONTMATTER: Record<Rol, Alias> = {
  director: 'sonnet',
  planificador: 'sonnet',
  revisor: 'opus',
  programador: 'sonnet',
  tester: 'sonnet',
  investigador: 'sonnet',
  explorador: 'haiku',
  documentador: 'haiku',
}

export type AjusteRol = { modelo?: Alias; esfuerzo?: Esfuerzo }
export type ConfigModelos = { v: 1; roles: Partial<Record<Rol, AjusteRol>> }

function esAlias(x: unknown): x is Alias {
  return typeof x === 'string' && (MODELOS as readonly string[]).includes(x)
}
function esEsfuerzo(x: unknown): x is Esfuerzo {
  return typeof x === 'string' && (ESFUERZOS as readonly string[]).includes(x)
}
function esRol(x: string): x is Rol {
  return (ROLES as readonly string[]).includes(x)
}

/** Limpia lo leído del disco: descarta versiones, roles y valores desconocidos. Nunca lanza. */
export function normalizarConfig(v: unknown): ConfigModelos {
  const vacia: ConfigModelos = { v: 1, roles: {} }
  try {
    if (typeof v !== 'object' || v === null) return vacia
    const o = v as { v?: unknown; roles?: unknown }
    if (o.v !== 1 || typeof o.roles !== 'object' || o.roles === null) return vacia
    const roles: Partial<Record<Rol, AjusteRol>> = {}
    for (const [clave, valor] of Object.entries(o.roles as Record<string, unknown>)) {
      if (!esRol(clave) || typeof valor !== 'object' || valor === null) continue
      const a = valor as { modelo?: unknown; esfuerzo?: unknown }
      const ajuste: AjusteRol = {}
      if (esAlias(a.modelo)) ajuste.modelo = a.modelo
      if (esEsfuerzo(a.esfuerzo)) ajuste.esfuerzo = a.esfuerzo
      if (ajuste.modelo || ajuste.esfuerzo) roles[clave] = ajuste
    }
    return { v: 1, roles }
  } catch {
    return vacia
  }
}

/** Rota: sin ajuste → haiku → sonnet → opus → sin ajuste. */
export function siguienteModelo(actual?: Alias): Alias | undefined {
  if (actual === undefined) return MODELOS[0]
  return MODELOS[MODELOS.indexOf(actual) + 1]
}

/** Rota: sin ajuste → low → medium → high → xhigh → max → sin ajuste. */
export function siguienteEsfuerzo(actual?: Esfuerzo): Esfuerzo | undefined {
  if (actual === undefined) return ESFUERZOS[0]
  return ESFUERZOS[ESFUERZOS.indexOf(actual) + 1]
}

/** Copia de la config con el cambio aplicado; un campo `undefined` lo borra y un rol vacío se elimina. */
export function conAjuste(
  config: ConfigModelos,
  rol: Rol,
  cambio: Partial<{ modelo: Alias | undefined; esfuerzo: Esfuerzo | undefined }>,
): ConfigModelos {
  const nuevo: AjusteRol = { ...config.roles[rol], ...cambio }
  if (nuevo.modelo === undefined) delete nuevo.modelo
  if (nuevo.esfuerzo === undefined) delete nuevo.esfuerzo
  const roles = { ...config.roles }
  if (nuevo.modelo === undefined && nuevo.esfuerzo === undefined) delete roles[rol]
  else roles[rol] = nuevo
  return { v: 1, roles }
}

/** Número de roles con algún ajuste. */
export function cambiados(config: ConfigModelos): number {
  return Object.values(config.roles).filter((a) => a && (a.modelo || a.esfuerzo)).length
}

/** "workflow-agentes:revisor" → "revisor"; cualquier otro tipo → undefined. */
export function rolDelPlugin(tipo?: string): Rol | undefined {
  if (!tipo || !tipo.startsWith(PREFIJO)) return undefined
  const corto = tipo.slice(PREFIJO.length)
  return esRol(corto) ? corto : undefined
}

/** Modelo a forzar al lanzar un agente. Lo pedido explícitamente gana; fork y resume no se tocan. */
export function decidirModelo(p: {
  config: ConfigModelos
  tipo?: string
  pedido?: string
  fork?: boolean
  resume?: boolean
}): { model?: Alias } {
  if (p.fork || p.resume || p.pedido !== undefined) return {}
  const rol = rolDelPlugin(p.tipo)
  const modelo = rol ? p.config.roles[rol]?.modelo : undefined
  return modelo ? { model: modelo } : {}
}

/**
 * Esfuerzo a aplicar. Si ya venía pedido no se toca, pero se devuelve el origen
 * 'pedido' (el valor lo pone quien llama); si hay ajuste del panel, se devuelve con origen 'panel'.
 */
export function decidirEsfuerzo(p: {
  config: ConfigModelos
  tipo?: string
  pedido?: string
  fork?: boolean
}): { effort?: Esfuerzo; origen?: 'panel' | 'pedido' } {
  if (p.pedido !== undefined) return { origen: 'pedido' }
  if (p.fork) return {}
  const rol = rolDelPlugin(p.tipo)
  const effort = rol ? p.config.roles[rol]?.esfuerzo : undefined
  return effort ? { effort, origen: 'panel' } : {}
}

/** Alias corto del modelo: "claude-sonnet-5-5" → "sonnet". */
export function modeloCorto(modelo: string): string {
  const m = modelo.toLowerCase()
  for (const familia of ['opus', 'sonnet', 'haiku', 'fable', 'mythos']) {
    if (m.includes(familia)) return familia
  }
  return modelo
}

/** "sonnet", "sonnet (panel)", "opus (pedido) · high". Sin modelo, cadena vacía. */
export function etiquetaModelo(una: {
  modelo?: string
  origenModelo?: 'panel' | 'pedido'
  esfuerzo?: string
}): string {
  if (!una.modelo) return ''
  let t = modeloCorto(una.modelo)
  if (una.origenModelo) t += ` (${una.origenModelo})`
  if (una.esfuerzo) t += ` · ${una.esfuerzo}`
  return t
}

/** Texto de los botones del panel: "modelo: haiku", "modelo: por defecto (opus)", "esfuerzo: high"... */
export function etiquetaBoton(tipo: 'modelo' | 'esfuerzo', rol: Rol, ajuste?: AjusteRol): string {
  if (tipo === 'modelo') {
    return ajuste?.modelo
      ? `modelo: ${ajuste.modelo}`
      : `modelo: por defecto (${MODELO_FRONTMATTER[rol]})`
  }
  return ajuste?.esfuerzo ? `esfuerzo: ${ajuste.esfuerzo}` : 'esfuerzo: por defecto'
}
