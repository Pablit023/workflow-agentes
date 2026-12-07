import { expect, mock, test } from 'claude-code/testing'

import { AJUSTES_POR_DEFECTO, ajustesActuales, fijarAjustes, leerAjustes } from '../hooks/ajustes'
import { nivelCoste, subeAlerta } from '../hooks/alertas'
import { cerrarFantasmas, esFantasma } from '../hooks/fases'
import { reiniciarTemporizadores } from '../hooks/register'
import { debeRelevarAuto } from '../hooks/relevo'
import { filasUso, nivelUso, pctContexto } from '../hooks/uso'
import type { EjecucionAgente } from '../types'

// ---------- leerAjustes ----------

test('valores por defecto: sin options, con {} y las constantes esperadas', () => {
  const esperado = {
    costeAvisoUsd: 1,
    costeAlertaUsd: 3,
    limiteContexto: 400_000,
    inactividadFantasmasMin: 30,
    relevoAutomatico: true,
    umbralAvisoPct: 80,
    umbralRelevoPct: 95,
    abrirPanelAlEmpezar: true,
  }
  expect(AJUSTES_POR_DEFECTO).toEqual(esperado)
  expect(leerAjustes()).toEqual(esperado)
  expect(leerAjustes({})).toEqual(esperado)
})

test('valores válidos se respetan', () => {
  const o = {
    costeAvisoUsd: 0.5,
    costeAlertaUsd: 10,
    limiteContexto: 200_000,
    inactividadFantasmasMin: 5,
    relevoAutomatico: false,
    umbralAvisoPct: 50,
    umbralRelevoPct: 70,
    abrirPanelAlEmpezar: false,
  }
  expect(leerAjustes(o)).toEqual(o)
})

test('los límites de rango (mínimo y máximo) son válidos', () => {
  expect(leerAjustes({ costeAvisoUsd: 0.01, costeAlertaUsd: 1000 })).toMatchObject({
    costeAvisoUsd: 0.01,
    costeAlertaUsd: 1000,
  })
  expect(leerAjustes({ limiteContexto: 10_000 }).limiteContexto).toBe(10_000)
  expect(leerAjustes({ limiteContexto: 10_000_000 }).limiteContexto).toBe(10_000_000)
  expect(leerAjustes({ inactividadFantasmasMin: 1 }).inactividadFantasmasMin).toBe(1)
  expect(leerAjustes({ inactividadFantasmasMin: 1440 }).inactividadFantasmasMin).toBe(1440)
  expect(leerAjustes({ umbralAvisoPct: 1, umbralRelevoPct: 100 })).toMatchObject({
    umbralAvisoPct: 1,
    umbralRelevoPct: 100,
  })
})

test('tipo incorrecto, NaN, Infinity: vuelve al valor por defecto', () => {
  const malo = leerAjustes({
    costeAvisoUsd: 'abc',
    costeAlertaUsd: NaN,
    limiteContexto: Infinity,
    inactividadFantasmasMin: true,
    relevoAutomatico: 'no',
    umbralAvisoPct: [1],
    umbralRelevoPct: -Infinity,
    abrirPanelAlEmpezar: 1,
  } as never)
  expect(malo).toEqual(AJUSTES_POR_DEFECTO)
  expect(leerAjustes({ relevoAutomatico: 0 } as never).relevoAutomatico).toBe(true)
})

test('fuera de rango: vuelve al valor por defecto solo en esa clave', () => {
  expect(leerAjustes({ limiteContexto: 9_999 }).limiteContexto).toBe(400_000)
  expect(leerAjustes({ limiteContexto: 10_000_001 }).limiteContexto).toBe(400_000)
  expect(leerAjustes({ inactividadFantasmasMin: 0 }).inactividadFantasmasMin).toBe(30)
  expect(leerAjustes({ inactividadFantasmasMin: 1441 }).inactividadFantasmasMin).toBe(30)
  expect(leerAjustes({ costeAvisoUsd: 0 }).costeAvisoUsd).toBe(1)
  expect(leerAjustes({ costeAlertaUsd: 1001 }).costeAlertaUsd).toBe(3)
  expect(leerAjustes({ umbralAvisoPct: 0 }).umbralAvisoPct).toBe(80)
  expect(leerAjustes({ umbralRelevoPct: 101 }).umbralRelevoPct).toBe(95)
  // las claves válidas de al lado no se tocan
  const r = leerAjustes({ limiteContexto: 5, inactividadFantasmasMin: 60 })
  expect(r.limiteContexto).toBe(400_000)
  expect(r.inactividadFantasmasMin).toBe(60)
})

