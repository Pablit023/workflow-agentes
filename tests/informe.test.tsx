import { expect, mock, test } from 'claude-code/testing'

import type { EjecucionAgente } from '../types'
import { informeMarkdown, nombreInforme, proyectoDe } from '../hooks/informe'
import { reiniciarTemporizadores } from '../hooks/register'

const T0 = new Date(2026, 4, 7, 9, 5, 0) // hora local: 2026-05-07 09:05

function una(o: Partial<EjecucionAgente> = {}): EjecucionAgente {
  return {
    id: 'a1',
    tipo: 'workflow-agentes:programador',
    descripcion: 'Implementar X',
    encargo: 'Encargo largo',
    modelo: 'claude-sonnet-5-5',
    estado: 'completado',
    inicio: 1_000_000,
    fin: 1_065_000,
    tokens: { entrada: 1200, salida: 3400, lecturaCache: 5000, escrituraCache: 800 },
    costeUsd: 0.5,
    precioAproximado: false,
    ...o,
  } as EjecucionAgente
}

const base = { proyecto: 'mi-app', fecha: T0, ahora: 2_000_000 }

// ---------- nombreInforme / proyectoDe ----------

test('nombreInforme: <saneado>-AAAA-MM-DD-HHmmss.md', () => {
  expect(nombreInforme('mi-app', T0)).toBe('mi-app-2026-05-07-090500.md')
})

test('nombreInforme: sanea espacios, acentos y barras', () => {
  const n = nombreInforme('Mi Canción/Ñandú', T0)
  expect(n).toMatch(/^[A-Za-z0-9._-]+-2026-05-07-090500\.md$/)
  expect(n).not.toMatch(/[\s/\\áéíóúñÑ]/)
  expect(n.startsWith('Mi-')).toBe(true)
})

test('nombreInforme: proyecto vacío o solo símbolos -> "proyecto"', () => {
  expect(nombreInforme('', T0)).toBe('proyecto-2026-05-07-090500.md')
  expect(nombreInforme('///', T0)).toBe('proyecto-2026-05-07-090500.md')
})

test('proyectoDe: basename de rutas Windows y POSIX, con o sin barra final', () => {
  expect(proyectoDe('C:\\Users\\X\\Mi Proyecto')).toBe('Mi Proyecto')
  expect(proyectoDe('C:\\Users\\X\\Mi Proyecto\\')).toBe('Mi Proyecto')
  expect(proyectoDe('/home/x/app')).toBe('app')
  expect(proyectoDe('/home/x/app/')).toBe('app')
  expect(proyectoDe('app')).toBe('app')
})

// ---------- informeMarkdown ----------

test('informeMarkdown: cabecera, tabla con una fila por ejecución y columnas', () => {
  const md = informeMarkdown({
    ...base,
    ejecuciones: [una(), una({ id: 'a2', tipo: 'workflow-agentes:revisor', descripcion: 'Revisar', estado: 'fallido' })],
  })
  expect(md).toContain('mi-app')
  expect(md).toContain('2026-05-07 09:05')
  const lineas = md.split('\n')
  const cab = lineas.find(l => l.startsWith('| Agente'))!
  for (const c of ['Agente', 'Tarea', 'Modelo', 'Duración', 'Coste', 'Estado']) expect(cab).toContain(c)
  expect(cab).toMatch(/Entrada|Tokens/)
  const filas = lineas.filter(l => /^\| (Programador|Revisor) /.test(l))
  expect(filas).toHaveLength(2)
  expect(filas[0]).toContain('Implementar X')
  expect(filas[0]).toContain('1m 5s')
  expect(filas[0]).toContain('$0,50')
  expect(filas[0]).toContain('completado')
  expect(filas[0]).toContain('3,4k')
  expect(filas[1]).toContain('Revisar')
  expect(filas[1]).toContain('fallido')
})

test('informeMarkdown: precio aproximado lleva ≈ en la fila', () => {
  const md = informeMarkdown({ ...base, ejecuciones: [una({ precioAproximado: true })] })
  const fila = md.split('\n').find(l => l.startsWith('| Programador'))!
  expect(fila).toContain('≈$0,50')
  const exacto = informeMarkdown({ ...base, ejecuciones: [una()] })
  expect(exacto.split('\n').find(l => l.startsWith('| Programador'))!).not.toContain('≈')
})

