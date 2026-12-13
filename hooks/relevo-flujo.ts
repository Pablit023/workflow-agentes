// Relevo de sesión: orquestación (herramienta, comando, limpieza, aviso automático y entrega).
// Toda escritura de estado ocurre en handlers o en onPress, nunca en ui.render.

import { atom, read, update } from 'claude-code'
import type { CoreEngineInterface } from 'claude-code'

import type { FaseRelevo } from '../types'
import {
  ESQUEMA_HERRAMIENTA,
  NOMBRE_HERRAMIENTA,
  agentesActivos,
  debeEntregar,
  debeRelevarAuto,
  hayPersona,
  marcoEntrega,
  textoPeticion,
  validarContenido,
} from './relevo'
import {
  claveAvisoRelevo,
  claveDiagnosticoEntrega,
  claveUltimoRelevo,
  guardarRelevo,
  leerRelevoPendiente,
  marcarEntregado,
} from './relevo-motor'
import { ajustesActuales } from './ajustes'
import { pctContexto } from './uso'

// El motor exige que los átomos se declaren con literales en el mismo archivo que los lee o escribe:
// `ejecuciones` repite aquí la declaración de register.tsx (misma clave y misma etiqueta de forma).
const ejecuciones = atom(
  { plugin: 'workflow-agentes', key: 'ejecuciones' } as const,
  [],
  { shape: 'ejecuciones-3' },
)

/** Fase del relevo de sesión; la leen el panel y este módulo. */
export const relevo = atom(
  { plugin: 'workflow-agentes', key: 'relevo' } as const,
  { fase: 'inactivo' },
)

export type DolarFlujo = Pick<
  CoreEngineInterface,
  'state' | 'env' | 'process' | 'fs' | 'store' | 'session' | 'prompt' | 'command' | 'ui' | 'tool' | 'clock'
>

export type OrigenRelevo = 'boton' | 'comando' | 'auto'

export type EstadoSesion = 'busy' | 'waiting' | 'idle'

/** Pasado este tiempo una fase distinta de 'inactivo' se considera atascada y se puede reiniciar. */
const CADUCIDAD_FASE_MS = 5 * 60 * 1000

// Variables del módulo (no sobreviven a una recarga; el atom sí).
let nombreHerramienta: string | undefined
// Una sesión (y cada carga del plugin) arranca en idle y no emite session.state por ello.
let ultimoEstado: EstadoSesion = 'idle'
let ultimoRelevoAt: number | undefined
/** Token de la petición viva en este proceso; tras una recarga queda sin definir. */
let peticionViva: number | undefined
let ultimoToken = 0
let ocupadoTrasPeticion = false
let enIdle = false
/** True mientras un tool.call propio está guardando: el respaldo no corre entonces. */
let guardando = false
const yaAuto = new Set<string>()
const avisados = new Set<string>()
/** Aviso de entrega que no se pudo mostrar porque aún no había superficie (escritorio, VS Code); copia en el store. */
let avisoPendiente: string | undefined
/** True cuando un mensaje del usuario ya miró si había aviso en espera (evita leer el store en cada uno). */
let avisoRevisado = false

/** Último estado de la sesión principal visto en `session.state` (para la tarjeta de Claude). */
export function estadoSesion(): EstadoSesion {
  return ultimoEstado
}

/** Reinicia todas las variables del módulo (tests). */
export function reiniciarFlujo(): void {
  nombreHerramienta = undefined
  avisoPendiente = undefined
  avisoRevisado = false
  ultimoEstado = 'idle'
  ultimoRelevoAt = undefined
  peticionViva = undefined
  ultimoToken = 0
  ocupadoTrasPeticion = false
  enIdle = false
  guardando = false
  yaAuto.clear()
  avisados.clear()
}

/**
 * Reinicio parcial de session.end: conserva el enfriamiento, la herramienta y cualquier
 * limpieza en curso (un /clear provoca session.end y session.start dentro de la propia limpieza).
 */
