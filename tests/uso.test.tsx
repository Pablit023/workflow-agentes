import { expect, mock, test } from 'claude-code/testing'
import { DESPEDIDA_MS, SOBRE_MS } from '../hooks/fases'
import {
  COLOR_NIVEL,
  barra,
  duracionCorta,
  filasUso,
  horaCorta,
  LIMITE_CONTEXTO,
  pctContexto,
  nivelUso,
} from '../hooks/uso'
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
const P = 'workflow-agentes:'
const AHORA = 1_000_000

// ---------- Unitarios ----------

test('nivelUso: umbrales 80 y 95', () => {
  expect(nivelUso(0)).toBe('normal')
  expect(nivelUso(79.9)).toBe('normal')
  expect(nivelUso(80)).toBe('aviso')
  expect(nivelUso(94.9)).toBe('aviso')
  expect(nivelUso(95)).toBe('critico')
  expect(nivelUso(120)).toBe('critico')
})

test('COLOR_NIVEL: claves de tema', () => {
  expect(COLOR_NIVEL).toEqual({ normal: 'success', aviso: 'warning', critico: 'error' })
})

test('barra: llenos, vacíos, recorte y ancho', () => {
  expect(barra(0)).toBe('─'.repeat(12))
  expect(barra(100)).toBe('━'.repeat(12))
  expect(barra(50)).toBe('━'.repeat(6) + '─'.repeat(6))
  expect(barra(-5)).toBe('─'.repeat(12))
  expect(barra(150)).toBe('━'.repeat(12))
  expect(barra(50, 10)).toBe('━'.repeat(5) + '─'.repeat(5))
  expect(barra(100, 4)).toBe('━━━━')
  for (const p of [0, 1, 33, 49.5, 50, 87, 99.9, 100, 300, -20]) {
    expect([...barra(p)]).toHaveLength(12)
    expect([...barra(p, 7)]).toHaveLength(7)
  }
})

test('horaCorta: HH:MM de dos dígitos en hora local', () => {
  for (const ms of [0, AHORA, Date.UTC(2026, 0, 5, 3, 7), Date.UTC(2026, 5, 5, 23, 59)]) {
    const d = new Date(ms)
    const dos = (n: number) => String(n).padStart(2, '0')
    expect(horaCorta(ms)).toBe(`${dos(d.getHours())}:${dos(d.getMinutes())}`)
    expect(horaCorta(ms)).toMatch(/^\d{2}:\d{2}$/)
  }
})

test('duracionCorta: días, horas, minutos y menos de uno', () => {
  const h = 3_600_000
  expect(duracionCorta(3 * 24 * h + 4 * h)).toBe('3d 4h')
  expect(duracionCorta(2 * h + 10 * 60_000)).toBe('2h 10m')
  expect(duracionCorta(5 * 60_000)).toBe('5m')
  expect(duracionCorta(59_999)).toBe('<1m')
  expect(duracionCorta(0)).toBe('<1m')
  expect(duracionCorta(-5000)).toBe('<1m')
})

test('filasUso: sin rateLimits (vacío o ausente) -> fila "Límites" sin datos', () => {
  for (const u of [{ rateLimits: [] }, {}]) {
    const f = filasUso(u as never, AHORA)
    expect(f[0]!.etiqueta).toBe('Límites')
    expect(f[0]!.pct).toBeUndefined()
    expect(f[0]!.detalle).toContain('sin datos')
    expect(f.map(x => x.etiqueta)).toEqual(['Límites', 'Contexto'])
  }
})

test('filasUso: etiquetas y niveles de límites, ignora kind desconocido', () => {
  const f = filasUso(
    {
      rateLimits: [
        { kind: 'seven_day', percentUsed: 96 },
        { kind: 'five_hour', percentUsed: 85 },
        { kind: 'otro_raro', percentUsed: 99 },
      ],
    } as never,
    AHORA,
  )
  expect(f.map(x => x.etiqueta)).toEqual(['5 h', 'Semana', 'Contexto'])
  expect(f[0]).toMatchObject({ pct: 85, nivel: 'aviso' })
  expect(f[1]).toMatchObject({ pct: 96, nivel: 'critico' })
})

test('filasUso: Gasto solo si aparece y orden 5 h, Semana, Gasto, Contexto', () => {
  const sin = filasUso({ rateLimits: [{ kind: 'five_hour', percentUsed: 10 }] } as never, AHORA)
  expect(sin.some(x => x.etiqueta === 'Gasto')).toBe(false)
  const f = filasUso(
    {
      rateLimits: [
        { kind: 'spend_limit', percentUsed: 30 },
        { kind: 'seven_day', percentUsed: 20 },
        { kind: 'five_hour', percentUsed: 10 },
      ],
      context: { window: 200000, tokens: 1000, percent: 5 },
    } as never,
    AHORA,
  )
  expect(f.map(x => x.etiqueta)).toEqual(['5 h', 'Semana', 'Gasto', 'Contexto'])
})