test('coherencia de coste: alerta <= aviso devuelve la pareja a 1/3', () => {
  expect(leerAjustes({ costeAvisoUsd: 5, costeAlertaUsd: 2 })).toMatchObject({ costeAvisoUsd: 1, costeAlertaUsd: 3 })
  expect(leerAjustes({ costeAvisoUsd: 2, costeAlertaUsd: 2 })).toMatchObject({ costeAvisoUsd: 1, costeAlertaUsd: 3 })
  // alerta válida pero por debajo del aviso por defecto: aviso=1 >= alerta=0.5
  expect(leerAjustes({ costeAlertaUsd: 0.5 })).toMatchObject({ costeAvisoUsd: 1, costeAlertaUsd: 3 })
  // pareja correcta: se respeta
  expect(leerAjustes({ costeAvisoUsd: 2, costeAlertaUsd: 2.01 })).toMatchObject({ costeAvisoUsd: 2, costeAlertaUsd: 2.01 })
})

test('coherencia de contexto: relevo <= aviso devuelve la pareja a 80/95', () => {
  expect(leerAjustes({ umbralAvisoPct: 90, umbralRelevoPct: 60 })).toMatchObject({ umbralAvisoPct: 80, umbralRelevoPct: 95 })
  expect(leerAjustes({ umbralAvisoPct: 70, umbralRelevoPct: 70 })).toMatchObject({ umbralAvisoPct: 80, umbralRelevoPct: 95 })
  expect(leerAjustes({ umbralRelevoPct: 50 })).toMatchObject({ umbralAvisoPct: 80, umbralRelevoPct: 95 })
  expect(leerAjustes({ umbralAvisoPct: 96 })).toMatchObject({ umbralAvisoPct: 80, umbralRelevoPct: 95 })
  expect(leerAjustes({ umbralAvisoPct: 40, umbralRelevoPct: 41 })).toMatchObject({ umbralAvisoPct: 40, umbralRelevoPct: 41 })
})

test('la incoherencia de una pareja no afecta a la otra', () => {
  const r = leerAjustes({ costeAvisoUsd: 9, costeAlertaUsd: 4, umbralAvisoPct: 10, umbralRelevoPct: 20 })
  expect(r).toMatchObject({ costeAvisoUsd: 1, costeAlertaUsd: 3, umbralAvisoPct: 10, umbralRelevoPct: 20 })
})

test('fijarAjustes / ajustesActuales: guarda y devuelve los ajustes fijados', () => {
  const previos = ajustesActuales()
  try {
    const a = leerAjustes({ costeAvisoUsd: 0.2, costeAlertaUsd: 0.9 })
    fijarAjustes(a)
    expect(ajustesActuales()).toBe(a)
    expect(ajustesActuales().costeAvisoUsd).toBe(0.2)
  } finally {
    fijarAjustes(previos)
  }
  expect(ajustesActuales()).toBe(previos)
})

// ---------- alertas ----------

test('nivelCoste: umbrales por parámetro y por defecto', () => {
  expect(nivelCoste(0.5)).toBeUndefined()
  expect(nivelCoste(1)).toBe('aviso')
  expect(nivelCoste(3)).toBe('alerta')
  expect(nivelCoste(undefined, 0.1, 0.2)).toBeUndefined()
  expect(nivelCoste(0.09, 0.1, 0.2)).toBeUndefined()
  expect(nivelCoste(0.1, 0.1, 0.2)).toBe('aviso')
  expect(nivelCoste(0.19, 0.1, 0.2)).toBe('aviso')
  expect(nivelCoste(0.2, 0.1, 0.2)).toBe('alerta')
  // con umbrales altos, lo que era alerta por defecto ya no avisa
  expect(nivelCoste(5, 10, 20)).toBeUndefined()
})

test('subeAlerta: respeta los umbrales y no repite el mismo nivel', () => {
  expect(subeAlerta(undefined, 0.3, 0.5, 2)).toBeUndefined()
  expect(subeAlerta(undefined, 0.6, 0.5, 2)).toBe('aviso')
  expect(subeAlerta('aviso', 0.9, 0.5, 2)).toBeUndefined()
  expect(subeAlerta('aviso', 2, 0.5, 2)).toBe('alerta')
  expect(subeAlerta('alerta', 50, 0.5, 2)).toBeUndefined()
  expect(subeAlerta(undefined, 2.5, 0.5, 2)).toBe('alerta')
  // por defecto 1/3
  expect(subeAlerta(undefined, 1.2)).toBe('aviso')
  expect(subeAlerta('aviso', 3.5)).toBe('alerta')
})

