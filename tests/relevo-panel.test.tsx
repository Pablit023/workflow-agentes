import { expect, mock, test } from 'claude-code/testing'
import { reiniciarFlujo } from '../hooks/relevo-flujo'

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
const AHORA = 1_000_000

const usageCon = (pct: number) => ({
  startedAt: 0,
  context: { window: 200000, tokens: 1000, percent: pct },
  rateLimits: [],
})

// El `$` del test no es un StateDollar: el átomo `relevo` se siembra respondiendo a state.get.
function motor(on: any, pct: number, fase?: Record<string, unknown>) {
  reiniciarFlujo()
  // Estado en memoria: el panel lee `relevo` y iniciarRelevo lo escribe con update.
  let guardado: { value: unknown; version: number } = { value: fase, version: fase ? 1 : 0 }
  on('state.get', () => ({ value: guardado }) as never)
  on('state.set', (_: any, e: any) => {
    if (e.ifVersion !== undefined && e.ifVersion !== guardado.version) {
      return { value: { isSet: false, version: guardado.version } } as never
    }
    guardado = { value: e.value, version: guardado.version + 1 }
    return { value: { isSet: true, version: guardado.version } } as never
  })
  on('tool.register', () => ({ value: { tool: 'mcp__workflow-agentes__guardar_relevo' } }) as never)
  const prompts: string[] = []
  mock.clock(on, { now: AHORA })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: usageCon(pct) }) as never)
  on('prompt.submit', (_: any, e: any) => {
    prompts.push(e.text)
    return { text: e.text } as never
  })
  on('ui.toast', () => ({ value: undefined }) as never)
  return prompts
}

async function enTodas($: any, fn: (ui: any, surface: string) => Promise<void>) {
  for (const surface of SUPERFICIES) {
    const ui = await $.ui.mount({ ...PANEL, surface })
    try {
      await fn(ui, surface)
    } finally {
      await ui.unmount()
    }
  }
}

const contexto = async (ui: any): Promise<string> =>
  String((await ui.find({ type: 'Text', text: /^Contexto / }))?.text)

const colorDe = (el: any): unknown =>
  el?.props?.color ?? (el?.children ?? []).map((c: any) => colorDe(c)).find((c: unknown) => c !== undefined)

test('contexto al 82 %: aviso "relevo pronto" en ámbar', async ($, on) => {
  motor(on, 82)
  await enTodas($, async ui => {
    const t = await contexto(ui)
    expect(t).toContain('82%')
    expect(t).toContain('relevo pronto')
    expect(t).not.toContain('relevo necesario')
    expect(colorDe(await ui.find({ type: 'Text', text: /^Contexto / }))).toBe('warning')
  })
})

test('contexto al 96 %: aviso "relevo necesario" en rojo', async ($, on) => {
  motor(on, 96)
  await enTodas($, async ui => {
    const t = await contexto(ui)
    expect(t).toContain('relevo necesario')
    expect(t).not.toContain('relevo pronto')
    expect(colorDe(await ui.find({ type: 'Text', text: /^Contexto / }))).toBe('error')
  })
})

test('contexto al 50 %: sin aviso', async ($, on) => {
  motor(on, 50)
  await enTodas($, async ui => {
    const t = await contexto(ui)
    expect(t).toContain('50%')
    expect(t).not.toContain('relevo')
  })
})

test('botón de relevo existe con fase inactiva', async ($, on) => {
  motor(on, 50)
  await enTodas($, async ui => {
    expect(await ui.find({ key: 'relevo-boton' })).toBeTruthy()
    expect(await ui.find({ key: 'relevo-estado' })).toBeFalsy()
  })
})

test('botón de relevo: primary al 96 %, secondary al 50 %', async ($, on) => {
  motor(on, 96)
  await enTodas($, async ui => {
    const b = await ui.find({ key: 'relevo-boton' })
    expect(b?.props?.variant).toBe('primary')
  })
})

test('botón de relevo: secondary con contexto normal', async ($, on) => {
  motor(on, 50)
  await enTodas($, async ui => {
    const b = await ui.find({ key: 'relevo-boton' })
    expect(b?.props?.variant).toBe('secondary')
  })
})

// Los hooks se registran una vez por test: una superficie por test.
for (const surface of SUPERFICIES) {
  test(`pulsar el botón dispara prompt.submit una vez con guardar_relevo (${surface})`, async ($, on) => {
    const prompts = motor(on, 50)
    const ui = await $.ui.mount({ ...PANEL, surface })
    try {
      await ui.press({ key: 'relevo-boton' })
      for (let i = 0; i < 50; i++) await Promise.resolve()
      expect(prompts).toHaveLength(1)
      expect(prompts[0]).toContain('guardar_relevo')
    } finally {
      await ui.unmount()
    }
  })
}

test('fase guardado con ruta: muestra "relevo guardado en" y no hay botón', async ($, on) => {
  motor(on, 50, { fase: 'guardado', ruta: '/r/relevo.md' })
  await enTodas($, async ui => {
    const e = await ui.find({ type: 'Text', text: /^relevo guardado en/ })
    expect(e?.text).toContain('relevo guardado en')
    expect(e?.text).toContain('/r/relevo.md')
    expect(await ui.find({ key: 'relevo-boton' })).toBeFalsy()
  })
})

test('fase guardado: el contexto muestra "relevo guardado"', async ($, on) => {
  motor(on, 96, { fase: 'guardado', ruta: '/r/relevo.md' })
  await enTodas($, async ui => {
    expect(await contexto(ui)).toContain('relevo guardado')
  })
})

test('fase pidiendo: muestra "guardando relevo…" y no hay botón', async ($, on) => {
  motor(on, 96, { fase: 'pidiendo' })
  await enTodas($, async ui => {
    const e = await ui.find({ type: 'Text', text: /^guardando relevo…/ })
    expect(e?.text).toContain('guardando relevo…')
    expect(await ui.find({ key: 'relevo-boton' })).toBeFalsy()
    expect(await contexto(ui)).toContain('guardando relevo…')
  })
})
