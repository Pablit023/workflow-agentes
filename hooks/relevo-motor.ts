// Relevo de sesión: E/S contra el motor (archivo, store, git). La lógica pura está en relevo.ts.

import type { CoreEngineInterface } from 'claude-code'

import {
  componerRelevo,
  hashCorto,
  normalizarCwd,
  parsearPorcelain,
  recortar,
  rutaRelevo,
} from './relevo'
import type { AgenteActivo, ContenidoRelevo, EstadoRepo, RegistroRelevo } from './relevo'

export type DolarRelevo = Pick<CoreEngineInterface, 'env' | 'process' | 'fs' | 'store' | 'session'>

const MAX_TEXTO_REGISTRO = 8000

function claveRegistro(cwd: string): string {
  return 'relevo:' + hashCorto(normalizarCwd(cwd))
}

/** Clave del store con el instante del último relevo del proyecto (enfriamiento del automático). */
export function claveUltimoRelevo(cwd: string): string {
  return 'relevo-ultimo:' + hashCorto(normalizarCwd(cwd))
}

/** Clave del store con el resultado del último intento de entrega (diagnóstico). */
export function claveDiagnosticoEntrega(cwd: string): string {
  return 'relevo-entrega:' + hashCorto(normalizarCwd(cwd))
}

/** Clave del store con el aviso de entrega en espera y su diagnóstico (session.attach, vía). */
export function claveAvisoRelevo(cwd: string): string {
  return 'relevo-aviso:' + hashCorto(normalizarCwd(cwd))
}

/** Carpeta de datos del plugin: `<CLAUDE_CONFIG_DIR o ~/.claude>/workflow-agentes`. */
export async function carpetaPlugin($: Pick<CoreEngineInterface, 'env'>): Promise<string> {
  const config = await $.env.get('CLAUDE_CONFIG_DIR')
  let raiz = config
  if (!raiz) {
    const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || '.'
    raiz = `${home}/.claude`
  }
  return `${raiz.replace(/\\/g, '/').replace(/\/+$/, '')}/workflow-agentes`
}

export async function baseRelevos($: DolarRelevo): Promise<string> {
  return `${await carpetaPlugin($)}/relevos`
}

export async function estadoRepo($: DolarRelevo): Promise<EstadoRepo> {
  const cwd = await $.session.cwd()
  const repo: EstadoRepo = { cwd, sinCommit: [] }
  try {
    const r = await $.process.run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd })
    const rama = r.stdout.trim()
    if (r.exitCode === 0 && rama !== '') repo.rama = rama
  } catch {
    // sin git: la rama queda desconocida
  }
  try {
    const r = await $.process.run(['git', 'status', '--porcelain'], { cwd })
    if (r.exitCode === 0) repo.sinCommit = parsearPorcelain(r.stdout)
  } catch {
    // sin git: sin lista de cambios
  }
  return repo
}

/**
 * Escribe el relevo. Con `registrar: false` (respaldo sin resumen) solo escribe un .md aparte
 * (`-respaldo`) y no toca el registro pendiente: ni lo pisa ni queda para entregarse.
 */
export async function guardarRelevo(
  $: DolarRelevo,
  contenido: ContenidoRelevo | undefined,
  agentes: AgenteActivo[],
  ahora: number = Date.now(),
  opciones: { registrar?: boolean } = {},
): Promise<RegistroRelevo> {
  const registrar = opciones.registrar !== false
  const repo = await estadoRepo($)
  const texto = componerRelevo(contenido, repo, agentes, ahora)
  const rutaBase = rutaRelevo(await baseRelevos($), repo.cwd)
  const ruta = registrar ? rutaBase : rutaBase.replace(/\.md$/, '-respaldo.md')
  const registro: RegistroRelevo = {
    ruta,
    at: ahora,
    entregado: false,
    completo: contenido !== undefined,
  }
  try {
    await $.fs.write(ruta, texto)
  } catch (error) {
    if (!registrar) throw error // un respaldo que no se escribe no deja nada que entregar
    registro.texto = recortar(texto, MAX_TEXTO_REGISTRO)
  }
  if (registrar) await $.store.set(claveRegistro(repo.cwd), registro)
  return registro
}

function esRegistro(x: unknown): x is RegistroRelevo {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  return typeof o.ruta === 'string' && typeof o.at === 'number' && typeof o.entregado === 'boolean'
}

export async function leerRelevoPendiente(
  $: DolarRelevo,
): Promise<{ registro: RegistroRelevo; texto: string } | undefined> {
  try {
    const cwd = await $.session.cwd()
    const registro = await $.store.get(claveRegistro(cwd))
    if (!esRegistro(registro) || registro.entregado) return undefined
    let texto: string | undefined
    try {
      texto = await $.fs.read(registro.ruta)
    } catch {
      texto = registro.texto
    }
    if (texto === undefined || texto.trim() === '') return undefined
    return { registro, texto }
  } catch {
    return undefined
  }
}

/**
 * Marca el registro como entregado con el versionado del store: solo devuelve true a quien
 * lo consiguió (dos sesiones a la vez no entregan dos veces).
 */
export async function marcarEntregado($: DolarRelevo, registro: RegistroRelevo): Promise<boolean> {
  const clave = claveRegistro(await $.session.cwd())
  const { value, version } = await $.store.get(clave, { isVersioned: true })
  if (!esRegistro(value) || value.entregado || value.at !== registro.at) return false
  const r = await $.store.set(clave, { ...value, entregado: true }, { ifVersion: version })
  return r.isSet
}
