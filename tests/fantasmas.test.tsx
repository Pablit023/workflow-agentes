import { expect, mock, test } from 'claude-code/testing'
import { INACTIVIDAD_MAX_MS } from '../hooks/fases'
import { reiniciarTemporizadores } from '../hooks/register'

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
const MIN = 60_000

const CHUNKS = [
  { kind: 'text', ref: 1, index: 0, text: 'hola' },
  { kind: 'stop', ref: 2, stopReason: 'end_turn', usage: null },
]
const resultadoPaso = (e: any) => ({
  turnId: e.turnId,
  index: e.index,
  answer: 'hola',
  toolUses: [],
  stopReason: 'end_turn',
  usage: null,
})

/** `lista` hace de `$.agent.list()` del motor; sin ella la lista falla y rige el respaldo por inactividad. */
function motor(on: any, lista?: () => any[]) {
  let n = 0
  const reloj = mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.spawn', () => ({ agentId: `a${++n}`, model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }))
  on('session.end', (_: any, e: any) => e)
  on('classic.SessionStart', () => ({}))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('turn.step', async function* (_: any, e: any) {
    for (const c of CHUNKS) yield c as never
    return resultadoPaso(e) as never
  })
  if (lista) on('agent.list', () => ({ value: lista() }))
  else
    on('agent.list', () => {
      throw new Error('sin lista')
    })
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
  on('session.start', (_: any, e: any) => e)
  return reloj
}

const spawn = ($: any, tipo: string, extra: Record<string, unknown> = {}) =>
  $.agent.spawn({ prompt: 'x', description: `tarea ${tipo}`, subagentType: tipo, ...extra } as never)

const report = ($: any, agentId: string, tipo: string) =>
  $.agent.report({
    agentId,
    subagentType: tipo,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status: 'completed',
    text: 'hecho',
  } as never)

const turno = ($: any, agentId: string, reason = 'answer', isAborted = false) =>
  $.turn.complete({ answer: 'ok', durationMs: 10, isAborted, turnId: 't', agentId, reason } as never)

const paso = async ($: any, agentId: string) => {
  for await (const _ of $.turn.step({
    turnId: 't',
    index: 0,
    model: 'claude-sonnet-5-5',
    messageCount: 1,
    agentId,
  } as never)) {
    // solo importa que el hook se ejecute
  }
}

const cerrarSesion = ($: any) =>
  $.session.end({ reason: 'clear', sessionId: 's', resume: { id: 's' } } as never)

async function panel($: any, fn: (ui: any) => Promise<void>) {
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    await fn(ui)
  } finally {
    await ui.unmount()
  }
}

const hay = (ui: any, re: RegExp) => ui.find({ type: 'Text', text: re })

