import { expect, mock, test } from 'claude-code/testing'
import { HERRAMIENTA, HERRAMIENTA_NEUTRA, figuraTexto, rolDe } from '../hooks/caras'
import { DESPEDIDA_MS, SOBRE_MS } from '../hooks/fases'
import type { Fase } from '../hooks/fases'
import { COLOR_SVG, GRIS_SVG } from '../hooks/dibujo'
import { ESTILOS, GRIS, VIOLETA } from '../hooks/register'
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
const FASES: Fase[] = ['reposo', 'llegando', 'trabajando', 'preguntando', 'entregando', 'fallando']
const ROLES = Object.keys(HERRAMIENTA)

// ---------- Unitarios ----------

test('HERRAMIENTA: glifo de cada rol', () => {
  expect(HERRAMIENTA).toEqual({
    director: '»',
    planificador: '✎',
    revisor: '⌕',
    programador: '≡',
    tester: '∆',
    investigador: '☰',
    explorador: '⌖',
    documentador: '§',
  })
  expect(HERRAMIENTA_NEUTRA).toBe('•')
})

test('rolDe: quita el prefijo del plugin y deja intacto lo demás', () => {
  expect(rolDe('workflow-agentes:tester')).toBe('tester')
  expect(rolDe('general-purpose')).toBe('general-purpose')
  expect(rolDe('tester')).toBe('tester')
  expect(rolDe('otro-plugin:tester')).toBe('otro-plugin:tester')
})

for (const rol of [...ROLES, 'desconocido']) {
  for (const fase of FASES) {
    test(`figuraTexto(${rol}, ${fase}): dos líneas de ancho 7`, () => {
      const f = figuraTexto(rol, fase)
      expect(f).toHaveLength(2)
      expect(f[0]).toHaveLength(7)
      expect(f[1]).toHaveLength(7)
    })
  }
}

test('figuraTexto trabajando: la herramienta del rol va en la línea 2', () => {
  for (const rol of ROLES) expect(figuraTexto(rol, 'trabajando')[1]).toContain(HERRAMIENTA[rol]!)
})

test('figuraTexto trabajando: rol desconocido usa •', () => {
  expect(figuraTexto('desconocido', 'trabajando')[1]).toContain('•')
  expect(figuraTexto('general-purpose', 'trabajando')[1]).toContain(HERRAMIENTA_NEUTRA)
})

test('figuraTexto: marcas de cada fase', () => {
  const junto = (rol: string, fase: Fase) => figuraTexto(rol, fase).join('')
  for (const rol of [...ROLES, 'desconocido']) {
    expect(junto(rol, 'llegando')).toContain('⊠')
    expect(junto(rol, 'preguntando')).toContain('?')
    expect(junto(rol, 'entregando')).toContain('→')
    expect(junto(rol, 'entregando')).toContain('✓')
    expect(junto(rol, 'reposo')).toContain('z')
    expect(junto(rol, 'fallando')).toContain('✗')
  }
})

test('figuraTexto: ningun glifo tiene variante emoji ni ancho doble', () => {
  const prohibidos = /[✉✈⌨♪⚗✔✒✏]|️|\p{Extended_Pictographic}/u
  const todo = [
    ...Object.values(HERRAMIENTA),
    ...ROLES.flatMap(r => FASES.flatMap(f => figuraTexto(r, f))),
  ].join('')
  expect(prohibidos.test(todo)).toBe(false)
})

test('figuraTexto: las fases distintas dan figuras distintas', () => {
  const claves = FASES.map(f => figuraTexto('tester', f).join('|'))
  expect(new Set(claves).size).toBe(FASES.length)
})

// ---------- Integración ----------

function motor(on: any) {
  let n = 0
  const reloj = mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: `a${++n}`, model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  return reloj
}

const spawn = ($: any, tipo: string, extra: Record<string, unknown> = {}) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo, ...extra } as never)

const report = ($: any, agentId: string, tipo: string, text = 'hecho', status = 'completed') =>
  $.agent.report({
    agentId,
    subagentType: tipo,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status,
    text,
  } as never)

const colorDe = (el: any): unknown =>
  el?.props?.color ?? (el?.children ?? []).map((c: any) => colorDe(c)).find((c: unknown) => c !== undefined)

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Texto de figura: coincide con la línea completa (el relleno de espacios es parte del texto).
const figura = (ui: any, linea: string) => ui.find({ type: 'Text', text: new RegExp(`^${esc(linea)}$`) })

// Fuera de la terminal la figura es un Svg: se localiza por su alt.
const svgCon = async (ui: any, alt: RegExp): Promise<any> =>
  ((await ui.findAll({ type: 'Svg' })) as any[]).find(s => alt.test(String(s.props.alt)))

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