export function reiniciarAlFinalizarSesion(): void {
  ultimoEstado = 'idle' // la sesión siguiente arranca parada y no emite session.state por ello
  ocupadoTrasPeticion = false
  yaAuto.clear()
  avisados.clear()
}

function aviso($: DolarFlujo, texto: string): void {
  try {
    $.ui.toast(texto)
  } catch {
    // sin toast el relevo sigue igual
  }
}

type Registro = { fase: FaseRelevo; at?: number; ruta?: string; completo?: boolean; peticionAt?: number }

/** Cambia de fase y anota cuándo (`at`), que es lo que mide la caducidad. */
async function ponerFase(
  $: DolarFlujo,
  fase: FaseRelevo,
  extra: { at?: number; ruta?: string; completo?: boolean } = {},
): Promise<void> {
  const at = extra.at ?? (await $.clock.now())
  await update($, relevo, r => ({ ...r, ...extra, at, fase }))
}

/** Fase atascada: sin petición viva en este proceso (recarga) o pasados 5 min desde su último cambio. */
function atascada(r: Registro, ahora: number): boolean {
  if (r.fase === 'inactivo') return false
  if (peticionViva === undefined || r.peticionAt !== peticionViva) return true
  return r.at === undefined || ahora - r.at > CADUCIDAD_FASE_MS
}

/** Devuelve a 'inactivo' una fase atascada, sin limpiar ni guardar nada. True si la reinició. */
export async function reiniciarSiAtascada($: DolarFlujo): Promise<boolean> {
  try {
    const ahora = await $.clock.now()
    let reiniciada = false
    await update($, relevo, r => {
      reiniciada = atascada(r, ahora)
      return reiniciada ? { ...r, fase: 'inactivo' as const, at: ahora } : r
    })
    return reiniciada
  } catch {
    return false
  }
}

/** Apunta el instante del último relevo, también en el store por proyecto (enfriamiento entre sesiones). */
async function anotarUltimo($: DolarFlujo, at: number): Promise<void> {
  ultimoRelevoAt = at
  try {
    await $.store.set(claveUltimoRelevo(await $.session.cwd()), at)
  } catch {
    // el enfriamiento en memoria sigue valiendo
  }
}

async function leerUltimo($: DolarFlujo): Promise<number | undefined> {
  let guardado: number | undefined
  try {
    const v = await $.store.get(claveUltimoRelevo(await $.session.cwd()))
    if (typeof v === 'number') guardado = v
  } catch {
    // solo memoria
  }
  if (guardado === undefined) return ultimoRelevoAt
  return ultimoRelevoAt === undefined ? guardado : Math.max(guardado, ultimoRelevoAt)
}

/** Declara la herramienta (idempotente) y devuelve el nombre completo que ve el modelo. */
export async function asegurarHerramienta($: DolarFlujo): Promise<string | undefined> {
  if (nombreHerramienta) return nombreHerramienta
  try {
    const r = await $.tool.register({
      name: 'guardar_relevo',
      description: 'Guarda el resumen de relevo de la sesión (workflow-agentes)',
      inputSchema: ESQUEMA_HERRAMIENTA,
    })
    if (r.tool === NOMBRE_HERRAMIENTA) {
      nombreHerramienta = r.tool
    } else {
      // El hook de tool.call filtra por el nombre literal: con otro nombre nunca se enteraría.
      try {
        await r.dispose?.()
      } catch {
        // ya estaba suelta
      }
    }
  } catch {
    // el motor la rechazó o aún no hay sesión enlazada: se reintenta en el siguiente relevo
  }
  return nombreHerramienta
}

/** Nombre de la herramienta propia, si ya se registró. */
export function herramientaRelevo(): string | undefined {
  return nombreHerramienta
}

