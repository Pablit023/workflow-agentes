import { expect, mock, test } from 'claude-code/testing'
import { reiniciarTemporizadores } from '../hooks/register'
import { CLAVE_VISTA, VISTA_POR_DEFECTO, alternarVista, etiquetaVista, normalizarVista } from '../hooks/vista'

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

// ---------- Unitarios ----------

test('normalizarVista: por defecto escenario con gotas', () => {
  expect(VISTA_POR_DEFECTO).toEqual({ v: 1, modo: 'escenario', personajes: 'gotas' })
  expect(normalizarVista(undefined)).toEqual(VISTA_POR_DEFECTO)
  expect(normalizarVista(null)).toEqual(VISTA_POR_DEFECTO)
  expect(normalizarVista([{ tipo: 'viejo' }])).toEqual(VISTA_POR_DEFECTO)
  expect(normalizarVista({ modo: 'raro', personajes: 3 })).toEqual(VISTA_POR_DEFECTO)
})

test('normalizarVista: conserva valores válidos', () => {
  expect(normalizarVista({ modo: 'simple', personajes: 'nuevos' })).toEqual({ v: 1, modo: 'simple', personajes: 'nuevos' })
  expect(normalizarVista({ modo: 'simple' })).toEqual({ v: 1, modo: 'simple', personajes: 'gotas' })
})

test('alternarVista: cambia un campo y deja el otro', () => {
  const base = normalizarVista(undefined)
  expect(alternarVista(base, 'modo')).toEqual({ v: 1, modo: 'simple', personajes: 'gotas' })
  expect(alternarVista(alternarVista(base, 'modo'), 'modo')).toEqual(base)
  expect(alternarVista(base, 'personajes')).toEqual({ v: 1, modo: 'escenario', personajes: 'nuevos' })
  expect(alternarVista(alternarVista(base, 'personajes'), 'personajes')).toEqual(base)
})

test('etiquetaVista: textos de los botones', () => {
  expect(etiquetaVista(VISTA_POR_DEFECTO, 'modo')).toBe('Vista: escenario')
  expect(etiquetaVista(VISTA_POR_DEFECTO, 'personajes')).toBe('Personajes: gotas')
  expect(etiquetaVista({ v: 1, modo: 'simple', personajes: 'nuevos' }, 'modo')).toBe('Vista: simple')
  expect(etiquetaVista({ v: 1, modo: 'simple', personajes: 'nuevos' }, 'personajes')).toBe('Personajes: nuevos')
})

// ---------- Panel ----------

