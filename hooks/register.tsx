import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { EjecucionAgente, EstadoAgente } from '../types'

const PANEL = 'workflow-agentes'
const PREFIJO = 'workflow-agentes:'
const MAX_HISTORIAL = 200

// Cambia la etiqueta si cambian los campos de EjecucionAgente: así se descarta
// lo que guardó una versión anterior, que sobrevive a una recarga.
const ejecuciones = atom(
  { plugin: 'workflow-agentes', key: 'ejecuciones' } as const,
  [],
  { shape: 'ejecuciones-1' },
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

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const lista = await read($, ejecuciones)
    const activos = lista.filter(una => una.estado === 'trabajando')
    const terminados = lista.filter(una => una.estado !== 'trabajando')
    const filas = Math.max(3, (e.viewport?.rows ?? 30) - 8 - activos.length * 2)

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Text bold>Ahora</Text>
          {activos.length === 0 && <Text dimColor>Ningún agente trabajando.</Text>}
          {activos.map(una => (
            <Box flexDirection="column">
              <Text>
                <Text color={COLOR[una.estado]}>{ICONO[una.estado]} </Text>
                <Text bold>{nombreAgente(una.tipo)}</Text>
                <Text dimColor>
                  {' '}
                  · {modeloCorto(una.modelo)} · desde {hora(una.inicio)}
                </Text>
              </Text>
              <Text dimColor>
                {'  '}
                {una.descripcion || una.encargo}
              </Text>
            </Box>
          ))}
        </Box>

        <Box flexDirection="column">
          <Text bold>Historial</Text>
          {terminados.length === 0 && <Text dimColor>Aún no ha terminado ningún agente.</Text>}
          {terminados
            .slice(-filas)
            .reverse()
            .map(una => (
              <Text>
                <Text color={COLOR[una.estado]}>{ICONO[una.estado]} </Text>
                <Text>{nombreAgente(una.tipo)}</Text>
                <Text dimColor>
                  {' '}
                  · {una.descripcion || una.encargo} ·{' '}
                  {duracion((una.fin ?? una.inicio) - una.inicio)}
                </Text>
              </Text>
            ))}
        </Box>
      </Box>
    )
  })
}
