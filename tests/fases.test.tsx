import { expect, test } from 'claude-code/testing'
import {
  DESPEDIDA_MS,
  GRACIA_MS,
  INACTIVIDAD_MAX_MS,
  PREGUNTA_MAX_MS,
  SOBRE_MS,
  cerrarFantasmas,
  esFantasma,
  faseAgente,
  preguntaVigente,
  transcurrido,
  ultimaSenal,
} from '../hooks/fases'
import { construirArbol } from '../hooks/register'
import type { EjecucionAgente } from '../types'

const P = 'workflow-agentes:'

function ej(id: string, tipo: string, extra: Partial<EjecucionAgente> = {}): EjecucionAgente {
  return {
    id,
    tipo,
    descripcion: '',
    encargo: '',
    modelo: 'claude-sonnet-5-5',
    estado: 'trabajando',
    inicio: 1000,
    tokens: { entrada: 0, salida: 0, lecturaCache: 0, escrituraCache: 0 },
    costeUsd: 0,
    ...extra,
  } as EjecucionAgente
}

const ids = (nodos: { ejecucion: EjecucionAgente }[]) => nodos.map(n => n.ejecucion.id)

// ---------- constantes ----------

test('constantes de fases', () => {
  expect(SOBRE_MS).toBe(1500)
  expect(DESPEDIDA_MS).toBe(2500)
  expect(PREGUNTA_MAX_MS).toBe(30 * 60_000)
  expect(INACTIVIDAD_MAX_MS).toBe(30 * 60_000)
})

// ---------- fantasmas ----------

test('ultimaSenal: máximo de inicio, ultimaActividad y descendientes activos', () => {
  const d = ej('d', `${P}director`, { inicio: 1000, ultimaActividad: 5000 })
  expect(ultimaSenal(d, [d])).toBe(5000)
  expect(ultimaSenal(ej('x', 'x', { inicio: 7000, ultimaActividad: 5000 }), [])).toBe(7000)
  const h = ej('h', `${P}programador`, { padre: 'd', inicio: 2000, ultimaActividad: 9000 })
  const n = ej('n', `${P}tester`, { padre: 'h', inicio: 9500 })
  expect(ultimaSenal(d, [d, h, n])).toBe(9500)
})

test('ultimaSenal: descendiente terminado no cuenta', () => {
  const d = ej('d', `${P}director`, { inicio: 1000 })
  const h = ej('h', `${P}programador`, { padre: 'd', inicio: 2000, ultimaActividad: 9000, estado: 'completado', fin: 9000 })
  expect(ultimaSenal(d, [d, h])).toBe(1000)
})

test('ultimaSenal: ciclo de padre no se cuelga', () => {
  const a = ej('a', 'x', { padre: 'b', inicio: 100 })
  const b = ej('b', 'x', { padre: 'a', inicio: 200 })
  expect(ultimaSenal(a, [a, b])).toBe(200)
})

test('esFantasma: en el umbral de inactividad', () => {
  const a = ej('a', `${P}tester`, { inicio: 0, ultimaActividad: 10_000 })
  expect(esFantasma(a, [a], 10_000 + INACTIVIDAD_MAX_MS - 1)).toBe(false)
  expect(esFantasma(a, [a], 10_000 + INACTIVIDAD_MAX_MS)).toBe(true)
  expect(esFantasma({ ...a, estado: 'completado' }, [a], 10_000 + INACTIVIDAD_MAX_MS)).toBe(false)
})

test('cerrarFantasmas: todos=false cierra solo inactivos con fin=última señal', () => {
  const ahora = 10_000_000
  const viejo = ej('v', `${P}tester`, { inicio: 0, ultimaActividad: 1000 })
  const vivo = ej('w', `${P}tester`, { inicio: ahora - 1000 })
  const r = cerrarFantasmas([viejo, vivo], ahora)!
  expect(r[0]).toEqual({ ...viejo, estado: 'detenido', fin: 1000, sinInforme: true })
  expect(r[1]).toBe(vivo)
})

test('cerrarFantasmas: director con hijo activo reciente no se cierra', () => {
  const ahora = 10_000_000
  const d = ej('d', `${P}director`, { inicio: 0 })
  const h = ej('h', `${P}programador`, { padre: 'd', inicio: ahora - 1000 })
  expect(cerrarFantasmas([d, h], ahora)).toBeUndefined()
})

