import { atom, read, update } from 'claude-code'
import type {
  AgentInfo,
  AgentStatus,
  BoxProps,
  CoreEngineInterface,
  ElementConstructor,
  Register,
  StateDollar,
  SvgProps,
  Timer,
  TimerCall,
  TextProps,
} from 'claude-code'

import type { EjecucionAgente, EstadoAgente } from '../types'
import { figuraTexto, rolDe } from './caras'
import { COLOR_SVG, GRIS_SVG, VIOLETA, altPersonaje, personajeSvg } from './dibujo'
import { ajustesActuales, fijarAjustes, leerAjustes } from './ajustes'
import { DESPEDIDA_MS, SOBRE_MS, cerrarFantasmas, faseAgente, transcurrido } from './fases'
import type { Fase } from './fases'
import {
  AVISOS_POR_DEFECTO,
  CLAVE_AVISOS,
  claveAviso,
  clipDe,
  motivoAviso,
  normalizarAvisos,
  sonidoDe,
  textoAviso,
} from './avisos'
import type { MotivoAviso, PrefsAvisos } from './avisos'
import { esPregunta, extraerPregunta } from './preguntas'
import { ahorroFrenteAOpus, costeEstimado, dolares, textoAhorro, tokensCorto } from './precios'
import {
  alCambiarEstado,
  asegurarHerramienta,
  atenderHerramienta,
  alConectarSuperficie,
  alEnviarPrompt,
  entregaPendiente,
  estadoSesion,
  evaluarRelevo,
  iniciarRelevo,
  reiniciarAlFinalizarSesion,
  reiniciarSiAtascada,
} from './relevo-flujo'
import { avisoContexto } from './relevo'
import {
  CLAVE_MODELOS,
  decidirEsfuerzo,
  decidirModelo,
  ROLES,
  cambiados,
  conAjuste,
  etiquetaBoton,
  etiquetaModelo,
  modeloCorto,
  normalizarConfig,
  rolDelPlugin,
  siguienteEsfuerzo,
  siguienteModelo,
} from './modelos'
import type { ConfigModelos, Rol } from './modelos'
import { esOpusParaPoco, marcaAlerta, subeAlerta, textoAlertaCoste, textoOpusParaPoco } from './alertas'
import type { NivelAlerta } from './alertas'
import { COLOR_NIVEL, barra, filasUso, horaCorta } from './uso'
import { cabeceraGithub, esperaRefresco, lineasGithub } from './github'
import { leerEstadoGithub, olvidarGh } from './github-motor'
import type { DolarGithub } from './github-motor'
import type { DolarTablero } from './tablero-motor'
import { asegurarTablero, atenderTablero, leerNotas, limpiarTablero, sesionActual } from './tablero-motor'
import {
  AUTOR_PRINCIPAL,
  bloqueContexto,
  detectarColision,
  horaNota,
  normalizarRuta,
  notasRelevantes,
} from './tablero'
import type { MapaEdiciones, Nota } from './tablero'
import { recortar } from './relevo'
import { informeMarkdown, nombreInforme, proyectoDe } from './informe'
import { carpetaPlugin } from './relevo-motor'
import { CLAVE_VISTA, VISTA_POR_DEFECTO, alternarVista, etiquetaVista, normalizarVista } from './vista'
import type { PrefsVista } from './vista'
import { MAX_COLUMNAS, MAX_NOTAS, MIN_COLUMNAS, altEscena, escenaSvg, tamanoEscena } from './escena'
import type { DatosEscena, PoseEscena, TarjetaEscena } from './escena'

const PANEL = 'workflow-agentes'
const PREFIJO = 'workflow-agentes:'
const MAX_HISTORIAL = 200

// Cambia la etiqueta si cambian los campos de EjecucionAgente de forma incompatible: así se
// descarta lo que guardó una versión anterior, que sobrevive a una recarga. Sigue en
// 'ejecuciones-3' porque ultimaActividad y sinInforme son opcionales y compatibles.
const ejecuciones = atom(
  { plugin: 'workflow-agentes', key: 'ejecuciones' } as const,
  [],
  { shape: 'ejecuciones-3' },
)

// Misma clave que en relevo-flujo.ts (el motor exige declararlo con literales en cada archivo que lo lee).
export const relevo = atom(
  { plugin: 'workflow-agentes', key: 'relevo' } as const,
  { fase: 'inactivo' },
)

// Modelo y esfuerzo por rol, ajustados desde el panel (la copia persistente vive en $.store).
const modelos = atom(
  { plugin: 'workflow-agentes', key: 'modelos' } as const,
  { v: 1, roles: {} },
  { shape: 'modelos-1' },
)

// Avisos (sonido y notificación) del panel; la copia persistente vive en $.store.
const avisos = atom(
  { plugin: 'workflow-agentes', key: 'avisos' } as const,
  AVISOS_POR_DEFECTO,
  { shape: 'avisos-1' },
)

// Vista del panel y estilo de los personajes; la copia persistente vive en $.store.
const vista = atom(
  { plugin: 'workflow-agentes', key: 'vista' } as const,
  VISTA_POR_DEFECTO,
  { shape: 'vista-1' },
)

// Si la sección de modelos del panel está desplegada.
const modelosAbierto = atom({ plugin: 'workflow-agentes', key: 'modelosAbierto' } as const, false)

// Estado de git y GitHub (rama, PR, checks) leído con process; el panel solo lo lee.
const github = atom(
  { plugin: 'workflow-agentes', key: 'github' } as const,
  null,
  { shape: 'github-1' },
)

// Si la sección de GitHub del panel está desplegada.
const githubAbierto = atom({ plugin: 'workflow-agentes', key: 'githubAbierto' } as const, false)

// Últimas notas del tablero compartido (la copia persistente vive en $.store); las lee el panel.
const tablero = atom(
  { plugin: 'workflow-agentes', key: 'tablero' } as const,
  [],
  { shape: 'tablero-1' },
)

// Si la sección del tablero del panel está desplegada.
const tableroAbierto = atom({ plugin: 'workflow-agentes', key: 'tableroAbierto' } as const, false)

// Agentes que editan un archivo que otro agente activo también editó (marca ⚠ en el árbol).
const colisiones = atom({ plugin: 'workflow-agentes', key: 'colisiones' } as const, [])

// Contador que se incrementa para que el panel se repinte (timers y medidas de sesión).
const pulso = atom({ plugin: 'workflow-agentes', key: 'pulso' } as const, 0)

type Dolar = StateDollar & {
  store: {
    get: (clave: string) => Promise<unknown>
    set: (clave: string, valor: unknown) => Promise<unknown>
    delete: (clave: string) => Promise<unknown>
  }
  clock: { now: () => Promise<number>; after: TimerCall; every: TimerCall }
  ui: {
    toast: (texto: string, opciones?: { timeoutMs?: number; key?: string }) => void
    notify: (texto: string, opciones?: { title?: string; key?: string }) => Promise<{ isSent: boolean }>
  }
  audio: { play: (clip: { base64: string; mime: string }) => Promise<void> }
  agent: { list: () => Promise<AgentInfo[]> }
}

// Timers del módulo: los que esperan a una animación y el reloj de los minutos.
const pendientes = new Set<Timer>()
let reloj: Timer | undefined
/** Sube en cada armarReloj con actividad; un tick que empezó antes no debe parar el reloj. */
let generacionReloj = 0

// Refresco de GitHub con tope: como mucho una lectura por REFRESCO_MS.
let ultimoGithub: number | undefined
let githubEnCurso: Promise<void> | undefined
let githubDiferido: Timer | undefined
let githubPendiente = false

/** Lee el estado de GitHub al átomo, como mucho una vez por minuto. Nunca lanza. */
function refrescarGithub($: Dolar & DolarGithub): Promise<void> {
  if (githubEnCurso) {
    githubPendiente = true
    return githubEnCurso
  }
  const hecho = (async () => {
    try {
      const ahora = await $.clock.now()
      const espera = esperaRefresco(ultimoGithub, ahora)
      if (espera > 0) {
        if (!githubDiferido) {
          const t: Timer = $.clock.after(espera, () => {
            if (githubDiferido === t) githubDiferido = undefined
            void refrescarGithub($)
          })
          githubDiferido = t
        }
        return
      }
      ultimoGithub = ahora
      const e = await leerEstadoGithub($, ahora)
      await update($, github, () => e)
    } catch {
      // sin estado de GitHub el panel sigue funcionando
    }
  })()
  githubEnCurso = hecho
  void hecho.finally(() => {
    if (githubEnCurso === hecho) githubEnCurso = undefined
    if (githubPendiente) {
      githubPendiente = false
      try {
        void refrescarGithub($)
      } catch {
        // nunca lanza
      }
    }
  })
  return hecho
}

function pulsar($: Dolar): void {
  update($, pulso, n => n + 1).catch(() => {})
}

/** Repinta el panel dentro de `ms`, para que cambie de fase sin otro evento. */
function repintarEn($: Dolar, ms: number): void {
  try {
    const t: Timer = $.clock.after(ms, () => {
      pendientes.delete(t)
      pulsar($)
    })
    pendientes.add(t)
  } catch {
    // sin reloj no hay animación, pero el panel sigue funcionando
  }
}

/** True si algún agente tiene fase visible (trabaja, entrega o pregunta con vigencia). */
async function hayActividad($: Dolar): Promise<boolean> {
  const lista = await read($, ejecuciones)
  const ahora = await $.clock.now()
  return lista.some(una => faseAgente(una, ahora, lista) !== undefined)
}

/** Estado de cada agente según el motor, o undefined si la lista no está disponible. */
async function estadosMotor($: Dolar): Promise<Map<string, AgentStatus> | undefined> {
  try {
    const l = await $.agent.list()
    if (!Array.isArray(l)) return undefined
    return new Map(l.map(a => [a.id, a.status] as [string, AgentStatus]))
  } catch {
    return undefined
  }
}

/** Última marca (reloj del motor) por agente, para descartar sin leer el almacén dentro del minuto. */
const ultimaMarca = new Map<string, number>()

