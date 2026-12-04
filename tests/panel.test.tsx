import { expect, test } from 'claude-code/testing'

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

test('un agente del workflow aparece como activo y pasa al historial al terminar', async ($, on) => {
  // Nada hay debajo del plugin: cada hook de aquí hace de motor.
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 1_000_000 }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-sonnet-5-5' }))
  on('agent.report', (_, e) => ({ text: e.text, review: { cleared: true } }) as never)

  await $.agent.spawn({
    prompt: 'Implementa el paso 2 del plan',
    description: 'Implementar paso 2',
    subagentType: 'workflow-agentes:programador',
  } as never)

  for (const surface of SUPERFICIES) {
    const ui = await $.ui.mount({ ...PANEL, surface })
    expect((await ui.find({ type: 'Text', text: /Programador/ }))?.text).toContain('sonnet')
    expect((await ui.find({ type: 'Text', text: /Implementar paso 2/ }))?.text).toContain('Implementar paso 2')
    expect((await ui.find({ type: 'Text', text: /Aún no ha terminado/ }))).toBeTruthy()
    await ui.unmount()
  }

  await $.agent.report({
    agentId: 'a1',
    subagentType: 'workflow-agentes:programador',
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status: 'completed',
    text: 'hecho',
  } as never)

  for (const surface of SUPERFICIES) {
    const ui = await $.ui.mount({ ...PANEL, surface })
    // Con la raíz siempre visible, "sin agentes" es el Director en espera.
    expect(await ui.find({ type: 'Text', text: /en espera/ })).toBeTruthy()
    // El Programador ya no tiene nodo en el árbol (solo queda la fila ✓ del Historial).
    expect(await ui.find({ type: 'Text', text: /^λ Programador/ })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /✓ Programador/ }))?.text).toContain('Implementar paso 2')
    await ui.unmount()
  }
})

test('lo que guardó una versión anterior se descarta', async ($, on) => {
  on('state.get', () => ({ value: { value: [{ tipo: 'viejo' }], version: 1 } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)

  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /en espera/ })).toBeTruthy()
  await ui.unmount()
})
