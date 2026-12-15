import { expect, test } from 'claude-code/testing'
import {
  COLOR_ESCENA,
  MAX_COLUMNAS,
  MIN_COLUMNAS,
  anchoEscena,
  normalizarColumnas,
  notasVisibles,
  DURACION_AVION_MS,
  DURACION_POSTIT_MS,
  DURACION_SOBRE_MS,
  MAX_TARJETAS,
  altEscena,
  escaparSvg,
  escenaSvg,
  partirLineas,
  personajeEscena,
} from '../hooks/escena'
import type { DatosEscena, PoseEscena, TarjetaEscena } from '../hooks/escena'
import { datosEscena, medidaEscena } from '../hooks/register'
import { ROLES } from '../hooks/modelos'
import { SOBRE_MS, DESPEDIDA_MS } from '../hooks/fases'
import type { EjecucionAgente } from '../types'

const P = 'workflow-agentes:'
const LIMITE_SVG = 131072
const POSES: PoseEscena[] = ['llegando', 'trabajando', 'preguntando', 'entregando', 'fallando', 'quieto', 'durmiendo']

const claude = (extra: Partial<TarjetaEscena> = {}): TarjetaEscena => ({
  id: 'claude',
  rol: 'claude',
  nombre: 'Claude',
  pose: 'quieto',
  tarea: 'Esperando tu mensaje',
  tiempo: '1m',
  transcurridoMs: 0,
  ...extra,
})

const tarjeta = (id: string, rol: string, pose: PoseEscena, extra: Partial<TarjetaEscena> = {}): TarjetaEscena => ({
  id,
  rol,
  nombre: rol.charAt(0).toUpperCase() + rol.slice(1),
  pose,
  modelo: 'sonnet',
  esfuerzo: 'medium',
  tarea: `tarea de ${rol}`,
  tiempo: '10s',
  transcurridoMs: 60_000,
  ...extra,
})

const datos = (extra: Partial<DatosEscena> = {}): DatosEscena => ({
  estilo: 'gotas',
  tarjetas: [claude()],
  notas: [],
  enEspera: [],
  ...extra,
})

/** Las claves de animación de los mensajes en vuelo (`ea-m0`, `ea-m1`...). */
const mensajes = (svg: string) => [...new Set(svg.match(/@keyframes ea-m\d+/g) ?? [])]

// ---------- piezas ----------