/** Anota la señal de vida de un agente 'trabajando' (como mucho una vez por minuto). Nunca lanza. */
async function marcarActividad($: Dolar, id: string): Promise<void> {
  try {
    const ahora = await $.clock.now()
    // Descarte barato: dentro del minuto no se lee ni se escribe el almacén.
    const previa = ultimaMarca.get(id)
    if (previa !== undefined && ahora - previa >= 0 && ahora - previa < 60_000) return
    const lista = await read($, ejecuciones)
    const una = lista.find(u => u.id === id && u.estado === 'trabajando')
    if (!una || ahora - (una.ultimaActividad ?? -Infinity) < 60_000) return
    ultimaMarca.set(id, ahora)
    await update($, ejecuciones, l =>
      l.map(u => (u.id === id && u.estado === 'trabajando' ? { ...u, ultimaActividad: ahora } : u)),
    )
  } catch {
    // sin la marca el agente solo pierde una señal
  }
}

/**
 * Cierra como "sin informe" los agentes que siguen 'trabajando' pero sin señales
 * (o todos, con `todos`). Nunca lanza: un fallo aquí no debe romper un hook.
 */
function inactividadMs(): number {
  return ajustesActuales().inactividadFantasmasMin * 60_000
}

async function barrerFantasmas($: Dolar, todos = false): Promise<void> {
  try {
    const lista = await read($, ejecuciones)
    if (!lista.some(una => una.estado === 'trabajando')) return
    const ahora = await $.clock.now()
    const estados = todos ? undefined : await estadosMotor($)
    if (cerrarFantasmas(lista, ahora, todos, estados, inactividadMs()) === undefined) return
    await update($, ejecuciones, l => cerrarFantasmas(l, ahora, todos, estados, inactividadMs()) ?? l)
    pulsar($)
  } catch {
    // sin barrido el panel sigue funcionando
  }
}

function pararReloj(): void {
  const t = reloj
  reloj = undefined
  try {
    t?.cancel()
  } catch {
    // ya estaba parado
  }
}

/**
 * Arma el reloj de los minutos (horas y duraciones) si hay actividad. Cada tick repinta y,
 * si ya no queda ningún agente visible ni pregunta vigente, se cancela solo.
 */
function armarReloj($: Dolar, hay: boolean): void {
  if (!hay) return
  generacionReloj++ // avisa a un tick en vuelo de que ha aparecido actividad nueva
  if (reloj) return
  try {
    reloj = $.clock.every(60_000, () => {
      pulsar($)
      const generacion = generacionReloj
      barrerFantasmas($)
        .then(() => hayActividad($))
        .then(hay => {
          if (!hay && generacion === generacionReloj) pararReloj()
        })
        .catch(() => {})
    })
  } catch {
    reloj = undefined // el host rechazó el timer: se podrá rearmar
  }
}

/** Cola de escrituras al store de modelos: se hacen una detrás de otra, nunca en paralelo. */
let colaEscrituras: Promise<void> = Promise.resolve()
/** Cambios de modelos aún sin terminar de guardar; mientras haya, el átomo manda sobre el store. */
let escriturasPendientes = 0

/**
 * Escribe en el store el valor más reciente del átomo (una config sin roles borra la clave).
 * Nunca lanza: si falla avisa con un toast y el átomo conserva el cambio.
 */
async function escribirConfig($: Dolar): Promise<void> {
  try {
    const config = normalizarConfig(await read($, modelos))
    if (Object.keys(config.roles).length === 0) await $.store.delete(CLAVE_MODELOS)
    else await $.store.set(CLAVE_MODELOS, config)
  } catch {
    avisar($, 'No se pudo guardar la configuración de modelos')
  }
}

/** Aplica un cambio al átomo y lo persiste en la cola. Nunca lanza. */
async function cambiarConfig($: Dolar, cambio: (actual: ConfigModelos) => ConfigModelos): Promise<void> {
  escriturasPendientes++
  try {
    try {
      await update($, modelos, actual => cambio(normalizarConfig(actual)))
    } catch {
      return
    }
    const tarea = colaEscrituras.then(() => escribirConfig($))
    colaEscrituras = tarea
    await tarea
  } finally {
    escriturasPendientes--
  }
}

/** Avanza al siguiente valor del ciclo el modelo o el esfuerzo de un rol y lo persiste. */
async function cambiarAjuste($: Dolar, rol: Rol, campo: 'modelo' | 'esfuerzo'): Promise<void> {
  await cambiarConfig($, config => {
    const ajuste = config.roles[rol]
    return campo === 'modelo'
      ? conAjuste(config, rol, { modelo: siguienteModelo(ajuste?.modelo) })
      : conAjuste(config, rol, { esfuerzo: siguienteEsfuerzo(ajuste?.esfuerzo) })
  })
}

/** Deja todos los roles con su valor por defecto y borra la config guardada. */
async function restablecer($: Dolar): Promise<void> {
  await cambiarConfig($, () => ({ v: 1, roles: {} }))
}

/** Decidido en tool.call, por tool_use_id, hasta que agent.spawn lo recoge (máx. 50). */
const esfuerzosPendientes = new Map<
  string,
  { esfuerzo?: string; origen?: 'panel' | 'pedido'; config: ConfigModelos }
>()
const MAX_PENDIENTES = 50

/**
 * Lee la configuración de modelos del store del usuario y la deja en el átomo.
 * Nunca lanza: si el store falla, o hay un cambio sin guardar, devuelve lo que haya en el átomo.
 */
async function leerConfig($: Dolar): Promise<ConfigModelos> {
  const delAtomo = async () => {
    try {
      return normalizarConfig(await read($, modelos))
    } catch {
      return normalizarConfig(undefined)
    }
  }
  if (escriturasPendientes > 0) return delAtomo()
  try {
    const config = normalizarConfig(await $.store.get(CLAVE_MODELOS))
    if (escriturasPendientes > 0) return delAtomo() // un cambio empezó mientras se leía
    let resultado = config
    try {
      const actual = await read($, modelos)
      if (JSON.stringify(actual) !== JSON.stringify(config)) {
        // la decisión se toma dentro del update: una pulsación posterior no queda pisada
        await update($, modelos, previo => {
          resultado = escriturasPendientes > 0 ? normalizarConfig(previo) : config
          return escriturasPendientes > 0 ? previo : config
        })
      }
    } catch {
      // el átomo solo es la copia para el panel
    }
    return resultado
  } catch {
    return delAtomo()
  }
}

/** Cambios de avisos aún sin terminar de guardar; mientras haya, el átomo manda sobre el store. */
let escriturasAvisos = 0

/**
 * Lee las preferencias de avisos del store del usuario y las deja en el átomo.
 * Nunca lanza: si el store falla, o hay un cambio sin guardar, devuelve lo que haya en el átomo.
 */
async function leerAvisos($: Dolar): Promise<PrefsAvisos> {
  const delAtomo = async () => {
    try {
      return normalizarAvisos(await read($, avisos))
    } catch {
      return normalizarAvisos(undefined)
    }
  }
  if (escriturasAvisos > 0) return delAtomo()
  try {
    const prefs = normalizarAvisos(await $.store.get(CLAVE_AVISOS))
    if (escriturasAvisos > 0) return delAtomo()
    let resultado = prefs
    try {
      const actual = await read($, avisos)
      if (JSON.stringify(actual) !== JSON.stringify(prefs)) {
        await update($, avisos, previo => {
          resultado = escriturasAvisos > 0 ? normalizarAvisos(previo) : prefs
          return escriturasAvisos > 0 ? previo : prefs
        })
      }
    } catch {
      // el átomo solo es la copia para el panel
    }
    return resultado
  } catch {
    return delAtomo()
  }
}

/** Invierte un interruptor de avisos y lo persiste en la cola. Nunca lanza. */
async function cambiarAviso($: Dolar, campo: 'sonido' | 'notificaciones'): Promise<void> {
  escriturasAvisos++
  try {
    try {
      await update($, avisos, actual => {
        const p = normalizarAvisos(actual)
        return { ...p, [campo]: !p[campo] }
      })
    } catch {
      return
    }
    const tarea = colaEscrituras.then(async () => {
      try {
        await $.store.set(CLAVE_AVISOS, normalizarAvisos(await read($, avisos)))
      } catch {
        avisar($, 'No se pudo guardar la preferencia de avisos')
      }
    })
    colaEscrituras = tarea
    await tarea
  } finally {
    escriturasAvisos--
  }
}

// Cambios de vista sin guardar todavía: mientras haya alguno, leerVista no pisa el átomo.
let escriturasVista = 0

/** Lee las preferencias de vista del store y las deja en el átomo. Nunca lanza. */
async function leerVista($: Dolar): Promise<PrefsVista> {
  const delAtomo = async () => {
    try {
      return normalizarVista(await read($, vista))
    } catch {
      return normalizarVista(undefined)
    }
  }
  if (escriturasVista > 0) return delAtomo()
  try {
    const prefs = normalizarVista(await $.store.get(CLAVE_VISTA))
    if (escriturasVista > 0) return delAtomo()
    try {
      const actual = await read($, vista)
      if (JSON.stringify(actual) !== JSON.stringify(prefs)) {
        await update($, vista, previo => (escriturasVista > 0 ? previo : prefs))
      }
    } catch {
      // el átomo solo es la copia para el panel
    }
    return prefs
  } catch {
    return delAtomo()
  }
}

/** Cambia la vista o el estilo de los personajes y lo guarda en la cola. Nunca lanza. */
async function cambiarVista($: Dolar, campo: 'modo' | 'personajes'): Promise<void> {
  escriturasVista++
  try {
    try {
      await update($, vista, actual => alternarVista(normalizarVista(actual), campo))
    } catch {
      return
    }
    const tarea = colaEscrituras.then(async () => {
      try {
        await $.store.set(CLAVE_VISTA, normalizarVista(await read($, vista)))
      } catch {
        avisar($, 'No se pudo guardar la preferencia de vista')
      }
    })
    colaEscrituras = tarea
    await tarea
  } finally {
    escriturasVista--
  }
}

/** Avisos ya lanzados (clave `id:motivo`), para no repetir; FIFO de 200. */
const avisosHechos = new Set<string>()
const MAX_AVISOS = 200

/** Olvida los avisos de un agente (su id puede reutilizarse al relanzarlo). */
function olvidarAvisos(id: string): void {
  for (const clave of avisosHechos) if (clave.startsWith(`${id}:`)) avisosHechos.delete(clave)
}