// ---------- uso ----------

test('nivelUso: umbrales por parámetro y por defecto', () => {
  expect(nivelUso(79)).toBe('normal')
  expect(nivelUso(80)).toBe('aviso')
  expect(nivelUso(95)).toBe('critico')
  expect(nivelUso(49, 50, 70)).toBe('normal')
  expect(nivelUso(50, 50, 70)).toBe('aviso')
  expect(nivelUso(69, 50, 70)).toBe('aviso')
  expect(nivelUso(70, 50, 70)).toBe('critico')
})

test('pctContexto: el límite cambia el porcentaje', () => {
  expect(pctContexto(undefined, 100_000)).toBeUndefined()
  expect(pctContexto({ tokens: 100_000, window: 0 } as never, 200_000)).toBe(50)
  expect(pctContexto({ tokens: 100_000, window: 0 } as never)).toBe(25) // 400k por defecto
  // la ventana del modelo se recorta al límite configurado
  expect(pctContexto({ tokens: 100_000, window: 1_000_000 } as never, 200_000)).toBe(50)
  // la ventana menor que el límite manda
  expect(pctContexto({ tokens: 50_000, window: 100_000 } as never, 200_000)).toBe(50)
  // percent reescalado: 10 % de 1M = 100k = 50 % de 200k
  expect(pctContexto({ percent: 10, window: 1_000_000 } as never, 200_000)).toBe(50)
})

test('filasUso: el nivel de Contexto y de límites sigue los ajustes', () => {
  const u = {
    context: { tokens: 150_000, window: 0 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 55 }],
  } as never
  const por = (f: ReturnType<typeof filasUso>, e: string) => f.find(x => x.etiqueta === e)!

  const def = filasUso(u, 0)
  expect(por(def, 'Contexto').pct).toBe(37.5)
  expect(por(def, 'Contexto').nivel).toBe('normal')
  expect(por(def, '5 h').nivel).toBe('normal')

  const ajustes = { limiteContexto: 200_000, umbralAvisoPct: 50, umbralRelevoPct: 70 }
  const f = filasUso(u, 0, ajustes)
  expect(por(f, 'Contexto').pct).toBe(75)
  expect(por(f, 'Contexto').nivel).toBe('critico')
  expect(por(f, 'Contexto').detalle).toBe('150,0k/200,0k')
  expect(por(f, '5 h').nivel).toBe('normal') // los límites de suscripción usan 80/95 fijos
})

test('cadenas numéricas y booleanas se aceptan', () => {
  expect(leerAjustes({ costeAvisoUsd: '2' } as never).costeAvisoUsd).toBe(2)
  expect(leerAjustes({ relevoAutomatico: 'false' } as never).relevoAutomatico).toBe(false)
  expect(leerAjustes({ relevoAutomatico: 'true' } as never).relevoAutomatico).toBe(true)
  expect(leerAjustes({ abrirPanelAlEmpezar: 'false' } as never).abrirPanelAlEmpezar).toBe(false)
})

// ---------- relevo ----------

const BASE_RELEVO = {
  pct: 96,
  terminal: true,
  interactivo: true,
  estado: 'idle' as const,
  agentesTrabajando: 0,
  fase: 'inactivo' as const,
  yaAutoEnSesion: false,
  ahora: 1_700_000_000_000,
}

test('debeRelevarAuto: umbralRelevo propio y activo=false', () => {
  expect(debeRelevarAuto({ ...BASE_RELEVO, pct: 90 })).toBe(false)
  expect(debeRelevarAuto({ ...BASE_RELEVO, pct: 90, umbralRelevo: 90 })).toBe(true)
  expect(debeRelevarAuto({ ...BASE_RELEVO, pct: 89.9, umbralRelevo: 90 })).toBe(false)
  expect(debeRelevarAuto({ ...BASE_RELEVO, pct: 96, umbralRelevo: 99 })).toBe(false)
  expect(debeRelevarAuto({ ...BASE_RELEVO, activo: true })).toBe(true)
  expect(debeRelevarAuto({ ...BASE_RELEVO, activo: false })).toBe(false)
  // con activo=false nunca releva, ni con el contexto lleno y un umbral bajo
  expect(debeRelevarAuto({ ...BASE_RELEVO, pct: 100, umbralRelevo: 1, activo: false })).toBe(false)
})

// ---------- fases ----------

