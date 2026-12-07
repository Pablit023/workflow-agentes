// Tablero compartido: E/S contra el motor (store y herramienta). La lógica pura está en tablero.ts.

import type { CoreEngineInterface } from 'claude-code'

import { hashCorto, normalizarCwd } from './relevo'
import {
  AUTOR_PRINCIPAL,
  purgarAntiguas,
  ESQUEMA_TABLERO,
  NOMBRE_TABLERO,
  ajustarTamaño,
  añadirNota,
  textoLectura,
  validarNota,
} from './tablero'
import type { Nota } from './tablero'

export type DolarTablero = Pick<CoreEngineInterface, 'store' | 'session' | 'tool' | 'clock'>

let nombreHerramienta: string | undefined
/** Cola de escrituras: dos subagentes anotando a la vez no se pisan. */
let cola: Promise<unknown> = Promise.resolve()
let contador = 0

/** Reinicia las variables del módulo (tests). */
export function reiniciarTablero(): void {
  nombreHerramienta = undefined
  cola = Promise.resolve()
  contador = 0
}

/** Clave del store: una por proyecto (las notas sobreviven a un relevo; cada nota lleva su sesión). */
export function claveTablero(cwd: string): string {
  return `tablero:${hashCorto(normalizarCwd(cwd))}`
}

async function clave($: DolarTablero): Promise<string> {
  return claveTablero(await $.session.cwd())
}

/** Id de la sesión actual, si el motor lo da. */
export async function sesionActual($: DolarTablero): Promise<string | undefined> {
  try {
    const id = await $.session.id()
    return typeof id === 'string' && id !== '' ? id : undefined
  } catch {
    return undefined
  }
}

/** Borra las claves antiguas `tablero:<hash>:<sesión>` de este proyecto; nunca lanza. */
async function borrarClavesAntiguas($: DolarTablero, base: string): Promise<void> {
  try {
    for (const k of await $.store.keys()) {
      if (k.startsWith(`${base}:`)) await $.store.delete(k)
    }
  } catch {
    // quedan sin usar
  }
}

function esNota(x: unknown): x is Nota {
  if (typeof x !== 'object' || x === null) return false
  const n = x as Record<string, unknown>
  if (
    !(typeof n.id === 'string' && typeof n.texto === 'string' && typeof n.autor === 'string' && typeof n.ts === 'number')
  ) {
    return false
  }
  if (n.archivos === undefined) return true
  if (!Array.isArray(n.archivos)) return false
  if (!n.archivos.every(a => typeof a === 'string')) n.archivos = n.archivos.filter(a => typeof a === 'string')
  return true
}

/** Notas guardadas del proyecto, sin las de más de 7 días; nunca lanza. */
export async function leerNotas($: DolarTablero): Promise<Nota[]> {
  try {
    const v = await $.store.get(await clave($))
    return Array.isArray(v) ? purgarAntiguas(v.filter(esNota), await $.clock.now()) : []
  } catch {
    return []
  }
}

/** Purga las notas viejas guardadas y las claves por sesión de versiones anteriores; nunca lanza. */
export function limpiarTablero($: DolarTablero): Promise<void> {
  const hecho = cola.then(async () => {
    try {
      const k = await clave($)
      await borrarClavesAntiguas($, k)
      const v = await $.store.get(k)
      if (!Array.isArray(v)) return
      const buenas = v.filter(esNota)
      const vigentes = purgarAntiguas(buenas, await $.clock.now())
      if (vigentes.length !== v.length) await $.store.set(k, vigentes)
    } catch {
      // el tablero sigue con lo que haya
    }
  })
  cola = hecho
  return hecho
}

/** Guarda una nota (purga de 7 días, FIFO de 50 y ~30 KB) y devuelve la lista resultante. */
export function anotar($: DolarTablero, nota: Omit<Nota, 'id' | 'ts'>): Promise<Nota[]> {
  const hecho = cola.then(async () => {
    const ts = await $.clock.now()
    contador += 1
    const sesion = await sesionActual($)
    const completa: Nota = { ...nota, ...(sesion ? { sesion } : {}), id: `${ts.toString(36)}-${contador}`, ts }
    const lista = ajustarTamaño(añadirNota(await leerNotas($), completa))
    await $.store.set(await clave($), lista)
    return lista
  })
  cola = hecho.catch(() => {})
  return hecho
}

/** Declara la herramienta (idempotente) y devuelve su nombre completo, si el motor lo respeta. */
export async function asegurarTablero($: DolarTablero): Promise<string | undefined> {
  if (nombreHerramienta) return nombreHerramienta
  try {
    const r = await $.tool.register({
      name: 'tablero',
      description:
        'Tablero compartido del equipo (workflow-agentes): deja o lee notas cortas sobre decisiones, archivos y avisos',
      inputSchema: ESQUEMA_TABLERO,
    })
    if (r.tool === NOMBRE_TABLERO) {
      nombreHerramienta = r.tool
    } else {
      try {
        await r.dispose?.()
      } catch {
        // ya estaba suelta
      }
    }
  } catch {
    // aún no hay sesión enlazada: se reintenta en el siguiente evento
  }
  return nombreHerramienta
}

export type RespuestaTablero = { deny: string } | { result: string }

/**
 * Atiende tool.call de `tablero`; `undefined` si la llamada no es suya. `notas` va si cambió el tablero.
 * `rolDe(agentId)` da el rol del subagente.
 */
export async function atenderTablero(
  $: DolarTablero,
  e: { tool: string; agentId?: string; [k: string]: unknown },
  rolDe: (agentId: string) => Promise<string>,
): Promise<{ respuesta: RespuestaTablero; notas?: Nota[] } | undefined> {
  if (e.tool !== NOMBRE_TABLERO) return undefined
  if (e.accion === 'leer') {
    const pedido = typeof e.n === 'number' && Number.isFinite(e.n) ? Math.floor(e.n) : 10
    const n = Math.min(50, Math.max(1, pedido))
    return { respuesta: { result: textoLectura((await leerNotas($)).slice(-n)) } }
  }
  if (e.accion !== 'escribir') return { respuesta: { deny: "`accion` debe ser 'escribir' o 'leer'." } }
  const valida = validarNota(e)
  if (!valida) return { respuesta: { deny: 'Nota inválida: `texto` debe ser un texto no vacío.' } }
  let autor = AUTOR_PRINCIPAL
  if (e.agentId) {
    try {
      autor = (await rolDe(e.agentId)) || 'subagente'
    } catch {
      autor = 'subagente'
    }
  }
  try {
    const notas = await anotar($, { ...valida, autor, ...(e.agentId ? { agentId: e.agentId } : {}) })
    return { respuesta: { result: `Nota guardada en el tablero (${notas.length} en total).` }, notas }
  } catch {
    return { respuesta: { deny: 'No se pudo guardar la nota; inténtalo de nuevo.' } }
  }
}
