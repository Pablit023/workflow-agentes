import { expect, test } from 'claude-code/testing'

import { costeEstimado, dolares, precioDe, tokensCorto } from '../hooks/precios'

const PANEL = {
  plugin: 'workflow-agentes',
  component: 'Pane',
  requestId: 'workflow-agentes',
  props: {
    title: 'Equipo de agentes',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

test('precios: id exacto, con proveedor y fecha, alias y desconocido', () => {
  expect(precioDe('claude-sonnet-5-5')?.precio.entrada).toBe(2)
  expect(precioDe('us.anthropic.claude-opus-5-5')?.precio.salida).toBe(20)
  expect(precioDe('claude-haiku-4-5-20251001')?.precio.entrada).toBe(1)
  expect(precioDe('sonnet')).toEqual({ precio: { entrada: 2, salida: 10, lecturaCache: 0.1 }, exacto: false })
  expect(precioDe('gpt-x')).toBeUndefined()
})

test('coste: entrada, salida, lectura y escritura de caché', () => {
  const coste = costeEstimado('claude-opus-5-5', {
    input_tokens: 1_000_000,
    output_tokens: 100_000,
    cache_read_input_tokens: 1_000_000,
    cache_creation_input_tokens: 300_000,
    ephemeral_5m_input_tokens: 200_000,
    ephemeral_1h_input_tokens: 100_000,
  })
  // 4 + 2 + 0,2 + 0,2M·4·1,25 (=1) + 0,1M·4·2 (=0,8) = 8
  expect(Math.round((coste?.usd ?? 0) * 1e6) / 1e6).toBe(8)
  expect(coste?.exacto).toBe(true)
})

test('formato de tokens y dólares', () => {
  expect(tokensCorto(950)).toBe('950')
  expect(tokensCorto(12_345)).toBe('12,3k')
  expect(tokensCorto(2_500_000)).toBe('2,5M')
  expect(dolares(0.004)).toBe('<$0,01')
  expect(dolares(1.234)).toBe('$1,23')
})

test('el panel suma los tokens de cada turno del agente y estima su coste', async ($, on) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 1_000_000 }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [], cost: { usd: 3.5 } } }) as never)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-sonnet-5-5' }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.agent.spawn({
    prompt: 'Implementa el paso 1',
    description: 'Implementar paso 1',
    subagentType: 'workflow-agentes:programador',
  } as never)

  const usage = {
    input_tokens: 1000,
    output_tokens: 2000,
    cache_read_input_tokens: 500_000,
    cache_creation_input_tokens: 0,
    model: 'claude-sonnet-5-5',
  }
  for (const turnId of ['t1', 't2']) {
    await $.turn.complete({
      answer: 'ok',
      durationMs: 10,
      isAborted: false,
      turnId,
      agentId: 'a1',
      reason: 'answer',
      usage,
    } as never)
  }

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANEL, surface })
    // Dos turnos: entrada 2·(1000 + 500 000) = 1,0M; salida 4000;
    // coste 2·(1000·2 + 2000·10 + 500 000·0,1) / 1M = 0,144 $.
    const fila = await ui.find({ type: 'Text', text: /Programador · 1×/ })
    expect(fila?.text).toContain('↑1,0M ↓4,0k · ~$0,14')
    expect((await ui.find({ type: 'Text', text: /Total agentes/ }))?.text).toContain('~$0,14')
    expect(await ui.find({ type: 'Text', text: /Sesión completa según Claude Code: ~\$3,50/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /estimados/ })).toBeTruthy()
    await ui.unmount()
  }
})
