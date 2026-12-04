import { expect, test } from 'claude-code/testing'
import {
  baseRelevos,
  estadoRepo,
  guardarRelevo,
  leerRelevoPendiente,
  marcarEntregado,
} from '../hooks/relevo-motor'
import { hashCorto, normalizarCwd, rutaRelevo } from '../hooks/relevo'

const AHORA = 1_700_000_000_000
const CWD = 'C:\\Users\\X\\Mi Proyecto'
const CLAVE = 'relevo:' + hashCorto(normalizarCwd(CWD))
const CONTENIDO = { tarea: 'Tarea Z', hecho: ['h'], pendiente: ['p'], decisiones: ['d'], archivos: ['a'] }

type Opts = {
  env?: Record<string, string | undefined>
  git?: 'ok' | 'falla' | 'lanza'
  writeLanza?: boolean
  readLanza?: boolean
  archivo?: string
}

// El `$` de los tests (Engine) no expone env ni session.cwd, así que se simula el subconjunto
// DolarRelevo con un objeto propio que registra las llamadas.
function motor(o: Opts = {}) {
  const escritos: { path: string; text: string }[] = []
  const guardado = new Map<string, unknown>()
  const versiones = new Map<string, number>()
  const comandos: string[][] = []
  const $ = {
    session: { cwd: async () => CWD },
    env: { get: async (n: string) => o.env?.[n] },
    process: {
      run: async (argv: readonly string[]) => {
        comandos.push([...argv])
        if (o.git === 'lanza') throw new Error('sin git')
        if (o.git === 'falla') return { exitCode: 128, stdout: '', stderr: 'fatal' }
        const salida = argv[1] === 'rev-parse' ? 'feat/x\n' : ' M a.ts\n?? b.ts\n'
        return { exitCode: 0, stdout: salida, stderr: '' }
      },
    },
    fs: {
      write: async (path: string, text: string) => {
        if (o.writeLanza) throw new Error('disco lleno')
        escritos.push({ path, text })
      },
      read: async (path: string) => {
        if (o.readLanza) throw new Error('no existe')
        return o.archivo ?? escritos.find(w => w.path === path)?.text ?? ''
      },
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
  }
  return { $: $ as never, escritos, guardado, comandos }
}

test('baseRelevos: usa CLAUDE_CONFIG_DIR normalizado', async () => {
  const { $ } = motor({ env: { CLAUDE_CONFIG_DIR: 'D:\\cfg\\claude\\', HOME: '/h' } })
  expect(await baseRelevos($)).toBe('D:/cfg/claude/workflow-agentes/relevos')
})

test('baseRelevos: sin config usa HOME y si no USERPROFILE', async () => {
  const { $ } = motor({ env: { HOME: '/home/u', USERPROFILE: 'C:\\Users\\u' } })
  expect(await baseRelevos($)).toBe('/home/u/.claude/workflow-agentes/relevos')
  const m2 = motor({ env: { USERPROFILE: 'C:\\Users\\u' } })
  expect(await baseRelevos(m2.$)).toBe('C:/Users/u/.claude/workflow-agentes/relevos')
})

test('estadoRepo: rama y cambios de git', async () => {
  const { $, ...m } = motor()
  const r = await estadoRepo($)
  expect(r).toEqual({ cwd: CWD, rama: 'feat/x', sinCommit: [' M a.ts', '?? b.ts'] })
  expect(m.comandos).toEqual([
    ['git', 'rev-parse', '--abbrev-ref', 'HEAD'],
    ['git', 'status', '--porcelain'],
  ])
})

test('estadoRepo: git con exit distinto de 0 o que lanza degrada sin romper', async () => {
  for (const git of ['falla', 'lanza'] as const) {
    const { $ } = motor({ git })
    const r = await estadoRepo($)
    expect(r.rama).toBeUndefined()
    expect(r.sinCommit).toEqual([])
  }
})

test('guardarRelevo: escribe en la ruta con CLAUDE_CONFIG_DIR y registra entregado:false', async () => {
  const { $, ...m } = motor({ env: { CLAUDE_CONFIG_DIR: 'D:\\cfg' } })
  const reg = await guardarRelevo($, CONTENIDO, [], AHORA)
  const ruta = rutaRelevo('D:/cfg/workflow-agentes/relevos', CWD)
  expect(ruta).toMatch(/\/mi-proyecto-[0-9a-f]{8}\.md$/)
  expect(reg).toEqual({ ruta, at: AHORA, entregado: false, completo: true })
  expect(m.escritos).toHaveLength(1)
  expect(m.escritos[0]!.path).toBe(ruta)
  expect(m.escritos[0]!.text).toContain('Tarea Z')
  expect(m.escritos[0]!.text).toContain('feat/x')
  expect(m.guardado.get(CLAVE)).toEqual(reg)
})

test('guardarRelevo: sin CLAUDE_CONFIG_DIR cae a USERPROFILE', async () => {
  const { $, ...m } = motor({ env: { USERPROFILE: 'C:\\Users\\X' } })
  const reg = await guardarRelevo($, CONTENIDO, [], AHORA)
  expect(reg.ruta.startsWith('C:/Users/X/.claude/workflow-agentes/relevos/mi-proyecto-')).toBe(true)
  expect(m.escritos[0]!.path).toBe(reg.ruta)
})

test('guardarRelevo: sin contenido -> completo:false y texto de aviso', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' } })
  const reg = await guardarRelevo($, undefined, [], AHORA)
  expect(reg.completo).toBe(false)
  expect(m.escritos[0]!.text).toContain('resumen no disponible')
})