function ej(id: string, extra: Partial<EjecucionAgente> = {}): EjecucionAgente {
  return {
    id,
    tipo: 'workflow-agentes:tester',
    descripcion: '',
    encargo: '',
    modelo: 'claude-sonnet-5-5',
    estado: 'trabajando',
    inicio: 0,
    tokens: { entrada: 0, salida: 0, lecturaCache: 0, escrituraCache: 0 },
    costeUsd: 0,
    ...extra,
  } as EjecucionAgente
}

test('esFantasma: inactividadMaxMs propia', () => {
  const a = ej('a', { inicio: 0, ultimaActividad: 10_000 })
  const cinco = 5 * 60_000
  expect(esFantasma(a, [a], 10_000 + cinco - 1, cinco)).toBe(false)
  expect(esFantasma(a, [a], 10_000 + cinco, cinco)).toBe(true)
  // con el valor por defecto (30 min) a los 5 min aún no lo es
  expect(esFantasma(a, [a], 10_000 + cinco)).toBe(false)
  // con un umbral mayor, tampoco
  expect(esFantasma(a, [a], 10_000 + 40 * 60_000, 60 * 60_000)).toBe(false)
})

test('cerrarFantasmas: inactividadMaxMs propia, con y sin estados del motor', () => {
  const cinco = 5 * 60_000
  const ahora = 10_000_000
  const a = ej('a', { inicio: 0, ultimaActividad: ahora - 10 * 60_000 }) // 10 min sin señal
  // por defecto (30 min) sigue vivo
  expect(cerrarFantasmas([a], ahora)).toBeUndefined()
  // con 5 min se cierra
  const r = cerrarFantasmas([a], ahora, false, undefined, cinco)!
  expect(r[0]).toEqual({ ...a, estado: 'detenido', fin: a.ultimaActividad, sinInforme: true })
  // con 60 min, no
  expect(cerrarFantasmas([a], ahora, false, undefined, 60 * 60_000)).toBeUndefined()
  // el motor lo da por vivo: manda el motor aunque pase la inactividad
  expect(cerrarFantasmas([a], ahora, false, new Map([['a', 'running']]), cinco)).toBeUndefined()
  // agente de workflow ausente de la lista: vale la regla de inactividad propia
  const w = ej('w', { workflow: true, inicio: 0, ultimaActividad: ahora - 10 * 60_000 })
  expect(cerrarFantasmas([w], ahora, false, new Map(), 60 * 60_000)).toBeUndefined()
  expect(cerrarFantasmas([w], ahora, false, new Map(), cinco)![0]!.estado).toBe('detenido')
})

// ---------- panel con options ----------

const PANEL = {
  plugin: 'workflow-agentes',
  component: 'Pane',
  requestId: 'workflow-agentes',
  props: {
    title: 'Equipo de agentes',
    isFocused: false,
    bodyColumns: 120,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const OPUS = 'claude-opus-5-5' // 20 $/M salida

const uso = (output_tokens: number) => ({
  input_tokens: 0,
  output_tokens,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  model: OPUS,
})

function motor(on: any) {
  const toasts: string[] = []
  mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 0 }, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: 'a1', model: OPUS }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('agent.list', () => {
    throw new Error('sin lista')
  })
  on('ui.toast', (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined } as never
  })
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
  on('session.start', (_: any, e: any) => e)
  return toasts
}

const gastar = async ($: any, salida: number) => {
  await $.agent.spawn({
    prompt: 'x',
    description: 'tarea',
    subagentType: 'workflow-agentes:revisor',
  } as never)
  await $.turn.complete({
    answer: 'ok',
    durationMs: 10,
    isAborted: false,
    turnId: 't',
    agentId: 'a1',
    reason: 'answer',
    usage: uso(salida),
  } as never)
}

// 30k tokens de salida en Opus = 0,60 $: por debajo del aviso por defecto (1 $).
test('panel: con costeAvisoUsd bajo, 0,60 $ dispara la alerta de coste', { options: { costeAvisoUsd: 0.5, costeAlertaUsd: 2 } }, async ($, on) => {
  const toasts = motor(on)
  await gastar($, 30_000)
  expect(toasts.some(t => t.includes('coste alto'))).toBe(true)
  reiniciarTemporizadores()
})

test('panel: con los ajustes por defecto, 0,60 $ no dispara alerta de coste', async ($, on) => {
  const toasts = motor(on)
  await gastar($, 30_000)
  expect(toasts.some(t => t.includes('coste'))).toBe(false)
  reiniciarTemporizadores()
})
