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

type Opc = {
  prefs?: unknown
  notify?: 'ok' | 'sin-canal' | 'lanza' | 'ninguno'
  audio?: boolean
  toast?: boolean
}

function motor(on: any, o: Opc = {}) {
  const notifies: { text: string; title?: string; key?: string }[] = []
  const audios: any[] = []
  const toasts: string[] = []
  const almacen: Record<string, unknown> = {}
  if (o.prefs !== undefined) almacen.avisos = o.prefs
  const escrituras: unknown[] = []
  mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', (_: any, e: any) => ({ agentId: e.tool_use_id ?? 'a1', model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  on('agent.list', () => {
    throw new Error('sin lista')
  })
  on('store.get', (_: any, e: any) => ({ value: almacen[e.key] }) as never)
  on('store.set', (_: any, e: any) => {
    almacen[e.key] = e.value
    escrituras.push(e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('store.delete', (_: any, e: any) => {
    delete almacen[e.key]
    return { value: { isDeleted: true } } as never
  })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
  on('session.start', (_: any, e: any) => e)
  mock.env(on, { HOME: '/h' })
  const modo = o.notify ?? 'ok'
  if (modo === 'ok') {
    on('ui.notify', (_: any, e: any) => {
      notifies.push(e)
      return { value: { isSent: true, channel: 'client' } } as never
    })
  } else if (modo === 'sin-canal') {
    on('ui.notify', (_: any, e: any) => {
      notifies.push(e)
      return { value: { isSent: false, reason: 'no-channel' } } as never
    })
  } else if (modo === 'lanza') {
    on('ui.notify', (_: any, e: any) => {
      notifies.push(e)
      throw new Error('sin canal')
    })
  }
  if (o.audio !== false) {
    on('audio.play', (_: any, e: any) => {
      audios.push(e)
      return { value: undefined } as never
    })
  }
  if (o.toast !== false) {
    on('ui.toast', (_: any, e: any) => {
      toasts.push(e.text)
      return { value: undefined } as never
    })
  }
  return { notifies, audios, toasts, almacen, escrituras }
}

const spawn = ($: any, tipo: string, id: string) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo, tool_use_id: id } as never)

const informe = (
  $: any,
  tipo: string,
  status: 'completed' | 'failed' | 'stopped',
  text: string,
  id = 'a1',
) =>
  $.agent.report({
    agentId: id,
    subagentType: `${P}${tipo}`,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status,
    text,
  } as never)

const PREGUNTA_DIRECTOR = '## Pregunta para el usuario\n¿Qué base de datos uso?'
const PREGUNTA_SUB = 'PREGUNTA: ¿Qué rama reviso?'

// El aviso corre en segundo plano (el plugin se carga aparte, otra instancia de
// módulo): se cede el turno hasta que la condición se cumple o se agota el tope.
const hasta = async (cond: () => boolean, max = 2000, que = 'la condición esperada') => {
  for (let j = 0; j < max; j++) {
    if (cond()) return
    await Promise.resolve()
  }
  if (cond()) return
  throw new Error(`hasta: se agotaron ${max} ticks sin cumplirse ${que}`)
}

const pulsar = (ui: any, key: string) => ui.press({ key })

// Evento centinela: un Director que completa con otro agentId y que sí avisa.
// Sirve para probar que un aviso NO llegó: si el centinela ya llegó, lo anterior
// (que se emitió antes) también habría llegado.
const centinela = async ($: any, id = 'centinela') => {
  await spawn($, `${P}director`, id)
  await informe($, 'director', 'completed', 'Centinela', id)
}
const etiqueta = async (ui: any, key: string) => {
  const b = await ui.find({ key })
  return String(b?.text ?? b?.props?.label ?? '')
}

test('Director completa: 1 notify y 1 audio wav', async ($, on) => {
  const m = motor(on)
  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'completed', 'Todo listo')
  await hasta(() => m.notifies.length >= 1 && m.audios.length >= 1, 2000, 'notify y audio')
  expect(m.notifies).toHaveLength(1)
  expect(m.notifies[0]!.text).toContain('ha entregado')
  expect(m.notifies[0]!.title).toBe('Equipo de agentes')
  expect(m.audios).toHaveLength(1)
  expect(m.audios[0].clip.mime).toBe('audio/wav')
  expect(m.toasts).toEqual([])
  reiniciarTemporizadores()
})

test('Director con pregunta: notify con «pregunta»', async ($, on) => {
  const m = motor(on)
  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'completed', PREGUNTA_DIRECTOR)
  await hasta(() => m.notifies.length >= 1, 2000, 'notify de pregunta')
  expect(m.notifies).toHaveLength(1)
  expect(m.notifies[0]!.text).toContain('pregunta')
  expect(m.notifies[0]!.text).not.toContain('ha entregado')
  reiniciarTemporizadores()
})

test('Director fallido avisa; detenido no', async ($, on) => {
  const m = motor(on)
  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'failed', 'roto')
  await hasta(() => m.notifies.length >= 1 && m.audios.length >= 1, 2000, 'aviso del Director fallido')
  expect(m.notifies).toHaveLength(1)
  expect(m.notifies[0]!.text).toContain('ha fallado')

  // detenido no avisa; el centinela (completado, otro id) sí: llega solo su aviso
  await spawn($, `${P}director`, 'a2')
  await informe($, 'director', 'stopped', 'parado', 'a2')
  await centinela($)
  await hasta(() => m.notifies.length >= 2, 2000, 'aviso del centinela')
  expect(m.notifies).toHaveLength(2)
  expect(m.notifies[1]!.text).toContain('ha entregado')
  expect(m.audios).toHaveLength(2)
  reiniciarTemporizadores()
})

