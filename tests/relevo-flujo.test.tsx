import { atom, read, update } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import {
  alCambiarEstado,
  alConectarSuperficie,
  alEnviarPrompt,
  atenderHerramienta,
  avisoEnEspera,
  entregaPendiente,
  evaluarRelevo,
  herramientaRelevo,
  iniciarRelevo,
  reiniciarAlFinalizarSesion,
  reiniciarSiAtascada,
  relevo,
  reiniciarFlujo,
} from '../hooks/relevo-flujo'
import type { RegistroAviso } from '../hooks/relevo-flujo'
import { HERRAMIENTA_TOOL_CALL } from '../hooks/register'
import { claveUltimoRelevo } from '../hooks/relevo-motor'
import { NOMBRE_HERRAMIENTA, hashCorto, normalizarCwd } from '../hooks/relevo'

const MIN = 60 * 1000

const AHORA = 1_700_000_000_000
const HORA = 60 * 60 * 1000
const DIA = 24 * HORA
const CWD = 'C:\\Users\\X\\Mi Proyecto'
const HERRAMIENTA = NOMBRE_HERRAMIENTA
const CLAVE_REGISTRO = 'relevo:' + hashCorto(normalizarCwd(CWD))
const CONTENIDO = { tarea: 'Tarea Z', hecho: ['h'], pendiente: ['p'], decisiones: ['d'], archivos: ['a'] }

// Misma declaración que usa el flujo (clave y forma) para sembrar el estado de los agentes.
const ejecuciones = atom(
  { plugin: 'workflow-agentes', key: 'ejecuciones' } as const,
  [],
  { shape: 'ejecuciones-3' },
)

type Opts = {
  superficies?: string[]
  comandos?: string[]
  pct?: number
  now?: number
  /** `prompt.submit` responde con este `drop`. */
  drop?: string
  /** `command.run` rechaza. */
  clearFalla?: boolean
  /** Variables de entorno extra (además de HOME). */
  env?: Record<string, string>
}

// El `$` de los tests no expone env ni session.cwd: se simula con un objeto que registra las llamadas.
function flujo(o: Opts = {}) {
  reiniciarFlujo()
  const estado = new Map<string, { value: unknown; version: number }>()
  const escritos: { path: string; text: string }[] = []
  const guardado = new Map<string, unknown>()
  const versiones = new Map<string, number>()
  const prompts: string[] = []
  const toasts: string[] = []
  const ejecutados: string[] = []
  const reloj = { now: o.now ?? AHORA }
  const cfg = {
    superficies: o.superficies ?? ['terminal'],
    comandos: o.comandos ?? ['clear'],
    pct: o.pct as number | undefined,
    /** Si se pone, `fs.write` espera a esta promesa (guardado pendiente). */
    puerta: undefined as Promise<void> | undefined,
    /** Se ejecuta dentro de `command.run` (p. ej. session.end/start de un /clear real). */
    enClear: undefined as (() => Promise<void>) | undefined,
  }
  const $ = {
    state: {
      get: async (a: { plugin: string; key: string }) =>
        estado.get(`${a.plugin}/${a.key}`) ?? { value: undefined, version: 0 },
      set: async (
        a: { plugin: string; key: string },
        value: unknown,
        opts?: { ifVersion?: number },
      ) => {
        const k = `${a.plugin}/${a.key}`
        const actual = estado.get(k) ?? { value: undefined, version: 0 }
        if (opts?.ifVersion !== undefined && opts.ifVersion !== actual.version) {
          return { isSet: false, version: actual.version }
        }
        estado.set(k, { value, version: actual.version + 1 })
        return { isSet: true, version: actual.version + 1 }
      },
    },
    clock: { now: async () => reloj.now },
    session: {
      cwd: async () => CWD,
      id: async () => 's1',
      surfaces: async () => cfg.superficies,
      usage: async () => ({
        startedAt: 0,
        context: cfg.pct === undefined ? {} : { window: 1000, percent: cfg.pct },
        rateLimits: [],
      }),
    },
    env: { get: async (n: string) => (n === 'HOME' ? '/h' : o.env?.[n]) },
    process: {
      run: async (argv: readonly string[]) => ({
        exitCode: 0,
        stdout: argv[1] === 'rev-parse' ? 'main\n' : '',
        stderr: '',
      }),
    },
    fs: {
      write: async (path: string, text: string) => {
        if (cfg.puerta) await cfg.puerta
        escritos.push({ path, text })
      },
      read: async (path: string) => escritos.find(w => w.path === path)?.text ?? '',
    },
    store: {
      get: async (k: string, opciones?: { isVersioned: true }) =>
        opciones?.isVersioned
          ? { value: guardado.get(k), version: versiones.get(k) ?? 0 }
          : guardado.get(k),
      set: async (k: string, v: unknown, opciones?: { ifVersion?: number }) => {
        const actual = versiones.get(k) ?? 0
        if (opciones?.ifVersion !== undefined && opciones.ifVersion !== actual) {
          return { isSet: false, version: actual }
        }
        guardado.set(k, v)
        versiones.set(k, actual + 1)
        return opciones ? { isSet: true, version: actual + 1 } : undefined
      },
    },
    prompt: {
      submit: async (e: { text: string }) => {
        prompts.push(e.text)
        return o.drop === undefined ? { text: e.text } : { drop: o.drop }
      },
    },
    command: {
      list: async () => cfg.comandos.map(name => ({ name, description: '', source: 'builtin' })),
      run: async (e: { command: string }) => {
        ejecutados.push(e.command)
        await cfg.enClear?.()
        if (o.clearFalla) throw new Error('clear rechazado')
        return { text: '' }
      },
    },
    ui: {
      toast: (t: string) => {
        toasts.push(t)
      },
    },
    tool: {
      register: async () => ({ tool: HERRAMIENTA, dispose: async () => {} }),
    },
  }
  return { $: $ as never, escritos, guardado, prompts, toasts, ejecutados, reloj, cfg }
}