test('guardarRelevo: si fs.write lanza, el registro lleva texto recortado a 8000', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' }, writeLanza: true })
  const reg = await guardarRelevo($, CONTENIDO, [], AHORA)
  expect(m.escritos).toHaveLength(0)
  expect(reg.entregado).toBe(false)
  expect(reg.texto).toContain('Tarea Z')
  expect(m.guardado.get(CLAVE)).toEqual(reg)

  const enorme = { ...CONTENIDO, hecho: Array.from({ length: 40 }, () => 'q'.repeat(300)) }
  const grande = await guardarRelevo($, enorme, [], AHORA)
  expect(grande.texto!.length).toBeLessThanOrEqual(8000)
})

test('guardarRelevo: si escribe bien, el registro no lleva texto', async () => {
  const { $ } = motor({ env: { HOME: '/h' } })
  const reg = await guardarRelevo($, CONTENIDO, [], AHORA)
  expect(reg.texto).toBeUndefined()
})

test('guardarRelevo: si git falla el texto dice "desconocida" y no rompe', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' }, git: 'falla' })
  await guardarRelevo($, CONTENIDO, [], AHORA)
  expect(m.escritos[0]!.text).toContain('desconocida')
})

test('guardarRelevo: incluye agentes activos', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' } })
  await guardarRelevo($, CONTENIDO, [{ nombre: 'tester', descripcion: 'prueba', desde: AHORA }], AHORA)
  expect(m.escritos[0]!.text).toContain('tester: prueba')
})

test('leerRelevoPendiente: undefined si no hay registro', async () => {
  const { $ } = motor({ env: { HOME: '/h' } })
  expect(await leerRelevoPendiente($)).toBeUndefined()
})

test('leerRelevoPendiente: lee el archivo del registro', async () => {
  const { $ } = motor({ env: { HOME: '/h' } })
  const reg = await guardarRelevo($, CONTENIDO, [], AHORA)
  const r = await leerRelevoPendiente($)
  expect(r?.registro).toEqual(reg)
  expect(r?.texto).toContain('Tarea Z')
})

test('leerRelevoPendiente: si fs.read lanza usa registro.texto', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' }, writeLanza: true, readLanza: true })
  await guardarRelevo($, CONTENIDO, [], AHORA)
  const r = await leerRelevoPendiente($)
  expect(r?.texto).toBe((m.guardado.get(CLAVE) as any).texto)
  expect(r?.texto).toContain('Tarea Z')
})

test('leerRelevoPendiente: undefined si fs.read lanza y no hay texto en el registro', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' }, readLanza: true })
  await guardarRelevo($, CONTENIDO, [], AHORA)
  expect(m.guardado.get(CLAVE)).toBeDefined()
  expect(await leerRelevoPendiente($)).toBeUndefined()
})

test('leerRelevoPendiente: undefined con texto vacío o ya entregado; ignora registro corrupto', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' }, archivo: '  \n' })
  await guardarRelevo($, CONTENIDO, [], AHORA)
  expect(await leerRelevoPendiente($)).toBeUndefined()

  m.guardado.set(CLAVE, { ruta: '/r.md', at: 1, entregado: true })
  expect(await leerRelevoPendiente($)).toBeUndefined()

  m.guardado.set(CLAVE, 'basura')
  expect(await leerRelevoPendiente($)).toBeUndefined()
})

test('marcarEntregado: persiste entregado:true y luego no hay pendiente', async () => {
  const { $, ...m } = motor({ env: { HOME: '/h' } })
  const reg = await guardarRelevo($, CONTENIDO, [], AHORA)
  expect(await marcarEntregado($, reg)).toBe(true)
  expect(m.guardado.get(CLAVE)).toEqual({ ...reg, entregado: true })
  expect(await leerRelevoPendiente($)).toBeUndefined()
  expect(await marcarEntregado($, reg)).toBe(false) // ya entregado
})

test('marcarEntregado: dos entregas concurrentes (misma lectura) -> solo una lo consigue', async () => {
  const m = motor({ env: { HOME: '/h' } })
  const reg = await guardarRelevo(m.$, CONTENIDO, [], AHORA)
  // Las dos leen la misma versión antes de que ninguna escriba: el store solo deja pasar a una.
  const [a, b] = await Promise.all([marcarEntregado(m.$, reg), marcarEntregado(m.$, reg)])
  expect([a, b].filter(Boolean)).toHaveLength(1)
  expect((m.guardado.get(CLAVE) as { entregado: boolean }).entregado).toBe(true)
})

test('guardarRelevo con registrar:false: .md de respaldo aparte y sin tocar el registro pendiente', async () => {
  const m = motor({ env: { HOME: '/h' } })
  const bueno = await guardarRelevo(m.$, CONTENIDO, [], AHORA)
  const respaldo = await guardarRelevo(m.$, undefined, [], AHORA + 1000, { registrar: false })
  expect(respaldo.ruta).not.toBe(bueno.ruta)
  expect(respaldo.ruta.endsWith('-respaldo.md')).toBe(true)
  expect(m.guardado.get(CLAVE)).toEqual(bueno)
  expect(m.escritos.find(w => w.path === bueno.ruta)?.text).toContain('Tarea Z')
})

test('guardarRelevo con registrar:false: si no se puede escribir, rechaza', async () => {
  const m = motor({ env: { HOME: '/h' }, writeLanza: true })
  await expect(guardarRelevo(m.$, undefined, [], AHORA, { registrar: false })).rejects.toThrow()
  expect(m.guardado.size).toBe(0)
})
