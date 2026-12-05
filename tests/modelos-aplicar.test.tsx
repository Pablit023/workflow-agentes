import { expect, mock, test } from 'claude-code/testing'

const TIPO = 'workflow-agentes:programador'
const CONFIG = { v: 1, roles: { programador: { modelo: 'haiku', esfuerzo: 'high' } } }

test('agent.spawn aplica el modelo del panel y lo anota con su origen', async ($, on) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  mock.clock(on, { now: 1_000_000 })
  mock.store(on, { modelos: CONFIG })
  let recibido: unknown
  on('agent.spawn', (_, e) => {
    recibido = e.model
    return { agentId: 'a1', model: 'claude-haiku-4-5' }
  })

  await $.agent.spawn({
    prompt: 'x'.repeat(50),
    description: 'Tarea',
    subagentType: TIPO,
    tool_use_id: 't1',
  } as never)
  expect(recibido).toBe('haiku')
})

test('un modelo pedido no se pisa', async ($, on) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  mock.clock(on, { now: 1_000_000 })
  mock.store(on, { modelos: CONFIG })
  let recibido: unknown
  on('agent.spawn', (_, e) => {
    recibido = e.model
    return { agentId: 'a1', model: 'claude-opus-4-5' }
  })
  await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: TIPO, model: 'opus', tool_use_id: 't2' } as never)
  expect(recibido).toBe('opus')
})

test('tool.call de Agent fija effort desde el panel', async ($, on) => {
  mock.store(on, { modelos: CONFIG })
  let recibido: unknown
  on('tool.call', { tool: 'Agent' }, (_, e) => {
    recibido = (e as { effort?: string }).effort
    return { result: {} } as never
  })
  await $.tool.call({
    tool: 'Agent',
    description: 'd',
    prompt: 'p',
    subagent_type: TIPO,
  } as never)
  expect(recibido).toBe('high')
})

test('el esfuerzo de tool.call llega al panel por tool_use_id', async ($, on) => {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  mock.clock(on, { now: 1_000_000 })
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)
  mock.store(on, { modelos: CONFIG })
  let id: string | undefined
  on('tool.call', { tool: 'Agent' }, (_, e) => {
    id = e.tool_use_id
    return { result: {} } as never
  })
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-haiku-4-5' }))
  await $.tool.call({ tool: 'Agent', description: 'd', prompt: 'p', subagent_type: TIPO } as never)
  await $.agent.spawn({ prompt: 'p', description: 'Tarea', subagentType: TIPO, tool_use_id: id } as never)
  const ui = await $.ui.mount({
    plugin: 'workflow-agentes', component: 'Pane', requestId: 'workflow-agentes', surface: 'terminal',
    props: { title: 'Equipo de agentes', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  } as never)
  expect((await ui.find({ type: 'Text', text: /Programador/ }))?.text).toContain('haiku (panel) · high')
})

const PROPS_PANEL = {
  plugin: 'workflow-agentes', component: 'Pane', requestId: 'workflow-agentes', surface: 'terminal',
  props: { title: 'Equipo de agentes', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as never

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function base(on: any) {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  mock.clock(on, { now: 1_000_000 })
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function filas($: any, rol: RegExp) {
  const ui = await $.ui.mount(PROPS_PANEL)
  return (await ui.find({ type: 'Text', text: rol }))?.text
}

test('fork por agent.spawn: no se toca model', async ($, on) => {
  base(on)
  mock.store(on, { modelos: CONFIG })
  let recibido: unknown = 'sin-llamar'
  on('agent.spawn', (_, e) => {
    recibido = e.model
    return { agentId: 'a1', model: 'claude-opus-4-5' }
  })
  await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: TIPO, fork: true, tool_use_id: 'f1' } as never)
  expect(recibido).toBeUndefined()
})

test('fork por tool.call: no se inyecta effort', async ($, on) => {
  mock.store(on, { modelos: CONFIG })
  let recibido: unknown = 'sin-llamar'
  on('tool.call', { tool: 'Agent' }, (_, e) => {
    recibido = (e as { effort?: string }).effort
    return { result: {} } as never
  })
  await $.tool.call({ tool: 'Agent', description: 'd', prompt: 'p', subagent_type: 'fork' } as never)
  expect(recibido).toBeUndefined()
})

test('subagent_type ajeno: ni model ni effort', async ($, on) => {
  base(on)
  mock.store(on, { modelos: CONFIG })
  let effort: unknown = 'sin-llamar'
  let model: unknown = 'sin-llamar'
  on('tool.call', { tool: 'Agent' }, (_, e) => {
    effort = (e as { effort?: string }).effort
    return { result: {} } as never
  })
  on('agent.spawn', (_, e) => {
    model = e.model
    return { agentId: 'a1', model: 'claude-sonnet-5-5' }
  })
  await $.tool.call({ tool: 'Agent', description: 'd', prompt: 'p', subagent_type: 'general-purpose' } as never)
  await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: 'general-purpose', tool_use_id: 'g1' } as never)
  expect(effort).toBeUndefined()
  expect(model).toBeUndefined()
})