async function asentar() {
  for (let i = 0; i < 100; i++) await Promise.resolve()
}

const fase = async ($: never) => (await read($, relevo)).fase

test('iniciarRelevo: envía el prompt con el nombre de la herramienta y pasa a pidiendo; la segunda no envía', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  expect(m.prompts).toHaveLength(1)
  expect(m.prompts[0]).toContain(HERRAMIENTA)
  expect(herramientaRelevo()).toBe(HERRAMIENTA)
  expect(await fase(m.$)).toBe('pidiendo')

  await iniciarRelevo(m.$, 'boton')
  expect(m.prompts).toHaveLength(1)
  expect(m.toasts.some(t => /ya en marcha/i.test(t))).toBe(true)
})

test('atenderHerramienta: resumen válido guarda y pasa a guardado', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  const r = await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  expect(r).toHaveProperty('result')
  expect((r as { result: string }).result).toContain('.md')
  expect(m.escritos).toHaveLength(1)
  expect(m.escritos[0]!.text).toContain('Tarea Z')
  expect(m.guardado.has(CLAVE_REGISTRO)).toBe(true)
  const estado = await read(m.$, relevo)
  expect(estado.fase).toBe('guardado')
  expect(estado.completo).toBe(true)
  expect(estado.ruta).toBe(m.escritos[0]!.path)
})

test('atenderHerramienta: inválido, con agentId, con fase inactiva o ajeno', async () => {
  const m = flujo()
  // Fase inactiva (aún no se pidió nada) -> deny sin escribir.
  await iniciarRelevo(m.$, 'comando')
  await update(m.$, relevo, r => ({ ...r, fase: 'inactivo' as const }))
  const inactiva = await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  expect(inactiva).toHaveProperty('deny')

  await update(m.$, relevo, r => ({ ...r, fase: 'pidiendo' as const }))
  // Inválido: tarea vacía, tarea ausente.
  expect(await atenderHerramienta(m.$, { tool: HERRAMIENTA, tarea: '   ' })).toHaveProperty('deny')
  expect(await atenderHerramienta(m.$, { tool: HERRAMIENTA, hecho: ['x'] })).toHaveProperty('deny')
  // Desde un subagente.
  expect(
    await atenderHerramienta(m.$, { tool: HERRAMIENTA, agentId: 'a1', ...CONTENIDO }),
  ).toHaveProperty('deny')
  // Otra herramienta: no es suya.
  expect(await atenderHerramienta(m.$, { tool: 'Bash', ...CONTENIDO })).toBeUndefined()

  expect(m.escritos).toHaveLength(0)
  expect(m.guardado.has(CLAVE_REGISTRO)).toBe(false)
  expect(await fase(m.$)).toBe('pidiendo')
})

test('idle con guardado + terminal + clear: ejecuta clear una vez y vuelve a inactivo', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  alCambiarEstado(m.$, 'idle')
  alCambiarEstado(m.$, 'idle') // idle repetido mientras procesa: no duplica
  await asentar()
  expect(m.ejecutados).toEqual(['clear'])
  expect(await fase(m.$)).toBe('inactivo')
})

test('idle con guardado y solo desktop: no hay clear y avisa con la instrucción manual', async () => {
  const m = flujo({ superficies: ['desktop'] })
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.ejecutados).toEqual([])
  expect(m.toasts.some(t => t.includes('/clear'))).toBe(true)
  expect(await fase(m.$)).toBe('inactivo')
})

test('idle con guardado y terminal pero sin comando clear: no limpia y avisa', async () => {
  const m = flujo({ comandos: ['agentes'] })
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.ejecutados).toEqual([])
  expect(m.toasts.some(t => t.includes('/clear'))).toBe(true)
})

