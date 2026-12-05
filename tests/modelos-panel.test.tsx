import { expect, mock, test } from 'claude-code/testing'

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

const SUPERFICIES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

function base(on: any, inicial: Record<string, unknown> = {}, setFalla = false, bloqueo?: Promise<void>) {
  on('ui.open', () => ({ value: { isPlaced: true } }))
  mock.clock(on, { now: 1_000_000 })
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }) as never)
  on('session.start', (_: any, e: any) => e)
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  const almacen: Record<string, unknown> = { ...inicial }
  const escrituras: unknown[] = []
  const borrados: string[] = []
  on('store.get', (_: any, e: any) => ({ value: almacen[e.key] }) as never)
  on('store.set', async (_: any, e: any) => {
    if (bloqueo) await bloqueo
    if (setFalla) throw new Error('disco lleno')
    almacen[e.key] = e.value
    escrituras.push(e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('store.delete', (_: any, e: any) => {
    delete almacen[e.key]
    borrados.push(e.key)
    return { value: { isDeleted: true } } as never
  })
  return { almacen, escrituras, borrados }
}

const montar = ($: any, surface = 'terminal') => $.ui.mount({ ...PANEL, surface })
const pulsar = async (ui: any, key: string, n = 1) => {
  for (let i = 0; i < n; i++) {
    await ui.press({ key })
    for (let j = 0; j < 30; j++) await Promise.resolve()
  }
}
const etiqueta = async (ui: any, key: string) => {
  const b = await ui.find({ key })
  return String(b?.text ?? b?.props?.label ?? '')
}

test('plegado no muestra filas; al pulsar la cabecera aparecen', async ($, on) => {
  base(on)
  for (const surface of SUPERFICIES) {
    const ui = await montar($, surface)
    try {
      expect(await ui.find({ key: 'modelo-revisor' })).toBeFalsy()
      expect(await etiqueta(ui, 'modelos-plegar')).toContain('Modelos ▸')
      await pulsar(ui, 'modelos-plegar')
      expect(await ui.find({ key: 'modelo-revisor' })).toBeTruthy()
      expect(await etiqueta(ui, 'modelos-plegar')).toContain('▾')
      await pulsar(ui, 'modelos-plegar')
      expect(await ui.find({ key: 'modelo-revisor' })).toBeFalsy()
    } finally {
      await ui.unmount()
    }
  }
})

test('pulsar modelo-revisor: haiku, se guarda y queda primary', async ($, on) => {
  const { escrituras } = base(on)
  const ui = await montar($)
  try {
    await pulsar(ui, 'modelos-plegar')
    expect(await etiqueta(ui, 'modelo-revisor')).toContain('modelo: por defecto (opus)')
    expect((await ui.find({ key: 'modelo-revisor' }))?.props?.variant).toBe('secondary')
    await pulsar(ui, 'modelo-revisor')
    expect(await etiqueta(ui, 'modelo-revisor')).toContain('modelo: haiku')
    expect(escrituras.at(-1)).toEqual({ v: 1, roles: { revisor: { modelo: 'haiku' } } })
    expect((await ui.find({ key: 'modelo-revisor' }))?.props?.variant).toBe('primary')
    expect(await etiqueta(ui, 'modelos-plegar')).toContain('Modelos (1 cambiados)')
  } finally {
    await ui.unmount()
  }
})

test('4 pulsaciones devuelven el modelo a por defecto y borran la clave', async ($, on) => {
  const { almacen, borrados } = base(on)
  const ui = await montar($)
  try {
    await pulsar(ui, 'modelos-plegar')
    await pulsar(ui, 'modelo-revisor', 4)
    expect(await etiqueta(ui, 'modelo-revisor')).toContain('modelo: por defecto (opus)')
    expect((await ui.find({ key: 'modelo-revisor' }))?.props?.variant).toBe('secondary')
    expect(borrados).toContain('modelos')
    expect(almacen.modelos).toBeUndefined()
  } finally {
    await ui.unmount()
  }
})

test('esfuerzo-tester hace el ciclo completo de 6 pulsaciones', async ($, on) => {
  const { escrituras } = base(on)
  const ui = await montar($)
  try {
    await pulsar(ui, 'modelos-plegar')
    const vistos: string[] = []
    for (let i = 0; i < 6; i++) {
      await pulsar(ui, 'esfuerzo-tester')
      vistos.push(await etiqueta(ui, 'esfuerzo-tester'))
    }
    const esperados = ['low', 'medium', 'high', 'xhigh', 'max']
    esperados.forEach((v, i) => expect(vistos[i]).toContain(`esfuerzo: ${v}`))
    expect(vistos[5]).toContain('esfuerzo: por defecto')
    expect(escrituras.at(-1)).toEqual({ v: 1, roles: { tester: { esfuerzo: 'max' } } })
  } finally {
    await ui.unmount()
  }
})

test('Restablecer lo vacía todo', async ($, on) => {
  const { almacen, borrados } = base(on, {
    modelos: { v: 1, roles: { revisor: { modelo: 'haiku' }, tester: { esfuerzo: 'high' } } },
  })
  const ui = await montar($)
  try {
    await $.session.start({ cwd: '/proyecto' } as never)
    await pulsar(ui, 'modelos-plegar')
    await pulsar(ui, 'modelos-restablecer')
    expect(await etiqueta(ui, 'modelo-revisor')).toContain('modelo: por defecto (opus)')
    expect(await etiqueta(ui, 'esfuerzo-tester')).toContain('esfuerzo: por defecto')
    expect(await etiqueta(ui, 'modelos-plegar')).not.toContain('cambiados')
    expect(borrados).toContain('modelos')
    expect(almacen.modelos).toBeUndefined()
  } finally {
    await ui.unmount()
  }
})

test('con el bloque abierto aparece la nota "Se aplica desde el siguiente agente lanzado"', async ($, on) => {
  base(on)
  const ui = await montar($)
  try {
    expect(await ui.find({ type: 'Text', text: /Se aplica desde el siguiente agente lanzado/ })).toBeFalsy()
    await pulsar(ui, 'modelos-plegar')
    expect(await ui.find({ type: 'Text', text: /Se aplica desde el siguiente agente lanzado/ })).toBeTruthy()
  } finally {
    await ui.unmount()
  }
})

test('persistencia: con el store precargado el panel muestra los valores', async ($, on) => {
  base(on, {
    modelos: { v: 1, roles: { revisor: { modelo: 'haiku' }, tester: { esfuerzo: 'high' } } },
  })
  await $.session.start({ cwd: '/proyecto' } as never)
  for (const surface of SUPERFICIES) {
    const ui = await montar($, surface)
    try {
      expect(await etiqueta(ui, 'modelos-plegar')).toContain('Modelos (2 cambiados)')
      // el átomo de plegado es compartido entre montajes: solo se abre si sigue plegado
      if (!(await ui.find({ key: 'modelo-revisor' }))) await pulsar(ui, 'modelos-plegar')
      expect(await etiqueta(ui, 'modelo-revisor')).toContain('modelo: haiku')
      expect(await etiqueta(ui, 'esfuerzo-tester')).toContain('esfuerzo: high')
    } finally {
      await ui.unmount()
    }
  }
})

test('un spawn después de pulsar usa el modelo nuevo', async ($, on) => {
  base(on)
  const recibidos: unknown[] = []
  on('agent.spawn', (_: any, e: any) => {
    recibidos.push(e.model)
    return { agentId: 'a1', model: 'claude-haiku-4-5' }
  })
  const ui = await montar($)
  try {
    await pulsar(ui, 'modelos-plegar')
    await pulsar(ui, 'modelo-programador')
    await $.agent.spawn({
      prompt: 'p',
      description: 'Tarea',
      subagentType: 'workflow-agentes:programador',
      tool_use_id: 'z1',
    } as never)
    expect(recibidos).toEqual(['haiku'])
  } finally {
    await ui.unmount()
  }
})

test('un store cuyo set lanza: hay toast y la etiqueta conserva el cambio', async ($, on) => {
  base(on, {}, true)
  const toasts: string[] = []
  on('ui.toast', (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined } as never
  })
  const ui = await montar($)
  try {
    await pulsar(ui, 'modelos-plegar')
    await pulsar(ui, 'modelo-revisor')
    expect(toasts).toContain('No se pudo guardar la configuración de modelos')
    expect(await etiqueta(ui, 'modelo-revisor')).toContain('modelo: haiku')
  } finally {
    await ui.unmount()
  }
})

test('pulsaciones seguidas: el store acaba con el último valor del átomo', async ($, on) => {
  const { almacen } = base(on)
  const ui = await montar($)
  try {
    await pulsar(ui, 'modelos-plegar')
    await ui.press({ key: 'modelo-revisor' })
    await ui.press({ key: 'modelo-revisor' })
    for (let j = 0; j < 100; j++) await Promise.resolve()
    expect(await etiqueta(ui, 'modelo-revisor')).toContain('modelo: sonnet')
    expect(almacen.modelos).toEqual({ v: 1, roles: { revisor: { modelo: 'sonnet' } } })
  } finally {
    await ui.unmount()
  }
})

test('con un set sin resolver, un spawn usa el valor nuevo del átomo y no el viejo del store', async ($, on) => {
  let liberar: () => void = () => {}
  const bloqueo = new Promise<void>(r => {
    liberar = r
  })
  const { almacen } = base(on, {}, false, bloqueo)
  const recibidos: unknown[] = []
  on('agent.spawn', (_: any, e: any) => {
    recibidos.push(e.model)
    return { agentId: 'a1', model: 'claude-haiku-4-5' }
  })
  const ui = await montar($)
  try {
    await pulsar(ui, 'modelos-plegar')
    await pulsar(ui, 'modelo-programador')
    expect(almacen.modelos).toBeUndefined() // el set sigue colgado
    await $.agent.spawn({
      prompt: 'p',
      description: 'Tarea',
      subagentType: 'workflow-agentes:programador',
      tool_use_id: 'p1',
    } as never)
    expect(recibidos).toEqual(['haiku'])
    expect(await etiqueta(ui, 'modelo-programador')).toContain('modelo: haiku')
    liberar()
    for (let j = 0; j < 100; j++) await Promise.resolve()
    expect(almacen.modelos).toEqual({ v: 1, roles: { programador: { modelo: 'haiku' } } })
    expect(await etiqueta(ui, 'modelo-programador')).toContain('modelo: haiku')
  } finally {
    liberar()
    await ui.unmount()
  }
})