test('informeMarkdown: escapa | y saltos de línea en la tarea (la fila sigue siendo una línea)', () => {
  const md = informeMarkdown({
    ...base,
    ejecuciones: [una({ descripcion: 'a | b\nsegunda\r\nlínea' })],
  })
  const fila = md.split('\n').find(l => l.startsWith('| Programador'))!
  expect(fila).toContain('a \\| b segunda línea')
  // 9 columnas -> 10 barras sin escapar
  expect(fila.replace(/\\\|/g, '').split('|').length - 1).toBe(10)
})

test('informeMarkdown: usa el encargo si la descripción está vacía', () => {
  const md = informeMarkdown({ ...base, ejecuciones: [una({ descripcion: '   ', encargo: 'Haz esto otro' })] })
  expect(md).toContain('Haz esto otro')
})

test('informeMarkdown: trunca tareas muy largas', () => {
  const md = informeMarkdown({ ...base, ejecuciones: [una({ descripcion: 'x'.repeat(300) })] })
  expect(md).not.toContain('x'.repeat(100))
  expect(md).toContain('…')
})

test('informeMarkdown: totales por estado, tokens y coste de subagentes', () => {
  const md = informeMarkdown({
    ...base,
    ejecuciones: [
      una(),
      una({ id: 'a2', estado: 'fallido', costeUsd: 0.25, precioAproximado: true }),
      una({ id: 'a3', costeUsd: 1 }),
    ],
  })
  expect(md).toContain('Ejecuciones: 3')
  expect(md).toContain('completado 2')
  expect(md).toContain('fallido 1')
  // salida 3 * 3400 = 10200 -> 10,2k ; entrada con caché 3 * 7000 = 21000
  expect(md).toContain('salida 10,2k')
  expect(md).toContain('entrada 21,0k')
  expect(md).toContain('Coste estimado de los subagentes: ≈$1,75')
})

test('informeMarkdown: coste de la sesión solo cuando se conoce', () => {
  const sin = informeMarkdown({ ...base, ejecuciones: [una()] })
  expect(sin).not.toContain('Coste de la sesión')
  const con = informeMarkdown({ ...base, ejecuciones: [una()], costeSesion: 3.456 })
  expect(con).toContain('Coste de la sesión: $3,46')
  const cero = informeMarkdown({ ...base, ejecuciones: [una()], costeSesion: 0 })
  expect(cero).toContain('Coste de la sesión: $0,00')
})

test('informeMarkdown: línea de ahorro si se pasa', () => {
  const ahorro = { real: 1, opus: 2, ahorro: 1, pct: 50, aproximado: false, sinPrecio: 0 }
  const con = informeMarkdown({ ...base, ejecuciones: [una()], ahorro })
  expect(con).toContain('Ahorro estimado frente a todo en Opus: $1,00 (50 %)')
  expect(informeMarkdown({ ...base, ejecuciones: [una()] })).not.toContain('Opus')
})

test('informeMarkdown: sin ejecuciones no hay tabla ni totales', () => {
  const md = informeMarkdown({ ...base, ejecuciones: [] })
  expect(md).toContain('No hay ejecuciones')
  expect(md).not.toContain('| Agente')
  expect(md).not.toContain('## Totales')
})

test('informeMarkdown: ejecución en curso sin fin usa ahora para la duración', () => {
  const md = informeMarkdown({
    ...base,
    ahora: 1_000_000 + 125_000,
    ejecuciones: [una({ estado: 'trabajando', fin: undefined })],
  })
  const fila = md.split('\n').find(l => l.startsWith('| Programador'))!
  expect(fila).toContain('2m 5s')
  expect(fila).toContain('trabajando')
})

test('informeMarkdown: modelo y esfuerzo en la fila; duraciones de horas', () => {
  const md = informeMarkdown({
    ...base,
    ejecuciones: [una({ esfuerzo: 'high', fin: 1_000_000 + 3_900_000 })],
  })
  const fila = md.split('\n').find(l => l.startsWith('| Programador'))!
  expect(fila).toContain('high')
  expect(fila).toContain('1h 5m')
})

// ---------- integración: comando y botón ----------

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

type Escritura = { path: string; text: string }