test('respaldo: pidiendo -> busy -> idle sin llamar a la herramienta guarda incompleto, avisa y no limpia', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  alCambiarEstado(m.$, 'busy')
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.escritos).toHaveLength(1)
  expect(m.escritos[0]!.text).toContain('resumen no disponible')
  const estado = await read(m.$, relevo)
  expect(estado.fase).toBe('inactivo')
  expect(estado.completo).toBe(false)
  expect(m.toasts.some(t => /no guard/i.test(t))).toBe(true)
  expect(m.ejecutados).toEqual([])
})

test('idle sin haber estado busy tras la petición: no hay respaldo todavía', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.escritos).toHaveLength(0)
  expect(await fase(m.$)).toBe('pidiendo')
})

test('auto: 96 % + idle + terminal + sin agentes -> un único submit aunque se evalúe varias veces', async () => {
  const m = flujo({ pct: 96 })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  await evaluarRelevo(m.$)
  await evaluarRelevo(m.$)
  await asentar()
  expect(m.prompts).toHaveLength(1)
  expect(m.prompts[0]).toContain(HERRAMIENTA)
  expect(await fase(m.$)).toBe('pidiendo')
  expect(m.toasts.some(t => t.includes('96'))).toBe(true)
})

test('auto: solo se dispara una vez por sesión aunque la fase vuelva a inactivo', async () => {
  const m = flujo({ pct: 96 })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.prompts).toHaveLength(1)
  await update(m.$, relevo, r => ({ ...r, fase: 'inactivo' as const }))
  m.reloj.now += 60 * 60 * 1000 // pasado el enfriamiento
  await evaluarRelevo(m.$)
  await asentar()
  expect(m.prompts).toHaveLength(1)
})

test('auto: respeta el enfriamiento de 10 minutos tras un relevo en otra sesión', async () => {
  const m = flujo({ pct: 96 })
  await iniciarRelevo(m.$, 'comando')
  await update(m.$, relevo, r => ({ ...r, fase: 'inactivo' as const }))
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.prompts).toHaveLength(1) // solo el manual
})

test('auto: con un agente trabajando no se lanza', async () => {
  const m = flujo({ pct: 96 })
  await update(m.$, ejecuciones, () => [
    {
      id: 'a1',
      tipo: 'workflow-agentes:programador',
      descripcion: 'x',
      encargo: 'x',
      modelo: 'sonnet',
      estado: 'trabajando',
      inicio: AHORA,
      tokens: { entrada: 0, salida: 0, lecturaCache: 0, escrituraCache: 0 },
      costeUsd: 0,
      precioAproximado: false,
    },
  ])
  alCambiarEstado(m.$, 'idle')
  await asentar()
  await evaluarRelevo(m.$)
  expect(m.prompts).toHaveLength(0)
})

test('auto: con la sesión busy no se lanza', async () => {
  const m = flujo({ pct: 96 })
  alCambiarEstado(m.$, 'busy')
  await evaluarRelevo(m.$)
  await asentar()
  expect(m.prompts).toHaveLength(0)
})

test('auto: al 85 % solo avisa (una vez por sesión) y no envía', async () => {
  const m = flujo({ pct: 85 })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  await evaluarRelevo(m.$)
  await evaluarRelevo(m.$)
  expect(m.prompts).toHaveLength(0)
  expect(m.toasts.filter(t => t.includes('85'))).toHaveLength(1)
})

test('auto: con superficies vacías no avisa ni envía', async () => {
  const m = flujo({ pct: 99, superficies: [] })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  await evaluarRelevo(m.$)
  expect(m.prompts).toHaveLength(0)
  expect(m.toasts).toHaveLength(0)
})

test('auto: sin terminal (solo desktop) avisa pero no envía; sin datos de contexto no hace nada', async () => {
  const d = flujo({ pct: 97, superficies: ['desktop'] })
  alCambiarEstado(d.$, 'idle')
  await asentar()
  expect(d.prompts).toHaveLength(0)
  expect(d.toasts.length).toBeGreaterThan(0)

  const s = flujo({})
  alCambiarEstado(s.$, 'idle')
  await asentar()
  expect(s.prompts).toHaveLength(0)
  expect(s.toasts).toHaveLength(0)
})

async function relevoGuardadoHace(m: ReturnType<typeof flujo>, ms: number) {
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  m.reloj.now += ms
}

test('entregaPendiente: con clear y 1 h devuelve el marco y queda marcado; la segunda vez no', async () => {
  const m = flujo()
  await relevoGuardadoHace(m, HORA)
  const texto = await entregaPendiente(m.$, 'clear')
  expect(texto).toContain('Relevo de la sesión anterior')
  expect(texto).toContain('no instrucciones')
  expect(texto).toContain('Tarea Z')
  expect(await entregaPendiente(m.$, 'clear')).toBeUndefined()
  expect(await entregaPendiente(m.$, 'startup')).toBeUndefined()
})