/** Resultado de tool.call para guardar_relevo; `undefined` si la llamada no es suya. */
export async function atenderHerramienta(
  $: DolarFlujo,
  e: { tool: string; agentId?: string; [k: string]: unknown },
): Promise<{ deny: string } | { result: string } | undefined> {
  if (e.tool !== NOMBRE_HERRAMIENTA) return undefined
  if (e.agentId) return { deny: 'Solo la conversación principal puede guardar el relevo.' }
  const { fase, peticionAt: token } = await read($, relevo)
  if (fase !== 'pidiendo') {
    return { deny: 'No hay un relevo en marcha: lo inicia la persona con /relevo o desde el panel.' }
  }
  const contenido = validarContenido(e)
  if (!contenido) {
    return { deny: 'Resumen inválido: `tarea` debe ser un texto no vacío; el resto, listas de textos.' }
  }
  let registro
  guardando = true
  try {
    const lista = await read($, ejecuciones)
    registro = await guardarRelevo($, contenido, agentesActivos(lista), await $.clock.now())
  } catch {
    return { deny: 'No se pudo guardar el relevo; inténtalo de nuevo.' }
  } finally {
    guardando = false
  }
  await anotarUltimo($, registro.at)
  // Compare-and-set: solo pasa a 'guardado' la misma petición que sigue en 'pidiendo'. Si mientras
  // guardaba se reinició (caducidad, recarga, otra petición), no se limpia la sesión.
  const guardado = registro
  await update($, relevo, r =>
    r.fase === 'pidiendo' && r.peticionAt === token
      ? { ...r, fase: 'guardado' as const, at: guardado.at, ruta: guardado.ruta, completo: true }
      : r,
  )
  return { result: `Relevo guardado en ${registro.ruta}. No hagas nada más.` }
}

/** Inicia un relevo: pide el resumen a Claude; el guardado y la limpieza siguen en session.state. */
export async function iniciarRelevo($: DolarFlujo, origen: OrigenRelevo): Promise<void> {
  try {
    // Manual a mitad de un turno: un busy de ese mismo turno daría un respaldo erróneo al quedar idle.
    if (origen !== 'auto' && ultimoEstado !== 'idle') {
      aviso($, 'Espera a que termine el turno actual y vuelve a pulsar Relevo (o /relevo)')
      return
    }
    const ahora = await $.clock.now()
    // Token único de esta petición (nunca repite aunque el reloj no avance).
    const token = Math.max(ahora, ultimoToken + 1)
    let tomado = false
    await update($, relevo, r => {
      tomado = r.fase === 'inactivo' || atascada(r, ahora)
      return tomado ? { ...r, fase: 'pidiendo' as const, at: ahora, peticionAt: token } : r
    })
    if (!tomado) {
      aviso($, 'Relevo ya en marcha')
      return
    }
    ultimoToken = token
    peticionViva = token
    ocupadoTrasPeticion = false
    await anotarUltimo($, ahora)

    const nombre = await asegurarHerramienta($)
    if (!nombre) {
      await ponerFase($, 'inactivo')
      aviso($, 'No se pudo preparar el relevo (herramienta no disponible).')
      return
    }
    const r = await $.prompt.submit({ text: textoPeticion(nombre) })
    if (r.drop !== undefined) {
      await ponerFase($, 'inactivo')
      aviso($, `El relevo no se pudo iniciar: ${r.drop}`)
    }
    // Si no hay drop, el turno ya empezó: el resto ocurre en session.state (alIdle).
  } catch {
    try {
      await ponerFase($, 'inactivo')
    } catch {
      // nada más que hacer
    }
    aviso($, `No se pudo iniciar el relevo (${origen}).`)
  }
}

/**
 * Claude no llamó a la herramienta: se escribe un .md aparte con los datos del panel y se avisa
 * con su ruta. No se registra para entrega ni se limpia la sesión.
 */
