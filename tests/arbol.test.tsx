import { expect, mock, test } from 'claude-code/testing'
import {
  ESTILOS,
  ESTILO_DESCONOCIDO,
  GRIS,
  construirArbol,
  esDirector,
  estiloAgente,
  lineasArbol,
  prefijoDetalleRaiz,
} from '../hooks/register'
import { DESPEDIDA_MS } from '../hooks/fases'
import type { EjecucionAgente } from '../types'
import { montarSimple } from './vista-simple'

const PANEL = {
  plugin: 'workflow-agentes',
  component: 'Pane',
  requestId: 'workflow-agentes',
  props: {
    title: 'Equipo de agentes',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const SUPERFICIES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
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

function total(nodos: { hijos: any[] }[]): number {
  return nodos.reduce((s, n) => s + 1 + total(n.hijos), 0)
}

// ---------- Unitarios ----------

test('lista vacía: sin director ni hijos', () => {
  const a = construirArbol([])
  expect(a.director).toBeUndefined()
  expect(a.directoresActivos).toBe(0)
  expect(a.hijos).toEqual([])
})

test('director con dos hijos, ordenados por inicio ascendente', () => {
  const a = construirArbol([
    ej('d', `${P}director`),
    ej('t', `${P}tester`, { padre: 'd', inicio: 3000 }),
    ej('p', `${P}programador`, { padre: 'd', inicio: 2000 }),
  ])
  expect(a.director?.id).toBe('d')
  expect(a.directoresActivos).toBe(1)
  expect(ids(a.hijos)).toEqual(['p', 't'])
})

test('hijo sin padre y sin director va a la raíz', () => {
  const a = construirArbol([ej('x', 'general-purpose')])
  expect(a.director).toBeUndefined()
  expect(ids(a.hijos)).toEqual(['x'])
})

test('nieto anidado bajo su padre activo no director', () => {
  const a = construirArbol([
    ej('d', `${P}director`),
    ej('p', `${P}programador`, { padre: 'd', inicio: 2000 }),
    ej('t', `${P}tester`, { padre: 'p', inicio: 3000 }),
  ])
  expect(ids(a.hijos)).toEqual(['p'])
  expect(ids(a.hijos[0]!.hijos)).toEqual(['t'])
})

test('un agente terminado no aparece', () => {
  const a = construirArbol([
    ej('d', `${P}director`),
    ej('p', `${P}programador`, { padre: 'd', estado: 'completado' }),
  ])
  expect(a.hijos).toEqual([])
})

test('huérfano cuyo padre terminó cuelga de la raíz', () => {
  const a = construirArbol([
    ej('d', `${P}director`),
    ej('p', `${P}programador`, { padre: 'd', estado: 'completado' }),
    ej('t', `${P}tester`, { padre: 'p' }),
  ])
  expect(ids(a.hijos)).toEqual(['t'])
})

test('dos directores: cuenta 2, el más reciente es el director, hijos de ambos en la raíz', () => {
  const a = construirArbol([
    ej('d1', `${P}director`, { inicio: 1000 }),
    ej('d2', `${P}director`, { inicio: 5000 }),
    ej('a', `${P}programador`, { padre: 'd1', inicio: 6000 }),
    ej('b', `${P}tester`, { padre: 'd2', inicio: 7000 }),
  ])
  expect(a.directoresActivos).toBe(2)
  expect(a.director?.id).toBe('d2')
  expect(ids(a.hijos)).toEqual(['a', 'b'])
})

test('ciclos: sin perder ni duplicar nodos', () => {
  const a = construirArbol([
    ej('s', `${P}programador`, { padre: 's', inicio: 1 }),
    ej('a', `${P}tester`, { padre: 'b', inicio: 2 }),
    ej('b', `${P}revisor`, { padre: 'a', inicio: 3 }),
  ])
  expect(total(a.hijos)).toBe(3)
  const todos: string[] = []
  const recoger = (ns: any[]) => ns.forEach(n => (todos.push(n.ejecucion.id), recoger(n.hijos)))
  recoger(a.hijos)
  expect(todos.sort()).toEqual(['a', 'b', 's'])
  expect(ids(a.hijos)).toContain('s')
})

test('estiloAgente: conocido, general-purpose y tipo ajeno al plugin', () => {
  expect(estiloAgente(`${P}planificador`)).toEqual(ESTILOS.planificador)
  expect(estiloAgente(`${P}director`)).toEqual(ESTILOS.director)
  expect(estiloAgente('general-purpose')).toEqual(ESTILO_DESCONOCIDO)
  expect(estiloAgente(`${P}nuevo`)).toEqual(ESTILO_DESCONOCIDO)
  expect(esDirector(`${P}director`)).toBe(true)
  expect(esDirector(`${P}tester`)).toBe(false)
})

test('estilos: valores esperados y colores todos distintos', () => {
  expect(ESTILOS.director).toEqual({ icono: '★', color: 'claude' })
  expect(ESTILOS.planificador!.icono).toBe('◆')
  const colores = Object.values(ESTILOS).map(s => s.color)
  expect(new Set(colores).size).toBe(colores.length)
  expect(Object.keys(ESTILOS)).toHaveLength(8)
  expect(GRIS).toBe('inactive')
})

test('lineasArbol: prefijos de dibujo', () => {
  const a = construirArbol([
    ej('A', `${P}programador`, { inicio: 1 }),
    ej('A1', `${P}tester`, { padre: 'A', inicio: 2 }),
    ej('B', `${P}revisor`, { inicio: 3 }),
  ])
  const l = lineasArbol(a)
  expect(l.map(x => x.ejecucion.id)).toEqual(['A', 'A1', 'B'])
  expect(l[0]).toMatchObject({ prefijo: '├─ ', prefijoDetalle: '│  │ ' })
  expect(l[1]).toMatchObject({ prefijo: '│  └─ ', prefijoDetalle: '│       ' })
  expect(l[2]).toMatchObject({ prefijo: '└─ ', prefijoDetalle: '     ' })
  expect(prefijoDetalleRaiz(a)).toBe('│ ')
  expect(prefijoDetalleRaiz(construirArbol([]))).toBe('  ')
})

// ---------- Integración ----------

function motor(on: any) {
  let n = 0
  const reloj = mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: `a${++n}`, model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  return reloj
}

const spawn = ($: any, tipo: string, extra: Record<string, unknown> = {}) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo, ...extra } as never)