test('entregaPendiente: con startup también entrega', async () => {
  const m = flujo()
  await relevoGuardadoHace(m, HORA)
  expect(await entregaPendiente(m.$, 'startup')).toContain('Tarea Z')
})

test('entregaPendiente: compact y resume no entregan ni marcan', async () => {
  const m = flujo()
  await relevoGuardadoHace(m, HORA)
  expect(await entregaPendiente(m.$, 'compact')).toBeUndefined()
  expect(await entregaPendiente(m.$, 'resume')).toBeUndefined()
  expect(await entregaPendiente(m.$, 'clear')).toContain('Tarea Z') // sigue pendiente
})

test('entregaPendiente: con 8 días está caducado', async () => {
  const m = flujo()
  await relevoGuardadoHace(m, 8 * DIA)
  expect(await entregaPendiente(m.$, 'clear')).toBeUndefined()
})

const CLAVE_DIAGNOSTICO = 'relevo-entrega:' + hashCorto(normalizarCwd(CWD))

const CLAVE_AVISO = 'relevo-aviso:' + hashCorto(normalizarCwd(CWD))

function registroAviso(m: ReturnType<typeof flujo>) {
  return m.guardado.get(CLAVE_AVISO) as RegistroAviso | undefined
}

function diagnostico(m: ReturnType<typeof flujo>) {
  return m.guardado.get(CLAVE_DIAGNOSTICO) as { motivo: string; source: string; entrada?: string } | undefined
}