test('subagente: completado no avisa, preguntando sí', async ($, on) => {
  const m = motor(on)
  await spawn($, `${P}revisor`, 'r1')
  await informe($, 'revisor', 'completed', 'sin hallazgos', 'r1')
  await centinela($)
  await hasta(() => m.notifies.length >= 1, 2000, 'aviso del centinela')
  expect(m.notifies).toHaveLength(1) // solo el centinela
  expect(m.notifies[0]!.text).toContain('ha entregado')
  expect(m.audios).toHaveLength(1)

  await spawn($, `${P}revisor`, 'r2')
  await informe($, 'revisor', 'completed', PREGUNTA_SUB, 'r2')
  await hasta(() => m.notifies.length >= 2, 2000, 'aviso de pregunta del Revisor')
  expect(m.notifies).toHaveLength(2)
  expect(m.notifies[1]!.text).toContain('Revisor pregunta')
  reiniciarTemporizadores()
})

test('notify no enviada: 1 toast con el mismo texto', async ($, on) => {
  const m = motor(on, { notify: 'sin-canal' })
  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'completed', 'Todo listo')
  await hasta(() => m.notifies.length >= 1 && m.toasts.length >= 1, 2000, 'notify y toast')
  expect(m.notifies).toHaveLength(1)
  expect(m.toasts).toEqual([m.notifies[0]!.text])
  reiniciarTemporizadores()
})

test('notify que lanza: cae a toast', async ($, on) => {
  const m = motor(on, { notify: 'lanza' })
  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'failed', 'roto')
  await hasta(() => m.toasts.length >= 1, 2000, 'toast de respaldo')
  expect(m.toasts).toEqual([m.notifies[0]!.text])
  expect(m.toasts[0]).toContain('ha fallado')
  reiniciarTemporizadores()
})

test('interruptor Notificaciones: guarda, cambia etiqueta y silencia notify y toast', async ($, on) => {
  const m = motor(on)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    expect(await etiqueta(ui, 'avisos-notificaciones')).toContain('Notificaciones: sí')
    await pulsar(ui, 'avisos-notificaciones')
    expect(m.escrituras.at(-1)).toEqual({ v: 1, sonido: true, notificaciones: false })
    expect(await etiqueta(ui, 'avisos-notificaciones')).toContain('Notificaciones: no')
    await spawn($, `${P}director`, 'a1')
    await informe($, 'director', 'completed', 'Todo listo')
    // sin notify: el audio.play del propio informe es la señal de que se procesó
    await hasta(() => m.audios.length >= 1, 2000, 'audio.play con notificaciones apagadas')
    await centinela($)
    await hasta(() => m.audios.length >= 2, 2000, 'audio.play del centinela')
    expect(m.notifies).toEqual([])
    expect(m.toasts).toEqual([])
    expect(m.audios).toHaveLength(2)
  } finally {
    await ui.unmount()
    reiniciarTemporizadores()
  }
})

test('interruptor Sonido: guarda, cambia etiqueta y silencia audio', async ($, on) => {
  const m = motor(on)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    expect(await etiqueta(ui, 'avisos-sonido')).toContain('Sonido: sí')
    await pulsar(ui, 'avisos-sonido')
    expect(m.escrituras.at(-1)).toEqual({ v: 1, sonido: false, notificaciones: true })
    expect(await etiqueta(ui, 'avisos-sonido')).toContain('Sonido: no')
    await spawn($, `${P}director`, 'a1')
    await informe($, 'director', 'completed', 'Todo listo')
    await centinela($)
    await hasta(() => m.notifies.length >= 2, 2000, 'notify del informe y del centinela')
    expect(m.notifies).toHaveLength(2)
    expect(m.audios).toEqual([])
    await pulsar(ui, 'avisos-sonido')
    expect(m.escrituras.at(-1)).toEqual({ v: 1, sonido: true, notificaciones: true })
  } finally {
    await ui.unmount()
    reiniciarTemporizadores()
  }
})

test('prefs precargadas sin sonido: no hay audio.play pero sí notify', async ($, on) => {
  const m = motor(on, { prefs: { v: 1, sonido: false, notificaciones: true } })
  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'completed', 'Todo listo')
  await hasta(() => m.notifies.length >= 1, 2000, 'notify con sonido apagado')
  expect(m.notifies).toHaveLength(1)
  await centinela($)
  await hasta(() => m.notifies.length >= 2, 2000, 'notify del centinela')
  expect(m.audios).toEqual([])
  reiniciarTemporizadores()
})

test('dos informes iguales del mismo id: un solo aviso; tras relanzar el id vuelve a avisar', async ($, on) => {
  const m = motor(on)
  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'completed', 'Todo listo')
  await hasta(() => m.notifies.length >= 1, 2000, 'primer aviso')
  await informe($, 'director', 'completed', 'Todo listo')
  await centinela($)
  await hasta(() => m.notifies.length >= 2, 2000, 'aviso del centinela')
  expect(m.notifies).toHaveLength(2) // el duplicado no avisó: solo primer aviso + centinela
  expect(m.notifies[1]!.text).toContain('ha entregado')
  expect(m.audios).toHaveLength(2)

  await spawn($, `${P}director`, 'a1')
  await informe($, 'director', 'completed', 'Otra entrega')
  await hasta(() => m.notifies.length >= 3, 2000, 'aviso tras relanzar el id')
  expect(m.notifies).toHaveLength(3)
  reiniciarTemporizadores()
})

test('sin handlers de notify ni audio el informe llega igual', async ($, on) => {
  const m = motor(on, { notify: 'ninguno', audio: false })
  await spawn($, `${P}director`, 'a1')
  const r = await informe($, 'director', 'completed', 'Todo listo')
  expect(r).toBeTruthy()
  expect(m.notifies).toEqual([])
  reiniciarTemporizadores()
})
