import { expect, test } from 'claude-code/testing'

import {
  AVISOS_POR_DEFECTO,
  CLAVE_AVISOS,
  claveAviso,
  clipDe,
  motivoAviso,
  normalizarAvisos,
  sonidoDe,
  textoAviso,
  wavTonos,
} from '../hooks/avisos'

const P = 'workflow-agentes:'

function decodificar(b64: string): Uint8Array {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const limpio = b64.replace(/=+$/, '')
  const out: number[] = []
  let acc = 0
  let bits = 0
  for (const c of limpio) {
    const v = abc.indexOf(c)
    if (v < 0) throw new Error(`carácter base64 inválido: ${c}`)
    acc = (acc << 6) | v
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out.push((acc >> bits) & 0xff)
    }
  }
  return Uint8Array.from(out)
}

const ascii = (b: Uint8Array, desde: number, n: number) =>
  String.fromCharCode(...Array.from(b.slice(desde, desde + n)))

test('clave y valores por defecto', () => {
  expect(CLAVE_AVISOS).toBe('avisos')
  expect(AVISOS_POR_DEFECTO).toEqual({ v: 1, sonido: true, notificaciones: true })
})

test('normalizarAvisos: basura y valores parciales', () => {
  const defecto = { v: 1, sonido: true, notificaciones: true }
  for (const basura of [undefined, null, 5, 'x', [], true, {}, { sonido: 'no', notificaciones: 0 }]) {
    expect(normalizarAvisos(basura)).toEqual(defecto)
  }
  expect(normalizarAvisos({ v: 9, sonido: false })).toEqual({ v: 1, sonido: false, notificaciones: true })
  expect(normalizarAvisos({ sonido: false, notificaciones: false, extra: 1 })).toEqual({
    v: 1,
    sonido: false,
    notificaciones: false,
  })
})

test('motivoAviso: tabla', () => {
  const dir = `${P}director`
  expect(motivoAviso(dir, 'completado', true)).toBe('entrega')
  expect(motivoAviso(dir, 'fallido', true)).toBe('fallo')
  expect(motivoAviso(dir, 'preguntando', true)).toBe('pregunta')
  expect(motivoAviso(dir, 'detenido', true)).toBeUndefined()
  expect(motivoAviso(dir, 'trabajando', true)).toBeUndefined()

  const rev = `${P}revisor`
  expect(motivoAviso(rev, 'completado', false)).toBeUndefined()
  expect(motivoAviso(rev, 'fallido', false)).toBeUndefined()
  expect(motivoAviso(rev, 'detenido', false)).toBeUndefined()
  expect(motivoAviso(rev, 'preguntando', false)).toBe('pregunta')
  expect(motivoAviso('otro:agente', 'preguntando', false)).toBeUndefined()
})

test('textoAviso: formatos y recorte', () => {
  expect(textoAviso('entrega', 'Director', 'Cambios listos')).toEqual({
    titulo: 'Equipo de agentes',
    texto: 'El Director ha entregado: Cambios listos',
  })
  expect(textoAviso('fallo', 'Director', 'se rompió').texto).toBe('El Director ha fallado: se rompió')
  expect(textoAviso('pregunta', 'Revisor', '¿Cuál?').texto).toBe('Revisor pregunta: ¿Cuál?')
  expect(textoAviso('entrega', 'Director').texto).toBe('El Director ha entregado')
  expect(textoAviso('entrega', 'Director', '   ').texto).toBe('El Director ha entregado')

  const largo = textoAviso('pregunta', 'Revisor', 'x'.repeat(1000)).texto
  expect(largo.length).toBeLessThanOrEqual(200)
  expect(largo.endsWith('…')).toBe(true)
  const justo = textoAviso('pregunta', 'Revisor', 'y'.repeat(50)).texto
  expect(justo.endsWith('…')).toBe(false)
})

test('claveAviso y sonidoDe', () => {
  expect(claveAviso('a1', 'entrega')).toBe('a1:entrega')
  expect(sonidoDe('entrega')).toBe('fin')
  expect(sonidoDe('fallo')).toBe('fallo')
  expect(sonidoDe('pregunta')).toBe('pregunta')
})

test('wavTonos: cabecera RIFF/WAVE y tamaño según duraciones', () => {
  const notas = [
    { hz: 440, ms: 100 },
    { hz: 0, ms: 50 },
  ]
  const bytes = decodificar(wavTonos(notas, 8000))
  const muestras = 800 + 400
  expect(ascii(bytes, 0, 4)).toBe('RIFF')
  expect(ascii(bytes, 8, 4)).toBe('WAVE')
  expect(ascii(bytes, 12, 4)).toBe('fmt ')
  expect(ascii(bytes, 36, 4)).toBe('data')
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(v.getUint16(20, true)).toBe(1) // PCM
  expect(v.getUint16(22, true)).toBe(1) // mono
  expect(v.getUint32(24, true)).toBe(8000)
  expect(v.getUint16(34, true)).toBe(16)
  expect(v.getUint32(40, true)).toBe(muestras * 2)
  expect(v.getUint32(4, true)).toBe(36 + muestras * 2)
  expect(bytes.length).toBe(44 + muestras * 2)
  // el silencio son ceros
  for (let i = 44 + 800 * 2; i < bytes.length; i++) expect(bytes[i]).toBe(0)
})

test('wavTonos: determinista, sin saturar y vacío válido', () => {
  const n = [{ hz: 880, ms: 40 }]
  expect(wavTonos(n)).toBe(wavTonos(n))
  const bytes = decodificar(wavTonos(n, 22050, 0.35))
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let max = 0
  for (let p = 44; p < bytes.length; p += 2) max = Math.max(max, Math.abs(v.getInt16(p, true)))
  expect(max).toBeGreaterThan(0)
  expect(max).toBeLessThanOrEqual(Math.round(0.35 * 32767))
  const vacio = decodificar(wavTonos([]))
  expect(vacio.length).toBe(44)
  expect(ascii(vacio, 0, 4)).toBe('RIFF')
})

test('clipDe: mime, base64 válido, WAV y menos de 1 MiB', () => {
  for (const s of ['fin', 'fallo', 'pregunta'] as const) {
    const clip = clipDe(s)
    expect(clip.mime).toBe('audio/wav')
    expect(clip.base64).toMatch(/^[A-Za-z0-9+/]+=*$/)
    const bytes = decodificar(clip.base64)
    expect(ascii(bytes, 0, 4)).toBe('RIFF')
    expect(ascii(bytes, 8, 4)).toBe('WAVE')
    expect(bytes.length).toBeLessThan(1024 * 1024)
    expect(clipDe(s).base64).toBe(clip.base64)
  }
  // duraciones: fin 110+170 ms, fallo 150+220, pregunta 3x90 a 22050 Hz
  const datos = (s: 'fin' | 'fallo' | 'pregunta') => {
    const b = decodificar(clipDe(s).base64)
    return new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(40, true)
  }
  const m = (ms: number) => Math.round((ms * 22050) / 1000)
  expect(datos('fin')).toBe((m(110) + m(170)) * 2)
  expect(datos('fallo')).toBe((m(150) + m(220)) * 2)
  expect(datos('pregunta')).toBe(3 * m(90) * 2)
})