test('sin config en el store: model sin tocar y la fila no lleva (panel)', async ($, on) => {
  base(on)
  mock.store(on, {})
  let recibido: unknown = 'sin-llamar'
  on('agent.spawn', (_, e) => {
    recibido = e.model
    return { agentId: 'a1', model: 'claude-sonnet-5-5' }
  })
  await $.agent.spawn({ prompt: 'p', description: 'Tarea', subagentType: TIPO, tool_use_id: 's1' } as never)
  expect(recibido).toBeUndefined()
  const texto = await filas($, /Programador/)
  expect(texto).toContain('sonnet')
  expect(texto).not.toContain('(panel)')
})

test('sin mock.store: el agente se lanza igual y sin (panel)', async ($, on) => {
  base(on)
  let recibido: unknown = 'sin-llamar'
  on('agent.spawn', (_, e) => {
    recibido = e.model
    return { agentId: 'a1', model: 'claude-sonnet-5-5' }
  })
  await $.agent.spawn({ prompt: 'p', description: 'Tarea', subagentType: TIPO, tool_use_id: 's2' } as never)
  expect(recibido).toBeUndefined()
  const texto = await filas($, /Programador/)
  expect(texto).toContain('sonnet')
  expect(texto).not.toContain('(panel)')
})

test('effort explícito no se pisa con el del panel', async ($, on) => {
  mock.store(on, { modelos: CONFIG })
  let recibido: unknown
  on('tool.call', { tool: 'Agent' }, (_, e) => {
    recibido = (e as { effort?: string }).effort
    return { result: {} } as never
  })
  await $.tool.call({ tool: 'Agent', description: 'd', prompt: 'p', subagent_type: TIPO, effort: 'low' } as never)
  expect(recibido).toBe('low')
})

test('modelo pedido explícito: la fila muestra (pedido)', async ($, on) => {
  base(on)
  mock.store(on, { modelos: CONFIG })
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-opus-4-5' }))
  await $.agent.spawn({ prompt: 'p', description: 'Tarea', subagentType: TIPO, model: 'opus', tool_use_id: 'p1' } as never)
  const texto = await filas($, /Programador/)
  expect(texto).toContain('opus (pedido)')
  expect(texto).not.toContain('(panel)')
})

test('config inválida en el store: se ignora sin romper', async ($, on) => {
  base(on)
  mock.store(on, { modelos: { v: 1, roles: { revisor: { modelo: 'gpt', esfuerzo: 'enorme' } } } })
  let model: unknown = 'sin-llamar'
  let effort: unknown = 'sin-llamar'
  on('tool.call', { tool: 'Agent' }, (_, e) => {
    effort = (e as { effort?: string }).effort
    return { result: {} } as never
  })
  on('agent.spawn', (_, e) => {
    model = e.model
    return { agentId: 'a1', model: 'claude-opus-4-5' }
  })
  const revisor = 'workflow-agentes:revisor'
  await $.tool.call({ tool: 'Agent', description: 'd', prompt: 'p', subagent_type: revisor } as never)
  const r = await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: revisor, tool_use_id: 'i1' } as never)
  expect(model).toBeUndefined()
  expect(effort).toBeUndefined()
  expect((r as { agentId?: string }).agentId).toBe('a1')
})

test('config con forma rota (no objeto): se ignora sin romper', async ($, on) => {
  base(on)
  mock.store(on, { modelos: 'basura' })
  let model: unknown = 'sin-llamar'
  on('agent.spawn', (_, e) => {
    model = e.model
    return { agentId: 'a1', model: 'claude-sonnet-5-5' }
  })
  await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: TIPO, tool_use_id: 'i2' } as never)
  expect(model).toBeUndefined()
})