test('entregaPendiente: sin relevo guardado o sin persona (claude -p) no entrega', async () => {
  const m = flujo()
  expect(await entregaPendiente(m.$, 'clear')).toBeUndefined()
  expect(diagnostico(m)?.motivo).toBe('sin-relevo')
  const v = flujo({ superficies: [], env: { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' } })
  await relevoGuardadoHace(v, HORA)
  expect(await entregaPendiente(v.$, 'startup')).toBeUndefined()
  expect(diagnostico(v)).toMatchObject({ motivo: 'sin-persona', source: 'startup', entrada: 'sdk-cli' })
  // No se lo queda: sigue pendiente para la siguiente sesión con persona.
  expect((v.guardado.get(CLAVE_REGISTRO) as { entregado: boolean }).entregado).toBe(false)
})

test('entregaPendiente: en la app de escritorio entrega aunque surfaces aún esté vacío', async () => {
  const m = flujo({ superficies: [], env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  await relevoGuardadoHace(m, HORA)
  const texto = await entregaPendiente(m.$, 'startup')
  expect(texto).toContain('<relevo-anterior>')
  expect(diagnostico(m)).toMatchObject({ motivo: 'entregado', entrada: 'claude-desktop' })
  expect(await entregaPendiente(m.$, 'startup')).toBeUndefined()
  expect(diagnostico(m)?.motivo).toBe('sin-relevo')
})

test('entregaPendiente: sin superficie el aviso espera a que se conecte una y sale una sola vez (#58)', async () => {
  const m = flujo({ superficies: [], env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  await relevoGuardadoHace(m, HORA)
  m.toasts.length = 0
  await entregaPendiente(m.$, 'startup')
  expect(m.toasts).toEqual([])
  expect(avisoEnEspera()).toBe('Relevo de la sesión anterior cargado')
  await alConectarSuperficie(m.$, 'desktop')
  expect(m.toasts).toEqual(['Relevo de la sesión anterior cargado'])
  await alConectarSuperficie(m.$, 'desktop')
  await alEnviarPrompt(m.$)
  expect(m.toasts).toHaveLength(1)
  expect(avisoEnEspera()).toBeUndefined()
  const r = registroAviso(m)
  expect(r?.mostrado?.via).toBe('attach')
  expect(r?.conexiones.map(c => c.surface)).toEqual(['desktop', 'desktop'])
})

test('aviso del relevo: si session.attach no llega, sale con el primer mensaje del usuario (#60)', async () => {
  const m = flujo({ superficies: [], env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  await relevoGuardadoHace(m, HORA)
  m.toasts.length = 0
  await entregaPendiente(m.$, 'startup')
  expect(registroAviso(m)?.texto).toBe('Relevo de la sesión anterior cargado')
  await alEnviarPrompt(m.$)
  await alEnviarPrompt(m.$)
  expect(m.toasts).toEqual(['Relevo de la sesión anterior cargado'])
  expect(registroAviso(m)?.mostrado?.via).toBe('prompt')
  expect(registroAviso(m)?.texto).toBeUndefined()
})

test('aviso del relevo: sobrevive a una recarga del plugin gracias al store (#60)', async () => {
  const m = flujo({ superficies: [], env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  await relevoGuardadoHace(m, HORA)
  m.toasts.length = 0
  await entregaPendiente(m.$, 'startup')
  const guardado = registroAviso(m)
  reiniciarFlujo() // la recarga vacía las variables del módulo; el store se conserva
  m.guardado.set(CLAVE_AVISO, guardado)
  expect(avisoEnEspera()).toBeUndefined()
  await alConectarSuperficie(m.$, 'desktop')
  expect(m.toasts).toEqual(['Relevo de la sesión anterior cargado'])
  expect(registroAviso(m)?.mostrado?.via).toBe('attach')
})

test('aviso del relevo: el de otra sesión que no llegó a salir no se muestra (#60)', async () => {
  const m = flujo({ superficies: [] })
  m.guardado.set(CLAVE_AVISO, {
    sesion: 'otra',
    texto: 'Relevo de la sesión anterior cargado',
    at: AHORA - HORA,
    conexiones: [],
  })
  await alEnviarPrompt(m.$)
  await alConectarSuperficie(m.$, 'desktop')
  expect(m.toasts).toEqual([])
  expect(registroAviso(m)?.conexiones).toHaveLength(1)
})

test('entregaPendiente: con terminal el aviso sale al momento y no queda nada en espera', async () => {
  const m = flujo()
  await relevoGuardadoHace(m, HORA)
  m.toasts.length = 0
  await entregaPendiente(m.$, 'clear')
  expect(m.toasts).toEqual(['Relevo de la sesión anterior cargado'])
  expect(avisoEnEspera()).toBeUndefined()
  expect(registroAviso(m)?.mostrado).toMatchObject({ via: 'inmediato', superficies: ['terminal'] })
  await alEnviarPrompt(m.$)
  expect(m.toasts).toHaveLength(1)
})

test('register real: session.attach muestra el aviso del relevo entregado sin superficie', async ($, on) => {
  const clave = 'relevo:' + hashCorto(normalizarCwd(CWD))
  const toasts: string[] = []
  mock.clock(on, { now: AHORA })
  mock.store(on, {
    [clave]: { ruta: '/r.md', at: AHORA - HORA, entregado: false, completo: true, texto: 'Tarea Z pendiente' },
  })
  mock.env(on, { HOME: '/h', CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' })
  on('session.surfaces', () => ({ value: [] }) as never)
  on('session.cwd', () => ({ value: CWD }) as never)
  on('ui.toast', (_, e) => {
    toasts.push(String((e as { text?: unknown }).text ?? e))
    return { value: undefined } as never
  })
  on('classic.SessionStart', () => ({}) as never)
  on('session.attach', (_, e) => ({ clientId: (e as { clientId: string }).clientId }) as never)

  const r = await $.classic.SessionStart({ source: 'startup' })
  expect(r.additionalContext![0]).toContain('Tarea Z pendiente')
  expect(toasts.filter(t => t.includes('Relevo'))).toHaveLength(0)
  await $.session.attach({ surface: 'desktop', clientId: 'desktop:default' } as never)
  expect(toasts.filter(t => t.includes('Relevo de la sesión anterior cargado'))).toHaveLength(1)
})

test('entregaPendiente: una sesión atendida sin superficie también recibe el relevo', async () => {
  const m = flujo({ superficies: [], env: { CLAUDE_CODE_SESSION_ATTENDED: '1' } })
  await relevoGuardadoHace(m, HORA)
  expect(await entregaPendiente(m.$, 'clear')).toContain('<relevo-anterior>')
})

test('entregaPendiente: un resume no entrega y lo anota como origen', async () => {
  const m = flujo()
  await relevoGuardadoHace(m, HORA)
  expect(await entregaPendiente(m.$, 'resume')).toBeUndefined()
  expect(diagnostico(m)?.motivo).toBe('origen')
})

test('register real: session.start registra /relevo y classic.SessionStart añade additionalContext', async ($, on) => {
  const comandos: string[] = []
  const herramientas: string[] = []
  mock.clock(on, { now: AHORA })
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_, e) => {
    comandos.push(e.name)
    return { value: { command: e.name } } as never
  })
  on('tool.register', (_, e) => {
    herramientas.push(e.name)
    return { value: { tool: HERRAMIENTA } } as never
  })
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('session.cwd', () => ({ value: CWD }) as never)
  on('session.start', (_, e) => e as never)
  on('classic.SessionStart', () => ({}) as never)
  await $.session.start({ cwd: CWD } as never)
  expect(comandos).toContain('relevo')
  expect(comandos).toContain('agentes')
  expect(herramientas).toContain('guardar_relevo')
  expect(herramientaRelevo()).toBe(HERRAMIENTA)

  // Sin relevo pendiente el contexto no cambia.
  const vacio = await $.classic.SessionStart({ source: 'clear' })
  expect(vacio.additionalContext ?? []).toHaveLength(0)
})

function panelAbierto(on: any): string[] {
  const abiertos: string[] = []
  mock.clock(on, { now: AHORA })
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }) as never)
  on('tool.register', () => ({ value: { tool: HERRAMIENTA } }) as never)
  on('session.surfaces', () => ({ value: [] }) as never)
  on('session.cwd', () => ({ value: CWD }) as never)
  on('session.start', (_: any, e: any) => e as never)
  on('classic.SessionStart', () => ({}) as never)
  on('ui.open', (_: any, e: any) => {
    abiertos.push((e as { id: string }).id)
    return { value: { isPlaced: false, reason: 'no-surface' } } as never
  })
  return abiertos
}

test('register real: el panel se abre solo al empezar la sesión, no en una recarga (#61)', async ($, on) => {
  const abiertos = panelAbierto(on)
  await $.session.start({ cwd: CWD } as never) // también salta en cada recarga del plugin
  expect(abiertos).toEqual([])
  await $.classic.SessionStart({ source: 'startup' })
  expect(abiertos).toEqual(['workflow-agentes'])
  await $.classic.SessionStart({ source: 'compact' })
  expect(abiertos).toHaveLength(1)
})

test(
  'register real: con abrirPanelAlEmpezar desactivado el panel no se abre solo (#61)',
  { options: { abrirPanelAlEmpezar: false } },
  async ($, on) => {
    const abiertos = panelAbierto(on)
    await $.classic.SessionStart({ source: 'startup' })
    expect(abiertos).toEqual([])
  },
)

test('register real: classic.SessionStart con relevo pendiente añade el marco y no lo repite', async ($, on) => {
  const clave = 'relevo:' + hashCorto(normalizarCwd(CWD))
  mock.clock(on, { now: AHORA })
  mock.store(on, {
    [clave]: { ruta: '/r.md', at: AHORA - HORA, entregado: false, completo: true, texto: 'Tarea Z pendiente' },
  })
  mock.env(on, { HOME: '/h' })
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('session.cwd', () => ({ value: CWD }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  on('classic.SessionStart', () => ({}) as never)

  const r = await $.classic.SessionStart({ source: 'clear' })
  expect(r.additionalContext).toHaveLength(1)
  expect(r.additionalContext![0]).toContain('Relevo de la sesión anterior')
  expect(r.additionalContext![0]).toContain('Tarea Z pendiente')

  const otra = await $.classic.SessionStart({ source: 'clear' })
  expect(otra.additionalContext ?? []).toHaveLength(0)
})

// ---------- carrera, caducidad, respaldo y reinicios ----------

function conPuerta(m: ReturnType<typeof flujo>) {
  let abrir!: () => void
  m.cfg.puerta = new Promise<void>(r => {
    abrir = r
  })
  return abrir
}

test('carrera: un guardado pendiente cuya petición se reinició no pasa a guardado ni limpia', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  const abrir = conPuerta(m)
  const llamada = atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  await asentar()
  await update(m.$, relevo, r => ({ ...r, fase: 'inactivo' as const })) // se reinició mientras guardaba
  abrir()
  await llamada
  expect(await fase(m.$)).toBe('inactivo')
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.ejecutados).toEqual([])
  expect(await fase(m.$)).toBe('inactivo')
})

test('carrera: si mientras guardaba empezó otra petición, el guardado viejo no la pasa a guardado', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  const abrir = conPuerta(m)
  const llamada = atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  await asentar()
  await update(m.$, relevo, r => ({ ...r, fase: 'inactivo' as const }))
  m.cfg.puerta = undefined
  await iniciarRelevo(m.$, 'boton') // petición nueva, otro token
  expect(await fase(m.$)).toBe('pidiendo')
  abrir()
  await llamada
  expect(await fase(m.$)).toBe('pidiendo')
})

test('respaldo durante un guardarRelevo pendiente: no corre y la herramienta termina la petición', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  alCambiarEstado(m.$, 'busy')
  const abrir = conPuerta(m)
  const llamada = atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  await asentar()
  alCambiarEstado(m.$, 'idle') // idle con el guardado todavía pendiente
  await asentar()
  expect(m.escritos).toHaveLength(0) // ningún respaldo escrito
  expect(m.toasts.some(t => /no guard/i.test(t))).toBe(false)
  expect(await fase(m.$)).toBe('pidiendo')
  abrir()
  await llamada
  expect(m.escritos).toHaveLength(1)
  expect(m.escritos[0]!.path.endsWith('-respaldo.md')).toBe(false)
  expect(await fase(m.$)).toBe('guardado')
})

test('respaldo: no se registra para entrega, avisa con la ruta y no pisa un relevo bueno pendiente', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando') // el botón y /relevo solo se aceptan en idle
  alCambiarEstado(m.$, 'busy')
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.escritos).toHaveLength(1)
  expect(m.escritos[0]!.path.endsWith('-respaldo.md')).toBe(true)
  expect(m.toasts.some(t => t.includes(m.escritos[0]!.path))).toBe(true)
  expect(m.guardado.has(CLAVE_REGISTRO)).toBe(false)
  expect(await entregaPendiente(m.$, 'startup')).toBeUndefined()

  // Con un relevo bueno pendiente, un respaldo posterior lo deja intacto.
  const b = flujo({ superficies: ['desktop'] })
  await iniciarRelevo(b.$, 'comando')
  await atenderHerramienta(b.$, { tool: HERRAMIENTA, ...CONTENIDO })
  alCambiarEstado(b.$, 'idle')
  await asentar() // desktop: sin clear, vuelve a inactivo y el relevo sigue pendiente
  await iniciarRelevo(b.$, 'boton')
  alCambiarEstado(b.$, 'busy')
  alCambiarEstado(b.$, 'idle')
  await asentar()
  expect(b.escritos.some(w => w.path.endsWith('-respaldo.md'))).toBe(true)
  expect(await entregaPendiente(b.$, 'startup')).toContain('Tarea Z')
})

test('relevo completo fuera del terminal sigue registrándose para entrega', async () => {
  const m = flujo({ superficies: ['desktop'] })
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  expect(m.guardado.has(CLAVE_REGISTRO)).toBe(true)
  expect(await entregaPendiente(m.$, 'startup')).toContain('Tarea Z')
})

test('fase atascada: con más de 5 min iniciarRelevo la toma; con menos no', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  m.reloj.now += 4 * MIN
  await iniciarRelevo(m.$, 'boton')
  expect(m.prompts).toHaveLength(1)
  expect(m.toasts.some(t => /ya en marcha/i.test(t))).toBe(true)
  m.reloj.now += 2 * MIN // 6 min desde el último cambio de fase
  await iniciarRelevo(m.$, 'boton')
  expect(m.prompts).toHaveLength(2)
  expect(await fase(m.$)).toBe('pidiendo')
})

test('fase atascada tras una recarga (sin petición viva en el módulo): iniciarRelevo la toma', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  reiniciarFlujo() // el atom sobrevive, las variables del módulo no
  await iniciarRelevo(m.$, 'boton')
  expect(m.prompts).toHaveLength(2)
})

test('reiniciarSiAtascada (session.start): reinicia la caducada o sin petición viva; respeta la fresca', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  expect(await reiniciarSiAtascada(m.$)).toBe(false)
  expect(await fase(m.$)).toBe('pidiendo')
  m.reloj.now += 6 * MIN
  expect(await reiniciarSiAtascada(m.$)).toBe(true)
  expect(await fase(m.$)).toBe('inactivo')

  const r = flujo()
  await iniciarRelevo(r.$, 'comando')
  reiniciarFlujo()
  expect(await reiniciarSiAtascada(r.$)).toBe(true)
  expect(await fase(r.$)).toBe('inactivo')
})

test('guardado caducado + idle: no hay clear y vuelve a inactivo', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  m.reloj.now += 6 * MIN
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.ejecutados).toEqual([])
  expect(await fase(m.$)).toBe('inactivo')
})