test('un agente sin señales pasa el umbral: sale del árbol, Historial "sin informe", sin figura fallando', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(INACTIVIDAD_MAX_MS + MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /✗ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('un turn.step reciente mantiene vivo al agente pasado el umbral (sin lista)', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(20 * MIN)
  await paso($, 'a1')
  await reloj.advance(25 * MIN) // minuto 45
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

test('el Director con un hijo activo y turnos recientes sigue activo', async ($, on) => {
  const reloj = motor(on)
  const d = await spawn($, `${P}director`)
  await spawn($, `${P}programador`, { parentAgentId: d.agentId })
  await reloj.advance(20 * MIN)
  await paso($, 'a2')
  await reloj.advance(25 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^★ Director/)).toBeTruthy()
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

test('session.end cierra todos los activos como sin informe', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await spawn($, `${P}tester`)
  await cerrarSesion($)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
    expect(await hay(ui, /■ Tester.*sin informe/)).toBeTruthy()
  })
})

test('classic.SessionStart clear los cierra; compact no', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await $.classic.SessionStart({ source: 'compact' } as never)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
  })
  await $.classic.SessionStart({ source: 'clear' } as never)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('un informe tardío tras el cierre deja completado y quita "sin informe"', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await cerrarSesion($)
  await report($, 'a1', `${P}programador`)
  await panel($, async ui => {
    expect(await hay(ui, /✓ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

test('un turn.complete tras el cierre no revive al agente', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await cerrarSesion($)
  await turno($, 'a1')
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

const sesion = ($: any) => $.session.start({ cwd: '/proyecto' } as never)

test('session.start cierra un trabajando antiguo', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  reiniciarTemporizadores() // sin reloj de minutos: el barrido lo hace session.start
  await reloj.advance(INACTIVIDAD_MAX_MS + MIN)
  await sesion($)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('session.start no cierra un trabajando reciente', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(10 * MIN)
  await sesion($)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

// ---------- Casos límite ----------

const informe = ($: any, agentId: string, tipo: string, status: 'completed' | 'failed' | 'stopped') =>
  $.agent.report({
    agentId,
    subagentType: tipo,
    provider: { plugin: 'workflow-agentes', tier: 'user' },
    status,
    text: 'x',
  } as never)

const cabecera = async (ui: any): Promise<string> =>
  String((await ui.find({ type: 'Text', text: /^Uso · \d{2}:\d{2}$/ }))?.text)

test('fallido con despedida coexiste con otro agente trabajando y luego solo queda el segundo', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await spawn($, `${P}tester`)
  await informe($, 'a1', `${P}programador`, 'failed')
  await panel($, async ui => {
    expect(await hay(ui, / · falló · /)).toBeTruthy()
    expect(await hay(ui, /^▲ Tester/)).toBeTruthy()
  })
  await reloj.advance(2500)
  await panel($, async ui => {
    expect(await hay(ui, / · falló · /)).toBeFalsy()
    expect(await hay(ui, /^▲ Tester/)).toBeTruthy()
  })
})

test('un fantasma cerrado por inactividad no pasa por "fallando" en ningún minuto', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  for (let m = 0; m < 35; m++) {
    await reloj.advance(MIN)
    await panel($, async ui => {
      expect(await hay(ui, /✗ Programador/)).toBeFalsy()
      expect(await hay(ui, /falló|se detuvo/)).toBeFalsy()
    })
  }
})

test('session.end no toca completados ni fallidos ya cerrados', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await spawn($, `${P}tester`)
  await spawn($, `${P}revisor`)
  await informe($, 'a1', `${P}programador`, 'completed')
  await informe($, 'a2', `${P}tester`, 'failed')
  await cerrarSesion($)
  await panel($, async ui => {
    expect(await hay(ui, /Programador.*sin informe/)).toBeFalsy()
    expect(await hay(ui, /Tester.*sin informe/)).toBeFalsy()
    expect(await hay(ui, /■ Revisor.*sin informe/)).toBeTruthy()
  })
})

test('el reloj se para cuando el barrido deja la lista sin actividad', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(INACTIVIDAD_MAX_MS + MIN) // el barrido cierra al fantasma
  await reloj.advance(MIN) // un tick más para comprobar que ya no hay actividad
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    const antes = await cabecera(ui)
    await reloj.advance(5 * MIN)
    expect(await cabecera(ui)).toBe(antes) // sin repintados: reloj apagado
  } finally {
    await ui.unmount()
  }
})

test('informe tardío "failed" tras cierre por inactividad enseña la despedida fallando', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(INACTIVIDAD_MAX_MS + MIN)
  await informe($, 'a1', `${P}programador`, 'failed')
  await panel($, async ui => {
    expect(await hay(ui, /✗ Programador/)).toBeTruthy()
    expect(await hay(ui, / · falló · /)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
  await reloj.advance(2500)
  await panel($, async ui => {
    expect(await hay(ui, / · falló · /)).toBeFalsy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

const WF = { workflow: { runId: 'wf_1', agentIndex: 1 } }

test('sin respuesta de agent.list el respaldo por inactividad no cierra antes del umbral', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(10 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
  })
})

test('lista del motor con a1 running: sin señales sigue trabajando y el informe lo deja ✓', async ($, on) => {
  const reloj = motor(on, () => [{ id: 'a1', status: 'running' }])
  await spawn($, `${P}programador`)
  await reloj.advance(45 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
  await reloj.advance(5 * MIN)
  await report($, 'a1', `${P}programador`)
  await panel($, async ui => {
    expect(await hay(ui, /✓ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

test('lista con a1 completed sin informe: aguanta la gracia y luego sale con "sin informe"', async ($, on) => {
  const reloj = motor(on, () => [{ id: 'a1', status: 'completed' }])
  await spawn($, `${P}programador`)
  await reloj.advance(MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
  })
  await reloj.advance(2 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /Programador.*sin informe/)).toBeTruthy()
  })
})

test('lista con a1 failed sin informe: ✗ en Historial y sin figura fallando', async ($, on) => {
  const reloj = motor(on, () => [{ id: 'a1', status: 'failed' }])
  await spawn($, `${P}programador`)
  await reloj.advance(3 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /✗ Programador.*sin informe/)).toBeTruthy()
    expect(await hay(ui, / · falló · /)).toBeFalsy()
  })
})

test('lista vacía con un agente normal: "sin informe" pasada la gracia', async ($, on) => {
  const reloj = motor(on, () => [])
  await spawn($, `${P}programador`)
  await reloj.advance(3 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('Workflow con lista vacía: un turn.step reciente lo mantiene vivo', async ($, on) => {
  const reloj = motor(on, () => [])
  await spawn($, `${P}programador`, WF)
  await reloj.advance(20 * MIN)
  await paso($, 'a1')
  await reloj.advance(25 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

test('Workflow con lista vacía y sin pasos: se cierra pasado INACTIVIDAD_MAX_MS', async ($, on) => {
  const reloj = motor(on, () => [])
  await spawn($, `${P}programador`, WF)
  await reloj.advance(10 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
  })
  await reloj.advance(INACTIVIDAD_MAX_MS)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('Workflow: turn.complete con reason answer lo completa al acto, sin "sin informe"', async ($, on) => {
  motor(on, () => [])
  await spawn($, `${P}programador`, WF)
  await turno($, 'a1')
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /✓ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

test('Workflow: turn.complete con error lo deja fallido y con isAborted detenido', async ($, on) => {
  const reloj = motor(on, () => [])
  await spawn($, `${P}programador`, WF)
  await spawn($, `${P}tester`, WF)
  await turno($, 'a1', 'error')
  await turno($, 'a2', 'aborted', true)
  await panel($, async ui => {
    expect(await hay(ui, /✗ Programador/)).toBeTruthy()
    expect(await hay(ui, /■ Tester/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
    expect(await hay(ui, / · falló · /)).toBeTruthy() // despedida fallando
  })
  await reloj.advance(2500)
  await panel($, async ui => {
    expect(await hay(ui, / · falló · /)).toBeFalsy()
  })
})

test('un agente normal con turn.complete sigue trabajando y su informe lo deja ✓', async ($, on) => {
  motor(on, () => [{ id: 'a1', status: 'running' }])
  await spawn($, `${P}programador`)
  await turno($, 'a1')
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
  })
  await report($, 'a1', `${P}programador`)
  await panel($, async ui => {
    expect(await hay(ui, /✓ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})

test('un turn.complete abortado sobre un cerrado sin informe no lo revive', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await cerrarSesion($)
  await turno($, 'a1', 'aborted', true)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('un turn.complete de un id desconocido tras apagarse el reloj no repinta ni lo rearma', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(INACTIVIDAD_MAX_MS + 2 * MIN) // cierra y apaga el reloj
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    await turno($, 'desconocido')
    const antes = await cabecera(ui)
    await reloj.advance(5 * MIN)
    expect(await cabecera(ui)).toBe(antes)
  } finally {
    await ui.unmount()
  }
})

test('session.end apaga el reloj: la cabecera no cambia y el agente queda "sin informe"', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await cerrarSesion($)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    const antes = await cabecera(ui)
    await reloj.advance(5 * MIN)
    expect(await cabecera(ui)).toBe(antes)
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  } finally {
    await ui.unmount()
  }
})

test('classic.SessionStart resume y fork cierran lo que seguía trabajando', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await $.classic.SessionStart({ source: 'resume' } as never)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
  await spawn($, `${P}tester`)
  await $.classic.SessionStart({ source: 'fork' } as never)
  await panel($, async ui => {
    expect(await hay(ui, /^▲ Tester/)).toBeFalsy()
    expect(await hay(ui, /■ Tester.*sin informe/)).toBeTruthy()
  })
})

// ---------- Harness y casos límite del diseño con agent.list ----------

test('harness: sin hook de agent.list, $.agent.list no existe (TypeError); el plugin lo trata como lista no disponible', async ($) => {
  let error: unknown
  try {
    await ($ as any).agent.list()
  } catch (e) {
    error = e
  }
  expect(error instanceof TypeError).toBe(true)
})

test('throttle: dos turn.step en el mismo minuto solo marcan una vez (la segunda no retrasa el cierre)', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(20 * MIN)
  await paso($, 'a1') // marca en el minuto 20
  await reloj.advance(MIN / 2)
  await paso($, 'a1') // dentro del minuto: no marca
  await reloj.advance(INACTIVIDAD_MAX_MS - MIN / 2) // minuto 50: 30 min desde la primera marca
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('throttle: un turn.step pasado el minuto sí renueva la marca', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(20 * MIN)
  await paso($, 'a1')
  await reloj.advance(MIN + 1)
  await paso($, 'a1') // minuto 21: marca nueva
  await reloj.advance(INACTIVIDAD_MAX_MS - MIN) // minuto ~50: solo 29 min desde la segunda marca
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
  })
})

test('turn.step del bucle principal (sin agentId) no marca actividad de nadie', async ($, on) => {
  const reloj = motor(on)
  await spawn($, `${P}programador`)
  await reloj.advance(20 * MIN)
  await paso($, undefined as any)
  await reloj.advance(INACTIVIDAD_MAX_MS - 20 * MIN + MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

for (const agentId of ['a1', undefined]) {
  test(`turn.step ${agentId ? 'con' : 'sin'} agentId devuelve idénticos los chunks y el resultado`, async ($, on) => {
    motor(on)
    await spawn($, `${P}programador`)
    const entrada = { turnId: 't', index: 3, model: 'claude-sonnet-5-5', messageCount: 1, agentId }
    const flujo = $.turn.step(entrada as never) as any
    const vistos: unknown[] = []
    let r = await flujo.next()
    while (!r.done) {
      vistos.push(r.value)
      r = await flujo.next()
    }
    expect(vistos).toEqual(CHUNKS)
    expect(r.value).toEqual(resultadoPaso(entrada))
  })
}

test("session.end con reason 'unload' no cierra a los trabajando; con otro motivo sí", async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await $.session.end({ reason: 'unload', sessionId: 's', resume: { id: 's' } } as never)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
  await cerrarSesion($)
  await panel($, async ui => {
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

test('turn.step de un agente ya cerrado no lo revive', async ($, on) => {
  motor(on)
  await spawn($, `${P}programador`)
  await cerrarSesion($)
  await paso($, 'a1')
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
  })
})

for (const status of ['idle', 'waiting', 'pending', 'running']) {
  test(`lista con a1 ${status}: no se cierra aunque pase mucho tiempo`, async ($, on) => {
    const reloj = motor(on, () => [{ id: 'a1', status }])
    await spawn($, `${P}programador`)
    await reloj.advance(60 * MIN)
    await panel($, async ui => {
      expect(await hay(ui, /^λ Programador/)).toBeTruthy()
      expect(await hay(ui, /sin informe/)).toBeFalsy()
    })
  })
}

test('lista con a1 killed sin informe: ■ detenido en Historial pasada la gracia', async ($, on) => {
  const reloj = motor(on, () => [{ id: 'a1', status: 'killed' }])
  await spawn($, `${P}programador`)
  await reloj.advance(3 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /^λ Programador/)).toBeFalsy()
    expect(await hay(ui, /■ Programador.*sin informe/)).toBeTruthy()
    expect(await hay(ui, / · falló · /)).toBeFalsy()
  })
})

test('Workflow con error al acto: despedida "fallando" de 2,5 s aunque la lista diga running', async ($, on) => {
  const reloj = motor(on, () => [{ id: 'a1', status: 'running' }])
  await spawn($, `${P}programador`, WF)
  await turno($, 'a1', 'error')
  await panel($, async ui => {
    expect(await hay(ui, /✗ Programador/)).toBeTruthy()
    expect(await hay(ui, / · falló · /)).toBeTruthy()
  })
  await reloj.advance(2400)
  await panel($, async ui => {
    expect(await hay(ui, / · falló · /)).toBeTruthy()
  })
  await reloj.advance(200)
  await panel($, async ui => {
    expect(await hay(ui, / · falló · /)).toBeFalsy()
    expect(await hay(ui, /✗ Programador/)).toBeTruthy()
  })
})

test('informe tardío tras cierre por lista "completed" quita "sin informe" y deja ✓', async ($, on) => {
  const reloj = motor(on, () => [{ id: 'a1', status: 'completed' }])
  await spawn($, `${P}programador`)
  await reloj.advance(3 * MIN)
  await panel($, async ui => {
    expect(await hay(ui, /Programador.*sin informe/)).toBeTruthy()
  })
  await report($, 'a1', `${P}programador`)
  await panel($, async ui => {
    expect(await hay(ui, /✓ Programador/)).toBeTruthy()
    expect(await hay(ui, /sin informe/)).toBeFalsy()
  })
})