const report = ($: any, agentId: string, tipo: string, status = 'completed') =>
  $.agent.report({
    agentId,
    subagentType: tipo,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status,
    text: 'hecho',
  } as never)

// find({ key }) no encuentra nada: React retira `key` de las props que ve el test.
// Se busca por texto y se lee el color del Text que lleva el nombre.
const colorDe = (el: any): unknown =>
  el?.props?.color ?? (el?.children ?? []).map((c: any) => colorDe(c)).find((c: unknown) => c !== undefined)

async function enTodas($: any, fn: (ui: any, surface: string) => Promise<void>) {
  for (const surface of SUPERFICIES) {
    const ui = await montarSimple($, { ...PANEL, surface })
    try {
      await fn(ui, surface)
    } finally {
      await ui.unmount()
    }
  }
}

test('(a) sin ejecuciones: la raíz existe en gris y "en espera"', async ($, on) => {
  motor(on)
  await enTodas($, async ui => {
    const raiz = await ui.find({ type: 'Text', text: /★ Director/ })
    expect(raiz).toBeTruthy()
    expect(colorDe(raiz)).toBe(GRIS)
    expect(await ui.find({ type: 'Text', text: /en espera/ })).toBeTruthy()
  })
})

test('(b) director activo: la raíz toma su color', async ($, on) => {
  motor(on)
  await spawn($, `${P}director`)
  await enTodas($, async ui => {
    const raiz = await ui.find({ type: 'Text', text: /★ Director/ })
    expect(colorDe(raiz)).toBe(ESTILOS.director!.color)
    expect(await ui.find({ type: 'Text', text: /en espera/ })).toBeFalsy()
  })
})

test('(c) planificador hijo del director: nodo con color y texto', async ($, on) => {
  motor(on)
  const d = await spawn($, `${P}director`)
  await spawn($, `${P}planificador`, { parentAgentId: d.agentId })
  await enTodas($, async ui => {
    const nodo = await ui.find({ type: 'Text', text: /◆ Planificador/ })
    expect(colorDe(nodo)).toBe(ESTILOS.planificador!.color)
    expect(nodo?.text).toContain('◆ Planificador')
  })
})

test('(d) report del planificador: entrega un momento, luego nodo ausente y en Historial', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  const p = await spawn($, `${P}planificador`, { parentAgentId: d.agentId })
  await report($, p.agentId, `${P}planificador`)
  // Recién entregado sigue en el árbol, como "→ Planificador · entregado ✓".
  await enTodas($, async ui => {
    expect((await ui.find({ type: 'Text', text: /→ Planificador/ }))?.text).toContain('entregado ✓')
    expect(await ui.find({ type: 'Text', text: /◆ Planificador/ })).toBeFalsy()
  })
  await reloj.advance(DESPEDIDA_MS)
  await enTodas($, async ui => {
    expect(await ui.find({ type: 'Text', text: /→ Planificador/ })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: /◆ Planificador/ })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: /✓ Planificador/ })).toBeTruthy()
  })
})

