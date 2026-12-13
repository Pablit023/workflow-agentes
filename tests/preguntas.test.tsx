import { expect, mock, test } from 'claude-code/testing'
import { VIOLETA } from '../hooks/register'
import { esPregunta, extraerPregunta } from '../hooks/preguntas'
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

// ---------- Unitarios ----------

const POSITIVOS: Array<[string, string, boolean?]> = [
  ['PREGUNTA: ¿uso X o Y?', '¿uso X o Y?'],
  ['PREGUNTAS\n1. ¿primera?\n2. ¿segunda?', '1. ¿primera?'],
  ['## PREGUNTAS\n¿cuál?', '¿cuál?'],
  ['**QUESTIONS**\n- a', '- a'],
  ['# Pregunta\n¿algo?', '¿algo?'],
  ['QUESTION: which one?', 'which one?'],
  [
    '## Resumen\n' + 'Informe largo. '.repeat(50) + '\n\n## Pregunta para el usuario\nNecesito decidir A o B',
    'Necesito decidir A o B',
    true,
  ],
  ['## Pregunta: ¿A o B?', '¿A o B?'],
  ['**Falta información**\n¿Qué versión de Node?', '¿Qué versión de Node?'],
  ['**Falta información:** ¿qué versión?', '¿qué versión?'],
  ['## Falta información: el formato', 'el formato'],
  ['> FALTA INFORMACIÓN\n\n¿cuál?', '¿cuál?'],
  ['Falta informacion: la ruta', 'la ruta'],
]

for (const [texto, esperada, director] of POSITIVOS) {
  test(`esPregunta/extraerPregunta positivo: ${JSON.stringify(texto.slice(0, 30))}`, () => {
    expect(esPregunta(texto, director)).toBe(true)
    expect(extraerPregunta(texto, 160, director)).toBe(esperada)
  })
}

const BLOQUE = '## Resumen\nhecho\n\n## Pregunta para el usuario\nA o B'
const NEGATIVOS = [
  'Pregunta resuelta: ya está',
  'hecho',
  '',
  'Sin preguntas',
  'Las preguntas quedan para luego',
  '## Preguntas frecuentes\nalgo',
  '# Questions answered\nalgo',
  'No falta información',
  'Hay cosas que faltan, falta informar',
  // Bloque del Director sin ser del Director
  BLOQUE,
  // Bloque del Director que no es la última sección
  '## Pregunta para el usuario\nA o B\n\n## Detalles\nmás cosas',
]

for (const texto of NEGATIVOS) {
  test(`esPregunta negativo: ${JSON.stringify(texto.slice(0, 40))}`, () => {
    expect(esPregunta(texto)).toBe(false)
    expect(extraerPregunta(texto)).toBeUndefined()
  })
}

test('esPregunta: el bloque del Director solo cuenta con esDirector y si es la última sección', () => {
  expect(esPregunta(BLOQUE, true)).toBe(true)
  expect(esPregunta(BLOQUE, false)).toBe(false)
  expect(esPregunta('## Pregunta para el usuario\nA o B\n\n## Detalles\nx', true)).toBe(false)
  expect(esPregunta('## Preguntas frecuentes\nx', true)).toBe(false)
})

test('extraerPregunta recorta a max con "…"', () => {
  const r = extraerPregunta('PREGUNTA: ' + 'a'.repeat(300))
  expect(r).toHaveLength(160)
  expect(r!.endsWith('…')).toBe(true)
  const corto = extraerPregunta('PREGUNTA: abcdefghij', 5)
  expect(corto).toBe('abcd…')
})

test('extraerPregunta salta líneas vacías tras el marcador', () => {
  expect(extraerPregunta('PREGUNTAS\n\n\n¿cuál?')).toBe('¿cuál?')
})

// ---------- Integración ----------

function motor(on: any, texto: string) {
  let n = 0
  mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: `a${++n}`, model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  return texto
}

const spawn = ($: any, tipo: string) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo } as never)