test('cerrarFantasmas: todos=true cierra los trabajando con fin=ahora', () => {
  const ahora = 5000
  const t = ej('t', 'x', { inicio: 4000 })
  const c = ej('c', 'x', { estado: 'completado', fin: 4500 })
  const q = ej('q', 'x', { estado: 'preguntando', fin: 4500 })
  const r = cerrarFantasmas([t, c, q], ahora, true)!
  expect(r[0]).toEqual({ ...t, estado: 'detenido', fin: ahora, sinInforme: true })
  expect(r[1]).toBe(c)
  expect(r[2]).toBe(q)
})

test('cerrarFantasmas: sin cambios devuelve undefined', () => {
  const c = ej('c', 'x', { estado: 'completado', fin: 10 })
  expect(cerrarFantasmas([c], 99_999_999, true)).toBeUndefined()
  expect(cerrarFantasmas([], 1)).toBeUndefined()
})

test('cerrarFantasmas con lista del motor: running con señal vieja no cambia', () => {
  const a = ej('a', 'x', { inicio: 0 })
  const ahora = 10 * INACTIVIDAD_MAX_MS
  for (const st of ['running', 'waiting', 'pending', 'idle'] as const) {
    expect(cerrarFantasmas([a], ahora, false, new Map([['a', st]]))).toBeUndefined()
  }
})

test('cerrarFantasmas con lista del motor: terminado respeta la gracia y luego cierra con fin=señal', () => {
  const a = ej('a', 'x', { inicio: 1000, ultimaActividad: 5000 })
  const mapa = (st: 'completed' | 'failed' | 'killed') => new Map([['a', st]] as const)
  expect(cerrarFantasmas([a], 5000 + GRACIA_MS - 1, false, mapa('completed'))).toBeUndefined()
  const r = cerrarFantasmas([a], 5000 + GRACIA_MS, false, mapa('completed'))!
  expect(r[0]).toEqual({ ...a, estado: 'completado', fin: 5000, sinInforme: true })
  expect(cerrarFantasmas([a], 5000 + GRACIA_MS, false, mapa('failed'))![0]!.estado).toBe('fallido')
  expect(cerrarFantasmas([a], 5000 + GRACIA_MS, false, mapa('killed'))![0]!.estado).toBe('detenido')
})

test('cerrarFantasmas con lista del motor: ausente no-workflow cierra tras la gracia', () => {
  const a = ej('a', 'x', { inicio: 1000 })
  const vacio = new Map<string, never>()
  expect(cerrarFantasmas([a], 1000 + GRACIA_MS - 1, false, vacio)).toBeUndefined()
  const r = cerrarFantasmas([a], 1000 + GRACIA_MS, false, vacio)!
  expect(r[0]).toEqual({ ...a, estado: 'detenido', fin: 1000, sinInforme: true })
})

test('cerrarFantasmas con lista del motor: ausente de Workflow aplica el umbral de inactividad', () => {
  const a = ej('a', 'x', { inicio: 1000, workflow: true })
  const vacio = new Map<string, never>()
  expect(cerrarFantasmas([a], 1000 + INACTIVIDAD_MAX_MS - 1, false, vacio)).toBeUndefined()
  const r = cerrarFantasmas([a], 1000 + INACTIVIDAD_MAX_MS, false, vacio)!
  expect(r[0]).toEqual({ ...a, estado: 'detenido', fin: 1000, sinInforme: true })
})

test('cerrarFantasmas sin lista del motor: comportamiento por inactividad de siempre', () => {
  const a = ej('a', 'x', { inicio: 1000 })
  expect(cerrarFantasmas([a], 1000 + GRACIA_MS)).toBeUndefined()
  expect(cerrarFantasmas([a], 1000 + INACTIVIDAD_MAX_MS)![0]!.estado).toBe('detenido')
})

test('faseAgente: completado sin informe nunca es "entregando"', () => {
  const a = ej('a', 'x', { estado: 'completado', fin: 10_000, sinInforme: true })
  expect(faseAgente(a, 10_100)).toBeUndefined()
  expect(faseAgente({ ...a, sinInforme: undefined }, 10_100)).toBe('entregando')
})

// ---------- faseAgente ----------

test('faseAgente: trabajando pasa de llegando a trabajando en SOBRE_MS', () => {
  const una = ej('a', `${P}tester`, { inicio: 10_000 })
  expect(faseAgente(una, 10_000)).toBe('llegando')
  expect(faseAgente(una, 10_000 + SOBRE_MS - 1)).toBe('llegando')
  expect(faseAgente(una, 10_000 + SOBRE_MS)).toBe('trabajando')
  expect(faseAgente(una, 10_000 + 60_000)).toBe('trabajando')
})