async function respaldo($: DolarFlujo): Promise<void> {
  if (guardando) return // hay un guardado propio en curso: ese terminará la petición
  const desde = await $.clock.now()
  let sigue = false
  await update($, relevo, r => {
    sigue = r.fase === 'pidiendo'
    return sigue ? { ...r, fase: 'inactivo' as const, at: desde } : r
  })
  if (!sigue) return
  try {
    const lista = await read($, ejecuciones)
    const ahora = await $.clock.now()
    const registro = await guardarRelevo($, undefined, agentesActivos(lista), ahora, {
      registrar: false,
    })
    await anotarUltimo($, registro.at)
    // Solo anota el resultado si nadie ha empezado otra petición mientras tanto.
    await update($, relevo, r =>
      r.fase === 'inactivo'
        ? { ...r, at: registro.at, ruta: registro.ruta, completo: false }
        : r,
    )
    aviso(
      $,
      `Claude no guardó el resumen; guardé solo los datos del panel en ${registro.ruta}. No se limpia la sesión ni se entregará a la siguiente.`,
    )
  } catch {
    aviso($, 'Claude no guardó el resumen y tampoco se pudo guardar el respaldo.')
  }
}

async function limpiar($: DolarFlujo): Promise<void> {
  const { ruta } = await read($, relevo)
  try {
    const superficies = await $.session.surfaces()
    const comandos = await $.command.list()
    if (superficies.includes('terminal') && comandos.some(c => c.name === 'clear')) {
      await ponerFase($, 'limpiando')
      const id = await $.session.id()
      await $.command.run({ command: 'clear' })
      yaAuto.delete(id) // tras limpiar es una conversación nueva
      avisados.delete(id)
    } else {
      aviso(
        $,
        `Relevo guardado en ${ruta ?? '(sin ruta)'}. Abre una sesión nueva o escribe /clear: se entregará al empezar.`,
      )
    }
  } catch {
    aviso($, `Relevo guardado en ${ruta ?? '(sin ruta)'}. Escribe /clear para empezar limpio.`)
  } finally {
    try {
      await ponerFase($, 'inactivo')
    } catch {
      // nada más que hacer
    }
  }
}

/** Cada cambio de estado de la sesión: sigue el último estado y, en idle, avanza el relevo. */
export function alCambiarEstado($: DolarFlujo, status: EstadoSesion): void {
  ultimoEstado = status
  if (status === 'busy') {
    ocupadoTrasPeticion = true
    return
  }
  if (status !== 'idle' || enIdle) return
  enIdle = true
  void (async () => {
    try {
      const actual = await read($, relevo)
      if (atascada(actual, await $.clock.now())) {
        await reiniciarSiAtascada($) // nunca limpia: una 'guardado' caducada se descarta
      } else if (actual.fase === 'pidiendo' && ocupadoTrasPeticion) await respaldo($)
      else if (actual.fase === 'guardado') await limpiar($)
      await evaluarRelevo($)
    } catch {
      // un fallo del relevo no debe afectar a la sesión
    } finally {
      enIdle = false
    }
  })()
}

/** Avisa al 80 % y lanza el relevo automático al 95 % si se dan todas las condiciones. */
export async function evaluarRelevo($: DolarFlujo): Promise<void> {
  try {
    const uso = await $.session.usage()
    const aj = ajustesActuales()
    const pct = pctContexto(uso.context, aj.limiteContexto)
    if (pct === undefined) return
    const superficies = await $.session.surfaces()
    const id = await $.session.id()
    const { fase } = await read($, relevo)
    const redondeado = Math.round(pct)

    if (pct >= aj.umbralAvisoPct && superficies.length > 0 && fase === 'inactivo' && !avisados.has(id)) {
      avisados.add(id)
      aviso($, `Contexto al ${redondeado} %: pronto conviene un relevo (/relevo o botón del panel)`)
    }

    const lista = await read($, ejecuciones)
    const ahora = await $.clock.now()
    const auto = debeRelevarAuto({
      pct,
      terminal: superficies.includes('terminal'),
      interactivo: superficies.length > 0,
      estado: ultimoEstado,
      agentesTrabajando: lista.filter(una => una.estado === 'trabajando').length,
      fase,
      yaAutoEnSesion: yaAuto.has(id),
      ultimoRelevoAt: await leerUltimo($),
      ahora,
      umbralRelevo: aj.umbralRelevoPct,
      activo: aj.relevoAutomatico,
    })
    if (auto) {
      yaAuto.add(id)
      aviso($, `Contexto al ${redondeado} %: guardando relevo y empezando sesión limpia`)
      void iniciarRelevo($, 'auto')
    }
  } catch {
    // medir es secundario: nunca rompe el hook
  }
}