test('escaparSvg: escapa y quita caracteres de control', () => {
  expect(escaparSvg(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  expect(escaparSvg('a\u0000b\u0007c')).toBe('abc')
})

test('partirLineas: por palabras, con puntos suspensivos si no cabe', () => {
  expect(partirLineas('hola mundo', 22, 2)).toEqual(['hola mundo'])
  expect(partirLineas('register.tsx dibuja el panel a partir de la línea 1700', 22, 2)).toEqual([
    'register.tsx dibuja el',
    'panel a partir de la…',
  ])
  expect(partirLineas('supercalifragilisticoespialidoso', 10, 2)).toEqual(['supercali…'])
  expect(partirLineas('   ', 10, 2)).toEqual([])
})

test('personajeEscena: cada rol y pose da un dibujo distinto en gotas y en nuevos', () => {
  for (const rol of ['claude', ...ROLES, 'general-purpose']) {
    for (const pose of POSES) {
      const a = personajeEscena('gotas', rol, pose)
      const b = personajeEscena('nuevos', rol, pose)
      expect(a.length).toBeGreaterThan(100)
      expect(b.length).toBeGreaterThan(100)
      if (rol !== 'general-purpose') expect(a).not.toBe(b)
    }
  }
})

test('personajeEscena: la pose se nota en el dibujo', () => {
  expect(personajeEscena('gotas', 'tester', 'trabajando')).toContain('ea-herramienta')
  expect(personajeEscena('gotas', 'tester', 'preguntando')).toContain('ea-pregunta')
  expect(personajeEscena('gotas', 'tester', 'entregando')).toContain('ea-confeti')
  expect(personajeEscena('gotas', 'tester', 'fallando')).toContain('ea-sacude')
  expect(personajeEscena('gotas', 'tester', 'durmiendo')).toContain('ea-zeta')
  // en gris al dormir, en su color al trabajar
  expect(personajeEscena('gotas', 'tester', 'durmiendo')).toContain('#8A8F98')
  expect(personajeEscena('gotas', 'tester', 'trabajando')).toContain(COLOR_ESCENA.tester!)
})

// ---------- escenario ----------

test('escenaSvg: un SVG válido con tarjetas, tablero y en espera', () => {
  const svg = escenaSvg(
    datos({
      tarjetas: [claude(), tarjeta('a1', 'programador', 'trabajando')],
      notas: [{ autor: 'revisor', texto: 'Ojo con el tamaño', edadMs: 60_000 }],
      enEspera: ['planificador', 'tester'],
    }),
  )
  expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ')).toBe(true)
  expect(svg.endsWith('</svg>')).toBe(true)
  expect(svg).toContain('>CLAUDE<')
  expect(svg).toContain('>PROGRAMADOR<')
  expect(svg).toContain('>TABLERO<')
  expect(svg).toContain('>1 nota<')
  expect(svg).toContain('Ojo con el tamaño')
  expect(svg).toContain('>EN ESPERA<')
  expect(svg).toContain('>Planificador<')
  expect(svg).not.toMatch(/<script|on\w+=/i)
})

test('escenaSvg: el tablero cuenta todas las notas aunque solo dibuje tres', () => {
  const notas = ['a', 'b', 'c'].map(texto => ({ autor: 'tester', texto, edadMs: 60_000 }))
  const d = datos({ notas, totalNotas: 7 })
  expect(escenaSvg(d)).toContain('>7 notas<')
  expect(altEscena(d)).toContain('Tablero con 7 notas.')
})

test('escenaSvg: sin notas el tablero lo dice; sin nadie en espera no sale la fila', () => {
  const svg = escenaSvg(datos())
  expect(svg).toContain('Sin notas todavía')
  expect(svg).toContain('>0 notas<')
  expect(svg).not.toContain('EN ESPERA')
})

test('escenaSvg: el texto de los agentes va escapado', () => {
  const svg = escenaSvg(
    datos({
      tarjetas: [claude(), tarjeta('a1', 'programador', 'trabajando', { tarea: '<script>alert("x")</script>' })],
      notas: [{ autor: 'tester', texto: '<img src=x onerror=alert(1)>', edadMs: 60_000 }],
    }),
  )
  expect(svg).not.toContain('<script')
  expect(svg).not.toContain('<img')
  expect(svg).toContain('&lt;script&gt;')
})

test('escenaSvg: cabe en el límite con el máximo de tarjetas, notas largas y los dos estilos', () => {
  const tarjetas = [claude({ pose: 'trabajando' })]
  for (let i = 0; i < 30; i++) {
    const rol = ROLES[i % ROLES.length]!
    tarjetas.push(
      tarjeta(`a${i}`, rol, POSES[i % 5]!, {
        tarea: 'x'.repeat(500),
        colision: i % 2 === 0,
        transcurridoMs: 100,
        padre: 'claude',
      }),
    )
  }
  const notas = Array.from({ length: 10 }, (_, k) => ({ autor: 'explorador', texto: 'y'.repeat(800), edadMs: 10, desde: `a${k}` }))
  for (const estilo of ['gotas', 'nuevos'] as const) {
    const svg = escenaSvg({ estilo, tarjetas, notas, enEspera: [...ROLES] })
    expect(svg.length).toBeLessThan(LIMITE_SVG)
  }
})

test('escenaSvg: más tarjetas de las que caben salen como «+N»', () => {
  const tarjetas = [claude()]
  for (let i = 0; i < MAX_TARJETAS + 3; i++) tarjetas.push(tarjeta(`a${i}`, 'tester', 'trabajando'))
  const svg = escenaSvg(datos({ tarjetas }))
  // se ven MAX_TARJETAS - 1 y la última es el «+N» con el resto
  expect(svg).toContain(`>+${tarjetas.length - (MAX_TARJETAS - 1)}<`)
  expect(svg).toContain('agentes más')
  expect((svg.match(/>TESTER</g) ?? []).length).toBe(MAX_TARJETAS - 2)
})

test('mensajes: sobre al llegar, solo mientras dura, con el retraso del tiempo pasado', () => {
  const llega = (ms: number) =>
    escenaSvg(datos({ tarjetas: [claude(), tarjeta('a1', 'programador', 'llegando', { transcurridoMs: ms })] }))
  const recien = llega(500)
  expect(mensajes(recien)).toEqual(['@keyframes ea-m0'])
  expect(recien).toContain(`ea-m0 ${DURACION_SOBRE_MS / 1000}s ease-in-out -0.5s both`)
  expect(mensajes(llega(DURACION_SOBRE_MS))).toEqual([])
  expect(DURACION_SOBRE_MS).toBeLessThanOrEqual(SOBRE_MS)
})

test('mensajes: avión al entregar y globo en bucle al preguntar', () => {
  const svg = escenaSvg(
    datos({
      tarjetas: [
        claude(),
        tarjeta('a1', 'revisor', 'entregando', { transcurridoMs: 300 }),
        tarjeta('a2', 'tester', 'preguntando', { transcurridoMs: 99_000 }),
      ],
    }),
  )
  expect(mensajes(svg)).toHaveLength(2)
  expect(svg).toContain(`ea-m0 ${DURACION_AVION_MS / 1000}s ease-in-out -0.3s both`)
  expect(svg).toContain('ea-m1 3s ease-in-out infinite')
  expect(DURACION_AVION_MS).toBeLessThanOrEqual(DESPEDIDA_MS)
  // pasada la animación, el avión ya no vuela
  const tarde = escenaSvg(datos({ tarjetas: [claude(), tarjeta('a1', 'revisor', 'entregando', { transcurridoMs: DURACION_AVION_MS })] }))
  expect(mensajes(tarde)).toEqual([])
})

test('mensajes: el informe va a quien dio el encargo; sin él, a Claude', () => {
  const centroX = (svg: string, k: number) => Number(svg.match(new RegExp(`@keyframes ea-m${k}\\{[^]*?86%\\{transform:translate\\(([\\d.]+)px`))![1])
  const conDirector = escenaSvg(
    datos({
      tarjetas: [
        claude(),
        tarjeta('d', 'director', 'trabajando'),
        tarjeta('a1', 'revisor', 'entregando', { transcurridoMs: 100, padre: 'd' }),
      ],
    }),
  )
  const sinDirector = escenaSvg(
    datos({ tarjetas: [claude(), tarjeta('d', 'director', 'trabajando'), tarjeta('a1', 'revisor', 'entregando', { transcurridoMs: 100 })] }),
  )
  // Claude es la tarjeta 0 (x 9..137) y el Director la 1 (x 147..275)
  expect(centroX(conDirector, 0)).toBe(211)
  expect(centroX(sinDirector, 0)).toBe(73)
})

test('mensajes: pósit que vuela al tablero solo si la nota es nueva y su autor está en escena', () => {
  const con = (edadMs: number, desde?: string) =>
    escenaSvg(
      datos({
        tarjetas: [claude(), tarjeta('a1', 'explorador', 'trabajando')],
        notas: [{ autor: 'explorador', texto: 'mapa listo', edadMs, desde }],
      }),
    )
  expect(mensajes(con(400, 'a1'))).toHaveLength(1)
  expect(con(400, 'a1')).toContain('ea-nota-nueva')
  expect(mensajes(con(400))).toHaveLength(0)
  expect(mensajes(con(DURACION_POSTIT_MS, 'a1'))).toHaveLength(0)
  expect(con(DURACION_POSTIT_MS, 'a1')).not.toContain('class="ea-nota-nueva"')
})

test('colisión: rayo entre los que editan el mismo archivo y marca «!» en cada uno', () => {
  const svg = escenaSvg(
    datos({
      tarjetas: [
        claude(),
        tarjeta('a1', 'programador', 'trabajando', { colision: true }),
        tarjeta('a2', 'tester', 'trabajando', { colision: true }),
        tarjeta('a3', 'revisor', 'trabajando'),
      ],
    }),
  )
  // línea + rayo de un solo par
  expect((svg.match(/class="ea-rayo"/g) ?? []).length).toBe(2)
  expect((svg.match(/>!</g) ?? []).length).toBe(2)
  const sin = escenaSvg(datos({ tarjetas: [claude(), tarjeta('a1', 'programador', 'trabajando', { colision: true })] }))
  expect(sin).not.toContain('class="ea-rayo"')
})

test('tarjeta: insignia y barra según la pose', () => {
  const de = (pose: PoseEscena) => escenaSvg(datos({ tarjetas: [tarjeta('a1', 'tester', pose)] }))
  expect(de('trabajando')).toContain('class="ea-barra"')
  expect(de('preguntando')).toContain('<g class="ea-latido">')
  expect(de('entregando')).not.toContain('class="ea-barra"')
  expect(de('quieto')).not.toContain('#E5484D')
  expect(de('fallando')).toContain('#E5484D')
})

test('altEscena: resume quién hace qué y el tablero', () => {
  const d = datos({
    tarjetas: [
      claude({ pose: 'trabajando', tarea: 'Trabajando contigo' }),
      tarjeta('a1', 'programador', 'llegando', { nombre: 'Programador', tarea: 'Portar la escena' }),
      tarjeta('a2', 'tester', 'preguntando', { nombre: 'Tester', tarea: '¿Pruebo el terminal?' }),
    ],
    notas: [{ autor: 'revisor', texto: 'x', edadMs: 1 }],
  })
  expect(altEscena(d)).toBe(
    'Equipo de agentes. Claude trabajando: Trabajando contigo. Programador recibe una tarea: Portar la escena. ' +
      'Tester pregunta: ¿Pruebo el terminal? Tablero con 1 nota.',
  )
})

// ---------- ancho adaptable ----------

const viewBox = (svg: string): number[] => svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)" width="(\d+)" height="(\d+)"/)!.slice(1).map(Number)

test('columnas: entre 2 y 6, 3 por defecto', () => {
  expect(normalizarColumnas(undefined)).toBe(3)
  expect(normalizarColumnas(Number.NaN)).toBe(3)
  expect(normalizarColumnas(1)).toBe(MIN_COLUMNAS)
  expect(normalizarColumnas(4.7)).toBe(4)
  expect(normalizarColumnas(40)).toBe(MAX_COLUMNAS)
  expect(anchoEscena(3)).toBe(422)
  expect(anchoEscena(2)).toBe(284)
  expect(anchoEscena(6)).toBe(836)
  expect([2, 3, 4, 5, 6].map(notasVisibles)).toEqual([2, 3, 4, 5, 5])
})

test('escenaSvg: el viewBox sigue a las columnas y el ancho pedido mantiene la proporción', () => {
  const tarjetas = [claude(), ...['a', 'b', 'c', 'd', 'e'].map(id => tarjeta(id, 'tester', 'trabajando'))]
  const [w2, h2] = viewBox(escenaSvg(datos({ tarjetas, columnas: 2 })))
  const [w6, h6] = viewBox(escenaSvg(datos({ tarjetas, columnas: 6 })))
  expect(w2).toBe(284)
  expect(w6).toBe(836)
  // 6 tarjetas: tres filas con 2 columnas, una con 6
  expect(h2!).toBeGreaterThan(h6! + 300)
  const [w, h, anchoPx, altoPx] = viewBox(escenaSvg(datos({ tarjetas, columnas: 4, anchoPx: 3000 })))
  expect(anchoPx).toBe(3000)
  expect(Math.abs(altoPx! - (h! * 3000) / w!)).toBeLessThanOrEqual(1)
  // sin ancho pedido, 1,3 veces el viewBox
  const [w3, , a3] = viewBox(escenaSvg(datos()))
  expect(a3).toBe(Math.round(w3! * 1.3))
})

test('escenaSvg: sin fondo propio, el panel se ve detrás', () => {
  const svg = escenaSvg(datos())
  expect(svg).not.toContain('ea-puntos')
  expect(svg).not.toMatch(/<rect x="0" y="0"/)
})

test('escenaSvg: el tablero enseña tantas notas como columnas (2 a 5)', () => {
  const notas = ['n1', 'n2', 'n3', 'n4', 'n5'].map(texto => ({ autor: 'tester', texto, edadMs: 60_000 }))
  const ve = (columnas: number) =>
    notas.filter(n => escenaSvg(datos({ notas, columnas })).includes(`>${n.texto}<`)).map(n => n.texto)
  expect(ve(2)).toEqual(['n4', 'n5'])
  expect(ve(3)).toEqual(['n3', 'n4', 'n5'])
  expect(ve(6)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5'])
})

test('colisión: dos rayos que caerían en el mismo hueco se separan', () => {
  // 5 columnas: Programador (2) y Tester (3) vecinos; Explorador (5) en la fila siguiente
  const svg = escenaSvg(
    datos({
      columnas: 5,
      tarjetas: [
        claude(),
        tarjeta('d', 'director', 'trabajando'),
        tarjeta('p', 'programador', 'trabajando', { colision: true }),
        tarjeta('t', 'tester', 'trabajando', { colision: true }),
        tarjeta('r', 'revisor', 'trabajando'),
        tarjeta('e', 'explorador', 'trabajando', { colision: true }),
      ],
    }),
  )
  const brillos = [...svg.matchAll(/<g class="ea-rayo"><circle cx="([\d.]+)" cy="([\d.]+)"/g)].map(m => ({ x: Number(m[1]), y: Number(m[2]) }))
  expect(brillos).toHaveLength(2)
  const [a, b] = brillos
  expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(44)
})

test('medidaEscena: más columnas cuanto más ancho el panel, y un ancho que sobra', () => {
  expect(medidaEscena(40).columnas).toBe(2)
  expect(medidaEscena(60).columnas).toBe(2)
  expect(medidaEscena(90).columnas).toBe(2)
  expect(medidaEscena(100).columnas).toBe(3)
  expect(medidaEscena(130).columnas).toBe(4)
  expect(medidaEscena(160).columnas).toBe(5)
  expect(medidaEscena(300).columnas).toBe(6)
  expect(medidaEscena(undefined).columnas).toBe(2)
  expect(medidaEscena(0).columnas).toBe(2)
  // el SVG pide más de lo que mide el panel: la superficie lo encoge hasta su hueco
  expect(medidaEscena(100).anchoPx).toBeGreaterThan(100 * 9)
  expect(medidaEscena(10).anchoPx).toBe(600)
})

// ---------- datosEscena ----------

function ej(id: string, tipo: string, extra: Partial<EjecucionAgente> = {}): EjecucionAgente {
  return {
    id,
    tipo,
    descripcion: `tarea ${id}`,
    encargo: '',
    modelo: 'claude-sonnet-5-5',
    estado: 'trabajando',
    inicio: 1000,
    tokens: { entrada: 0, salida: 0, lecturaCache: 0, escrituraCache: 0 },
    costeUsd: 0,
    ...extra,
  } as EjecucionAgente
}

const AHORA = 100_000
const base = {
  ahora: AHORA,
  estilo: 'gotas' as const,
  colisiones: [] as string[],
  notas: [],
  estado: 'idle' as const,
}

test('datosEscena: Claude primero, luego Directores y el resto por llegada', () => {
  const d = datosEscena({
    ...base,
    lista: [
      ej('p', `${P}programador`, { inicio: 2000, padre: 'd' }),
      ej('d', `${P}director`, { inicio: 3000 }),
      ej('e', `${P}explorador`, { inicio: 1000, padre: 'd' }),
    ],
  })
  expect(d.tarjetas.map(t => t.id)).toEqual(['claude', 'd', 'e', 'p'])
  expect(d.tarjetas.map(t => t.padre)).toEqual([undefined, 'claude', 'd', 'd'])
  expect(d.tarjetas[1]!).toMatchObject({ rol: 'director', nombre: 'Director', pose: 'trabajando', modelo: 'sonnet' })
  expect(d.enEspera).toEqual(ROLES.filter(r => !['director', 'programador', 'explorador'].includes(r)))
})

test('datosEscena: la pose de Claude sigue el estado de la sesión', () => {
  const pose = (estado: 'busy' | 'waiting' | 'idle') => datosEscena({ ...base, estado, lista: [] }).tarjetas[0]!
  expect(pose('busy')).toMatchObject({ pose: 'trabajando', tarea: 'Trabajando contigo' })
  expect(pose('waiting')).toMatchObject({ pose: 'preguntando', tarea: 'Espera tu respuesta' })
  expect(pose('idle')).toMatchObject({ pose: 'quieto', tarea: 'Esperando tu mensaje' })
  expect(datosEscena({ ...base, lista: [], modeloClaude: 'opus', inicioSesion: AHORA - 65_000 }).tarjetas[0]).toMatchObject({
    modelo: 'opus',
    tiempo: '1m 5s',
  })
})

test('datosEscena: fases, pregunta, padre que ya no está y colisión solo mientras trabaja', () => {
  const d = datosEscena({
    ...base,
    colisiones: ['a', 'b'],
    lista: [
      ej('a', `${P}programador`, { inicio: AHORA - 500 }),
      ej('b', `${P}tester`, { estado: 'preguntando', pregunta: '¿Y el terminal?', fin: AHORA - 10 }),
      ej('c', `${P}revisor`, { estado: 'completado', fin: AHORA - 100, padre: 'ya-no-esta' }),
      ej('viejo', `${P}documentador`, { estado: 'completado', fin: AHORA - DESPEDIDA_MS - 1 }),
    ],
  })
  const por = Object.fromEntries(d.tarjetas.map(t => [t.id, t]))
  expect(Object.keys(por)).toEqual(['claude', 'b', 'c', 'a'])
  expect(por.a).toMatchObject({ pose: 'llegando', colision: true, transcurridoMs: 500 })
  expect(por.b).toMatchObject({ pose: 'preguntando', tarea: '¿Y el terminal?', colision: false })
  expect(por.c).toMatchObject({ pose: 'entregando', padre: 'claude', transcurridoMs: 100 })
  expect(d.enEspera).toContain('documentador')
})

test('datosEscena: las cinco últimas notas, con quién las escribió si está en escena', () => {
  const nota = (id: string, autor: string, ts: number, agentId?: string) => ({ id, texto: `nota ${id}`, autor, agentId, ts })
  const d = datosEscena({
    ...base,
    lista: [ej('e', `${P}explorador`)],
    notas: [
      nota('0', 'tester', 5),
      nota('00', 'tester', 6),
      nota('1', 'tester', 10),
      nota('2', 'explorador', AHORA - 300, 'e'),
      nota('3', 'claude', AHORA - 200),
      nota('4', 'revisor', AHORA - 100, 'otro'),
    ],
  })
  expect(d.totalNotas).toBe(6)
  expect(d.notas).toEqual([
    { autor: 'tester', texto: 'nota 00', edadMs: AHORA - 6, desde: undefined },
    { autor: 'tester', texto: 'nota 1', edadMs: AHORA - 10, desde: undefined },
    { autor: 'explorador', texto: 'nota 2', edadMs: 300, desde: 'e' },
    { autor: 'claude', texto: 'nota 3', edadMs: 200, desde: 'claude' },
    { autor: 'revisor', texto: 'nota 4', edadMs: 100, desde: undefined },
  ])
})