test('(e) report del director: "entregó ✓" sin "en espera"; pasada la despedida, gris y en espera', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  await report($, d.agentId, `${P}director`)
  await enTodas($, async ui => {
    const raiz = await ui.find({ type: 'Text', text: /★ Director/ })
    expect(colorDe(raiz)).toBe(ESTILOS.director!.color)
    expect(raiz?.text).toContain('entregó ✓ · 0s')
    expect(raiz?.text).not.toContain('en espera')
  })
  await reloj.advance(DESPEDIDA_MS)
  await enTodas($, async ui => {
    const raiz = await ui.find({ type: 'Text', text: /★ Director/ })
    expect(colorDe(raiz)).toBe(GRIS)
    expect(raiz?.text).toContain('en espera')
  })
})

test('(f) general-purpose sin director: bajo la raíz gris con icono •', async ($, on) => {
  motor(on)
  await spawn($, 'general-purpose')
  await enTodas($, async ui => {
    expect(colorDe(await ui.find({ type: 'Text', text: /★ Director/ }))).toBe(GRIS)
    const nombre = await ui.find({ type: 'Text', text: /• / })
    expect(colorDe(nombre)).toBe(ESTILO_DESCONOCIDO.color)
    expect(nombre?.text).toContain('•')
  })
})

// ---------- Integración: casos del Revisor ----------

test('(g) dos directores activos: la raíz muestra ×2', async ($, on) => {
  motor(on)
  await spawn($, `${P}director`)
  await spawn($, `${P}director`)
  await enTodas($, async ui => {
    const raiz = await ui.find({ type: 'Text', text: /★ Director/ })
    expect(raiz?.text).toContain('×2')
    expect(colorDe(raiz)).toBe(ESTILOS.director!.color)
  })
})

test('(h) nieto: su prefijo cuelga bajo el de su padre', async ($, on) => {
  motor(on)
  const d = await spawn($, `${P}director`)
  const p = await spawn($, `${P}planificador`, { parentAgentId: d.agentId })
  await spawn($, `${P}explorador`, { parentAgentId: p.agentId })
  // Planificador es el único hijo de la raíz: "└─ "; su nieto, "   └─ ".
  await enTodas($, async ui => {
    const padre = await ui.find({ type: 'Text', text: /◆ Planificador/ })
    const nieto = await ui.find({ type: 'Text', text: /◐ Explorador/ })
    // El prefijo va en su propia columna, aparte del nombre.
    expect(await ui.find({ type: 'Text', text: /^└─ $/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /^ {3}└─ $/ })).toBeTruthy()
    expect(padre?.text).toContain('◆ Planificador')
    expect(nieto?.text).toContain('◐ Explorador')
    expect(colorDe(nieto)).toBe(ESTILOS.explorador!.color)
  })
})

test('(i) con árbol activo, Tokens y coste conserva la fila por agente', async ($, on) => {
  motor(on)
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  const d = await spawn($, `${P}director`)
  const p = await spawn($, `${P}programador`, { parentAgentId: d.agentId })
  await $.turn.complete({
    answer: 'ok',
    durationMs: 10,
    isAborted: false,
    turnId: 't1',
    agentId: p.agentId,
    reason: 'answer',
    usage: {
      input_tokens: 1000,
      output_tokens: 2000,
      cache_read_input_tokens: 500_000,
      cache_creation_input_tokens: 0,
      model: 'claude-sonnet-5-5',
    },
  } as never)
  await enTodas($, async ui => {
    expect(await ui.find({ type: 'Text', text: /λ Programador/ })).toBeTruthy()
    const fila = await ui.find({ type: 'Text', text: /Programador · 1×/ })
    expect(fila?.text).toContain('↑501,0k ↓2,0k')
    expect(await ui.find({ type: 'Text', text: /Director · 1×/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /Total agentes/ })).toBeTruthy()
  })
})

test('(j) Historial se recorta según las filas del viewport y los nodos activos', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  await spawn($, `${P}programador`, { parentAgentId: d.agentId })
  // 12 terminados de un mismo tipo (tester) y 3 tipos en total.
  for (let i = 0; i < 12; i++) {
    const t = await $.agent.spawn({
      prompt: 'x',
      description: `hist-${String(i).padStart(2, '0')}`,
      subagentType: `${P}tester`,
    } as never)
    await report($, t.agentId!, `${P}tester`)
  }
  await reloj.advance(DESPEDIDA_MS) // los terminados ya no están en "Ahora"
  // filas = 30 - 14 - 4 (cabecera de uso: título, hueco y 2 filas) - 1 (director)
  //         - 2 (hueco + botón/estado de relevo) - 1 nodo*2 - 3 tipos
  //         - 2 (hueco + cabecera de Modelos, plegado) = 2, y el mínimo de 3 filas manda: 3
  // Se conservan los 3 más recientes: hist-09..hist-11.
  await enTodas($, async ui => {
    for (let i = 0; i < 12; i++) {
      const hallado = await ui.find({ type: 'Text', text: new RegExp(`hist-${String(i).padStart(2, '0')} ·`) })
      expect([i, Boolean(hallado)]).toEqual([i, i >= 9])
    }
  })
})