test('faseAgente: completado entrega y desaparece en DESPEDIDA_MS', () => {
  const una = ej('a', `${P}tester`, { estado: 'completado', inicio: 0, fin: 50_000 })
  expect(faseAgente(una, 50_000)).toBe('entregando')
  expect(faseAgente(una, 50_000 + DESPEDIDA_MS - 1)).toBe('entregando')
  expect(faseAgente(una, 50_000 + DESPEDIDA_MS)).toBeUndefined()
})

test('faseAgente: completado sin fin no se muestra', () => {
  expect(faseAgente(ej('a', `${P}tester`, { estado: 'completado' }), 1001)).toBeUndefined()
})

test('faseAgente: fallido y detenido recientes son fallando hasta DESPEDIDA_MS', () => {
  for (const estado of ['fallido', 'detenido'] as const) {
    const una = ej('a', `${P}tester`, { estado, inicio: 0, fin: 50_000 })
    expect(faseAgente(una, 50_000)).toBe('fallando')
    expect(faseAgente(una, 50_000 + DESPEDIDA_MS - 1)).toBe('fallando')
    expect(faseAgente(una, 50_000 + DESPEDIDA_MS)).toBeUndefined()
    expect(faseAgente({ ...una, fin: undefined }, 50_001)).toBeUndefined()
    expect(faseAgente({ ...una, sinInforme: true }, 50_001)).toBeUndefined()
  }
})

test('faseAgente: preguntando vigente -> preguntando; no vigente -> undefined', () => {
  const lista = [
    ej('d', `${P}director`, { inicio: 0 }),
    ej('q', `${P}planificador`, { padre: 'd', estado: 'preguntando', inicio: 100, fin: 5000 }),
  ]
  expect(faseAgente(lista[1]!, 6000, lista)).toBe('preguntando')
  // Sin lista, el padre no se encuentra: no vigente.
  expect(faseAgente(lista[1]!, 6000)).toBeUndefined()
})

// ---------- preguntaVigente ----------

const dir = ej('d', `${P}director`, { inicio: 0 })
const preg = (extra: Partial<EjecucionAgente> = {}) =>
  ej('q', `${P}planificador`, { padre: 'd', estado: 'preguntando', inicio: 100, fin: 5000, ...extra })

test('preguntaVigente: true con el padre trabajando', () => {
  const q = preg()
  expect(preguntaVigente(q, [dir, q], 6000)).toBe(true)
})

test('preguntaVigente: false si hay otra ejecución del mismo padre posterior al fin', () => {
  const q = preg()
  const otra = ej('o', `${P}programador`, { padre: 'd', inicio: 5001 })
  expect(preguntaVigente(q, [dir, q, otra], 6000)).toBe(false)
})

test('preguntaVigente: sin padre, otra ejecución sin padre posterior al fin la invalida', () => {
  const q = ej('q', `${P}director`, { estado: 'preguntando', inicio: 100, fin: 5000 })
  const despues = ej('o', `${P}director`, { inicio: 5001 })
  const antes = ej('p', `${P}director`, { inicio: 4000 })
  expect(preguntaVigente(q, [q], 6000)).toBe(true)
  expect(preguntaVigente(q, [q, antes], 6000)).toBe(true)
  expect(preguntaVigente(q, [q, despues], 6000)).toBe(false)
})

test('preguntaVigente: otra del mismo padre iniciada antes o justo en el fin no la invalida', () => {
  const q = preg()
  const antes = ej('o', `${P}programador`, { padre: 'd', inicio: 4000 })
  const justo = ej('p', `${P}programador`, { padre: 'd', inicio: 5000 })
  expect(preguntaVigente(q, [dir, q, antes, justo], 6000)).toBe(true)
})

test('preguntaVigente: otra con distinto padre no la invalida', () => {
  const q = preg()
  const otra = ej('o', `${P}programador`, { padre: 'x', inicio: 9000 })
  expect(preguntaVigente(q, [dir, q, otra], 10_000)).toBe(true)
})

test('preguntaVigente: false si el padre ya terminó o no existe', () => {
  const q = preg()
  const fin = { ...dir, estado: 'completado' as const, fin: 5500 }
  expect(preguntaVigente(q, [fin, q], 6000)).toBe(false)
  expect(preguntaVigente(q, [q], 6000)).toBe(false)
})

test('preguntaVigente: caduca al llegar a PREGUNTA_MAX_MS', () => {
  const q = preg()
  expect(preguntaVigente(q, [dir, q], 5000 + PREGUNTA_MAX_MS - 1)).toBe(true)
  expect(preguntaVigente(q, [dir, q], 5000 + PREGUNTA_MAX_MS)).toBe(false)
})

