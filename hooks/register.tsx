import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { EjecucionAgente, EstadoAgente } from '../types'
import { costeEstimado, dolares, tokensCorto } from './precios'

const PANEL = 'workflow-agentes'
const PREFIJO = 'workflow-agentes:'
const MAX_HISTORIAL = 200

// Cambia la etiqueta si cambian los campos de EjecucionAgente: así se descarta
// lo que guardó una versión anterior, que sobrevive a una recarga.
const ejecuciones = atom(
  { plugin: 'workflow-agentes', key: 'ejecuciones' } as const,
  [],
  { shape: 'ejecuciones-2' },
)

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

const ICONO: Record<EstadoAgente, string> = {
  trabajando: '●',
  completado: '✓',
  fallido: '✗',
  detenido: '■',
}

const COLOR: Record<EstadoAgente, string> = {
  trabajando: 'claude',
  completado: 'success',
  fallido: 'error',
  detenido: 'warning',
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

export type NodoArbol = { ejecucion: EjecucionAgente; hijos: NodoArbol[] }
export type Arbol = {
  director?: EjecucionAgente
  directoresActivos: number
  hijos: NodoArbol[]
}

/** Árbol de los agentes que trabajan: Director en la raíz y cada uno bajo su padre activo. */
export function construirArbol(lista: readonly EjecucionAgente[]): Arbol {
  const activos = lista.filter(una => una.estado === 'trabajando')
  const directores = activos.filter(una => esDirector(una.tipo))
  const director = directores.reduce<EjecucionAgente | undefined>(
    (mejor, una) => (!mejor || una.inicio >= mejor.inicio ? una : mejor),
    undefined,
  )
  const otros = activos
    .filter(una => !esDirector(una.tipo))
    .sort((a, b) => a.inicio - b.inicio)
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

  const nodos = new Map(otros.map(una => [una.id, { ejecucion: una, hijos: [] } as NodoArbol]))
  const raiz: NodoArbol[] = []
  for (const una of otros) {
    const nodo = nodos.get(una.id)!
    const padre = padreDe(una)
    if (padre) nodos.get(padre.id)!.hijos.push(nodo)
    else raiz.push(nodo)
  }
  return { director, directoresActivos: directores.length, hijos: raiz }
}

export type LineaArbol = { ejecucion: EjecucionAgente; prefijo: string; prefijoDetalle: string }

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
      })
      visitar(nodo.hijos, rama)
    })
  }
  visitar(arbol.hijos, '')
  return salida
}

const ESTADO_INFORME: Record<'completed' | 'failed' | 'stopped', EstadoAgente> = {
  completed: 'completado',
  failed: 'fallido',
  stopped: 'detenido',
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'agentes',
      description: 'Abre el panel del equipo de agentes (actividad e historial)',
    })

    return next(e)
  })

  on('command.run', { command: 'agentes' }, async $ => {
    await $.ui.open({ id: PANEL, title: 'Equipo de agentes' })

    return { text: 'Panel de agentes abierto.' }
  })

  // Inicio de un subagente: lo apuntamos como "trabajando".
  on('agent.spawn', async ($, e, next) => {
    const lanzado = await next(e)
    if (lanzado.agentId) {
      const inicio = await $.clock.now()
      const ejecucion: EjecucionAgente = {
        id: lanzado.agentId,
        tipo: e.subagentType,
        descripcion: e.description,
        encargo: primeraLinea(e.prompt, 160),
        modelo: lanzado.model,
        estado: 'trabajando',
        padre: e.parentAgentId,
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
    }

    return lanzado
  }).catch(($, e, next) => next(e)) // si el panel falla, el agente se lanza igual

  // Fin de un subagente: su informe dice si terminó, falló o se detuvo.
  on('agent.report', async ($, e, next) => {
    const fin = await $.clock.now()
    const estado = ESTADO_INFORME[e.status]
    await update($, ejecuciones, lista =>
      lista.map(una =>
        una.id === e.agentId ? { ...una, estado, fin: una.fin ?? fin } : una,
      ),
    )

    return next(e)
  }).catch(($, e, next) => next(e)) // si el panel falla, el informe llega igual

  // Fin de cada turno de un subagente: sumamos sus tokens y su coste estimado.
  on('turn.complete', async ($, e, next) => {
    const uso = e.usage
    if (e.agentId && uso) {
      const coste = costeEstimado(uso.model, uso)
      await update($, ejecuciones, lista =>
        lista.map(una =>
          una.id === e.agentId
            ? {
                ...una,
                tokens: {
                  entrada: una.tokens.entrada + uso.input_tokens,
                  salida: una.tokens.salida + uso.output_tokens,
                  lecturaCache: una.tokens.lecturaCache + uso.cache_read_input_tokens,
                  escrituraCache:
                    una.tokens.escrituraCache + uso.cache_creation_input_tokens,
                },
                costeUsd: una.costeUsd + (coste?.usd ?? 0),
                precioAproximado: una.precioAproximado || !coste?.exacto,
              }
            : una,
        ),
      )
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const lista = await read($, ejecuciones)
    const arbol = construirArbol(lista)
    const lineas = lineasArbol(arbol)
    const { director } = arbol
    const terminados = lista.filter(una => una.estado !== 'trabajando')
    const porAgente = agruparPorAgente(lista)
    const total = sumar(lista)
    const sesion = (await $.session.usage()).cost
    const filas = Math.max(
      3,
      (e.viewport?.rows ?? 30) - 14 - (director ? 1 : 0) - lineas.length * 2 - porAgente.length,
    )

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Text bold>Ahora</Text>
          <Box flexDirection="column">
            <Text mono wrap="truncate-end">
              <Text
                key="raiz-nombre"
                bold
                color={director ? ESTILOS.director!.color : GRIS}
              >
                {ESTILOS.director!.icono} Director
                {arbol.directoresActivos > 1 ? ` ×${arbol.directoresActivos}` : ''}
              </Text>
              <Text dimColor>
                {director
                  ? ` · ${modeloCorto(director.modelo)} · desde ${hora(director.inicio)} · ${consumo(director)}`
                  : ' · en espera'}
              </Text>
            </Text>
            {director && (
              <Text mono dimColor wrap="truncate-end">
                {prefijoDetalleRaiz(arbol)}
                {director.descripcion || director.encargo}
              </Text>
            )}
          </Box>
          {lineas.map(({ ejecucion: una, prefijo, prefijoDetalle }) => {
            const estilo = estiloAgente(una.tipo)
            return (
              <Box key={`nodo-${una.id}`} flexDirection="column">
                <Text mono wrap="truncate-end">
                  <Text dimColor>{prefijo}</Text>
                  <Text key={`nodo-${una.id}-nombre`} bold color={estilo.color}>
                    {estilo.icono} {nombreAgente(una.tipo)}
                  </Text>
                  <Text dimColor>
                    {` · ${modeloCorto(una.modelo)} · desde ${hora(una.inicio)} · ${consumo(una)}`}
                  </Text>
                </Text>
                <Text mono dimColor wrap="truncate-end">
                  {prefijoDetalle}
                  {una.descripcion || una.encargo}
                </Text>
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
