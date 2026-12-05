import { atom, read, update } from 'claude-code'
import type {
  AgentInfo,
  AgentStatus,
  BoxProps,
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
import { DESPEDIDA_MS, SOBRE_MS, cerrarFantasmas, faseAgente, transcurrido } from './fases'
import type { Fase } from './fases'
import { esPregunta, extraerPregunta } from './preguntas'
import { costeEstimado, dolares, tokensCorto } from './precios'
import {
  alCambiarEstado,
  asegurarHerramienta,
  atenderHerramienta,
  entregaPendiente,
  evaluarRelevo,
  iniciarRelevo,
  reiniciarAlFinalizarSesion,
  reiniciarSiAtascada,
} from './relevo-flujo'
import { avisoContexto } from './relevo'
import { COLOR_NIVEL, barra, filasUso, horaCorta } from './uso'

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

// Contador que se incrementa para que el panel se repinte (timers y medidas de sesión).
const pulso = atom({ plugin: 'workflow-agentes', key: 'pulso' } as const, 0)

type Dolar = StateDollar & {
  clock: { now: () => Promise<number>; after: TimerCall; every: TimerCall }
  agent: { list: () => Promise<AgentInfo[]> }
}

// Timers del módulo: los que esperan a una animación y el reloj de los minutos.
const pendientes = new Set<Timer>()
let reloj: Timer | undefined
/** Sube en cada armarReloj con actividad; un tick que empezó antes no debe parar el reloj. */
let generacionReloj = 0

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
async function barrerFantasmas($: Dolar, todos = false): Promise<void> {
  try {
    const lista = await read($, ejecuciones)
    if (!lista.some(una => una.estado === 'trabajando')) return
    const ahora = await $.clock.now()
    const estados = todos ? undefined : await estadosMotor($)
    if (cerrarFantasmas(lista, ahora, todos, estados) === undefined) return
    await update($, ejecuciones, l => cerrarFantasmas(l, ahora, todos, estados) ?? l)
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
  ultimaMarca.clear()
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

/** Alias corto del modelo: "claude-sonnet-5-5" → "sonnet". */
export function modeloCorto(modelo: string): string {
  const m = modelo.toLowerCase()
  for (const familia of ['opus', 'sonnet', 'haiku', 'fable', 'mythos']) {
    if (m.includes(familia)) return familia
  }
  return modelo
}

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

export { iniciarRelevo }

// Copia del literal que lleva el hook tool.call (el validador solo lee literales, no constantes).
// Un test comprueba que coincide con NOMBRE_HERRAMIENTA.
export const HERRAMIENTA_TOOL_CALL = 'mcp__workflow-agentes__guardar_relevo'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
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
    await asegurarHerramienta($)
    await reiniciarSiAtascada($) // una fase que quedó a medias antes de una recarga
    try {
      // Solo los inactivos: session.start salta también en recargas con agentes vivos.
      await barrerFantasmas($)
      armarReloj($, await hayActividad($))
    } catch {
      // el reloj se rearmará con el siguiente evento
    }

    return next(e)
  })

  on('command.run', { command: 'agentes' }, async $ => {
    await $.ui.open({ id: PANEL, title: 'Equipo de agentes' })

    return { text: 'Panel de agentes abierto.' }
  })

  on('command.run', { command: 'relevo' }, async $ => {
    void iniciarRelevo($, 'comando')

    return { text: 'Pidiendo a Claude el resumen de relevo…' }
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

  // Estado de la sesión: al quedar idle se completa el relevo (respaldo o limpieza).
  on('session.state', async ($, e, next) => {
    try {
      alCambiarEstado($, e.status)
    } catch {
      // el relevo no debe afectar a la sesión
    }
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
    }
    try {
      const texto = await entregaPendiente($, e.source)
      if (texto === undefined) return resultado
      return { ...resultado, additionalContext: [...(resultado.additionalContext ?? []), texto] }
    } catch {
      return resultado
    }
  }).catch(($, e, next) => next(e))

  // Inicio de un subagente: lo apuntamos como "trabajando".
  on('agent.spawn', async ($, e, next) => {
    const lanzado = await next(e)
    if (lanzado.agentId) {
      await barrerFantasmas($)
      const inicio = await $.clock.now()
      const ejecucion: EjecucionAgente = {
        id: lanzado.agentId,
        tipo: e.subagentType,
        descripcion: e.description,
        encargo: primeraLinea(e.prompt, 160),
        modelo: lanzado.model,
        estado: 'trabajando',
        padre: e.parentAgentId,
        ...(e.workflow ? { workflow: true as const } : {}),
        inicio,
        tokens: { entrada: 0, salida: 0, lecturaCache: 0, escrituraCache: 0 },
        costeUsd: 0,
        precioAproximado: false,
      }
      await update($, ejecuciones, lista =>
        [...lista, ejecucion].slice(-MAX_HISTORIAL),
      )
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

    repintarEn($, DESPEDIDA_MS)
    armarReloj($, await hayActividad($))

    return next(e)
  }).catch(($, e, next) => next(e)) // si el panel falla, el informe llega igual

  // Al acabar la sesión no se deja ningún timer vivo.
  on('session.end', async ($, e, next) => {
    reiniciarTemporizadores()
    reiniciarAlFinalizarSesion() // conserva enfriamiento, herramienta y una limpieza en curso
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
    if (e.agentId) await marcarActividad($ as Dolar, e.agentId)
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
      await update($, ejecuciones, lista =>
        lista.map(una => {
          if (una.id !== id) return una
          let base: EjecucionAgente = una
          if (ahora !== undefined && una.estado === 'trabajando') {
            base = { ...una, ultimaActividad: ahora }
            if (una.workflow) base = { ...base, estado: estadoFinal, fin: ahora }
          }
          if (!uso) return base
          return {
            ...base,
            tokens: {
              entrada: una.tokens.entrada + uso.input_tokens,
              salida: una.tokens.salida + uso.output_tokens,
              lecturaCache: una.tokens.lecturaCache + uso.cache_read_input_tokens,
              escrituraCache: una.tokens.escrituraCache + uso.cache_creation_input_tokens,
            },
            costeUsd: una.costeUsd + (coste?.usd ?? 0),
            precioAproximado: una.precioAproximado || !coste?.exacto,
          }
        }),
      )
      if (cierraWorkflow) {
        repintarEn($, DESPEDIDA_MS)
        armarReloj($, await hayActividad($))
      }
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const el = $.ui.resolve(e)
    const { Box, Text, Button } = el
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
    const medida = await $.session.usage()
    const sesion = medida.cost
    const uso = filasUso(medida, ahora)
    const { fase, ruta } = await read($, relevo) // solo lectura: render nunca escribe estado
    const filaContexto = uso.find(f => f.etiqueta === 'Contexto')
    const nivelContexto = filaContexto?.nivel ?? 'normal'
    const filas = Math.max(
      3,
      (e.viewport?.rows ?? 30) -
        14 -
        (uso.length + 2) -
        2 -
        1 -
        lineas.length * 2 -
        porAgente.length,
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

        <Box flexDirection="column">
          <Text bold>Ahora</Text>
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
                      ? ` · ${modeloCorto(director.modelo)} · desde ${hora(director.inicio)} · ${consumo(director)}`
                      : arbol.directorReciente && arbol.directorFase === 'entregando'
                        ? ` · entregó ✓ · ${duracion((arbol.directorReciente.fin ?? arbol.directorReciente.inicio) - arbol.directorReciente.inicio)}`
                        : arbol.directorReciente
                          ? ''
                          : ' · en espera'}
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
                        {` · ${modeloCorto(una.modelo)} · desde ${hora(una.inicio)} · ${consumo(una)}`}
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
      </Box>
    )
  })
}
