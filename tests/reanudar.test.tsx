import { expect, mock, test } from 'claude-code/testing'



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

const P = 'workflow-agentes:'

/** Motor mínimo en el que todo spawn devuelve el mismo id, como hace un agente reanudado. */
function motor(on: any) {
  mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('agent.list', () => ({ value: [] }))
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
}

const turno = ($: any) =>
  $.turn.complete({
    answer: 'ok',
    durationMs: 10,
    isAborted: false,
    turnId: 't',
    agentId: 'a1',
    reason: 'answer',
    usage: {
      input_tokens: 1000,
      output_tokens: 2000,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
      model: 'claude-sonnet-5-5',
    },
  } as never)

test('un agente reanudado reutiliza su entrada y no suma sus tokens dos veces', async ($, on) => {
  motor(on)
  const tipo = `${P}programador`
  await $.agent.spawn({ prompt: 'x', description: 'primera', subagentType: tipo } as never)
  await turno($)
  await $.agent.report({ agentId: 'a1', subagentType: tipo, provider: { plugin: 'workflow-agentes', tier: 'user' }, status: 'completed', text: 'hecho' } as never)
  // Reanudación: mismo id.
  await $.agent.spawn({ prompt: 'sigue', description: 'segunda', subagentType: tipo, resume: { id: 'a1' } } as never)
  await turno($)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    // Una sola entrada, con los dos turnos sumados una vez: 2 × 2,0k de salida.
    const fila = await ui.find({ type: 'Text', text: /Programador · 1×/ })
    expect(fila?.text).toContain('↓4,0k')
    expect(await ui.find({ type: 'Text', text: /Programador · 2×/ })).toBeFalsy()
  } finally {
    await ui.unmount()
  }
})