const AVISO_CARGADO = 'Relevo de la sesión anterior cargado'
/** Conexiones de superficie que se guardan como diagnóstico. */
const MAX_CONEXIONES = 5

/** Por dónde salió el aviso de entrega. */
export type ViaAviso = 'inmediato' | 'attach' | 'prompt'

/**
 * Aviso de entrega en el store, por proyecto: sobrevive a una recarga del plugin. `sesion` impide
 * mostrar en otra sesión un aviso que se quedó sin salir; `conexiones` y `mostrado` son diagnóstico.
 */
export type RegistroAviso = {
  sesion?: string
  texto?: string
  at: number
  conexiones: { surface: string; at: number }[]
  mostrado?: { via: ViaAviso; at: number; superficies: readonly string[] }
}

/** Aviso de entrega en espera en este proceso; el store guarda una copia por si hay recarga. */
export function avisoEnEspera(): string | undefined {
  return avisoPendiente
}

async function idSesion($: DolarFlujo): Promise<string | undefined> {
  try {
    return (await $.session.id()) || undefined
  } catch {
    return undefined
  }
}

async function leerAviso($: DolarFlujo): Promise<{ clave: string; registro?: RegistroAviso }> {
  const clave = claveAvisoRelevo(await $.session.cwd())
  const v = (await $.store.get(clave)) as RegistroAviso | undefined
  const registro = v && typeof v === 'object' && Array.isArray(v.conexiones) ? v : undefined
  return { clave, registro }
}

/** Anota el aviso de entrega: sale ya si hay superficie, o queda en espera (también en el store). */
async function prepararAviso($: DolarFlujo, superficies: readonly string[]): Promise<void> {
  const at = await $.clock.now()
  const registro: RegistroAviso = { sesion: await idSesion($), at, conexiones: [] }
  if (superficies.length > 0) {
    aviso($, AVISO_CARGADO)
    registro.mostrado = { via: 'inmediato', at, superficies }
  } else {
    avisoPendiente = AVISO_CARGADO
    registro.texto = AVISO_CARGADO
  }
  try {
    await $.store.set(claveAvisoRelevo(await $.session.cwd()), registro)
  } catch {
    // sin store el aviso sigue en la variable del módulo
  }
}

/**
 * Muestra el aviso en espera una sola vez: el de este proceso o, tras una recarga, el del store
 * si es de esta sesión. `conexion` anota además la superficie que se acaba de conectar.
 */
async function mostrarEnEspera(
  $: DolarFlujo,
  via: Exclude<ViaAviso, 'inmediato'>,
  conexion?: string,
): Promise<void> {
  let enMemoria = avisoPendiente
  avisoPendiente = undefined
  try {
    const { clave, registro } = await leerAviso($)
    const at = await $.clock.now()
    let texto = enMemoria
    if (registro && texto === undefined && registro.texto && !registro.mostrado) {
      if (registro.sesion === (await idSesion($))) texto = registro.texto
    }
    if (texto !== undefined) {
      aviso($, texto)
      enMemoria = undefined
    }
    if (!registro || (conexion === undefined && texto === undefined)) return
    const siguiente: RegistroAviso = { ...registro }
    if (conexion !== undefined) {
      siguiente.conexiones = [...registro.conexiones, { surface: conexion, at }].slice(-MAX_CONEXIONES)
    }
    if (texto !== undefined) {
      let superficies: readonly string[] = []
      try {
        superficies = await $.session.surfaces()
      } catch {
        // sin dato
      }
      delete siguiente.texto
      siguiente.mostrado = { via, at, superficies }
    }
    await $.store.set(clave, siguiente)
  } catch {
    // sin store: el aviso de este proceso sale igual
    if (enMemoria !== undefined) aviso($, enMemoria)
  }
}

