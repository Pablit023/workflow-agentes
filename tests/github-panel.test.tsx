import { expect, mock, test } from 'claude-code/testing'

import { DESPEDIDA_MS } from '../hooks/fases'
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

const SUPERFICIES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const URL_PR = 'https://github.com/o/r/pull/7'

type Opc = {
  /** Sin handler de process.run. */
  sinProcess?: boolean
  /** gh lanza (binario inexistente). */
  sinGh?: boolean
  /** statusCheckRollup / mergeable del PR. */
  checks?: unknown[]
  mergeable?: string
  /** Las lecturas de git quedan colgadas hasta llamar a `liberar()`. */
  retener?: boolean
}

const CHECKS_OK = [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }]
const CHECKS_MAL = [
  { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' },
  { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' },
]

function motor(on: any, o: Opc = {}) {
  const reloj = mock.clock(on, { now: 1_000_000 })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('agent.list', () => {
    throw new Error('sin lista')
  })
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('ui.toast', () => ({ value: undefined }) as never)
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: '/proyecto' }))
  on('session.info', () => ({ value: { platform: 'linux' } }) as never)
  on('session.start', (_: any, e: any) => e)
  const llamadas: string[][] = []
  let liberar: () => void = () => {}
  const puerta = new Promise<void>(r => {
    liberar = r
  })
  if (!o.sinProcess) {
    on('process.run', async (_: any, e: any) => {
      const argv: string[] = e.argv
      llamadas.push(argv)
      if (argv[0] === 'git') {
        if (o.retener) await puerta
        return {
          value: {
            exitCode: 0,
            stdout: '## feat/x...origin/feat/x\n M a.ts\n?? b.ts\n',
            stderr: '',
            isStdoutTruncated: false,
            isStderrTruncated: false,
          },
        } as never
      }
      if (o.sinGh) return { value: { exitCode: 127, stdout: '', stderr: 'spawn gh ENOENT', isStdoutTruncated: false, isStderrTruncated: false } } as never
      return {
        value: {
          exitCode: 0,
          stdout: JSON.stringify({
            number: 7,
            title: 'Mi PR',
            url: URL_PR,
            state: 'OPEN',
            isDraft: false,
            mergeable: o.mergeable ?? 'MERGEABLE',
            statusCheckRollup: o.checks ?? CHECKS_OK,
          }),
          stderr: '',
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      } as never
    })
  }
  return { reloj, llamadas, liberar: () => liberar(), git: () => llamadas.filter(a => a[0] === 'git').length }
}

// El plugin cargado es otra instancia de módulo: se cede el turno hasta que la
// condición se cumple o se agota el tope.
const hasta = async (cond: () => boolean | Promise<boolean>, max = 2000, que = 'la condición esperada') => {
  for (let j = 0; j < max; j++) {
    if (await cond()) return
    await Promise.resolve()
  }
  if (await cond()) return
  throw new Error(`hasta: se agotaron ${max} ticks sin cumplirse ${que}`)
}

const turno = ($: any, agentId?: string) =>
  $.turn.complete({
    answer: 'ok',
    durationMs: 10,
    isAborted: false,
    turnId: 't',
    ...(agentId ? { agentId } : {}),
    reason: 'answer',
    usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5' },
  } as never)

const iniciar = async ($: any, m?: { git: () => number }) => {
  await $.session.start({ cwd: '/proyecto' } as never)
  if (m) await hasta(() => m.git() >= 1, 2000, 'la primera lectura de git')
}

const cabecera = async (ui: any) => {
  const b = await ui.find({ key: 'github-plegar' })
  return String(b?.text ?? b?.props?.label ?? '')
}

// Espera a que la cabecera case con el patrón (el estado llega en segundo plano).
const cabeceraCon = async (ui: any, re: RegExp) => {
  await hasta(async () => re.test(await cabecera(ui)), 2000, `la cabecera ${re}`)
  return cabecera(ui)
}

async function panel($: any, fn: (ui: any) => Promise<void>, surface = 'terminal') {
  const ui = await $.ui.mount({ ...PANEL, surface })
  try {
    await fn(ui)
  } finally {
    await ui.unmount()
  }
}

const pulsar = (ui: any, key: string) => ui.press({ key })

const texto = (ui: any, re: RegExp) => ui.find({ type: 'Text', text: re })