test('resume: no se toca model', async ($, on) => {
  base(on)
  mock.store(on, { modelos: CONFIG })
  let recibido: unknown = 'sin-llamar'
  on('agent.spawn', (_, e) => {
    recibido = e.model
    return { agentId: 'a1', model: 'claude-sonnet-5-5' }
  })
  await $.agent.spawn({ prompt: 'p', description: 'd', subagentType: TIPO, resume: 'a0', tool_use_id: 'r1' } as never)
  expect(recibido).toBeUndefined()
})

test('desde el siguiente agente: el cambio del store aplica al segundo y no toca la fila del primero', async ($, on) => {
  base(on)
  const almacen: Record<string, unknown> = { modelos: { v: 1, roles: { programador: { modelo: 'haiku' } } } }
  on('store.get', (_, e) => ({ value: almacen[e.key] }) as never)
  const recibidos: unknown[] = []
  let n = 0
  on('agent.spawn', (_, e) => {
    recibidos.push(e.model)
    n++
    return { agentId: `a${n}`, model: e.model === 'opus' ? 'claude-opus-4-5' : 'claude-haiku-4-5' }
  })
  await $.agent.spawn({ prompt: 'p', description: 'Primero', subagentType: TIPO, tool_use_id: 'n1' } as never)
  // el usuario cambia el panel entre los dos lanzamientos
  almacen.modelos = { v: 1, roles: { programador: { modelo: 'opus' } } }
  await $.agent.spawn({ prompt: 'p', description: 'Segundo', subagentType: TIPO, tool_use_id: 'n2' } as never)
  expect(recibidos).toEqual(['haiku', 'opus'])
  const ui = await $.ui.mount(PROPS_PANEL)
  const textos = (await ui.findAll({ type: 'Text', text: /Programador/ })).map(t => t.text)
  expect(textos.some(t => t?.includes('haiku (panel)'))).toBe(true)
  expect(textos.some(t => t?.includes('opus (panel)'))).toBe(true)
})

test('resume por agent.spawn con el panel en high: la fila no muestra esfuerzo', async ($, on) => {
  base(on)
  mock.store(on, { modelos: CONFIG })
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-sonnet-5-5' }))
  await $.agent.spawn({ prompt: 'p', description: 'Tarea', subagentType: TIPO, resume: 'a0', tool_use_id: 'r2' } as never)
  const texto = await filas($, /Programador/)
  expect(texto).toContain('sonnet')
  expect(texto).not.toContain('high')
})

test('workflow por agent.spawn con el panel en high: la fila no muestra esfuerzo', async ($, on) => {
  base(on)
  mock.store(on, { modelos: CONFIG })
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-haiku-4-5' }))
  await $.agent.spawn({ prompt: 'p', description: 'Tarea', subagentType: TIPO, workflow: true, tool_use_id: 'w1' } as never)
  const texto = await filas($, /Programador/)
  expect(texto).toContain('haiku')
  expect(texto).not.toContain('high')
})

test('con modelo y esfuerzo en el panel, tool.call recibe effort pero NO model', async ($, on) => {
  mock.store(on, { modelos: CONFIG })
  let visto: { effort?: string; model?: string } = {}
  on('tool.call', { tool: 'Agent' }, (_, e) => {
    visto = e as never
    return { result: {} } as never
  })
  await $.tool.call({ tool: 'Agent', description: 'd', prompt: 'p', subagent_type: TIPO } as never)
  expect(visto.effort).toBe('high')
  expect(visto.model).toBeUndefined()
})

test('si el store lanza al leer durante el spawn, el agente se lanza igual', async ($, on) => {
  base(on)
  on('store.get', () => {
    throw new Error('store roto')
  })
  let recibido: unknown = 'sin-llamar'
  on('agent.spawn', (_, e) => {
    recibido = e.model
    return { agentId: 'a1', model: 'claude-sonnet-5-5' }
  })
  const r = await $.agent.spawn({ prompt: 'p', description: 'Tarea', subagentType: TIPO, tool_use_id: 'x1' } as never)
  expect((r as { agentId?: string }).agentId).toBe('a1')
  expect(recibido).toBeUndefined()
})
