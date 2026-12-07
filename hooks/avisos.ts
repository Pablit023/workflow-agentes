import type { EstadoAgente } from '../types'

/** Clave del store del usuario donde se guardan las preferencias de avisos. */
export const CLAVE_AVISOS = 'avisos'

const PREFIJO = 'workflow-agentes:'
const MAX_TEXTO = 200

export type PrefsAvisos = { v: 1; sonido: boolean; notificaciones: boolean }

export const AVISOS_POR_DEFECTO: PrefsAvisos = { v: 1, sonido: true, notificaciones: true }

/** Lo que no sea un booleano toma el valor por defecto. */
export function normalizarAvisos(x: unknown): PrefsAvisos {
  const o = typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {}
  return {
    v: 1,
    sonido: typeof o.sonido === 'boolean' ? o.sonido : AVISOS_POR_DEFECTO.sonido,
    notificaciones:
      typeof o.notificaciones === 'boolean' ? o.notificaciones : AVISOS_POR_DEFECTO.notificaciones,
  }
}

export type MotivoAviso = 'entrega' | 'fallo' | 'pregunta'

/** Motivo por el que avisar de un informe, o undefined si no toca avisar. */
export function motivoAviso(tipo: string, estado: EstadoAgente, director: boolean): MotivoAviso | undefined {
  if (director) {
    if (estado === 'completado') return 'entrega'
    if (estado === 'fallido') return 'fallo'
    if (estado === 'preguntando') return 'pregunta'
    return undefined
  }
  if (tipo.startsWith(PREFIJO) && estado === 'preguntando') return 'pregunta'
  return undefined
}

function recortar(texto: string): string {
  return texto.length > MAX_TEXTO ? `${texto.slice(0, MAX_TEXTO - 1)}…` : texto
}

export function textoAviso(
  motivo: MotivoAviso,
  nombre: string,
  detalle?: string,
): { titulo: string; texto: string } {
  const d = detalle?.trim() ? `: ${detalle.trim()}` : ''
  const base =
    motivo === 'entrega'
      ? 'El Director ha entregado'
      : motivo === 'fallo'
        ? 'El Director ha fallado'
        : `${nombre} pregunta`
  return { titulo: 'Equipo de agentes', texto: recortar(`${base}${d}`) }
}

export function claveAviso(id: string, motivo: MotivoAviso): string {
  return `${id}:${motivo}`
}

export type Sonido = 'fin' | 'fallo' | 'pregunta'

export function sonidoDe(motivo: MotivoAviso): Sonido {
  return motivo === 'entrega' ? 'fin' : motivo === 'fallo' ? 'fallo' : 'pregunta'
}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    s += ABC[(n >> 18) & 63]! + ABC[(n >> 12) & 63]!
    s += b === undefined ? '=' : ABC[(n >> 6) & 63]!
    s += c === undefined ? '=' : ABC[n & 63]!
  }
  return s
}

/** WAV PCM 16 bits mono con una onda seno por nota (hz 0 = silencio), en base64. Determinista. */
export function wavTonos(
  notas: readonly { hz: number; ms: number }[],
  frecuencia = 22050,
  volumen = 0.35,
): string {
  const muestras = notas.map(n => Math.max(0, Math.round((n.ms * frecuencia) / 1000)))
  const total = muestras.reduce((a, b) => a + b, 0)
  const bytes = new Uint8Array(44 + total * 2)
  const v = new DataView(bytes.buffer)
  const texto = (pos: number, t: string) => {
    for (let i = 0; i < t.length; i++) v.setUint8(pos + i, t.charCodeAt(i))
  }
  texto(0, 'RIFF')
  v.setUint32(4, 36 + total * 2, true)
  texto(8, 'WAVE')
  texto(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true) // PCM
  v.setUint16(22, 1, true) // mono
  v.setUint32(24, frecuencia, true)
  v.setUint32(28, frecuencia * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  texto(36, 'data')
  v.setUint32(40, total * 2, true)
  const fundido = Math.round((5 * frecuencia) / 1000)
  let pos = 44
  notas.forEach((nota, k) => {
    const n = muestras[k]!
    for (let i = 0; i < n; i++) {
      let a = nota.hz > 0 ? Math.sin((2 * Math.PI * nota.hz * i) / frecuencia) : 0
      const borde = Math.min(i, n - 1 - i)
      if (borde < fundido) a *= borde / fundido
      v.setInt16(pos, Math.round(a * volumen * 32767), true)
      pos += 2
    }
  })
  return base64(bytes)
}

const NOTAS: Record<Sonido, readonly { hz: number; ms: number }[]> = {
  fin: [
    { hz: 659, ms: 110 },
    { hz: 880, ms: 170 },
  ],
  fallo: [
    { hz: 440, ms: 150 },
    { hz: 311, ms: 220 },
  ],
  pregunta: [
    { hz: 784, ms: 90 },
    { hz: 0, ms: 90 },
    { hz: 784, ms: 90 },
  ],
}

const cache = new Map<Sonido, { base64: string; mime: 'audio/wav' }>()

export function clipDe(sonido: Sonido): { base64: string; mime: 'audio/wav' } {
  let clip = cache.get(sonido)
  if (!clip) {
    clip = { base64: wavTonos(NOTAS[sonido]), mime: 'audio/wav' }
    cache.set(sonido, clip)
  }
  return clip
}