test('session.start: cabecera con rama, cambios y PR; al pulsar aparecen Link y checks', async ($, on) => {
  const m = motor(on)
  await iniciar($, m)
  await panel($, async ui => {
    expect(await cabeceraCon(ui, /PR #7/)).toBe('GitHub · feat/x · 2 sin commit · PR #7 ✓ ▸')
  })
  for (const surface of SUPERFICIES) {
    await panel(
      $,
      async ui => {
        expect(await cabeceraCon(ui, /PR #7/)).toMatch(/^GitHub · feat\/x · 2 sin commit · PR #7 ✓ [▸▾]$/)
        // el átomo de plegado es compartido entre montajes: solo se abre si sigue plegado
        // (ui.find por key no encuentra el Link: se busca por type)
        if (!(await ui.find({ type: 'Link' }))) await pulsar(ui, 'github-plegar')
        expect(await cabeceraCon(ui, /▾$/)).toContain('▾')
        const link = await ui.find({ type: 'Link' })
        expect(link).toBeTruthy()
        expect(link?.props?.href).toBe(URL_PR)
        expect(await texto(ui, /^✓ 1 pasando/)).toBeTruthy()
        expect(await texto(ui, /^feat\/x .*2 cambios sin commit/)).toBeTruthy()
        expect(await texto(ui, /^se puede fusionar/)).toBeTruthy()
      },
      surface,
    )
  }
  reiniciarTemporizadores()
})

test('plegado no muestra las líneas; pulsar dos veces las oculta', async ($, on) => {
  const m = motor(on)
  await iniciar($, m)
  await panel($, async ui => {
    await cabeceraCon(ui, /PR #7/)
    expect(await ui.find({ type: 'Link' })).toBeFalsy()
    await pulsar(ui, 'github-plegar')
    expect(await ui.find({ type: 'Link' })).toBeTruthy()
    await pulsar(ui, 'github-plegar')
    expect(await ui.find({ type: 'Link' })).toBeFalsy()
    expect(await cabeceraCon(ui, /▸$/)).toMatch(/▸$/)
  })
  reiniciarTemporizadores()
})

const drenar = async (n = 2000) => {
  for (let j = 0; j < n; j++) await Promise.resolve()
}

test('tope de 60 s: turn.complete a +10 s no lee; el diferido refresca; a +70 s también', async ($, on) => {
  const m = motor(on)
  await iniciar($, m)
  expect(m.git()).toBe(1)

  await m.reloj.advance(10_000)
  await turno($)
  await drenar()
  expect(m.git()).toBe(1) // dentro del tope: se difiere

  await m.reloj.advance(49_000) // 59 s desde la primera lectura: aún no
  await drenar()
  expect(m.git()).toBe(1)

  await m.reloj.advance(2_000) // pasa el minuto: salta el diferido
  await drenar()
  expect(m.git()).toBe(2)

  await m.reloj.advance(70_000)
  await turno($)
  await drenar()
  expect(m.git()).toBe(3)
  reiniciarTemporizadores()
})

test('turn.complete de un subagente no refresca', async ($, on) => {
  const m = motor(on)
  on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-sonnet-5-5' }))
  await iniciar($, m)
  expect(m.git()).toBe(1)
  // el subagente debe existir: si no, el handler de coste corta antes de llegar al refresco
  await $.agent.spawn({ prompt: 'x', description: 'sub', subagentType: 'workflow-agentes:tester' } as never)
  await drenar()
  expect(m.git()).toBe(1)
  await m.reloj.advance(70_000) // fuera del tope: un turno principal sí leería
  await turno($, 'a1')
  await drenar()
  expect(m.git()).toBe(1)
  // control positivo: el drenaje basta para ver una lectura del turno principal
  await turno($)
  await drenar()
  expect(m.git()).toBe(2)
  reiniciarTemporizadores()
})

test('petición durante una lectura en curso: se vuelve a pedir y el tope la difiere', async ($, on) => {
  const m = motor(on, { retener: true })
  await $.session.start({ cwd: '/proyecto' } as never)
  await drenar()
  expect(m.git()).toBe(1) // lectura 1 colgada

  await turno($) // llega mientras sigue en curso
  await drenar()
  expect(m.git()).toBe(1)

  m.liberar()
  await drenar()
  expect(m.git()).toBe(1) // la nueva petición cae dentro del tope

  await m.reloj.advance(61_000)
  await drenar()
  expect(m.git()).toBe(2)
  reiniciarTemporizadores()
})

test('command.run agentes refresca (con el tope)', async ($, on) => {
  const m = motor(on)
  await $.command.run({ command: 'agentes' } as never)
  await hasta(() => m.git() >= 1, 2000, 'la primera lectura de git')
  expect(m.git()).toBe(1)
  await m.reloj.advance(70_000)
  await $.command.run({ command: 'agentes' } as never)
  await hasta(() => m.git() >= 2, 2000, 'la segunda lectura de git')
  expect(m.git()).toBe(2)
  reiniciarTemporizadores()
})

test('sin handler de process.run: «no es un repo git» y sin excepciones', async ($, on) => {
  motor(on, { sinProcess: true })
  await iniciar($)
  await turno($)
  await panel($, async ui => {
    expect(await cabeceraCon(ui, /no es un repo git/)).toBe('GitHub · no es un repo git ▸')
  })
  reiniciarTemporizadores()
})

test('gh inexistente: línea «Sin GitHub CLI» y siguen la rama y los cambios', async ($, on) => {
  const m = motor(on, { sinGh: true })
  await iniciar($, m)
  await panel($, async ui => {
    expect(await cabeceraCon(ui, /feat\/x/)).toBe('GitHub · feat/x · 2 sin commit ▸')
    await pulsar(ui, 'github-plegar')
    expect(await texto(ui, /^Sin GitHub CLI \(gh\): solo estado local/)).toBeTruthy()
    expect(await texto(ui, /^feat\/x .*2 cambios sin commit/)).toBeTruthy()
    expect(await ui.find({ type: 'Link' })).toBeFalsy()
  })
  reiniciarTemporizadores()
})

test('checks fallando: texto de checks en error y cabecera con ✗', async ($, on) => {
  const m = motor(on, { checks: CHECKS_MAL })
  await iniciar($, m)
  await panel($, async ui => {
    expect(await cabeceraCon(ui, /PR #7/)).toContain('PR #7 ✗')
    await pulsar(ui, 'github-plegar')
    const l = await texto(ui, /^✓ 1 pasando · ✗ 1 fallando/)
    expect(l).toBeTruthy()
    expect(l?.props?.color).toBe('error')
  })
  reiniciarTemporizadores()
})

test('conflictos: «con conflictos» en error', async ($, on) => {
  const m = motor(on, { mergeable: 'CONFLICTING' })
  await iniciar($, m)
  await panel($, async ui => {
    await cabeceraCon(ui, /PR #7/)
    await pulsar(ui, 'github-plegar')
    const l = await texto(ui, /^con conflictos/)
    expect(l).toBeTruthy()
    expect(l?.props?.color).toBe('error')
  })
  reiniciarTemporizadores()
})

test('viewport pequeño con GitHub desplegado: el historial no baja del mínimo de 3 filas', async ($, on) => {
  const m = motor(on)
  let n = 0
  on('agent.spawn', () => ({ agentId: `a${++n}`, model: 'claude-sonnet-5-5' }))
  on('agent.report', (_: any, e: any) => ({ text: e.text, review: { cleared: true } }) as never)
  const P = 'workflow-agentes:'
  const d: any = await $.agent.spawn({ prompt: 'x', description: 'tarea d', subagentType: `${P}director` } as never)
  await $.agent.spawn({ prompt: 'x', description: 'tarea p', subagentType: `${P}programador`, parentAgentId: d.agentId } as never)
  for (let i = 0; i < 12; i++) {
    const t: any = await $.agent.spawn({
      prompt: 'x',
      description: `hist-${String(i).padStart(2, '0')}`,
      subagentType: `${P}tester`,
    } as never)
    await $.agent.report({
      agentId: t.agentId,
      subagentType: `${P}tester`,
      provider: { plugin: 'workflow-agentes', tier: 'user' },
      status: 'completed',
      text: 'hecho',
    } as never)
  }
  await m.reloj.advance(DESPEDIDA_MS)
  await iniciar($, m)

  const visibles = async (ui: any) => {
    const v: number[] = []
    for (let i = 0; i < 12; i++) {
      if (await ui.find({ type: 'Text', text: new RegExp(`hist-${String(i).padStart(2, '0')} ·`) })) v.push(i)
    }
    return v
  }
  const montar = async (rows: number, fn: (ui: any) => Promise<void>) => {
    const ui = await $.ui.mount({ ...PANEL, surface: 'terminal', viewport: { columns: 120, rows } })
    try {
      await fn(ui)
    } finally {
      await ui.unmount()
    }
  }

  // viewport pequeño: manda el mínimo de 3 (los 3 más recientes), con GitHub desplegado
  await montar(8, async ui => {
    await cabeceraCon(ui, /PR #7/)
    if (!(await ui.find({ type: 'Link' }))) await pulsar(ui, 'github-plegar')
    await hasta(async () => Boolean(await ui.find({ type: 'Link' })), 2000, 'GitHub desplegado')
    expect(await visibles(ui)).toEqual([9, 10, 11])
  })
  // viewport alto: se respeta la altura y caben más filas que el mínimo
  await montar(80, async ui => {
    expect((await visibles(ui)).length).toBeGreaterThan(3)
  })
  reiniciarTemporizadores()
})