test('planificador: figura llegando tras spawn y trabajando tras SOBRE_MS, en su color', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}planificador`)
  const [l1, l2] = figuraTexto('planificador', 'llegando')
  await enTodas($, async (ui, surface) => {
    if (surface === 'terminal') {
      const a = await figura(ui, l1)
      const b = await figura(ui, l2)
      expect(a).toBeTruthy()
      expect(b).toBeTruthy()
      expect(colorDe(a)).toBe('#5B8DEF')
      expect(colorDe(b)).toBe('#5B8DEF')
    } else {
      const svg = await svgCon(ui, /^Planificador recibe una tarea/)
      expect(svg).toBeTruthy()
      expect(svg.props.source).toContain('#5B8DEF')
      expect(await figura(ui, l1)).toBeFalsy()
    }
    expect(ESTILOS.planificador!.color).toBe('#5B8DEF')
  })
  await reloj.advance(SOBRE_MS)
  const [t1, t2] = figuraTexto('planificador', 'trabajando')
  await enTodas($, async (ui, surface) => {
    if (surface === 'terminal') {
      const a = await figura(ui, t1)
      const b = await figura(ui, t2)
      expect(a).toBeTruthy()
      expect(b).toBeTruthy()
      expect(colorDe(a)).toBe('#5B8DEF')
      expect(colorDe(b)).toBe('#5B8DEF')
      expect(await figura(ui, l2)).toBeFalsy()
    } else {
      const svg = await svgCon(ui, /^Planificador trabajando/)
      expect(svg).toBeTruthy()
      expect(svg.props.source).toContain('#5B8DEF')
      expect(await svgCon(ui, /recibe una tarea/)).toBeFalsy()
    }
  })
})

test('planificador pregunta: figura preguntando en violeta y nombre "? Planificador"', async ($, on) => {
  motor(on)
  const p = await spawn($, `${P}planificador`)
  await report($, p.agentId, `${P}planificador`, 'PREGUNTA: ¿A o B?')
  const [q1, q2] = figuraTexto('planificador', 'preguntando')
  await enTodas($, async (ui, surface) => {
    if (surface === 'terminal') {
      const a = await figura(ui, q1)
      const b = await figura(ui, q2)
      expect(a).toBeTruthy()
      expect(b).toBeTruthy()
      expect(colorDe(a)).toBe('#8B5CF6')
      expect(colorDe(b)).toBe('#8B5CF6')
    } else {
      const svg = await svgCon(ui, /^Planificador pregunta/)
      expect(svg).toBeTruthy()
      expect(svg.props.source).toContain('#8B5CF6')
    }
    expect(VIOLETA).toBe('#8B5CF6')
    const nombre = await ui.find({ type: 'Text', text: /\? Planificador/ })
    expect(nombre).toBeTruthy()
    expect(nombre.text).toContain('? Planificador · pregunta: ¿A o B?')
    expect(colorDe(nombre)).toBe('#8B5CF6')
  })
})

test('raíz sin director: figura de reposo en gris y "★ Director" gris en espera', async ($, on) => {
  motor(on)
  const [r1, r2] = figuraTexto('director', 'reposo')
  await enTodas($, async (ui, surface) => {
    if (surface === 'terminal') {
      const a = await figura(ui, r1)
      const b = await figura(ui, r2)
      expect(a).toBeTruthy()
      expect(b).toBeTruthy()
      expect(colorDe(a)).toBe(GRIS)
      expect(colorDe(b)).toBe(GRIS)
    } else {
      const svg = await svgCon(ui, /^Director en reposo$/)
      expect(svg).toBeTruthy()
      expect(svg.props.source).toContain(GRIS_SVG)
    }
    const raiz = await ui.find({ type: 'Text', text: /★ Director/ })
    expect(colorDe(raiz)).toBe(GRIS)
    expect(await ui.find({ type: 'Text', text: /en espera/ })).toBeTruthy()
  })
})

test('director trabajando: figura del director en color claude', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}director`)
  await reloj.advance(SOBRE_MS)
  const [t1, t2] = figuraTexto('director', 'trabajando')
  await enTodas($, async (ui, surface) => {
    if (surface === 'terminal') {
      const a = await figura(ui, t1)
      const b = await figura(ui, t2)
      expect(a).toBeTruthy()
      expect(b).toBeTruthy()
      expect(colorDe(a)).toBe('claude')
      expect(colorDe(b)).toBe('claude')
      expect(await figura(ui, figuraTexto('director', 'reposo')[0])).toBeFalsy()
    } else {
      const svg = await svgCon(ui, /^Director trabajando/)
      expect(svg).toBeTruthy()
      expect(svg.props.source).toContain(COLOR_SVG.director!)
      expect(await svgCon(ui, /en reposo/)).toBeFalsy()
    }
  })
})

test('director tras report completado: " · entregó ✓" hasta DESPEDIDA_MS', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  await report($, d.agentId, `${P}director`)
  await enTodas($, async (ui, surface) => {
    const raiz = await ui.find({ type: 'Text', text: /entregó ✓/ })
    expect(raiz).toBeTruthy()
    expect(raiz.text).toContain(' · entregó ✓')
    const [e1] = figuraTexto('director', 'entregando')
    if (surface === 'terminal') expect(await figura(ui, e1)).toBeTruthy()
    else expect(await svgCon(ui, /^Director entregó su informe/)).toBeTruthy()
  })
  await reloj.advance(DESPEDIDA_MS)
  await enTodas($, async ui => {
    expect(await ui.find({ type: 'Text', text: /entregó ✓/ })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: /en espera/ })).toBeTruthy()
  })
})