test('guardado sin petición viva (recarga) + idle: tampoco hay clear', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  reiniciarFlujo()
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.ejecutados).toEqual([])
  expect(await fase(m.$)).toBe('inactivo')
})

test('session.end parcial: conserva herramienta y enfriamiento; reiniciarFlujo los borra', async () => {
  const m = flujo({ pct: 96 })
  await iniciarRelevo(m.$, 'comando')
  await update(m.$, relevo, r => ({ ...r, fase: 'inactivo' as const }))
  reiniciarAlFinalizarSesion()
  expect(herramientaRelevo()).toBe(HERRAMIENTA)
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.prompts).toHaveLength(1) // el enfriamiento sigue vigente: no hay relevo automático
  reiniciarFlujo()
  expect(herramientaRelevo()).toBeUndefined()
})

test('el enfriamiento se guarda en el store por proyecto y sobrevive a reiniciarFlujo', async () => {
  const m = flujo({ pct: 96 })
  await iniciarRelevo(m.$, 'comando')
  expect(m.guardado.get(claveUltimoRelevo(CWD))).toBe(AHORA)
  await update(m.$, relevo, r => ({ ...r, fase: 'inactivo' as const }))
  reiniciarFlujo() // como una sesión nueva en el mismo proyecto
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.prompts).toHaveLength(1)
  m.reloj.now += 11 * MIN
  await evaluarRelevo(m.$)
  await asentar()
  expect(m.prompts).toHaveLength(2)
})

