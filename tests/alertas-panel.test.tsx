import { expect, mock, test } from 'claude-code/testing'

import { reiniciarTemporizadores } from '../hooks/register'
import { montarSimple } from './vista-simple'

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

const P = 'workflow-agentes:'
const OPUS = 'claude-opus-5-5' // 4 $/M entrada, 20 $/M salida
const SONNET = 'claude-sonnet-5-5'

const usoSalida = (output_tokens: number, model = OPUS) => ({
  input_tokens: 0,
  output_tokens,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  model,
})

function motor(on: any, o: { toast?: boolean; modelo?: string; usage?: () => unknown } = {}) {
  const toasts: string[] = []
  mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: 'a1', model: o.modelo ?? OPUS }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('turn.step', async function* (_: any, e: any) {
    return {
      turnId: e.turnId,
      index: e.index,
      answer: '',
      toolUses: [],
      stopReason: 'end_turn',
      usage: o.usage ? o.usage() : usoSalida(30_000),
    } as never
  })
  on('agent.list', () => {
    throw new Error('sin lista')
  })
  if (o.toast !== false) {
    on('ui.toast', (_: any, e: any) => {
      toasts.push(e.text)
      return { value: undefined } as never
    })
  }
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
  on('session.start', (_: any, e: any) => e)
  return toasts
}

const spawn = ($: any, tipo: string, prompt = 'x') =>
  $.agent.spawn({ prompt, description: `tarea ${tipo}`, subagentType: tipo } as never)

const turno = ($: any, salida: number, model = OPUS) =>
  $.turn.complete({
    answer: 'ok',
    durationMs: 10,
    isAborted: false,
    turnId: 't',
    agentId: 'a1',
    reason: 'answer',
    usage: usoSalida(salida, model),
  } as never)

const paso = async ($: any) => {
  for await (const _ of $.turn.step({
    turnId: 't',
    index: 0,
    model: OPUS,
    messageCount: 1,
    agentId: 'a1',
  } as never)) {
    // solo importa que el hook se ejecute
  }
}

async function panel($: any, fn: (ui: any) => Promise<void>) {
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    await fn(ui)
  } finally {
    await ui.unmount()
  }
}

const cerrar = ($: any) =>
  $.agent.report({
    agentId: 'a1',
    subagentType: `${P}revisor`,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status: 'completed',
    text: 'hecho',
  } as never)

test('coste: aviso a 1,20 $, alerta a 3,5 $ y sin repetir', async ($, on) => {
  const toasts = motor(on)
  await spawn($, `${P}revisor`)
  await turno($, 60_000) // 1,20 $
  expect(toasts).toHaveLength(1)
  expect(toasts[0]).toContain('Revisor')
  expect(toasts[0]).toContain('coste alto')
  await cerrar($)
  await panel($, async ui => {
    const marca = await ui.find({ type: 'Text', text: /^ · coste alto$/ })
    expect(marca).toBeTruthy()
    expect(marca.props.color).toBe('warning')
  })

  await turno($, 115_000) // 3,5 $ en total
  expect(toasts).toHaveLength(2)
  expect(toasts[1]).toContain('coste muy alto')
  await panel($, async ui => {
    const marca = await ui.find({ type: 'Text', text: /^ · coste muy alto$/ })
    expect(marca.props.color).toBe('error')
  })

  await turno($, 1000)
  expect(toasts).toHaveLength(2)
  reiniciarTemporizadores()
})

test('opus para poco: una sola vez, con toast y marca', async ($, on) => {
  const toasts = motor(on)
  await spawn($, `${P}revisor`)
  await turno($, 500)
  expect(toasts).toHaveLength(1)
  expect(toasts[0]).toContain('Opus')
  await turno($, 100)
  expect(toasts).toHaveLength(1)
  await cerrar($)
  await panel($, async ui => {
    const marca = await ui.find({ type: 'Text', text: /^ · opus para poco$/ })
    expect(marca.props.color).toBe('warning')
  })
  reiniciarTemporizadores()
})

test('sonnet barato no avisa; el Director en opus con poca salida tampoco marca opus para poco', async ($, on) => {
  const toasts = motor(on, { modelo: SONNET })
  await spawn($, `${P}revisor`)
  await turno($, 500, SONNET)
  expect(toasts).toEqual([])
  reiniciarTemporizadores()
})