function motor(on: any, o: { falla?: boolean; config?: string | undefined } = {}) {
  const escritos: Escritura[] = []
  const toasts: string[] = []
  mock.clock(on, { now: new Date(2026, 4, 7, 9, 5, 0).getTime() })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 0 }, rateLimits: [], cost: { usd: 2.5 } } }))
  on('agent.spawn', (_: any, e: any) => ({ agentId: e.tool_use_id ?? 'a1', model: 'claude-sonnet-5-5' }))
  on('agent.list', () => {
    throw new Error('sin lista')
  })
  on('ui.toast', (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined } as never
  })
  on('fs.write', (_: any, e: any) => {
    if (o.falla) throw new Error('disco lleno')
    escritos.push({ path: e.path, text: e.text ?? e.content ?? e.data })
    return { value: undefined } as never
  })
  mock.store(on)
  mock.env(on, { HOME: '/h', CLAUDE_CONFIG_DIR: o.config ?? '/cfg/claude/' })
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', () => ({ value: { tool: 'guardar_relevo' } }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('session.cwd', () => ({ value: 'C:\\Users\\X\\Mi Proyecto' }))
  on('session.start', (_: any, e: any) => e)
  return { escritos, toasts }
}

const RUTA = '/cfg/claude/workflow-agentes/informes/Mi-Proyecto-2026-05-07-090500.md'
// el motor puede devolver la ruta con la unidad de Windows y barras invertidas: se compara normalizada
const norm = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')

async function conHistorial($: any) {
  await $.agent.spawn({ prompt: 'x', description: 'Tarea | uno', subagentType: 'workflow-agentes:revisor', tool_use_id: 'r1' } as never)
}

test('/agentes-informe escribe en <CLAUDE_CONFIG_DIR>/workflow-agentes/informes y avisa con la ruta', async ($, on) => {
  const m = motor(on)
  await conHistorial($)
  const r: any = await $.command.run({ command: 'agentes-informe' } as never)
  expect(m.escritos).toHaveLength(1)
  expect(norm(m.escritos[0]!.path)).toBe(RUTA)
  expect(m.escritos[0]!.text).toContain('Tarea \\| uno')
  expect(m.escritos[0]!.text).toContain('Coste de la sesión: $2,50')
  expect(norm(r.text)).toContain(RUTA)
  expect(m.toasts).toHaveLength(1)
  expect(norm(m.toasts[0]!)).toContain(RUTA)
  reiniciarTemporizadores()
})

test('/agentes-informe sin ejecuciones también guarda un informe', async ($, on) => {
  const m = motor(on)
  const r: any = await $.command.run({ command: 'agentes-informe' } as never)
  expect(m.escritos).toHaveLength(1)
  expect(m.escritos[0]!.text).toContain('No hay ejecuciones')
  expect(norm(r.text)).toContain(RUTA)
  reiniciarTemporizadores()
})

test('/agentes-informe: si fs.write falla, toast de error y sin excepción', async ($, on) => {
  const m = motor(on, { falla: true })
  const r: any = await $.command.run({ command: 'agentes-informe' } as never)
  expect(m.escritos).toHaveLength(0)
  expect(r.text).toContain('No se pudo guardar el informe')
  expect(m.toasts).toHaveLength(1)
  expect(m.toasts[0]).toContain('No se pudo guardar el informe')
  reiniciarTemporizadores()
})

test('botón del panel: guarda el informe y muestra toast con la ruta', async ($, on) => {
  const m = motor(on)
  await conHistorial($)
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    expect(await ui.find({ key: 'informe-boton' })).toBeTruthy()
    await ui.press({ key: 'informe-boton' })
    for (let i = 0; i < 200 && m.toasts.length === 0; i++) await Promise.resolve()
    expect(m.escritos).toHaveLength(1)
    expect(norm(m.escritos[0]!.path)).toBe(RUTA)
    expect(norm(m.toasts[0]!)).toContain(RUTA)
  } finally {
    await ui.unmount()
    reiniciarTemporizadores()
  }
})

test('botón del panel: si la escritura falla, toast de error y el panel sigue', async ($, on) => {
  const m = motor(on, { falla: true })
  const ui = await $.ui.mount({ ...PANEL, surface: 'terminal' })
  try {
    expect(await ui.find({ key: 'informe-boton' })).toBeTruthy()
    await ui.press({ key: 'informe-boton' })
    for (let i = 0; i < 200 && m.toasts.length === 0; i++) await Promise.resolve()
    expect(m.toasts[0]).toContain('No se pudo guardar el informe')
    expect(await ui.find({ key: 'informe-boton' })).toBeTruthy()
  } finally {
    await ui.unmount()
    reiniciarTemporizadores()
  }
})