function motor(on: any, guardado?: unknown, o: { storeFalla?: boolean; toasts?: string[] } = {}) {
  let n = 0
  const almacen: Record<string, unknown> = {}
  if (guardado !== undefined) almacen[CLAVE_VISTA] = guardado
  const escrituras: unknown[] = []
  mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: `a${++n}`, model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  on('agent.list', () => {
    throw new Error('sin lista')
  })
  on('store.get', (_: any, e: any) => ({ value: almacen[e.key] }) as never)
  on('store.set', (_: any, e: any) => {
    if (o.storeFalla) throw new Error('sin disco')
    almacen[e.key] = e.value
    if (e.key === CLAVE_VISTA) escrituras.push(e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('store.delete', (_: any, e: any) => {
    delete almacen[e.key]
    return { value: { isDeleted: true } } as never
  })
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
  on('session.start', (_: any, e: any) => e)
  on('classic.SessionStart', () => ({}))
  on('ui.toast', (_: any, e: any) => {
    o.toasts?.push(e.text)
    return { value: undefined } as never
  })
  return { almacen, escrituras }
}

const spawn = ($: any, tipo: string, extra: Record<string, unknown> = {}) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo, ...extra } as never)

const etiqueta = async (ui: any, key: string) => {
  const b = await ui.find({ key })
  return b ? String(b.text ?? b.props?.label ?? '') : undefined
}

const escenas = async (ui: any) =>
  ((await ui.findAll({ type: 'Svg' })) as any[]).filter(d => String(d.props.alt).startsWith('Equipo de agentes.'))

test('escritorio: por defecto el escenario, con sus dos botones y sin árbol', async ($, on) => {
  motor(on)
  await spawn($, `${P}director`)
  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop' })
  try {
    const [escena, ...otras] = await escenas(ui)
    expect(otras).toHaveLength(0)
    expect(escena.props.isInteractive).toBe(true)
    expect(escena.props.alt).toContain('Director recibe una tarea: tarea workflow-agentes:director')
    expect(escena.props.source).toContain('<svg')
    // panel de 60 celdas: dos columnas y el ancho del panel; el Svg lleva ancho y alto, porque
    // sin ellos el marco interactivo se queda en ~150 px de alto y el dibujo sale diminuto
    expect(escena.props.source).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 284 [\d.]+" width="445"/)
    expect(escena.props.width).toBe(445)
    const alto = Number(/ height="(\d+)"/.exec(escena.props.source)?.[1])
    expect(escena.props.height).toBe(alto)
    expect(alto).toBeGreaterThan(445)
    expect(await etiqueta(ui, 'vista-modo')).toBe('Vista: escenario')
    expect(await etiqueta(ui, 'vista-personajes')).toBe('Personajes: gotas')
    // el árbol no se dibuja
    expect(await ui.find({ type: 'Text', text: /★ Director/ })).toBeFalsy()
  } finally {
    await ui.unmount()
    reiniciarTemporizadores()
  }
})

test('escritorio ancho: más columnas en el escenario', async ($, on) => {
  motor(on)
  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop', props: { ...PANEL.props, bodyColumns: 160 } })
  try {
    const [escena] = await escenas(ui)
    expect(escena.props.source).toMatch(/viewBox="0 0 698 /)
  } finally {
    await ui.unmount()
  }
})

test('terminal: siempre el árbol y sin botones de vista', async ($, on) => {
  motor(on)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    expect(await ui.find({ type: 'Text', text: /★ Director/ })).toBeTruthy()
    expect(await ui.findAll({ type: 'Svg' })).toHaveLength(0)
    expect(await etiqueta(ui, 'vista-modo')).toBeUndefined()
    expect(await etiqueta(ui, 'vista-personajes')).toBeUndefined()
  } finally {
    await ui.unmount()
  }
})

test('botón Vista: pasa al árbol, lo guarda y oculta el de personajes; y vuelve', async ($, on) => {
  const m = motor(on)
  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop' })
  try {
    await ui.press({ key: 'vista-modo' })
    expect(m.escrituras.at(-1)).toEqual({ v: 1, modo: 'simple', personajes: 'gotas' })
    expect(await etiqueta(ui, 'vista-modo')).toBe('Vista: simple')
    expect(await etiqueta(ui, 'vista-personajes')).toBeUndefined()
    expect(await escenas(ui)).toHaveLength(0)
    expect(await ui.find({ type: 'Text', text: /★ Director/ })).toBeTruthy()

    await ui.press({ key: 'vista-modo' })
    expect(m.escrituras.at(-1)).toEqual({ v: 1, modo: 'escenario', personajes: 'gotas' })
    expect(await escenas(ui)).toHaveLength(1)
  } finally {
    await ui.unmount()
  }
})

test('botón Personajes: cambia el dibujo y lo guarda', async ($, on) => {
  const m = motor(on)
  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop' })
  try {
    const antes = (await escenas(ui))[0].props.source as string
    await ui.press({ key: 'vista-personajes' })
    expect(m.escrituras.at(-1)).toEqual({ v: 1, modo: 'escenario', personajes: 'nuevos' })
    expect(await etiqueta(ui, 'vista-personajes')).toBe('Personajes: nuevos')
    const despues = (await escenas(ui))[0].props.source as string
    expect(despues).not.toBe(antes)
    // el planificador en espera es un hexágono en los nuevos
    expect(despues).toContain('M32 13L50 23.5V44.5L32 55L14 44.5V23.5Z')
    expect(antes).not.toContain('M32 13L50 23.5V44.5L32 55L14 44.5V23.5Z')
  } finally {
    await ui.unmount()
  }
})

test('al empezar la sesión se carga la vista guardada', async ($, on) => {
  motor(on, { v: 1, modo: 'simple', personajes: 'nuevos' })
  await $.session.start({ cwd: '/proyecto' } as never)
  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop' })
  try {
    expect(await etiqueta(ui, 'vista-modo')).toBe('Vista: simple')
    expect(await ui.find({ type: 'Text', text: /★ Director/ })).toBeTruthy()
    await ui.press({ key: 'vista-modo' })
    expect(await etiqueta(ui, 'vista-personajes')).toBe('Personajes: nuevos')
  } finally {
    await ui.unmount()
    reiniciarTemporizadores()
  }
})

test('si el store falla al guardar, la vista cambia igual en el panel', async ($, on) => {
  const avisos: string[] = []
  motor(on, undefined, { storeFalla: true, toasts: avisos })
  const ui = await $.ui.mount({ ...PANEL, surface: 'desktop' })
  try {
    await ui.press({ key: 'vista-modo' })
    expect(await etiqueta(ui, 'vista-modo')).toBe('Vista: simple')
    expect(avisos).toContain('No se pudo guardar la preferencia de vista')
  } finally {
    await ui.unmount()
  }
})