test('Director en opus con poca salida: sin opus para poco', async ($, on) => {
  const toasts = motor(on)
  await spawn($, `${P}director`)
  await turno($, 500)
  expect(toasts).toEqual([])
  reiniciarTemporizadores()
})

test('sin handler de ui.toast no rompe y la marca se pinta', async ($, on) => {
  motor(on, { toast: false })
  await spawn($, `${P}revisor`)
  await turno($, 60_000)
  await cerrar($)
  await panel($, async ui => {
    expect(await ui.find({ type: 'Text', text: /^ · coste alto$/ })).toBeTruthy()
  })
  reiniciarTemporizadores()
})

test('alerta en vivo con turn.step y sin duplicar al llegar turn.complete', async ($, on) => {
  const toasts = motor(on) // cada paso cuesta 30k·20/M = 0,60 $
  await spawn($, `${P}revisor`)
  await paso($)
  expect(toasts).toHaveLength(0)
  await paso($) // 1,20 $
  expect(toasts).toHaveLength(1)
  expect(toasts[0]).toContain('coste alto')
  await paso($)
  expect(toasts).toHaveLength(1) // 1,80 $
  await turno($, 90_000) // real: 1,80 $, mismo nivel
  expect(toasts).toHaveLength(1)
  reiniciarTemporizadores()
})

const SUPERFICIES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

async function enSuperficies($: any, fn: (ui: any, surface: string) => Promise<void>) {
  for (const surface of SUPERFICIES) {
    const ui = await montarSimple($, { ...PANEL, surface })
    try {
      await fn(ui, surface)
    } finally {
      await ui.unmount()
    }
  }
}

test('Ahora: subagente en curso con coste en vivo (turn.step) muestra coste alto en warning', async ($, on) => {
  const toasts = motor(on) // 0,60 $ por paso
  await spawn($, `${P}revisor`)
  await paso($)
  await paso($) // 1,20 $, sin turn.complete
  expect(toasts).toHaveLength(1)
  await enSuperficies($, async ui => {
    const marca = await ui.find({ type: 'Text', text: /^ · coste alto$/ })
    expect(marca).toBeTruthy()
    expect(marca.props.color).toBe('warning')
  })
  reiniciarTemporizadores()
})

test('Ahora: el Director con turn.complete de más de 1 $ muestra la marca', async ($, on) => {
  motor(on)
  await spawn($, `${P}director`)
  await turno($, 60_000) // 1,20 $
  await enSuperficies($, async ui => {
    const marca = await ui.find({ type: 'Text', text: /^ · coste alto$/ })
    expect(marca).toBeTruthy()
    expect(marca.props.color).toBe('warning')
  })
  reiniciarTemporizadores()
})

test('Ahora: el Director con coste en vivo (turn.step) muestra la marca', async ($, on) => {
  motor(on)
  await spawn($, `${P}director`)
  await paso($)
  await paso($) // 1,20 $
  await enSuperficies($, async ui => {
    const marca = await ui.find({ type: 'Text', text: /^ · coste alto$/ })
    expect(marca).toBeTruthy()
    expect(marca.props.color).toBe('warning')
  })
  reiniciarTemporizadores()
})

const pasoDe = async ($: any, agentId: string) => {
  for await (const _ of $.turn.step({ turnId: 't', index: 0, model: OPUS, messageCount: 1, agentId } as never)) {
    // solo importa que el hook se ejecute
  }
}

test('turn.step de un agentId desconocido no genera toast', async ($, on) => {
  const toasts = motor(on)
  await spawn($, `${P}revisor`)
  await pasoDe($, 'fantasma')
  await pasoDe($, 'fantasma')
  await pasoDe($, 'fantasma')
  expect(toasts).toEqual([])
  reiniciarTemporizadores()
})

test('turn.step de un agente ya cerrado no avisa', async ($, on) => {
  const toasts = motor(on)
  await spawn($, `${P}revisor`)
  await cerrar($)
  await paso($)
  await paso($) // 1,20 $ si se acumulara
  expect(toasts).toEqual([])
  reiniciarTemporizadores()
})

test('turn.step con usage null o sin usage no rompe', async ($, on) => {
  let usage: unknown = null
  const toasts = motor(on, { usage: () => usage })
  await spawn($, `${P}revisor`)
  await paso($)
  usage = undefined
  await paso($)
  expect(toasts).toEqual([])
  reiniciarTemporizadores()
})