const report = ($: any, agentId: string, tipo: string, status: string, text: string) =>
  $.agent.report({
    agentId,
    subagentType: tipo,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status,
    text,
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

test('VIOLETA exportado', () => {
  expect(VIOLETA).toBe('#8B5CF6')
})

test('completed + PREGUNTA: aparece "? Planificador" en violeta con su pregunta', async ($, on) => {
  motor(on, '')
  const p = await spawn($, `${P}planificador`)
  await report($, p.agentId, `${P}planificador`, 'completed', 'PREGUNTA: ¿uso X o Y?')
  await enTodas($, async ui => {
    const fila = await ui.find({ type: 'Text', text: /\? Planificador/ })
    expect(fila).toBeTruthy()
    expect(fila.text).toContain('? Planificador · pregunta: ¿uso X o Y?')
    expect(colorDe(fila)).toBe(VIOLETA)
    expect(await ui.find({ type: 'Text', text: /◆ Planificador/ })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: /✓ Planificador/ })).toBeFalsy()
  })
})

test('completed + bloque del Director: pregunta en el Historial', async ($, on) => {
  motor(on, '')
  const p = await spawn($, `${P}director`)
  await report(
    $,
    p.agentId,
    `${P}director`,
    'completed',
    '## Informe\nHe hecho cosas.\n\n## Pregunta para el usuario\nNecesito decidir A o B',
  )
  await enTodas($, async ui => {
    const fila = await ui.find({ type: 'Text', text: /^ · pregunta: Necesito decidir A o B$/ })
    expect(fila).toBeTruthy()
    expect(colorDe(fila)).toBe(VIOLETA)
  })
})

test('completed + bloque del Director en un informe del Revisor: sigue siendo ✓', async ($, on) => {
  motor(on, '')
  const r = await spawn($, `${P}revisor`)
  await report(
    $,
    r.agentId,
    `${P}revisor`,
    'completed',
    '## Hallazgos\nEl Director escribió:\n\n## Pregunta para el usuario\nA o B',
  )
  await enTodas($, async ui => {
    expect(await ui.find({ type: 'Text', text: /✓ Revisor/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /\? Revisor/ })).toBeFalsy()
  })
})

test('completed + "**Falta información**" del Programador: pregunta en violeta', async ($, on) => {
  motor(on, '')
  const p = await spawn($, `${P}programador`)
  await report($, p.agentId, `${P}programador`, 'completed', '**Falta información**\n¿Qué versión?')
  await enTodas($, async ui => {
    const fila = await ui.find({ type: 'Text', text: /\? Programador/ })
    expect(fila.text).toContain('pregunta: ¿Qué versión?')
    expect(colorDe(fila)).toBe(VIOLETA)
  })
})

test('completed sin pregunta: sigue siendo ✓', async ($, on) => {
  motor(on, '')
  const p = await spawn($, `${P}planificador`)
  await report($, p.agentId, `${P}planificador`, 'completed', 'hecho')
  await enTodas($, async ui => {
    expect(await ui.find({ type: 'Text', text: /✓ Planificador/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /\? Planificador/ })).toBeFalsy()
  })
})

test('failed con "PREGUNTA: x" queda fallido, no preguntando', async ($, on) => {
  motor(on, '')
  const p = await spawn($, `${P}planificador`)
  await report($, p.agentId, `${P}planificador`, 'failed', 'PREGUNTA: x')
  await enTodas($, async ui => {
    expect(await ui.find({ type: 'Text', text: /✗ Planificador/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /\? Planificador/ })).toBeFalsy()
  })
})

test('caso límite: "## PREGUNTAS" solo sigue siendo preguntando', async ($, on) => {
  motor(on, '')
  expect(esPregunta('## PREGUNTAS')).toBe(true)
  const p = await spawn($, `${P}planificador`)
  await report($, p.agentId, `${P}planificador`, 'completed', '## PREGUNTAS')
  await enTodas($, async ui => {
    const fila = await ui.find({ type: 'Text', text: /\? Planificador/ })
    expect(fila).toBeTruthy()
    expect(colorDe(fila)).toBe(VIOLETA)
    expect(await ui.find({ type: 'Text', text: /✓ Planificador/ })).toBeFalsy()
  })
})
