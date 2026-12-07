import { expect, mock, test } from 'claude-code/testing'

import { reiniciarTemporizadores } from '../hooks/register'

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
const OPUS = 'claude-opus-5-5'
const SONNET = 'claude-sonnet-5-5'

const uso = (output_tokens: number, model: string) => ({
  input_tokens: 0,
  output_tokens,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  model,
})

function motor(on: any, modelo: string) {
  mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: 'a1', model: modelo }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('agent.list', () => {
    throw new Error('sin lista')
  })
  on('ui.toast', () => ({ value: undefined }) as never)
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
  on('session.start', (_: any, e: any) => e)
}

const spawn = ($: any, tipo: string) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo } as never)

const turno = ($: any, salida: number, model: string) =>
  $.turn.complete({
    answer: 'ok',
    durationMs: 10,
    isAborted: false,
    turnId: 't',
    agentId: 'a1',
    reason: 'answer',
    usage: uso(salida, model),
  } as never)

async function panel($: any, fn: (ui: any) => Promise<void>) {
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    await fn(ui)
  } finally {
    await ui.unmount()
  }
}

test('panel: agente sonnet con consumo muestra el ahorro frente a opus', async ($, on) => {
  motor(on, SONNET)
  await spawn($, `${P}revisor`)
  await turno($, 100_000, SONNET) // real 1,00 $; opus 2,00 $
  await panel($, async ui => {
    // find({ key }) no ve la key de un Text: se busca por su texto.
    const linea = await ui.find({ type: 'Text', text: /^Ahorro estimado frente a todo en Opus/ })
    expect(linea?.text).toBe('Ahorro estimado frente a todo en Opus: $1,00 (50 %)')
  })
  reiniciarTemporizadores()
})

test('panel: todo con opus indica que no hay ahorro', async ($, on) => {
  motor(on, OPUS)
  await spawn($, `${P}revisor`)
  await turno($, 100_000, OPUS)
  await panel($, async ui => {
    const linea = await ui.find({ type: 'Text', text: /^Sin ahorro apreciable frente a Opus/ })
    expect(linea?.text).toBe('Sin ahorro apreciable frente a Opus')
  })
  reiniciarTemporizadores()
})

test('panel: sin agentes no aparece la línea de ahorro', async ($, on) => {
  motor(on, SONNET)
  await panel($, async ui => {
    expect(await ui.find({ type: 'Text', text: /frente a (todo en )?Opus/ })).toBeFalsy()
  })
  reiniciarTemporizadores()
})