/**
 * Notificación y sonido de un hito. Nunca lanza ni rechaza; se llama sin esperar.
 * Notificación rechazada o no enviada: cae a un toast.
 */
async function lanzarAviso(
  $: Dolar,
  id: string,
  motivo: MotivoAviso,
  nombre: string,
  detalle?: string,
): Promise<void> {
  try {
    const clave = claveAviso(id, motivo)
    if (avisosHechos.has(clave)) return
    avisosHechos.add(clave)
    while (avisosHechos.size > MAX_AVISOS) {
      const vieja = avisosHechos.values().next().value
      if (vieja === undefined) break
      avisosHechos.delete(vieja)
    }
    const prefs = await leerAvisos($)
    const { titulo, texto } = textoAviso(motivo, nombre, detalle)
    if (prefs.sonido) {
      try {
        Promise.resolve($.audio.play(clipDe(sonidoDe(motivo)))).catch(() => {})
      } catch {
        // sin sonido el aviso sigue
      }
    }
    if (prefs.notificaciones) {
      let enviada = false
      try {
        enviada = (await $.ui.notify(texto, { title: titulo, key: `workflow-agentes-aviso-${clave}` })).isSent
      } catch {
        enviada = false
      }
      if (!enviada) avisar($, texto)
    }
  } catch {
    // un aviso fallido nunca afecta al informe
  }
}

/** Coste (USD) de las peticiones de cada subagente que aún no ha cerrado su turn.complete; solo en memoria. */
const costeEnVivo = new Map<string, number>()

/** Toast de alerta; sin toast disponible no pasa nada. */
function avisar($: Dolar, texto: string): void {
  try {
    $.ui.toast(texto, { timeoutMs: 8000 })
  } catch {
    // sin toast el panel sigue mostrando la marca
  }
}

/** Suma lo que cuesta una petición y avisa si el agente cruza un umbral antes de acabar. */
async function alertaEnVivo($: Dolar, id: string, usage: (Parameters<typeof costeEstimado>[1] & { model: string }) | null | undefined) {
  if (!usage) return
  const activa = (await read($, ejecuciones)).find(una => una.id === id)
  if (!activa || activa.estado !== 'trabajando') {
    costeEnVivo.delete(id) // desconocido o ya cerrado: no se acumula nada
    return
  }
  const usd = costeEstimado(usage.model, usage)?.usd ?? 0
  const enVivo = (costeEnVivo.get(id) ?? 0) + usd
  const cambio: { nivel?: NivelAlerta; nombre: string; total: number } = { nombre: '', total: 0 }
  let encontrada = false
  await update($, ejecuciones, lista =>
    lista.map(una => {
      if (una.id !== id || una.estado !== 'trabajando') return una
      encontrada = true
      cambio.total = una.costeUsd + enVivo
      cambio.nivel = subeAlerta(una.alertaCoste, cambio.total, ajustesActuales().costeAvisoUsd, ajustesActuales().costeAlertaUsd)
      cambio.nombre = nombreAgente(una.tipo)
      return cambio.nivel ? { ...una, alertaCoste: cambio.nivel } : una
    }),
  )
  if (!encontrada) {
    costeEnVivo.delete(id)
    return
  }
  costeEnVivo.set(id, enVivo)
  if (cambio.nivel) {
    avisar($, textoAlertaCoste(cambio.nombre, cambio.total, cambio.nivel))
    pulsar($)
  }
}

/** Cancela todos los timers del módulo (fin de sesión y tests). */
export function reiniciarTemporizadores(): void {
  for (const t of pendientes) {
    try {
      t.cancel()
    } catch {
      // ya disparado
    }
  }
  pendientes.clear()
  ultimoGithub = undefined
  githubEnCurso = undefined
  githubPendiente = false
  try {
    githubDiferido?.cancel()
  } catch {
    // ya disparado
  }
  githubDiferido = undefined
  olvidarGh()
  ultimaMarca.clear()
  costeEnVivo.clear()
  esfuerzosPendientes.clear()
  avisosHechos.clear()
  pararReloj()
}

const NOMBRES: Record<string, string> = {
  director: 'Director',
  planificador: 'Planificador',
  revisor: 'Revisor',
  programador: 'Programador',
  tester: 'Tester',
  investigador: 'Investigador',
  explorador: 'Explorador',
  documentador: 'Documentador',
}

/** Nombre legible de un tipo de agente: "workflow-agentes:tester" → "Tester". */
export function nombreAgente(tipo: string): string {
  if (tipo.startsWith(PREFIJO)) {
    const corto = tipo.slice(PREFIJO.length)
    return NOMBRES[corto] ?? corto
  }
  return tipo
}

export { modeloCorto }