test('filasUso: detalle de reinicio con duración', () => {
  const resetsAt = new Date(AHORA + 2 * 3_600_000 + 10 * 60_000).toISOString()
  const f = filasUso({ rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt }] } as never, AHORA)
  expect(f[0]!.detalle).toContain('2h 10m')
  const sinReset = filasUso({ rateLimits: [{ kind: 'five_hour', percentUsed: 10 }] } as never, AHORA)
  expect(sinReset[0]!.detalle).toBe('')
})

test('filasUso: contexto con percent, calculado por tokens y sin datos', () => {
  const con = filasUso({ context: { window: 200000, tokens: 50000, percent: 25 } } as never, AHORA)
  expect(con.at(-1)).toMatchObject({ etiqueta: 'Contexto', pct: 25, nivel: 'normal' })
  expect(con.at(-1)!.detalle).not.toBe('')

  const calc = filasUso({ context: { window: 200000, tokens: 170000 } } as never, AHORA)
  expect(calc.at(-1)).toMatchObject({ etiqueta: 'Contexto', pct: 85, nivel: 'aviso' })

  const sin = filasUso({ context: { window: 200000 } } as never, AHORA)
  expect(sin.at(-1)!.etiqueta).toBe('Contexto')
  expect(sin.at(-1)!.pct).toBeUndefined()
  expect(sin.at(-1)!.detalle).toContain('sin datos')
})

// ---------- Integración ----------

function motor(on: any, usage: any = { startedAt: 0, context: {}, rateLimits: [] }) {
  let n = 0
  const reloj = mock.clock(on, { now: AHORA })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: typeof usage === 'function' ? usage() : usage }) as never)
  on('agent.spawn', () => ({ agentId: `a${++n}`, model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  return reloj
}

const spawn = ($: any, tipo: string, extra: Record<string, unknown> = {}) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo, ...extra } as never)

const report = ($: any, agentId: string, tipo: string, status = 'completed') =>
  $.agent.report({
    agentId,
    subagentType: tipo,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status,
    text: 'hecho',
  } as never)

const colorDe = (el: any): unknown =>
  el?.props?.color ?? (el?.children ?? []).map((c: any) => colorDe(c)).find((c: unknown) => c !== undefined)

async function enTodas($: any, fn: (ui: any, surface: string) => Promise<void>) {
  for (const surface of SUPERFICIES) {
    const ui = await montarSimple($, { ...PANEL, surface })
    try {
      await fn(ui, surface)
    } finally {
      await ui.unmount()
    }
  }
}

const usageCon = (pct: number) => ({
  startedAt: 0,
  context: { window: 200000, tokens: 50000, percent: 25 },
  rateLimits: [{ kind: 'five_hour', percentUsed: pct }],
})

test('cabecera Uso: título con hora y colores 96 % -> error, contexto -> success', async ($, on) => {
  motor(on, usageCon(96))
  await enTodas($, async ui => {
    const titulo = await ui.find({ type: 'Text', text: /^Uso · \d{2}:\d{2}$/ })
    expect(titulo).toBeTruthy()
    expect(titulo?.text).toBe(`Uso · ${horaCorta(AHORA)}`)
    const cinco = await ui.find({ type: 'Text', text: /^5 h / })
    expect(cinco?.text).toContain('96%')
    expect(colorDe(cinco)).toBe('error')
    const ctx = await ui.find({ type: 'Text', text: /^Contexto / })
    expect(ctx?.text).toContain('25%')
    expect(colorDe(ctx)).toBe('success')
  })
})

test('cabecera Uso: 82 % -> warning', async ($, on) => {
  motor(on, usageCon(82))
  await enTodas($, async ui => {
    expect(colorDe(await ui.find({ type: 'Text', text: /^5 h / }))).toBe('warning')
  })
})

test('cabecera Uso: sin rateLimits aparece "Límites · sin datos"', async ($, on) => {
  motor(on)
  await enTodas($, async ui => {
    const fila = await ui.find({ type: 'Text', text: /^Límites/ })
    expect(fila?.text).toContain('sin datos')
    expect(await ui.find({ type: 'Text', text: /^Contexto · sin datos/ })).toBeTruthy()
  })
})

// `read` no funciona con el `$` del test (no es un StateDollar), así que el átomo `pulso`
// no se lee directamente: se comprueba su efecto, el panel montado se repinta.
test('pulso (indirecto): session.measure repinta el panel montado con la medida nueva', async ($, on) => {
  let pct = 10
  motor(on, () => usageCon(pct))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    expect((await ui.find({ type: 'Text', text: /^5 h / }))?.text).toContain('10%')
    pct = 96
    await $.session.measure({ context: {}, rateLimits: [], changed: ['rateLimits'] } as never)
    const fila = await ui.find({ type: 'Text', text: /^5 h / })
    expect(fila?.text).toContain('96%')
    expect(colorDe(fila)).toBe('error')
  } finally {
    await ui.unmount()
  }
})