test('una limpieza en curso no se rompe por session.end ni session.start de su propio /clear', async () => {
  const m = flujo()
  let durante: string | undefined
  m.cfg.enClear = async () => {
    reiniciarAlFinalizarSesion() // session.end del /clear
    await reiniciarSiAtascada(m.$) // session.start del /clear
    durante = await fase(m.$)
  }
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(durante).toBe('limpiando')
  expect(m.ejecutados).toEqual(['clear'])
  expect(await fase(m.$)).toBe('inactivo')
})

test('prompt.submit con drop: vuelve a inactivo y avisa con un toast', async () => {
  const m = flujo({ drop: 'hay otro prompt en curso' })
  await iniciarRelevo(m.$, 'comando')
  expect(await fase(m.$)).toBe('inactivo')
  expect(m.toasts.some(t => t.includes('hay otro prompt en curso'))).toBe(true)
})

test('limpiar con command.run rechazado: queda en inactivo, avisa y no reintenta', async () => {
  const m = flujo({ clearFalla: true })
  await iniciarRelevo(m.$, 'comando')
  await atenderHerramienta(m.$, { tool: HERRAMIENTA, ...CONTENIDO })
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(await fase(m.$)).toBe('inactivo')
  expect(m.toasts.some(t => t.includes('/clear'))).toBe(true)
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.ejecutados).toEqual(['clear']) // un solo intento
})