test('preguntaVigente: sin padre caduca por tiempo (otra con padre no la invalida)', () => {
  const q = ej('q', `${P}director`, { estado: 'preguntando', inicio: 0, fin: 5000 })
  expect(preguntaVigente(q, [q], 6000)).toBe(true)
  expect(preguntaVigente(q, [q, ej('o', 'x', { padre: 'z', inicio: 9000 })], 6000)).toBe(true)
  expect(preguntaVigente(q, [q], 5000 + PREGUNTA_MAX_MS)).toBe(false)
})

test('preguntaVigente: false si el estado no es preguntando', () => {
  const q = preg({ estado: 'completado' })
  expect(preguntaVigente(q, [dir, q], 6000)).toBe(false)
})

// ---------- transcurrido ----------

test('transcurrido: desde inicio para llegando y trabajando', () => {
  const una = ej('a', `${P}tester`, { inicio: 1000, fin: 4000 })
  expect(transcurrido(una, 'llegando', 1400)).toBe(400)
  expect(transcurrido(una, 'trabajando', 9000)).toBe(8000)
})

test('transcurrido: desde fin para entregando y preguntando', () => {
  const una = ej('a', `${P}tester`, { inicio: 1000, fin: 4000 })
  expect(transcurrido(una, 'entregando', 4700)).toBe(700)
  expect(transcurrido(una, 'preguntando', 5000)).toBe(1000)
})

test('transcurrido: fallando cuenta desde fin', () => {
  const una = ej('a', `${P}tester`, { estado: 'fallido', inicio: 1000, fin: 4000 })
  expect(transcurrido(una, 'fallando', 4300)).toBe(300)
})

test('transcurrido: sin fin usa inicio y nunca es negativo', () => {
  const una = ej('a', `${P}tester`, { inicio: 1000 })
  expect(transcurrido(una, 'entregando', 1500)).toBe(500)
  expect(transcurrido(una, 'trabajando', 500)).toBe(0)
  expect(transcurrido(una, 'entregando', 0)).toBe(0)
})

// ---------- construirArbol sin ahora ----------

test('construirArbol sin ahora: nodos trabajando y completado reciente no aparece', () => {
  const a = construirArbol([
    ej('d', `${P}director`),
    ej('p', `${P}programador`, { padre: 'd', inicio: 2000 }),
    ej('t', `${P}tester`, { padre: 'd', inicio: 1500, estado: 'completado', fin: 2999 }),
  ])
  expect(ids(a.hijos)).toEqual(['p'])
  expect(a.hijos[0]!.fase).toBe('trabajando')
  expect(a.directorFase).toBe('trabajando')
  expect(a.directorReciente).toBeUndefined()
})

test('construirArbol sin ahora: sin director, reposo', () => {
  const a = construirArbol([])
  expect(a.directorFase).toBe('reposo')
})

// ---------- construirArbol con ahora ----------

test('construirArbol con ahora: completado reciente cuelga de su padre activo como entregando', () => {
  const ahora = 100_000
  const a = construirArbol(
    [
      ej('d', `${P}director`, { inicio: 0 }),
      ej('p', `${P}programador`, { padre: 'd', inicio: 1000 }),
      ej('t', `${P}tester`, { padre: 'p', inicio: 2000, estado: 'completado', fin: ahora - 100 }),
    ],
    ahora,
  )
  expect(ids(a.hijos)).toEqual(['p'])
  expect(a.hijos[0]!.fase).toBe('trabajando')
  expect(ids(a.hijos[0]!.hijos)).toEqual(['t'])
  expect(a.hijos[0]!.hijos[0]!.fase).toBe('entregando')
})

test('construirArbol con ahora: completado reciente sin padre activo va a la raíz', () => {
  const ahora = 100_000
  const a = construirArbol(
    [
      ej('d', `${P}director`, { inicio: 0 }),
      ej('t', `${P}tester`, { padre: 'zzz', inicio: 2000, estado: 'completado', fin: ahora - 100 }),
    ],
    ahora,
  )
  expect(ids(a.hijos)).toEqual(['t'])
  expect(a.hijos[0]!.fase).toBe('entregando')
})

test('construirArbol con ahora: completado antiguo y cierres sin informe no aparecen', () => {
  const ahora = 100_000
  const a = construirArbol(
    [
      ej('d', `${P}director`, { inicio: 0 }),
      ej('v', `${P}tester`, { padre: 'd', estado: 'completado', fin: ahora - DESPEDIDA_MS }),
      ej('f', `${P}tester`, { padre: 'd', estado: 'fallido', fin: ahora - DESPEDIDA_MS }),
      ej('s', `${P}tester`, { padre: 'd', estado: 'detenido', fin: ahora - 100, sinInforme: true }),
    ],
    ahora,
  )
  expect(a.hijos).toEqual([])
})