test('pulso (indirecto): tras spawn y SOBRE_MS el panel montado se repinta solo', async ($, on) => {
  let pct = 10
  const reloj = motor(on, () => usageCon(pct))
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    await spawn($, `${P}planificador`)
    pct = 96
    await reloj.advance(SOBRE_MS)
    expect((await ui.find({ type: 'Text', text: /^5 h / }))?.text).toContain('96%')
  } finally {
    await ui.unmount()
  }
})

test('flujo: report muestra "→ entregado ✓" y tras DESPEDIDA_MS desaparece de Ahora', async ($, on) => {
  const reloj = motor(on, usageCon(10))
  const a = await spawn($, `${P}tester`)
  await report($, a.agentId, `${P}tester`)
  await enTodas($, async ui => {
    expect((await ui.find({ type: 'Text', text: /→ Tester/ }))?.text).toContain('entregado ✓')
  })
  await reloj.advance(DESPEDIDA_MS)
  await enTodas($, async ui => {
    expect(await ui.find({ type: 'Text', text: /→ Tester/ })).toBeFalsy()
  })
})

// ---------- Reloj de los minutos ----------

const cabecera = async (ui: any): Promise<string> =>
  String((await ui.find({ type: 'Text', text: /^Uso · \d{2}:\d{2}$/ }))?.text)

test('reloj: con un agente trabajando repinta la hora cada 60 s', async ($, on) => {
  const reloj = motor(on, usageCon(10))
  await spawn($, `${P}tester`)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    expect(await cabecera(ui)).toBe(`Uso · ${horaCorta(AHORA)}`)
    await reloj.advance(60_000)
    expect(await cabecera(ui)).toBe(`Uso · ${horaCorta(AHORA + 60_000)}`)
    await reloj.advance(60_000)
    expect(await cabecera(ui)).toBe(`Uso · ${horaCorta(AHORA + 120_000)}`)
  } finally {
    await ui.unmount()
  }
})

test('reloj: sin agentes activos se apaga tras su siguiente tick y deja de repintar', async ($, on) => {
  const reloj = motor(on, usageCon(10))
  const a = await spawn($, `${P}tester`)
  await report($, a.agentId, `${P}tester`)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    await reloj.advance(60_000) // último tick: repinta y comprueba que ya no hay actividad
    expect(await cabecera(ui)).toBe(`Uso · ${horaCorta(AHORA + 60_000)}`)
    await reloj.advance(120_000)
    expect(await cabecera(ui)).toBe(`Uso · ${horaCorta(AHORA + 60_000)}`) // apagado: sin repintados
  } finally {
    await ui.unmount()
  }
})

test('reloj: tras apagarse se vuelve a armar con el siguiente agente', async ($, on) => {
  const reloj = motor(on, usageCon(10))
  const a = await spawn($, `${P}tester`)
  await report($, a.agentId, `${P}tester`)
  await reloj.advance(60_000)
  await spawn($, `${P}tester`)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    const antes = await cabecera(ui)
    await reloj.advance(60_000)
    expect(await cabecera(ui)).not.toBe(antes)
  } finally {
    await ui.unmount()
  }
})

test('session.end: cancela el reloj y los repintados pendientes', async ($, on) => {
  const reloj = motor(on, usageCon(10))
  on('session.end', (_: any, e: any) => ({ sessionId: e.sessionId }))
  await spawn($, `${P}tester`)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } } as never)
    await reloj.advance(120_000)
    expect(await cabecera(ui)).toBe(`Uso · ${horaCorta(AHORA)}`)
  } finally {
    await ui.unmount()
  }
})

test('contexto con ventana de 1M: se mide sobre el límite de 400k', () => {
  expect(LIMITE_CONTEXTO).toBe(400_000)
  // 380k de 1M es el 38 % del modelo, pero el 95 % del límite del plugin.
  expect(pctContexto({ window: 1_000_000, tokens: 380_000 } as never)).toBe(95)
  expect(pctContexto({ window: 1_000_000, percent: 32 } as never)).toBe(80)
  // Ventanas menores que el límite se usan tal cual.
  expect(pctContexto({ window: 200_000, tokens: 100_000 } as never)).toBe(50)
  const fila = filasUso({ context: { window: 1_000_000, tokens: 200_000 } } as never, AHORA).find(f => f.etiqueta === 'Contexto')
  expect(fila?.pct).toBe(50)
  expect(fila?.detalle).toContain('/400')
})