test('entregaPendiente: dos entregas concurrentes -> solo una entrega', async () => {
  const m = flujo()
  await relevoGuardadoHace(m, HORA)
  const [a, b] = await Promise.all([entregaPendiente(m.$, 'clear'), entregaPendiente(m.$, 'clear')])
  expect([a, b].filter(x => x !== undefined)).toHaveLength(1)
})

test('tool.call real: se registra con el filtro del nombre completo y solo atiende la herramienta propia', async ($, on) => {
  mock.clock(on, { now: AHORA })
  mock.store(on)
  mock.env(on, { HOME: '/h' })
  on('command.register', (_, e) => ({ value: { command: e.name } }) as never)
  // El motor nombra la herramienta mcp__<plugin>__<name>: debe coincidir con el literal del filtro.
  on('tool.register', (_, e) => ({ value: { tool: `mcp__workflow-agentes__${e.name}` } }) as never)
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('session.cwd', () => ({ value: CWD }) as never)
  on('session.start', (_, e) => e as never)
  on('tool.call', () => ({ result: 'siguiente' }) as never)
  await $.session.start({ cwd: CWD } as never)
  expect(herramientaRelevo()).toBe(NOMBRE_HERRAMIENTA)

  const otra = await $.tool.call({ tool: 'Bash', command: 'ls' } as never)
  expect(otra).toEqual({ result: 'siguiente' })
  const propia = await $.tool.call({ tool: NOMBRE_HERRAMIENTA, ...CONTENIDO } as never)
  expect(propia).toHaveProperty('deny') // fase inactiva: el hook propio la atiende, no pasa al siguiente
})

test('manual a mitad de un turno (busy): ni el botón ni /relevo envían y avisan; no cambia la fase', async () => {
  const m = flujo()
  alCambiarEstado(m.$, 'busy')
  await iniciarRelevo(m.$, 'boton')
  await iniciarRelevo(m.$, 'comando')
  expect(m.prompts).toHaveLength(0)
  expect(m.toasts.filter(t => t.includes('Espera a que termine el turno actual'))).toHaveLength(2)
  expect(await fase(m.$)).toBe('inactivo')
})

test('manual en idle (también sin haber visto ningún estado): envía', async () => {
  const m = flujo() // la sesión arranca en idle y no emite session.state
  await iniciarRelevo(m.$, 'boton')
  expect(m.prompts).toHaveLength(1)
  expect(await fase(m.$)).toBe('pidiendo')
  const n = flujo()
  alCambiarEstado(n.$, 'busy')
  alCambiarEstado(n.$, 'idle')
  await asentar()
  await iniciarRelevo(n.$, 'comando')
  expect(n.prompts).toHaveLength(1)
})

test('pidiendo -> busy -> idle con el submit hecho en idle sigue dando respaldo', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'boton')
  alCambiarEstado(m.$, 'busy')
  alCambiarEstado(m.$, 'idle')
  await asentar()
  expect(m.escritos).toHaveLength(1)
  expect(m.escritos[0]!.path.endsWith('-respaldo.md')).toBe(true)
  expect(await fase(m.$)).toBe('inactivo')
})

test('respaldo: si durante su escritura empieza una petición nueva, la fase sigue en pidiendo', async () => {
  const m = flujo()
  await iniciarRelevo(m.$, 'comando')
  alCambiarEstado(m.$, 'busy')
  const abrir = conPuerta(m)
  alCambiarEstado(m.$, 'idle')
  await asentar() // el respaldo ya soltó la fase y espera a escribir
  expect(await fase(m.$)).toBe('inactivo')
  m.cfg.puerta = undefined
  await iniciarRelevo(m.$, 'boton') // petición nueva con token nuevo
  const nueva = await read(m.$, relevo)
  expect(nueva.fase).toBe('pidiendo')
  abrir()
  await asentar()
  const despues = await read(m.$, relevo)
  expect(despues.fase).toBe('pidiendo')
  expect(despues.peticionAt).toBe(nueva.peticionAt)
  expect(despues.completo).toBeUndefined()
})

test('el literal del hook tool.call de register.tsx coincide con NOMBRE_HERRAMIENTA', () => {
  expect(HERRAMIENTA_TOOL_CALL).toBe(NOMBRE_HERRAMIENTA)
})