test('construirArbol con ahora: preguntando vigente aparece con fase preguntando', () => {
  const ahora = 100_000
  const a = construirArbol(
    [
      ej('d', `${P}director`, { inicio: 0 }),
      ej('q', `${P}planificador`, { padre: 'd', inicio: 1000, estado: 'preguntando', fin: ahora - 60_000 }),
    ],
    ahora,
  )
  expect(ids(a.hijos)).toEqual(['q'])
  expect(a.hijos[0]!.fase).toBe('preguntando')
})

test('construirArbol con ahora: pregunta no vigente (padre siguió) no aparece', () => {
  const ahora = 100_000
  const a = construirArbol(
    [
      ej('d', `${P}director`, { inicio: 0 }),
      ej('q', `${P}planificador`, { padre: 'd', inicio: 1000, estado: 'preguntando', fin: 5000 }),
      ej('n', `${P}planificador`, { padre: 'd', inicio: 6000, estado: 'trabajando' }),
    ],
    ahora,
  )
  expect(ids(a.hijos)).toEqual(['n'])
})

test('construirArbol con ahora: activo recién lanzado es llegando, luego trabajando', () => {
  const lista = [
    ej('d', `${P}director`, { inicio: 0 }),
    ej('p', `${P}programador`, { padre: 'd', inicio: 50_000 }),
  ]
  expect(construirArbol(lista, 50_100).hijos[0]!.fase).toBe('llegando')
  expect(construirArbol(lista, 50_000 + SOBRE_MS).hijos[0]!.fase).toBe('trabajando')
})

// ---------- directorFase ----------

test('directorFase: reposo sin director (con ahora)', () => {
  const a = construirArbol([], 1000)
  expect(a.directorFase).toBe('reposo')
  expect(a.directorReciente).toBeUndefined()
})

test('directorFase: llegando y trabajando con director activo', () => {
  const lista = [ej('d', `${P}director`, { inicio: 10_000 })]
  expect(construirArbol(lista, 10_100).directorFase).toBe('llegando')
  expect(construirArbol(lista, 10_000 + SOBRE_MS).directorFase).toBe('trabajando')
})

test('directorFase: entregando con director completado reciente y ninguno activo', () => {
  const ahora = 100_000
  const d = ej('d', `${P}director`, { inicio: 0, estado: 'completado', fin: ahora - (DESPEDIDA_MS - 1) })
  const a = construirArbol([d], ahora)
  expect(a.director).toBeUndefined()
  expect(a.directorFase).toBe('entregando')
  expect(a.directorReciente?.id).toBe('d')
})

test('directorFase: director completado hace DESPEDIDA_MS vuelve a reposo', () => {
  const ahora = 100_000
  const d = ej('d', `${P}director`, { inicio: 0, estado: 'completado', fin: ahora - DESPEDIDA_MS })
  const a = construirArbol([d], ahora)
  expect(a.directorFase).toBe('reposo')
  expect(a.directorReciente).toBeUndefined()
})

test('directorFase: con otro director activo no hay directorReciente', () => {
  const ahora = 100_000
  const a = construirArbol(
    [
      ej('d1', `${P}director`, { inicio: 0, estado: 'completado', fin: ahora - 100 }),
      ej('d2', `${P}director`, { inicio: 50_000 }),
    ],
    ahora,
  )
  expect(a.director?.id).toBe('d2')
  expect(a.directorReciente).toBeUndefined()
  expect(a.directorFase).toBe('trabajando')
})

test('directorFase: el director completado no aparece en hijos', () => {
  const ahora = 100_000
  const a = construirArbol(
    [ej('d', `${P}director`, { inicio: 0, estado: 'completado', fin: ahora - 100 })],
    ahora,
  )
  expect(a.hijos).toEqual([])
})

test('directorFase: preguntando para director en estado preguntando vigente', () => {
  const ahora = 100_000
  const d = ej('d', `${P}director`, { inicio: 0, estado: 'preguntando', fin: ahora - 60_000 })
  const a = construirArbol([d], ahora)
  expect(a.directorFase).toBe('preguntando')
  expect(a.directorReciente?.id).toBe('d')
})

test('directorFase: pregunta del director caducada vuelve a reposo', () => {
  const ahora = 10_000_000
  const d = ej('d', `${P}director`, { inicio: 0, estado: 'preguntando', fin: ahora - PREGUNTA_MAX_MS })
  expect(construirArbol([d], ahora).directorFase).toBe('reposo')
})
