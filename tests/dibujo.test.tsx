import { expect, test } from 'claude-code/testing'
import {
  COLOR_SVG,
  GRIS_SVG,
  ROJO,
  VIOLETA,
  altPersonaje,
  circulo,
  escapar,
  grupo,
  linea,
  personajeSvg,
  rect,
  ruta,
} from '../hooks/dibujo'

const ROLES = [...Object.keys(COLOR_SVG), 'desconocido']
const FASES = ['reposo', 'llegando', 'trabajando', 'preguntando', 'entregando', 'fallando'] as const
const COLOR = '#123ABC'

const svg = (rol: string, fase: (typeof FASES)[number], extra: Record<string, unknown> = {}) =>
  personajeSvg({ rol, fase, color: COLOR, transcurridoMs: 1200, ...extra })

test('constantes y 8 roles', () => {
  expect(VIOLETA).toBe('#8B5CF6')
  expect(GRIS_SVG).toBe('#8A8F98')
  expect(Object.keys(COLOR_SVG).length).toBe(8)
})

test('escapar escapa & < > " \'', () => {
  expect(escapar(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;')
  expect(escapar('plano')).toBe('plano')
})

test('primitivas generan etiquetas y escapan atributos', () => {
  expect(rect(1, 2, 3, 4)).toBe('<rect x="1" y="2" width="3" height="4"/>')
  expect(circulo(1, 2, 3, { fill: 'red' })).toBe('<circle cx="1" cy="2" r="3" fill="red"/>')
  expect(linea(1, 2, 3, 4)).toBe('<line x1="1" y1="2" x2="3" y2="4"/>')
  expect(ruta('M0 0', { a: undefined })).toBe('<path d="M0 0"/>')
  expect(grupo({ class: 'a"b' }, ['<i/>', '<j/>'])).toBe('<g class="a&quot;b"><i/><j/></g>')
  expect(grupo({}, 'x')).toBe('<g>x</g>')
})

for (const rol of ROLES) {
  for (const fase of FASES) {
    test(`personajeSvg ${rol} / ${fase}: estructura y seguridad`, () => {
      const s = svg(rol, fase)
      expect(s.startsWith('<svg')).toBe(true)
      expect(s.endsWith('</svg>')).toBe(true)
      expect(s.length).toBeLessThan(131072)
      // En reposo el cuerpo es gris; el color solo aparece en la herramienta (o no).
      if (fase !== 'reposo') expect(s).toContain(COLOR)
      else expect(s).toContain(GRIS_SVG)
      expect(s).not.toContain('<script')
      expect(/\son[a-z]+=/i.test(s)).toBe(false)
      expect(s).not.toContain('href="http')
      expect(s).toContain('width="32"')
      expect(s).toContain('height="32"')
      if (fase === 'reposo') {
        expect(s).not.toContain('@keyframes')
        expect(s).not.toContain('animation')
        expect(s).not.toContain('prefers-reduced-motion')
      } else {
        expect(s).toContain('@keyframes')
        expect(s).toContain('prefers-reduced-motion')
        // Solo las animaciones de una vez llevan delay; las infinitas no.
        if (fase === 'llegando' || fase === 'entregando' || fase === 'fallando') expect(s).toContain('animation-delay:-1.2s')
        else expect(s).not.toContain('animation-delay')
      }
    })
  }
}

test('tamano personalizado en width/height', () => {
  const s = svg('director', 'trabajando', { tamano: 96 })
  expect(s).toContain('width="96"')
  expect(s).toContain('height="96"')
})

test('transcurridoMs 0 o inválido da delay cero en las animaciones de una vez', () => {
  for (const t of [0, -500, NaN]) {
    expect(svg('tester', 'entregando', { transcurridoMs: t })).toContain('animation-delay:-0.0s')
    expect(svg('tester', 'llegando', { transcurridoMs: t })).toContain('animation-delay:-0.0s')
    expect(svg('tester', 'fallando', { transcurridoMs: t })).toContain('animation-delay:-0.0s')
  }
})

test('las fases en bucle dan el mismo source con distinto transcurridoMs', () => {
  for (const fase of ['trabajando', 'preguntando', 'reposo'] as const) {
    expect(svg('tester', fase, { transcurridoMs: 0 })).toBe(svg('tester', fase, { transcurridoMs: 98_700 }))
  }
  expect(svg('tester', 'entregando', { transcurridoMs: 0 })).not.toBe(
    svg('tester', 'entregando', { transcurridoMs: 900 }),
  )
  expect(svg('tester', 'fallando', { transcurridoMs: 0 })).not.toBe(svg('tester', 'fallando', { transcurridoMs: 900 }))
})

test('preguntando contiene violeta y ?', () => {
  const s = svg('revisor', 'preguntando')
  expect(s).toContain(VIOLETA)
  expect(s).toContain('>?</text>')
})

test('llegando contiene el sobre con opacity estático 0', () => {
  const s = svg('programador', 'llegando')
  expect(s).toContain('opacity="0"')
  expect(s).toMatch(/<g class="pj-[a-z0-9]+-llegando-\d+-s" opacity="0">/)
  expect(s).toContain('M0.5 1L7 6L13.5 1') // solapa del sobre
  expect(s).toContain('-sobre')
})

test('entregando contiene check verde y avión', () => {
  const s = svg('documentador', 'entregando')
  expect(s).toContain('#3FB68B')
  expect(s).toContain('M9.5 14.5L12.8 18L19 10.5') // check
  expect(s).toMatch(/<g class="pj-[a-z0-9]+-entregando-\d+-a" opacity="0">/)
  expect(s).toContain('M44 22L58 16L50 28L48 24Z') // avión
})

test('fallando contiene la ✗ roja', () => {
  const s = svg('programador', 'fallando')
  expect(s).toContain(ROJO)
  expect(s).toContain('M10 10L18 18')
  expect(s).toContain('-sacude')
  expect(s).toContain(COLOR)
  const insignia = s.match(/<g class="pj-[a-z0-9]+-fallando-\d+-x"[^>]*>/)
  expect(insignia).toBeTruthy()
  expect(insignia![0]).not.toContain('opacity="0"')
})

test('titulo se escapa en <title>', () => {
  const s = svg('director', 'reposo', { titulo: '<a & "b">' })
  expect(s).toContain('<title>&lt;a &amp; &quot;b&quot;&gt;</title>')
  expect(s).not.toContain('<a &')
  expect(svg('director', 'reposo')).not.toContain('<title>')
})

test('rol con caracteres raros no rompe el prefijo de clase', () => {
  const s = svg('"><script>x', 'trabajando')
  expect(s).not.toContain('<script')
  expect(s).toContain('pj-scriptx-trabajando')
})

test('distinto rol/fase da prefijos de clase distintos', () => {
  const clases = (s: string) => new Set(s.match(/pj-[a-z0-9]+-[a-z]+/g))
  const a = clases(svg('director', 'trabajando'))
  const b = clases(svg('tester', 'trabajando'))
  const c = clases(svg('director', 'preguntando'))
  expect(a.size).toBeGreaterThan(0)
  for (const x of a) {
    expect(b.has(x)).toBe(false)
    expect(c.has(x)).toBe(false)
  }
})

test('altPersonaje', () => {
  expect(altPersonaje('Planificador', 'trabajando', 't')).toBe('Planificador trabajando: t')
  expect(altPersonaje('Planificador', 'trabajando')).toBe('Planificador trabajando')
  expect(altPersonaje('Director', 'reposo')).toBe('Director en reposo')
  expect(altPersonaje('X', 'preguntando')).toBe('X pregunta')
  expect(altPersonaje('X', 'entregando')).toBe('X entregó su informe')
  expect(altPersonaje('X', 'llegando', 't')).toBe('X recibe una tarea: t')
  expect(altPersonaje('X', 'llegando')).toBe('X recibe una tarea')
  expect(altPersonaje('X', 'fallando', undefined, 'fallido')).toContain('falló')
  expect(altPersonaje('X', 'fallando', undefined, 'detenido')).toContain('se detuvo')
})