/** Duración legible: 950 → "0s", 83000 → "1m 23s", 3720000 → "1h 2m". */
export function duracion(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

function hora(ms: number): string {
  const d = new Date(ms)
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`
}

function primeraLinea(texto: string, max: number): string {
  const linea = texto.trim().split('\n').find(l => l.trim() !== '') ?? ''
  return linea.length > max ? `${linea.slice(0, max - 1)}…` : linea
}

type Gasto = Pick<EjecucionAgente, 'tokens' | 'costeUsd' | 'precioAproximado'>

/** "↑12,3k ↓1,2k · ~$0,04": entrada (con caché) y salida, y el coste estimado. */
export function consumo(g: Gasto): string {
  const entrada = g.tokens.entrada + g.tokens.lecturaCache + g.tokens.escrituraCache
  return `↑${tokensCorto(entrada)} ↓${tokensCorto(g.tokens.salida)} · ~${dolares(g.costeUsd)}`
}

/** Suma el gasto de varias ejecuciones. */
export function sumar(lista: readonly Gasto[]): Gasto {
  return lista.reduce<Gasto>(
    (acc, una) => ({
      tokens: {
        entrada: acc.tokens.entrada + una.tokens.entrada,
        salida: acc.tokens.salida + una.tokens.salida,
        lecturaCache: acc.tokens.lecturaCache + una.tokens.lecturaCache,
        escrituraCache: acc.tokens.escrituraCache + una.tokens.escrituraCache,
      },
      costeUsd: acc.costeUsd + una.costeUsd,
      precioAproximado: acc.precioAproximado || una.precioAproximado,
    }),
    {
      tokens: { entrada: 0, salida: 0, lecturaCache: 0, escrituraCache: 0 },
      costeUsd: 0,
      precioAproximado: false,
    },
  )
}

/** Agrupa las ejecuciones por tipo de agente, de más a menos coste. */
export function agruparPorAgente(
  lista: readonly EjecucionAgente[],
): Array<Gasto & { tipo: string; veces: number }> {
  const tipos = [...new Set(lista.map(una => una.tipo))]
  return tipos
    .map(tipo => {
      const suyas = lista.filter(una => una.tipo === tipo)
      return { tipo, veces: suyas.length, ...sumar(suyas) }
    })
    .sort((a, b) => b.costeUsd - a.costeUsd)
}

export { VIOLETA }

const COLOR_SVG_NEUTRO = '#6B7280'

const ICONO: Record<EstadoAgente, string> = {
  trabajando: '●',
  completado: '✓',
  fallido: '✗',
  detenido: '■',
  preguntando: '?',
}

const COLOR: Record<EstadoAgente, string> = {
  trabajando: 'claude',
  completado: 'success',
  fallido: 'error',
  detenido: 'warning',
  preguntando: VIOLETA,
}

export type EstiloAgente = { icono: string; color: string }

export const GRIS = 'inactive'

export const ESTILOS: Record<string, EstiloAgente> = {
  director: { icono: '★', color: 'claude' },
  planificador: { icono: '◆', color: '#5B8DEF' },
  revisor: { icono: '◎', color: '#B07CE8' },
  programador: { icono: 'λ', color: '#3FB68B' },
  tester: { icono: '▲', color: '#E0A030' },
  investigador: { icono: '◈', color: '#E06C9F' },
  explorador: { icono: '◐', color: '#3BB8C4' },
  documentador: { icono: '¶', color: '#9AA5B1' },
}

export const ESTILO_DESCONOCIDO: EstiloAgente = { icono: '•', color: 'text' }

/** Icono y color de un tipo de agente; el desconocido (o ajeno al plugin) usa el neutro. */
export function estiloAgente(tipo: string): EstiloAgente {
  if (!tipo.startsWith(PREFIJO)) return ESTILO_DESCONOCIDO
  return ESTILOS[tipo.slice(PREFIJO.length)] ?? ESTILO_DESCONOCIDO
}

export function esDirector(tipo: string): boolean {
  return tipo === `${PREFIJO}director`
}

export type NodoArbol = { ejecucion: EjecucionAgente; hijos: NodoArbol[]; fase: Fase }
export type Arbol = {
  director?: EjecucionAgente
  directoresActivos: number
  hijos: NodoArbol[]
  directorFase: Fase
  directorReciente?: EjecucionAgente
}

/**
 * Árbol de los agentes que trabajan: Director en la raíz y cada uno bajo su padre activo.
 * Con `ahora` incluye también a quien acaba de entregar y a las preguntas vigentes.
 */
export function construirArbol(lista: readonly EjecucionAgente[], ahora?: number): Arbol {
  const activos = lista.filter(una => una.estado === 'trabajando')
  const directores = activos.filter(una => esDirector(una.tipo))
  const director = directores.reduce<EjecucionAgente | undefined>(
    (mejor, una) => (!mejor || una.inicio >= mejor.inicio ? una : mejor),
    undefined,
  )
  const visibles =
    ahora === undefined
      ? activos
      : lista.filter(
          una =>
            una.estado === 'trabajando' ||
            (!esDirector(una.tipo) &&
              (faseAgente(una, ahora, lista) === 'entregando' ||
                faseAgente(una, ahora, lista) === 'preguntando' ||
                faseAgente(una, ahora, lista) === 'fallando')),
        )
  const otros = visibles
    .filter(una => !esDirector(una.tipo))
    .sort((a, b) => a.inicio - b.inicio)

  let directorFase: Fase = director ? 'trabajando' : 'reposo'
  let directorReciente: EjecucionAgente | undefined
  if (ahora !== undefined) {
    if (director) {
      directorFase = faseAgente(director, ahora, lista) ?? 'trabajando'
    } else {
      for (const una of lista) {
        if (!esDirector(una.tipo)) continue
        const f = faseAgente(una, ahora, lista)
        if (
          (f === 'entregando' || f === 'preguntando' || f === 'fallando') &&
          (!directorReciente || (una.fin ?? una.inicio) >= (directorReciente.fin ?? directorReciente.inicio))
        ) {
          directorReciente = una
          directorFase = f
        }
      }
    }
  }
  const porId = new Map(otros.map(una => [una.id, una]))

  // Padre válido: otro activo no director, sin ciclo al subir por sus ancestros.
  const padreDe = (una: EjecucionAgente): EjecucionAgente | undefined => {
    const padre = una.padre ? porId.get(una.padre) : undefined
    if (!padre) return undefined
    const vistos = new Set([una.id])
    let actual: EjecucionAgente | undefined = padre
    while (actual) {
      if (vistos.has(actual.id)) return undefined
      vistos.add(actual.id)
      actual = actual.padre ? porId.get(actual.padre) : undefined
    }
    return padre
  }

  const nodos = new Map(
    otros.map(una => [
      una.id,
      {
        ejecucion: una,
        hijos: [],
        fase: (ahora === undefined ? undefined : faseAgente(una, ahora, lista)) ?? 'trabajando',
      } as NodoArbol,
    ]),
  )
  const raiz: NodoArbol[] = []
  for (const una of otros) {
    const nodo = nodos.get(una.id)!
    const padre = padreDe(una)
    if (padre) nodos.get(padre.id)!.hijos.push(nodo)
    else raiz.push(nodo)
  }
  return { director, directoresActivos: directores.length, hijos: raiz, directorFase, directorReciente }
}

export type LineaArbol = {
  ejecucion: EjecucionAgente
  prefijo: string
  prefijoDetalle: string
  fase: Fase
}

/** Prefijo de la fila de detalle de la raíz. */
export function prefijoDetalleRaiz(arbol: Arbol): string {
  return arbol.hijos.length ? '│ ' : '  '
}

/** Aplana el árbol en profundidad con los prefijos de dibujo de cada fila. */
export function lineasArbol(arbol: Arbol): LineaArbol[] {
  const salida: LineaArbol[] = []
  const visitar = (nodos: NodoArbol[], acumulado: string) => {
    nodos.forEach((nodo, i) => {
      const ultimo = i === nodos.length - 1
      const rama = acumulado + (ultimo ? '   ' : '│  ')
      salida.push({
        ejecucion: nodo.ejecucion,
        prefijo: acumulado + (ultimo ? '└─ ' : '├─ '),
        prefijoDetalle: rama + (nodo.hijos.length ? '│ ' : '  '),
        fase: nodo.fase,
      })
      visitar(nodo.hijos, rama)
    })
  }
  visitar(arbol.hijos, '')
  return salida
}

/**
 * Datos del escenario (puro): Claude primero, luego los Directores y el resto por orden de
 * llegada; los roles sin tarjeta quedan en espera; las tres notas más recientes del tablero.
 */
export function datosEscena(o: {
  lista: readonly EjecucionAgente[]
  ahora: number
  estilo: PrefsVista['personajes']
  colisiones: readonly string[]
  /** Notas del tablero de la más antigua a la más nueva. */
  notas: readonly Nota[]
  /** Notas que hay en el tablero (por defecto, las que se pasan). */
  totalNotas?: number
  estado: 'busy' | 'waiting' | 'idle'
  modeloClaude?: string
  inicioSesion?: number
}): DatosEscena {
  const claude: TarjetaEscena = {
    id: 'claude',
    rol: 'claude',
    nombre: 'Claude',
    pose: o.estado === 'busy' ? 'trabajando' : o.estado === 'waiting' ? 'preguntando' : 'quieto',
    modelo: o.modeloClaude,
    tarea: o.estado === 'busy' ? 'Trabajando contigo' : o.estado === 'waiting' ? 'Espera tu respuesta' : 'Esperando tu mensaje',
    tiempo: o.inicioSesion ? duracion(o.ahora - o.inicioSesion) : '',
    transcurridoMs: 0,
  }
  const visibles = o.lista
    .map(una => ({ una, fase: faseAgente(una, o.ahora, o.lista) }))
    .filter((x): x is { una: EjecucionAgente; fase: Fase } => x.fase !== undefined && x.fase !== 'reposo')
    .sort(
      (a, b) =>
        Number(esDirector(b.una.tipo)) - Number(esDirector(a.una.tipo)) || a.una.inicio - b.una.inicio,
    )
  const ids = new Set(visibles.map(v => v.una.id))
  const tarjetas: TarjetaEscena[] = [
    claude,
    ...visibles.map(({ una, fase }) => {
      const cerrada = fase === 'entregando' || fase === 'fallando' || fase === 'preguntando'
      return {
        id: una.id,
        rol: rolDe(una.tipo),
        nombre: nombreAgente(una.tipo),
        pose: fase as PoseEscena,
        modelo: una.modelo ? modeloCorto(una.modelo) : undefined,
        esfuerzo: una.esfuerzo,
        tarea: (fase === 'preguntando' && una.pregunta) || una.descripcion || una.encargo,
        tiempo: duracion((cerrada ? (una.fin ?? o.ahora) : o.ahora) - una.inicio),
        colision: una.estado === 'trabajando' && o.colisiones.includes(una.id),
        transcurridoMs: transcurrido(una, fase, o.ahora),
        padre: una.padre && ids.has(una.padre) ? una.padre : 'claude',
      }
    }),
  ]
  const ocupados = new Set(visibles.map(v => rolDe(v.una.tipo)))
  return {
    estilo: o.estilo,
    tarjetas,
    totalNotas: o.totalNotas ?? o.notas.length,
    notas: o.notas.slice(-MAX_NOTAS).map(n => ({
      autor: n.autor,
      texto: n.texto,
      edadMs: Math.max(0, o.ahora - n.ts),
      desde: n.agentId && ids.has(n.agentId) ? n.agentId : n.autor === 'claude' ? 'claude' : undefined,
    })),
    enEspera: ROLES.filter(rol => !ocupados.has(rol)),
  }
}

/** Ancho aproximado de una celda en píxeles: fuera del terminal, el avance de la fuente de código. */
const PX_POR_CELDA = 7.8
/** Ancho de panel por cada tarjeta del escenario, en píxeles: con menos, la letra no se lee. */
const PX_POR_COLUMNA = 240

/**
 * Columnas de tarjetas y ancho en píxeles del escenario para un panel de `celdas` de ancho.
 * El ancho es el del panel con un pequeño margen, para no salirse si la celda mide algo
 * menos de lo estimado; el alto sale de él (tamanoEscena) y se pasa también al `Svg`.
 */
export function medidaEscena(celdas: number | undefined): { columnas: number; anchoPx: number } {
  const px = (celdas && celdas > 0 ? celdas : 60) * PX_POR_CELDA
  const columnas = Math.max(MIN_COLUMNAS, Math.min(MAX_COLUMNAS, Math.floor(px / PX_POR_COLUMNA)))
  return { columnas, anchoPx: Math.max(280, Math.round(px * 0.95)) }
}

/** Figura de un nodo: Svg en las superficies que lo dibujan, texto en la terminal. */
type Elementos = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  Svg?: ElementConstructor<SvgProps>
}

function figuraNodo(
  { Box, Text, Svg }: Elementos,
  clave: string,
  rol: string,
  fase: Fase,
  color: string,
  nombre: string,
  tarea: string | undefined,
  transcurridoMs: number,
  colorSvg?: string,
  estado?: EstadoAgente,
) {
  if (Svg) {
    return (
      <Svg
        key={`${clave}-figura`}
        source={personajeSvg({
          rol,
          fase,
          color: colorSvg ?? COLOR_SVG[rol] ?? COLOR_SVG_NEUTRO,
          transcurridoMs,
          tamano: 32,
          titulo: tarea || nombre,
        })}
        alt={altPersonaje(nombre, fase, tarea || undefined, estado)}
        width={32}
        height={32}
        isInteractive
      />
    )
  }
  const [a, b] = figuraTexto(rol, fase)
  return (
    <Box key={`${clave}-figura`} flexDirection="column">
      <Text mono color={fase === 'preguntando' ? VIOLETA : fase === 'fallando' ? 'error' : color}>
        {a}
      </Text>
      <Text mono color={fase === 'preguntando' ? VIOLETA : fase === 'fallando' ? 'error' : color}>
        {b}
      </Text>
    </Box>
  )
}

const ESTADO_INFORME: Record<'completed' | 'failed' | 'stopped', EstadoAgente> = {
  completed: 'completado',
  failed: 'fallido',
  stopped: 'detenido',
}

// --- Tablero compartido -------------------------------------------------------------------------

/** Copia de las últimas notas en el átomo, para el panel. Nunca lanza. */
async function cargarTablero($: Dolar & DolarTablero): Promise<void> {
  try {
    const notas = (await leerNotas($)).slice(-5)
    await update($, tablero, () => notas)
  } catch {
    // el panel solo pierde las notas
  }
}

/**
 * Rama actual, de la copia del estado de GitHub que ya mantiene el panel (no lanza git en cada
 * encargo). Sin lectura todavía, o sin rama (HEAD separado, sin git), se omite.
 */
async function ramaActual($: Dolar): Promise<string | undefined> {
  try {
    return (await read($, github))?.rama || undefined
  } catch {
    return undefined
  }
}

/** Encargo + bloque de contexto (carpeta, rama y notas relevantes). Si algo falla, el encargo tal cual. */
async function conContexto($: Dolar & DolarGithub & DolarTablero, prompt: string): Promise<string> {
  try {
    const cwd = await $.session.cwd()
    const rama = await ramaActual($)
    const notas = notasRelevantes(await leerNotas($), prompt, 5, await sesionActual($))
    const carpeta = cwd.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) || cwd
    return `${prompt}\n\n${bloqueContexto({ carpeta, rama, notas })}`
  } catch {
    return prompt
  }
}

/** Ediciones por archivo en esta sesión (solo en memoria) y avisos ya dados (pareja + archivo). */
const edicionesPorArchivo: MapaEdiciones = new Map()
const colisionesAvisadas = new Set<string>()
const MAX_AVISADAS = 200
/** Hora de la última edición por archivo (normalizado) y agente. */
const horasEdicion = new Map<string, number>()
/** Una edición de la conversación principal sin inicio de subagente con el que compararla solo cuenta si es así de reciente. */
const VENTANA_PRINCIPAL_MS = 10 * 60 * 1000

/** Vacía los mapas de ediciones y el átomo de colisiones (inicio y fin de sesión). */
async function reiniciarColisiones($: Dolar): Promise<void> {
  edicionesPorArchivo.clear()
  colisionesAvisadas.clear()
  horasEdicion.clear()
  try {
    await update($, colisiones, () => [])
  } catch {
    // sin marcas el árbol sigue funcionando
  }
}

/** Deja en `colisiones` solo los agentes que siguen trabajando; la conversación principal solo mientras quede otro. */
async function podarColisiones($: Dolar): Promise<void> {
  try {
    const vivos = new Set((await read($, ejecuciones)).filter(una => una.estado === 'trabajando').map(una => una.id))
    await update($, colisiones, previas => {
      const agentes = previas.filter(id => id !== AUTOR_PRINCIPAL && vivos.has(id))
      return agentes.length > 0 && previas.includes(AUTOR_PRINCIPAL) ? [AUTOR_PRINCIPAL, ...agentes] : agentes
    })
  } catch {
    // la marca caduca en el siguiente evento
  }
}

/** Registra una edición de Edit, Write o NotebookEdit y avisa si otro agente activo ya había editado el archivo. */
async function registrarEdicion($: Dolar, agentId: string | undefined, archivo: unknown): Promise<void> {
  if (typeof archivo !== 'string' || archivo === '') return
  const yo = agentId ?? AUTOR_PRINCIPAL
  const lista = await read($, ejecuciones)
  const activos = new Set<string>([AUTOR_PRINCIPAL, ...lista.filter(una => una.estado === 'trabajando').map(una => una.id)])
  const ahora = await $.clock.now()
  const rutaNorm = normalizarRuta(archivo)
  const previosDetectados = detectarColision(edicionesPorArchivo, yo, archivo, activos)
  horasEdicion.delete(`${rutaNorm}|${yo}`)
  horasEdicion.set(`${rutaNorm}|${yo}`, ahora)
  while (horasEdicion.size > 1000) {
    const vieja = horasEdicion.keys().next().value
    if (vieja === undefined) break
    horasEdicion.delete(vieja)
  }
  const inicioYo = lista.find(una => una.id === yo)?.inicio
  const otros = previosDetectados.filter(otro => {
    if (otro !== AUTOR_PRINCIPAL) return true
    const cuando = horasEdicion.get(`${rutaNorm}|${otro}`)
    if (cuando === undefined) return false
    return inicioYo !== undefined ? cuando >= inicioYo : ahora - cuando <= VENTANA_PRINCIPAL_MS
  })
  if (otros.length === 0) return
  const nombre = (id: string) => {
    const tipo = lista.find(una => una.id === id)?.tipo
    if (id === AUTOR_PRINCIPAL) return 'Claude'
    return tipo ? nombreAgente(tipo) : 'Un agente'
  }
  const nuevos: string[] = []
  for (const otro of otros) {
    const par = [yo, otro].sort().join('|') + '|' + archivo.toLowerCase().replace(/\\/g, '/')
    if (colisionesAvisadas.has(par)) continue
    colisionesAvisadas.add(par)
    while (colisionesAvisadas.size > MAX_AVISADAS) {
      const vieja = colisionesAvisadas.values().next().value
      if (vieja === undefined) break
      colisionesAvisadas.delete(vieja)
    }
    nuevos.push(otro)
    avisar($, `${nombre(yo)} y ${nombre(otro)} están editando ${recortar(archivo, 70)}`)
  }
  if (nuevos.length === 0) return
  const marcados = [yo, ...nuevos]
  await update($, colisiones, previas => [...new Set([...previas, ...marcados])].slice(-50))
  pulsar($)
}

export { iniciarRelevo }

// --- Informe exportable -------------------------------------------------------------------------

/** Escribe el informe del historial en `<config>/workflow-agentes/informes/`; nunca lanza. */
async function exportarInforme(
  $: Dolar & Pick<CoreEngineInterface, 'env' | 'fs' | 'session'>,
): Promise<{ ok: true; ruta: string } | { ok: false; error: string }> {
  try {
    const lista = await read($, ejecuciones)
    const ahora = await $.clock.now()
    const fecha = new Date(ahora)
    const proyecto = proyectoDe(await $.session.cwd())
    let costeSesion: number | undefined
    let costeSesionParcial = false
    try {
      const c = (await $.session.usage()).cost
      const usd = c?.usd
      if (typeof usd === 'number' && Number.isFinite(usd)) {
        costeSesion = usd
        costeSesionParcial = c?.hasUnknownPrice === true
      }
    } catch {
      // sin coste de sesión el informe sigue
    }
    const texto = informeMarkdown({
      proyecto,
      fecha,
      ejecuciones: lista,
      ahorro: ahorroFrenteAOpus(lista),
      costeSesion,
      costeSesionParcial,
      ahora,
    })
    const ruta = `${await carpetaPlugin($)}/informes/${nombreInforme(proyecto, fecha)}`
    await $.fs.write(ruta, texto)
    avisar($, `Informe guardado en ${ruta}`)
    return { ok: true, ruta }
  } catch (error) {
    const motivo = error instanceof Error ? error.message : String(error)
    avisar($, `No se pudo guardar el informe: ${motivo}`)
    return { ok: false, error: motivo }
  }
}

// Copia del literal que lleva el hook tool.call (el validador solo lee literales, no constantes).
// Un test comprueba que coincide con NOMBRE_HERRAMIENTA.
export const HERRAMIENTA_TOOL_CALL = 'mcp__workflow-agentes__guardar_relevo'

export const register: Register = (on, options) => {
  fijarAjustes(leerAjustes(options))
  on('session.start', async ($, e, next) => {
    await reiniciarColisiones($)
    await $.command.register({
      name: 'agentes',
      description: 'Abre el panel del equipo de agentes (actividad e historial)',
    })
    try {
      await $.command.register({
        name: 'relevo',
        description: 'Guarda un resumen de la sesión y empieza otra limpia',
      })
    } catch {
      // sin /relevo el panel y el resto siguen funcionando
    }
    try {
      await $.command.register({
        name: 'agentes-informe',
        description: 'Guarda el historial de agentes como informe Markdown',
      })
    } catch {
      // sin /agentes-informe el botón del panel sigue funcionando
    }
    await asegurarHerramienta($)
    await asegurarTablero($).catch(() => {})
    await limpiarTablero($)
    await cargarTablero($)
    await reiniciarSiAtascada($) // una fase que quedó a medias antes de una recarga
    try {
      // Solo los inactivos: session.start salta también en recargas con agentes vivos.
      await barrerFantasmas($)
      armarReloj($, await hayActividad($))
    } catch {
      // el reloj se rearmará con el siguiente evento
    }
    await leerConfig($).catch(() => {})
    await leerAvisos($).catch(() => {})
    await leerVista($).catch(() => {})
    void refrescarGithub($)

    return next(e)
  })

  on('command.run', { command: 'agentes' }, async $ => {
    await $.ui.open({ id: PANEL, title: 'Equipo de agentes' })
    await leerConfig($).catch(() => {})
    await leerAvisos($).catch(() => {})
    await leerVista($).catch(() => {})
    await cargarTablero($)
    void refrescarGithub($)

    return { text: 'Panel de agentes abierto.' }
  })

  on('command.run', { command: 'relevo' }, async $ => {
    void iniciarRelevo($, 'comando')

    return { text: 'Pidiendo a Claude el resumen de relevo…' }
  })

  on('command.run', { command: 'agentes-informe' }, async $ => {
    const r = await exportarInforme($)

    return { text: r.ok ? `Informe guardado en ${r.ruta}` : `No se pudo guardar el informe: ${r.error}` }
  })

  // Herramienta propia: Claude entrega aquí el resumen del relevo.
  on('tool.call', { tool: 'mcp__workflow-agentes__guardar_relevo' }, async ($, e, next) => {
    try {
      const r = await atenderHerramienta($, e)
      if (r) return r
    } catch {
      // ante cualquier fallo, la llamada sigue su camino normal
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // Herramienta propia: notas compartidas entre el Director y los subagentes (también desde subagentes).
  on('tool.call', { tool: 'mcp__workflow-agentes__tablero' }, async ($, e, next) => {
    try {
      const r = await atenderTablero($, e, async agentId => {
        const tipo = (await read($, ejecuciones)).find(una => una.id === agentId)?.tipo
        return tipo ? rolDe(tipo) : 'subagente'
      })
      if (r) {
        const notas = r.notas
        if (notas) await update($, tablero, () => notas.slice(-5)).catch(() => {})
        return r.respuesta
      }
    } catch {
      // ante cualquier fallo, la llamada sigue su camino normal
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // Dos agentes activos editando el mismo archivo: aviso y marca en el árbol.
  on('tool.call', { tool: 'Edit' }, async ($, e, next) => {
    try {
      await registrarEdicion($, e.agentId, e.file_path)
    } catch {
      // el aviso nunca bloquea la edición
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Write' }, async ($, e, next) => {
    try {
      await registrarEdicion($, e.agentId, e.file_path)
    } catch {
      // el aviso nunca bloquea la escritura
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'NotebookEdit' }, async ($, e, next) => {
    try {
      await registrarEdicion($, e.agentId, e.notebook_path)
    } catch {
      // el aviso nunca bloquea la edición del notebook
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // Estado de la sesión: al quedar idle se completa el relevo (respaldo o limpieza).
  on('session.state', async ($, e, next) => {
    try {
      alCambiarEstado($, e.status)
    } catch {
      // el relevo no debe afectar a la sesión
    }
    pulsar($) // la tarjeta de Claude del escenario sigue el estado de la sesión
    return next(e)
  }).catch(($, e, next) => next(e))

  // Entrega del relevo guardado al empezar o limpiar la sesión.
  on('classic.SessionStart', async ($, e, next) => {
    const resultado = await next(e)
    if (['startup', 'resume', 'clear', 'fork'].includes(e.source)) {
      try {
        await barrerFantasmas($, true) // sesión nueva: lo que siguiera 'trabajando' ya no existe
      } catch {
        // no afecta a la entrega del relevo
      }
      // Arranque real (no una recarga del plugin): el panel se abre solo si el ajuste lo pide.
      // Sin superficie (escritorio al arrancar) queda abierto sin dibujar hasta que se conecte una.
      if (ajustesActuales().abrirPanelAlEmpezar) {
        void $.ui.open({ id: PANEL, title: 'Equipo de agentes' }).catch(() => {})
      }
    }
    try {
      const texto = await entregaPendiente($, e.source)
      if (texto === undefined) return resultado
      return { ...resultado, additionalContext: [...(resultado.additionalContext ?? []), texto] }
    } catch {
      return resultado
    }
  }).catch(($, e, next) => next(e))

  // Escritorio y VS Code conectan su superficie después de SessionStart: ahí sale el aviso del relevo.
  on('session.attach', async ($, e, next) => {
    const r = await next(e)
    try {
      await alConectarSuperficie($, e.surface)
    } catch {
      // el aviso es secundario
    }
    return r
  }).catch(($, e, next) => next(e))

  // Por si la superficie nunca anuncia su conexión: el primer mensaje del usuario saca el aviso.
  on('prompt.submit', async ($, e, next) => {
    const r = await next(e)
    void alEnviarPrompt($).catch(() => {})
    return r
  }).catch(($, e, next) => next(e))

  // Esfuerzo por rol: solo se toca `effort` (nunca `model`: agent.spawn lo trataría como explícito).
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    let salida = e
    try {
      const tipo = e.subagent_type
      if (tipo !== undefined && tipo !== 'fork' && rolDelPlugin(tipo)) {
        const config = await leerConfig($)
        const d = decidirEsfuerzo({ config, tipo, pedido: e.effort })
        if (d.effort) salida = { ...e, effort: d.effort }
        esfuerzosPendientes.set(e.tool_use_id, { esfuerzo: d.effort ?? e.effort, origen: d.origen, config })
        while (esfuerzosPendientes.size > MAX_PENDIENTES) {
          const vieja = esfuerzosPendientes.keys().next().value
          if (vieja === undefined) break
          esfuerzosPendientes.delete(vieja)
        }
      }
    } catch {
      salida = e // un fallo aquí nunca bloquea el lanzamiento
    }
    return next(salida)
  }).catch(($, e, next) => next(e))

  // Inicio de un subagente: lo apuntamos como "trabajando".
  on('agent.spawn', async ($, e, next) => {
    const pendiente = esfuerzosPendientes.get(e.tool_use_id)
    esfuerzosPendientes.delete(e.tool_use_id)
    let config: ConfigModelos | undefined = pendiente?.config
    if (!config) {
      try {
        config = await leerConfig($)
      } catch {
        // sin configuración se lanza con lo que traiga
      }
    }
    const d = config
      ? decidirModelo({ config, tipo: e.subagentType, pedido: e.model, fork: e.fork, resume: !!e.resume })
      : {}
    // Contexto del tablero solo para agentes del plugin y nunca al reanudar (se ignoraría el cambio).
    // El panel y el coste siguen midiendo e.prompt, el encargo original del Director.
    let salida = d.model ? { ...e, model: d.model } : e
    if (e.subagentType.startsWith(PREFIJO) && !e.resume && typeof e.prompt === 'string') {
      salida = { ...salida, prompt: await conContexto($, e.prompt) }
    }
    const lanzado = await next(salida)
    // Solo el esfuerzo que tool.call dejó anotado: sin él no se muestra ninguno.
    const esfuerzo = pendiente?.esfuerzo
    const origenEsfuerzo = pendiente?.origen
    const origenModelo: 'panel' | 'pedido' | undefined =
      e.model !== undefined
        ? 'pedido'
        : d.model && lanzado.model && modeloCorto(lanzado.model) === d.model
          ? 'panel'
          : undefined
    if (lanzado.agentId) {
      olvidarAvisos(lanzado.agentId)
      await barrerFantasmas($)
      const inicio = await $.clock.now()
      const ejecucion: EjecucionAgente = {
        id: lanzado.agentId,
        tipo: e.subagentType,
        descripcion: e.description,
        encargo: primeraLinea(e.prompt, 160),
        modelo: lanzado.model,
        ...(origenModelo ? { origenModelo } : {}),
        ...(esfuerzo !== undefined ? { esfuerzo: String(esfuerzo) } : {}),
        ...(origenEsfuerzo ? { origenEsfuerzo } : {}),
        ...(e.prompt !== undefined ? { largoEncargo: e.prompt.length } : {}),
        estado: 'trabajando',
        padre: e.parentAgentId,
        ...(e.workflow ? { workflow: true as const } : {}),
        inicio,
        tokens: { entrada: 0, salida: 0, lecturaCache: 0, escrituraCache: 0 },
        costeUsd: 0,
        precioAproximado: false,
      }
      await update($, ejecuciones, lista => {
        // Un agente reanudado conserva su id: se reutiliza su entrada (con los tokens y el
        // coste ya acumulados) en vez de añadir otra, que haría sumar cada turno dos veces.
        const previa = lista.find(una => una.id === ejecucion.id)
        if (!previa) return [...lista, ejecucion].slice(-MAX_HISTORIAL)
        const reanudada: EjecucionAgente = {
          ...ejecucion,
          tokens: previa.tokens,
          costeUsd: previa.costeUsd,
          precioAproximado: previa.precioAproximado,
          ...(previa.alertaCoste ? { alertaCoste: previa.alertaCoste } : {}),
          ...(previa.opusDeMas ? { opusDeMas: previa.opusDeMas } : {}),
        }
        return [...lista.filter(una => una.id !== ejecucion.id), reanudada].slice(-MAX_HISTORIAL)
      })
      // El panel se abre solo la primera vez que trabaja un agente del workflow.
      if (e.subagentType.startsWith(PREFIJO)) {
        void $.ui.open({ id: PANEL, title: 'Equipo de agentes' })
      }
      repintarEn($, SOBRE_MS)
      armarReloj($, true)
    }

    return lanzado
  }).catch(($, e, next) => next(e)) // si el panel falla, el agente se lanza igual

  // Fin de un subagente: su informe dice si terminó, falló o se detuvo.
  on('agent.report', async ($, e, next) => {
    const fin = await $.clock.now()
    const texto = e.text ?? ''
    const director = esDirector(e.subagentType)
    const preguntando = e.status === 'completed' && esPregunta(texto, director)
    const pregunta = preguntando ? extraerPregunta(texto, 160, director) : undefined
    const estado: EstadoAgente = preguntando ? 'preguntando' : ESTADO_INFORME[e.status]
    await update($, ejecuciones, lista =>
      lista.map(una =>
        una.id === e.agentId
          ? una.sinInforme
            ? (() => {
                // informe tardío de un agente que se dio por perdido: vale el fin real
                const { sinInforme: _, ...resto } = una
                return { ...resto, estado, fin, ...(pregunta !== undefined ? { pregunta } : {}) }
              })()
            : { ...una, estado, fin: una.fin ?? fin, ...(pregunta !== undefined ? { pregunta } : {}) }
          : una,
      ),
    )

    await podarColisiones($)
    repintarEn($, DESPEDIDA_MS)
    armarReloj($, await hayActividad($))

    try {
      const motivo = motivoAviso(e.subagentType, estado, director)
      if (motivo) {
        const una = (await read($, ejecuciones)).find(u => u.id === e.agentId)
        void lanzarAviso(
          $,
          e.agentId,
          motivo,
          nombreAgente(e.subagentType),
          pregunta ?? (una?.descripcion || una?.encargo),
        )
      }
    } catch {
      // el aviso nunca retrasa ni rompe el informe
    }

    return next(e)
  }).catch(($, e, next) => next(e)) // si el panel falla, el informe llega igual

  // Al acabar la sesión no se deja ningún timer vivo.
  on('session.end', async ($, e, next) => {
    reiniciarTemporizadores()
    reiniciarAlFinalizarSesion() // conserva enfriamiento, herramienta y una limpieza en curso
    await reiniciarColisiones($)
    const r = await next(e)
    // 'unload': solo se desactiva el plugin y los agentes siguen vivos, no se barre.
    if (e.reason !== 'unload') {
      try {
        // Con poco presupuesto se omite el barrido: ya se ha pasado el evento.
        if ((next.budget?.remainingMs ?? Infinity) > 300) {
          await barrerFantasmas($, true) // al acabar la sesión nadie sigue trabajando
        }
      } catch {
        // no debe impedir el cierre
      }
    }

    return r
  }).catch(($, e, next) => next(e))

  // Cada medida de la sesión (contexto, límites) repinta la sección "Uso".
  on('session.measure', async ($, e, next) => {
    await update($, pulso, n => n + 1)
    await evaluarRelevo($)

    return next(e)
  }).catch(($, e, next) => next(e))

  // Señal de vida de un subagente: cada paso de su bucle (como mucho una marca por minuto).
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e) // la petición al modelo no espera a la marca
    if (e.agentId) {
      await marcarActividad($ as Dolar, e.agentId)
      try {
        await alertaEnVivo($ as Dolar, e.agentId, r.usage)
      } catch {
        // la alerta en vivo nunca afecta al paso
      }
    }
    return r
  })

  // Fin de la ejecución de un subagente (un único turn.complete, al final): sumamos sus tokens y
  // su coste estimado. Un agente de Workflow no envía agent.report, así que este es su final.
  on('turn.complete', async ($, e, next) => {
    const uso = e.usage
    const id = e.agentId
    if (id) {
      const previa = (await read($, ejecuciones)).find(una => una.id === id)
      if (!previa) return next(e)
      let ahora: number | undefined
      try {
        ahora = await $.clock.now()
      } catch {
        // sin reloj no se marca actividad
      }
      const cierraWorkflow = ahora !== undefined && !!previa.workflow && previa.estado === 'trabajando'
      const estadoFinal: EstadoAgente =
        e.isAborted || e.reason === 'aborted' ? 'detenido' : e.reason === 'answer' ? 'completado' : 'fallido'
      const coste = uso ? costeEstimado(uso.model, uso) : undefined
      costeEnVivo.delete(id) // desde aquí el coste real ya está en costeUsd
      const cambio: { nivel?: NivelAlerta; opus?: boolean; nombre: string; usd: number; salida: number } = {
        nombre: '',
        usd: 0,
        salida: 0,
      }
      await update($, ejecuciones, lista =>
        lista.map(una => {
          if (una.id !== id) return una
          cambio.nivel = undefined
          cambio.opus = false
          let base: EjecucionAgente = una
          if (ahora !== undefined && una.estado === 'trabajando') {
            base = { ...una, ultimaActividad: ahora }
            if (una.workflow) base = { ...base, estado: estadoFinal, fin: ahora }
          }
          if (!uso) return base
          const nuevoCoste = una.costeUsd + (coste?.usd ?? 0)
          const salida = una.tokens.salida + uso.output_tokens
          cambio.nivel = subeAlerta(una.alertaCoste, nuevoCoste, ajustesActuales().costeAvisoUsd, ajustesActuales().costeAlertaUsd)
          if (!una.opusDeMas) {
            cambio.opus = esOpusParaPoco({
              modelo: una.modelo ?? uso.model,
              tipo: una.tipo,
              salida,
              largoEncargo: una.largoEncargo,
              origenModelo: una.origenModelo,
            })
          }
          cambio.nombre = nombreAgente(una.tipo)
          cambio.usd = nuevoCoste
          cambio.salida = salida
          return {
            ...base,
            tokens: {
              entrada: una.tokens.entrada + uso.input_tokens,
              salida,
              lecturaCache: una.tokens.lecturaCache + uso.cache_read_input_tokens,
              escrituraCache: una.tokens.escrituraCache + uso.cache_creation_input_tokens,
            },
            costeUsd: nuevoCoste,
            precioAproximado: una.precioAproximado || !coste?.exacto,
            ...(cambio.nivel ? { alertaCoste: cambio.nivel } : {}),
            ...(cambio.opus ? { opusDeMas: true as const } : {}),
          }
        }),
      )
      if (cambio.nivel) avisar($, textoAlertaCoste(cambio.nombre, cambio.usd, cambio.nivel))
      if (cambio.opus) avisar($, textoOpusParaPoco(cambio.nombre, cambio.salida))
      if (cierraWorkflow) {
        await podarColisiones($)
        repintarEn($, DESPEDIDA_MS)
        armarReloj($, await hayActividad($))
      }
    }

    const r = await next(e)
    if (!id) void refrescarGithub($) // turno del agente principal: puede haber cambiado git
    return r
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const el = $.ui.resolve(e)
    const { Box, Text, Button, Link } = el
    const Svg = e.surface !== 'terminal' && 'Svg' in el ? el.Svg : undefined
    await read($, pulso) // suscribe el panel a los repintados
    const lista = await read($, ejecuciones)
    const ahora = await $.clock.now()
    const arbol = construirArbol(lista, ahora)
    const lineas = lineasArbol(arbol)
    const { director } = arbol
    const terminados = lista.filter(una => una.estado !== 'trabajando')
    const porAgente = agruparPorAgente(lista)
    const total = sumar(lista)
    const ahorro = ahorroFrenteAOpus(lista)
    const medida = await $.session.usage()
    const sesion = medida.cost
    const uso = filasUso(medida, ahora, ajustesActuales())
    const { fase, ruta } = await read($, relevo) // solo lectura: render nunca escribe estado
    const filaContexto = uso.find(f => f.etiqueta === 'Contexto')
    const nivelContexto = filaContexto?.nivel ?? 'normal'
    const config = normalizarConfig(await read($, modelos))
    const abierto = await read($, modelosAbierto)
    const prefs = normalizarAvisos(await read($, avisos))
    const estadoGithub = await read($, github)
    const githubDesplegado = await read($, githubAbierto)
    const lineasGh = githubDesplegado && estadoGithub ? lineasGithub(estadoGithub) : []
    const nCambiados = cambiados(config)
    const todasLasNotas = await read($, tablero)
    const notasTablero: Nota[] = todasLasNotas.slice(-5).reverse()
    const tableroDesplegado = await read($, tableroAbierto)
    const enColision = await read($, colisiones)
    const prefsVista = normalizarVista(await read($, vista))
    let escena: DatosEscena | undefined
    if (Svg && prefsVista.modo === 'escenario') {
      let modeloClaude: string | undefined
      try {
        modeloClaude = modeloCorto(await $.session.model())
      } catch {
        // sin modelo la tarjeta de Claude sale sin él
      }
      escena = datosEscena({
        lista,
        ahora,
        estilo: prefsVista.personajes,
        colisiones: enColision,
        notas: [...notasTablero].reverse(),
        totalNotas: todasLasNotas.length,
        estado: estadoSesion(),
        modeloClaude,
        inicioSesion: medida.startedAt || undefined,
      })
      Object.assign(escena, medidaEscena(e.props?.bodyColumns ?? e.viewport?.columns))
    }
    const filas = Math.max(
      3,
      (e.viewport?.rows ?? 30) -
        16 -
        (uso.length + 2) -
        2 -
        1 -
        lineas.length * 2 -
        porAgente.length -
        (ahorro ? 1 : 0) -
        (abierto ? ROLES.length + 4 : 2) -
        (githubDesplegado ? lineasGh.length + 2 : 2) -
        (tableroDesplegado ? Math.max(1, notasTablero.length) + 2 : 2) -
        2,
    )

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Text bold>Uso · {horaCorta(ahora)}</Text>
          {uso.map(fila => {
            const aviso = fila.etiqueta === 'Contexto' ? avisoContexto(fila.nivel, fase) : ''
            const detalle = aviso === '' ? fila.detalle : `${fila.detalle ? `${fila.detalle} · ` : ''}${aviso}`
            return (
            <Text
              key={`uso-${fila.etiqueta}`}
              mono
              wrap="truncate-end"
              color={fila.pct === undefined ? undefined : COLOR_NIVEL[fila.nivel]}
              dimColor={fila.pct === undefined}
            >
              {fila.pct === undefined
                ? `${fila.etiqueta} · ${fila.detalle}`
                : `${fila.etiqueta} ${barra(fila.pct)} ${Math.round(fila.pct)}%${detalle ? ` · ${detalle}` : ''}`}
            </Text>
            )
          })}
        </Box>

        {fase === 'inactivo' ? (
          <Box key="relevo" flexDirection="row">
            <Button
              key="relevo-boton"
              hotkey="r"
              variant={nivelContexto === 'normal' ? 'secondary' : 'primary'}
              onPress={() => {
                void iniciarRelevo($, 'boton')
              }}
            >
              Relevo: resumir y empezar sesión limpia
            </Button>
          </Box>
        ) : (
          <Text key="relevo-estado" wrap="truncate-end" dimColor={fase !== 'guardado'}>
            {fase === 'guardado' ? `relevo guardado en ${ruta ?? '(sin ruta)'}` : 'guardando relevo…'}
          </Text>
        )}

        <Box key="informe" flexDirection="row">
          <Button
            key="informe-boton"
            variant="secondary"
            onPress={() => {
              void exportarInforme($)
            }}
          >
            Informe: guardar historial en Markdown
          </Button>
        </Box>

        <Box flexDirection="column">
          <Box key="ahora-cabecera" flexDirection="row" gap={1}>
            <Text bold>Ahora</Text>
            {Svg && (
              <Button
                key="vista-modo"
                variant="secondary"
                onPress={() => {
                  void cambiarVista($ as Dolar, 'modo')
                }}
              >
                {etiquetaVista(prefsVista, 'modo')}
              </Button>
            )}
            {escena && (
              <Button
                key="vista-personajes"
                variant="secondary"
                onPress={() => {
                  void cambiarVista($ as Dolar, 'personajes')
                }}
              >
                {etiquetaVista(prefsVista, 'personajes')}
              </Button>
            )}
          </Box>
          {escena && Svg ? (
            <Svg
              key="escena"
              source={escenaSvg(escena)}
              alt={altEscena(escena)}
              width={tamanoEscena(escena).ancho}
              height={tamanoEscena(escena).alto}
              isInteractive
            />
          ) : (
            <Box key="arbol" flexDirection="column">
            <Box key="raiz" flexDirection="row" gap={1}>
              <Box flexDirection="column">
                <Text mono dimColor>{' '}</Text>
                <Text mono dimColor>{prefijoDetalleRaiz(arbol)}</Text>
              </Box>
              {figuraNodo(
                { Box, Text, Svg },
                'raiz',
                'director',
                arbol.directorFase,
                director || arbol.directorFase !== 'reposo' ? ESTILOS.director!.color : GRIS,
                nombreAgente(`${PREFIJO}director`),
                (director ?? arbol.directorReciente)?.descripcion,
                (director ?? arbol.directorReciente)
                  ? transcurrido((director ?? arbol.directorReciente)!, arbol.directorFase, ahora)
                  : 0,
                director || arbol.directorFase !== 'reposo' ? COLOR_SVG.director : GRIS_SVG,
                (director ?? arbol.directorReciente)?.estado,
              )}
              <Box flexDirection="column">
                <Text mono wrap="truncate-end">
                  <Text
                    key="raiz-nombre"
                    bold
                    color={
                      !director && arbol.directorFase === 'fallando'
                        ? 'error'
                        : director || arbol.directorReciente
                          ? ESTILOS.director!.color
                          : GRIS
                    }
                  >
                    {ESTILOS.director!.icono} Director
                    {arbol.directoresActivos > 1 ? ` ×${arbol.directoresActivos}` : ''}
                  </Text>
                  {!director && arbol.directorReciente && arbol.directorFase === 'fallando' ? (
                    <Text color="error">
                      {` · ${arbol.directorReciente.estado === 'detenido' ? 'se detuvo' : 'falló'} ✗ · ${duracion((arbol.directorReciente.fin ?? arbol.directorReciente.inicio) - arbol.directorReciente.inicio)}`}
                    </Text>
                  ) : (
                    <Text dimColor>
                      {director
                        ? ` · ${etiquetaModelo(director)} · desde ${hora(director.inicio)} · ${consumo(director)}`
                        : arbol.directorReciente && arbol.directorFase === 'entregando'
                          ? ` · entregó ✓ · ${duracion((arbol.directorReciente.fin ?? arbol.directorReciente.inicio) - arbol.directorReciente.inicio)}`
                          : arbol.directorReciente
                            ? ''
                            : ' · en espera'}
                    </Text>
                  )}
                  {director &&
                    marcaAlerta(director).map(m => (
                      <Text key={`raiz-alerta-${m.texto}`} color={m.color}>
                        {m.texto}
                      </Text>
                    ))}
                  {director &&
                    enColision.includes(director.id) && (
                    <Text key="raiz-colision" color="warning">
                      {' ⚠ mismo archivo'}
                    </Text>
                  )}
                  {!director && arbol.directorReciente && arbol.directorFase === 'preguntando' && (
                    <Text color={VIOLETA}>{` · pregunta: ${arbol.directorReciente.pregunta ?? ''}`}</Text>
                  )}
                </Text>
                <Text mono dimColor wrap="truncate-end">
                  {director ? director.descripcion || director.encargo : ''}
                </Text>
              </Box>
            </Box>
            {lineas.map(({ ejecucion: una, prefijo, prefijoDetalle, fase }) => {
              const estilo = estiloAgente(una.tipo)
              const entrega = fase === 'entregando'
              const pregunta = fase === 'preguntando'
              const falla = fase === 'fallando'
              return (
                <Box key={`nodo-${una.id}`} flexDirection="row" gap={1}>
                  <Box flexDirection="column">
                    <Text mono dimColor>{prefijo}</Text>
                    <Text mono dimColor>{prefijoDetalle}</Text>
                  </Box>
                  {figuraNodo(
                    { Box, Text, Svg },
                    `nodo-${una.id}`,
                    rolDe(una.tipo),
                    fase,
                    estilo.color,
                    nombreAgente(una.tipo),
                    una.descripcion || una.encargo,
                    transcurrido(una, fase, ahora),
                    undefined,
                    una.estado,
                  )}
                  <Box flexDirection="column">
                    <Text mono wrap="truncate-end">
                      <Text
                        key={`nodo-${una.id}-nombre`}
                        bold
                        color={pregunta ? VIOLETA : falla ? 'error' : estilo.color}
                      >
                        {entrega ? '→' : pregunta ? '?' : falla ? '✗' : estilo.icono} {nombreAgente(una.tipo)}
                      </Text>
                      {entrega ? (
                        <Text dimColor>
                          {` · entregado ✓ · ${duracion((una.fin ?? una.inicio) - una.inicio)}`}
                        </Text>
                      ) : pregunta ? (
                        <Text color={VIOLETA}>{` · pregunta: ${una.pregunta ?? ''}`}</Text>
                      ) : falla ? (
                        <Text color="error">
                          {` · ${una.estado === 'detenido' ? 'se detuvo' : 'falló'} · ${duracion((una.fin ?? una.inicio) - una.inicio)}`}
                        </Text>
                      ) : (
                        <Text dimColor>
                          {` · ${etiquetaModelo(una)} · desde ${hora(una.inicio)} · ${consumo(una)}`}
                        </Text>
                      )}
                      {!entrega &&
                        !pregunta &&
                        !falla &&
                        marcaAlerta(una).map(m => (
                          <Text key={`nodo-${una.id}-alerta-${m.texto}`} color={m.color}>
                            {m.texto}
                          </Text>
                        ))}
                      {una.estado === 'trabajando' && enColision.includes(una.id) && (
                        <Text key={`nodo-${una.id}-colision`} color="warning">
                          {' ⚠ mismo archivo'}
                        </Text>
                      )}
                    </Text>
                    <Text mono dimColor wrap="truncate-end">
                      {una.descripcion || una.encargo}
                    </Text>
                  </Box>
                </Box>
              )
            })}
            </Box>
          )}
        </Box>

        <Box flexDirection="column">
          <Text bold>Historial</Text>
          {terminados.length === 0 && <Text dimColor>Aún no ha terminado ningún agente.</Text>}
          {terminados
            .slice(-filas)
            .reverse()
            .map(una => (
              <Text key={`hist-${una.id}`}>
                <Text color={COLOR[una.estado]}>{ICONO[una.estado]} </Text>
                <Text>{nombreAgente(una.tipo)}</Text>
                <Text dimColor>
                  {' '}
                  · {una.descripcion || una.encargo} ·{' '}
                  {duracion((una.fin ?? una.inicio) - una.inicio)} · {consumo(una)}
                  {una.sinInforme ? ' · sin informe' : ''}
                </Text>
                {marcaAlerta(una).map(m => (
                  <Text key={`hist-${una.id}-alerta-${m.texto}`} color={m.color}>
                    {m.texto}
                  </Text>
                ))}
              </Text>
            ))}
        </Box>

        <Box flexDirection="column">
          <Text bold>Tokens y coste</Text>
          {porAgente.length === 0 && <Text dimColor>Sin consumo todavía.</Text>}
          {porAgente.map(grupo => (
            <Text key={`gasto-${grupo.tipo}`}>
              <Text>{nombreAgente(grupo.tipo)}</Text>
              <Text dimColor>
                {' '}
                · {grupo.veces}× · {consumo(grupo)}
              </Text>
            </Text>
          ))}
          <Text>
            <Text bold>Total agentes</Text>
            <Text dimColor> · {consumo(total)}</Text>
          </Text>
          {ahorro && (
            <Text key="ahorro" color={ahorro.ahorro >= 0.005 ? 'success' : undefined} dimColor={ahorro.ahorro < 0.005}>
              {textoAhorro(ahorro)}
            </Text>
          )}
          {sesion && (
            <Text dimColor>
              Sesión completa según Claude Code: ~{dolares(sesion.usd)}
            </Text>
          )}
          <Text dimColor>
            Costes estimados con precios públicos de la API
            {total.precioAproximado ? ' (algún modelo con precio aproximado)' : ''}. La
            factura real es la que manda.
          </Text>
        </Box>

        <Box flexDirection="column">
          <Box key="github-cabecera" flexDirection="row">
            <Button
              key="github-plegar"
              variant="secondary"
              onPress={() => {
                void update($, githubAbierto, v => !v).catch(() => {})
              }}
            >
              {cabeceraGithub(estadoGithub, githubDesplegado)}
            </Button>
          </Box>
          {githubDesplegado && (
            <Box flexDirection="column">
              {lineasGh.map(l =>
                l.href ? (
                  <Link key={`github-${l.clave}`} href={l.href}>
                    {l.texto}
                  </Link>
                ) : (
                  <Text key={`github-${l.clave}`} color={l.color} dimColor={l.dim} wrap="truncate-end">
                    {l.texto}
                  </Text>
                ),
              )}
            </Box>
          )}
        </Box>

        <Box flexDirection="column">
          <Box key="tablero-cabecera" flexDirection="row">
            <Button
              key="tablero-plegar"
              variant="secondary"
              onPress={() => {
                void update($, tableroAbierto, v => !v).catch(() => {})
              }}
            >
              {`Tablero${notasTablero.length > 0 ? ` (${notasTablero.length})` : ''} ${tableroDesplegado ? '▾' : '▸'}`}
            </Button>
          </Box>
          {tableroDesplegado && (
            <Box flexDirection="column">
              {notasTablero.length === 0 && <Text dimColor>Sin notas todavía.</Text>}
              {notasTablero.map(nota => (
                <Text key={`tablero-${nota.id}`} wrap="truncate-end">
                  <Text bold>{nota.autor}</Text>
                  <Text dimColor>{` · ${horaNota(nota.ts)} · `}</Text>
                  <Text>{recortar(nota.texto, 120)}</Text>
                  {nota.archivos && nota.archivos.length > 0 && (
                    <Text dimColor>{` (${recortar(nota.archivos.join(', '), 80)})`}</Text>
                  )}
                </Text>
              ))}
            </Box>
          )}
        </Box>

        <Box flexDirection="column">
          <Box key="modelos-cabecera" flexDirection="row">
            <Button
              key="modelos-plegar"
              variant="secondary"
              onPress={() => {
                void update($, modelosAbierto, v => !v).catch(() => {})
              }}
            >
              {`Modelos${nCambiados > 0 ? ` (${nCambiados} cambiados)` : ''} ${abierto ? '▾' : '▸'}`}
            </Button>
          </Box>
          {abierto && (
            <Box flexDirection="column">
              {ROLES.map(rol => {
                const ajuste = config.roles[rol]
                return (
                  <Box key={`modelos-fila-${rol}`} flexDirection="row" gap={1}>
                    <Text mono>{nombreAgente(`${PREFIJO}${rol}`).padEnd(12)}</Text>
                    <Button
                      key={`modelo-${rol}`}
                      variant={ajuste?.modelo ? 'primary' : 'secondary'}
                      onPress={() => {
                        void cambiarAjuste($ as Dolar, rol, 'modelo')
                      }}
                    >
                      {etiquetaBoton('modelo', rol, ajuste)}
                    </Button>
                    <Button
                      key={`esfuerzo-${rol}`}
                      variant={ajuste?.esfuerzo ? 'primary' : 'secondary'}
                      onPress={() => {
                        void cambiarAjuste($ as Dolar, rol, 'esfuerzo')
                      }}
                    >
                      {etiquetaBoton('esfuerzo', rol, ajuste)}
                    </Button>
                  </Box>
                )
              })}
              <Box key="modelos-pie" flexDirection="row">
                <Button
                  key="modelos-restablecer"
                  variant="secondary"
                  onPress={() => {
                    void restablecer($ as Dolar)
                  }}
                >
                  Restablecer
                </Button>
              </Box>
              <Text dimColor wrap="truncate-end">
                Se aplica desde el siguiente agente lanzado. Si Claude pide un modelo o esfuerzo concreto, gana el suyo.
              </Text>
            </Box>
          )}
        </Box>

        <Box key="avisos" flexDirection="row" gap={1}>
          <Text>Avisos</Text>
          <Button
            key="avisos-sonido"
            variant={prefs.sonido ? 'primary' : 'secondary'}
            onPress={() => {
              void cambiarAviso($ as Dolar, 'sonido')
            }}
          >
            {`Sonido: ${prefs.sonido ? 'sí' : 'no'}`}
          </Button>
          <Button
            key="avisos-notificaciones"
            variant={prefs.notificaciones ? 'primary' : 'secondary'}
            onPress={() => {
              void cambiarAviso($ as Dolar, 'notificaciones')
            }}
          >
            {`Notificaciones: ${prefs.notificaciones ? 'sí' : 'no'}`}
          </Button>
        </Box>
      </Box>
    )
  })
}
