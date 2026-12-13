import { expect, mock, test } from 'claude-code/testing'
import { figuraTexto } from '../hooks/caras'
import { DESPEDIDA_MS, SOBRE_MS } from '../hooks/fases'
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

const CON_SVG = ['desktop', 'vscode', 'mobile'] as const
const P = 'workflow-agentes:'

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

const svgs = async (ui: any): Promise<any[]> => (await ui.findAll({ type: 'Svg' })) as any[]

async function enSuperficie($: any, surface: string, fn: (ui: any) => Promise<void>) {
  const ui = await montarSimple($, { ...PANEL, surface })
  try {
    await fn(ui)
  } finally {
    await ui.unmount()
  }
}

async function enSvg($: any, fn: (ui: any, surface: string) => Promise<void>) {
  for (const surface of CON_SVG) await enSuperficie($, surface, ui => fn(ui, surface))
}

test('terminal: ningún Svg con varios agentes activos', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  const p = await spawn($, `${P}planificador`, { parentAgentId: d.agentId })
  await spawn($, `${P}explorador`, { parentAgentId: p.agentId })
  await reloj.advance(SOBRE_MS)
  await enSuperficie($, 'terminal', async ui => {
    expect(await svgs(ui)).toHaveLength(0)
    // La figura de texto sí está.
    expect(await ui.find({ type: 'Text', text: new RegExp(`^${figuraTexto('director', 'trabajando')[0]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })).toBeTruthy()
  })
})

test('Svg: director + 2 subagentes anidados dan exactamente 3 Svg interactivos de 32', async ($, on) => {
  motor(on)
  const d = await spawn($, `${P}director`)
  const p = await spawn($, `${P}planificador`, { parentAgentId: d.agentId })
  await spawn($, `${P}explorador`, { parentAgentId: p.agentId })
  await enSvg($, async (ui, surface) => {
    const todos = await svgs(ui)
    expect([surface, todos.length]).toEqual([surface, 3])
    for (const s of todos) {
      expect(s.props.isInteractive).toBe(true)
      expect(s.props.width).toBe(32)
      expect(s.props.height).toBe(32)
      expect(String(s.props.alt).length).toBeGreaterThan(0)
      expect(String(s.props.source)).toContain('<svg')
    }
  })
})

test('Svg: sin director hay 1 Svg (raíz en reposo)', async ($, on) => {
  motor(on)
  await enSvg($, async ui => {
    const todos = await svgs(ui)
    expect(todos).toHaveLength(1)
    expect(String(todos[0].props.alt)).toBe('Director en reposo')
  })
})

test('subagente completado: Svg "entregó su informe" con avión/check durante DESPEDIDA_MS y luego desaparece', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  const p = await spawn($, `${P}planificador`, { parentAgentId: d.agentId })
  await report($, p.agentId, `${P}planificador`)
  await enSvg($, async ui => {
    const todos = await svgs(ui)
    expect(todos).toHaveLength(2)
    const s = todos.find(x => /^Planificador entregó su informe/.test(String(x.props.alt)))
    expect(s).toBeTruthy()
    expect(s.props.source).toContain('-avion')
    expect(s.props.source).toContain('-check')
  })
  await reloj.advance(DESPEDIDA_MS)
  await enSvg($, async ui => {
    const todos = await svgs(ui)
    expect(todos).toHaveLength(1)
    expect(todos.find(x => /Planificador/.test(String(x.props.alt)))).toBeFalsy()
  })
})

for (const [status, verbo] of [
  ['failed', 'falló'],
  ['stopped', 'se detuvo'],
] as const) {
  test(`subagente ${status}: se ve «${verbo}» en rojo durante DESPEDIDA_MS y luego desaparece`, async ($, on) => {
    const reloj = motor(on)
    const d = await spawn($, `${P}director`)
    const p = await spawn($, `${P}planificador`, { parentAgentId: d.agentId })
    await report($, p.agentId, `${P}planificador`, status)
    await enSvg($, async ui => {
      const s = (await svgs(ui)).find(x => /^Planificador/.test(String(x.props.alt)))
      expect(s).toBeTruthy()
      expect(String(s.props.alt)).toContain(`Planificador ${verbo}`)
      expect(s.props.source).toContain('-sacude')
      expect(s.props.source).toContain('#E5484D')
    })
    await enSuperficie($, 'terminal', async ui => {
      expect(await svgs(ui)).toHaveLength(0)
      expect(await ui.find({ type: 'Text', text: new RegExp(`✗ Planificador`) })).toBeTruthy()
      expect(await ui.find({ type: 'Text', text: new RegExp(` · ${verbo} · `) })).toBeTruthy()
      expect(await ui.find({ type: 'Text', text: '(×_×)✗' })).toBeTruthy()
    })
    await reloj.advance(DESPEDIDA_MS)
    await enSvg($, async ui => {
      expect((await svgs(ui)).find(x => /Planificador/.test(String(x.props.alt)))).toBeFalsy()
    })
    await enSuperficie($, 'terminal', async ui => {
      expect(await ui.find({ type: 'Text', text: new RegExp(` · ${verbo} · `) })).toBeFalsy()
      expect(await ui.find({ type: 'Text', text: '(×_×)✗' })).toBeFalsy()
      expect(await ui.find({ type: 'Text', text: status === 'failed' ? /✗ $/ : /■ $/ })).toBeTruthy()
      expect(await ui.find({ type: 'Text', text: 'Planificador' })).toBeTruthy()
    })
  })
}

test('director que falla: la raíz muestra «falló ✗» y vuelve a «en espera»', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  await report($, d.agentId, `${P}director`, 'failed')
  await enSuperficie($, 'terminal', async ui => {
    expect(await ui.find({ type: 'Text', text: / · falló ✗ · / })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: / · en espera/ })).toBeFalsy()
  })
  await reloj.advance(DESPEDIDA_MS)
  await enSuperficie($, 'terminal', async ui => {
    expect(await ui.find({ type: 'Text', text: / · falló ✗ · / })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: / · en espera/ })).toBeTruthy()
  })
})

test('transcurridoMs se refleja en animation-delay del Svg (sobre en llegando)', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}planificador`)
  await reloj.advance(1200)
  await enSvg($, async ui => {
    const s = (await svgs(ui)).find(x => /^Planificador/.test(String(x.props.alt)))
    expect(s).toBeTruthy()
    expect(String(s.props.alt)).toContain('recibe una tarea')
    expect(s.props.source).toContain('animation-delay:-1.2s')
  })
})

test('trabajando: dos renders con distinto transcurridoMs dan el mismo source', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}planificador`)
  await reloj.advance(SOBRE_MS)
  const fuente = async () => {
    let src = ''
    await enSuperficie($, 'desktop', async ui => {
      const s = (await svgs(ui)).find(x => /^Planificador trabajando/.test(String(x.props.alt)))
      src = String(s.props.source)
    })
    return src
  }
  const a = await fuente()
  await reloj.advance(7000)
  const b = await fuente()
  expect(a).toContain('<svg')
  expect(b).toBe(a)
})
