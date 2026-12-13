import { expect, mock, test } from 'claude-code/testing'
import { DESPEDIDA_MS } from '../hooks/fases'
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

test('un agente del workflow aparece como activo y pasa al historial al terminar', async ($, on) => {
  // Nada hay debajo del plugin: cada hook de aquí hace de motor.
  on('ui.open', () => ({ value: { isPlaced: true } }))
  const reloj = mock.clock(on, { now: 1_000_000 })
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-sonnet-5-5' }))
  on('agent.report', (_, e) => ({ text: e.text, review: { cleared: true } }) as never)

  await $.agent.spawn({
    prompt: 'Implementa el paso 2 del plan',
    description: 'Implementar paso 2',
    subagentType: 'workflow-agentes:programador',
  } as never)

  for (const surface of SUPERFICIES) {
    const ui = await montarSimple($, { ...PANEL, surface })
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

  // Recién entregado sigue en el árbol unos segundos.
  for (const surface of SUPERFICIES) {
    const ui = await montarSimple($, { ...PANEL, surface })
    expect((await ui.find({ type: 'Text', text: /→ Programador/ }))?.text).toContain('entregado ✓')
    await ui.unmount()
  }
  await reloj.advance(DESPEDIDA_MS)

  for (const surface of SUPERFICIES) {
    const ui = await montarSimple($, { ...PANEL, surface })
    // Con la raíz siempre visible, "sin agentes" es el Director en espera.
    expect(await ui.find({ type: 'Text', text: /en espera/ })).toBeTruthy()
    // El Programador ya no tiene nodo en el árbol (solo queda la fila ✓ del Historial).
    expect(await ui.find({ type: 'Text', text: /^λ Programador/ })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /✓ Programador/ }))?.text).toContain('Implementar paso 2')
    await ui.unmount()
  }
})

test('lo que guardó una versión anterior se descarta', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  on('state.get', () => ({ value: { value: [{ tipo: 'viejo' }], version: 1 } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)

  // Todo lo guardado se descarta, también la vista: sale el escenario por defecto, vacío.
  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop' })
  const dibujos = await ui.findAll({ type: 'Svg' })
  expect(dibujos.map((d: any) => d.props.alt)).toEqual(['Equipo de agentes. Claude en espera.'])
  await ui.unmount()
  const texto = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  expect(await texto.find({ type: 'Text', text: /en espera/ })).toBeTruthy()
  await texto.unmount()
})