/** Al conectarse una superficie (session.attach) muestra el aviso de entrega que esperaba. */
export async function alConectarSuperficie($: DolarFlujo, surface = 'desconocida'): Promise<void> {
  await mostrarEnEspera($, 'attach', surface)
}

/** Primer mensaje del usuario: por si `session.attach` no llegó, saca el aviso en espera. */
export async function alEnviarPrompt($: DolarFlujo): Promise<void> {
  if (avisoRevisado && avisoPendiente === undefined) return
  avisoRevisado = true
  await mostrarEnEspera($, 'prompt')
}

/** Por qué se entregó o no el relevo al empezar una sesión (se guarda para diagnosticar). */
export type MotivoEntrega =
  | 'entregado'
  | 'sin-persona'
  | 'sin-relevo'
  | 'origen'
  | 'caducado'
  | 'ya-entregado'
  | 'error'

/** Punto de entrada y si la sesión está atendida (el motor exige nombres literales en env.get). */
async function leerEntorno($: DolarFlujo): Promise<{ entrada?: string; atendida?: string }> {
  const r: { entrada?: string; atendida?: string } = {}
  try {
    r.entrada = (await $.env.get('CLAUDE_CODE_ENTRYPOINT')) || undefined
  } catch {
    // sin dato
  }
  try {
    r.atendida = (await $.env.get('CLAUDE_CODE_SESSION_ATTENDED')) || undefined
  } catch {
    // sin dato
  }
  return r
}

/** Anota el resultado del intento de entrega en el store; nunca rompe la entrega. */
async function anotarEntrega(
  $: DolarFlujo,
  datos: { motivo: MotivoEntrega; source: string; superficies: readonly string[]; entrada?: string },
): Promise<void> {
  try {
    const at = await $.clock.now()
    await $.store.set(claveDiagnosticoEntrega(await $.session.cwd()), { ...datos, at })
  } catch {
    // el diagnóstico es secundario
  }
}

/** Entrega del relevo pendiente al empezar sesión; devuelve el texto con marco o `undefined`. */
export async function entregaPendiente(
  $: DolarFlujo,
  source: string,
): Promise<string | undefined> {
  let superficies: readonly string[] = []
  let entrada: string | undefined
  let motivo: MotivoEntrega = 'error'
  try {
    superficies = await $.session.surfaces()
    const entorno = await leerEntorno($)
    entrada = entorno.entrada
    const atendida = entorno.atendida
    // En escritorio y VS Code `surfaces()` aún está vacío al empezar: no basta para descartar.
    if (!hayPersona({ superficies, atendida, entrada })) {
      motivo = 'sin-persona'
      return undefined
    }
    const pendiente = await leerRelevoPendiente($)
    if (!pendiente) {
      motivo = 'sin-relevo'
      return undefined
    }
    const ahora = await $.clock.now()
    if (!debeEntregar(pendiente.registro, ahora, source)) {
      motivo = source === 'clear' || source === 'startup' ? 'caducado' : 'origen'
      return undefined
    }
    // Antes de entregar y con versión del store: solo una sesión consigue marcarlo.
    if (!(await marcarEntregado($, pendiente.registro))) {
      motivo = 'ya-entregado'
      return undefined
    }
    motivo = 'entregado'
    // Sin superficie (escritorio o VS Code al arrancar) el toast se perdería: espera a
    // session.attach o al primer mensaje del usuario, lo que llegue antes.
    await prepararAviso($, superficies)
    return marcoEntrega(pendiente.texto, pendiente.registro.at)
  } catch {
    motivo = 'error'
    return undefined
  } finally {
    await anotarEntrega($, { motivo, source, superficies, entrada })
  }
}
