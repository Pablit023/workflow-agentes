// Estado de GitHub para el panel: lógica pura (parseo y presentación). La E/S está en github-motor.ts.

import { horaCorta } from './uso'

export type ResumenChecks = {
  pasando: number
  fallando: number
  pendientes: number
  total: number
  estado: 'pasando' | 'fallando' | 'pendientes' | 'sin-checks'
}

export type PrGithub = {
  numero: number
  titulo: string
  url: string
  estado: 'OPEN' | 'CLOSED' | 'MERGED'
  borrador: boolean
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
  checks: ResumenChecks
}

export type EstadoGh = 'ok' | 'sin-gh' | 'sin-auth' | 'sin-pr' | 'error' | 'sin-rama'

export type EstadoGithub = {
  at: number
  esRepo: boolean
  rama?: string
  cambios: number
  adelante: number
  detras: number
  gh: EstadoGh
  pr?: PrGithub
}

export type LineaGithub = {
  clave: string
  texto: string
  color?: 'success' | 'error' | 'warning'
  dim?: boolean
  href?: string
}

export const GH_WINDOWS = 'C:\\Program Files\\GitHub CLI\\gh.exe'
export const REFRESCO_MS = 60_000

/** Parsea `git status --porcelain=v1 --branch`. */
export function parsearStatusBranch(stdout: string): {
  rama?: string
  adelante: number
  detras: number
  cambios: number
} {
  const lineas = stdout.split(/\r?\n/)
  let rama: string | undefined
  let adelante = 0
  let detras = 0
  let cambios = 0
  for (const linea of lineas) {
    if (linea.trim() === '') continue
    if (!linea.startsWith('##')) {
      cambios++
      continue
    }
    let resto = linea.slice(2).trim()
    const noCommits = /^No commits yet on (.+)$/.exec(resto)
    if (noCommits) {
      rama = (noCommits[1] ?? '').trim()
      continue
    }
    if (/^HEAD \(no branch\)/.test(resto)) continue
    const corchete = /\s*\[([^\]]*)\]\s*$/.exec(resto)
    if (corchete) {
      const dentro = corchete[1] ?? ''
      const a = /ahead (\d+)/.exec(dentro)
      const d = /behind (\d+)/.exec(dentro)
      if (a) adelante = Number(a[1])
      if (d) detras = Number(d[1])
      resto = resto.slice(0, corchete.index)
    }
    const i = resto.indexOf('...')
    const nombre = (i >= 0 ? resto.slice(0, i) : resto).trim()
    if (nombre !== '') rama = nombre
  }
  return { rama, adelante, detras, cambios }
}

const CONCLUSION_OK = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])
const CONCLUSION_MAL = new Set([
  'FAILURE',
  'TIMED_OUT',
  'CANCELLED',
  'ACTION_REQUIRED',
  'STARTUP_FAILURE',
  'STALE',
])

export function resumirChecks(rollup: unknown): ResumenChecks {
  const r: ResumenChecks = { pasando: 0, fallando: 0, pendientes: 0, total: 0, estado: 'sin-checks' }
  if (!Array.isArray(rollup)) return r
  for (const item of rollup) {
    if (typeof item !== 'object' || item === null) continue
    const o = item as Record<string, unknown>
    let tipo: 'p' | 'f' | 'w'
    if (o.__typename === 'CheckRun' || typeof o.status === 'string') {
      if (o.status !== 'COMPLETED') tipo = 'w'
      else {
        const c = typeof o.conclusion === 'string' ? o.conclusion.toUpperCase() : ''
        tipo = CONCLUSION_OK.has(c) ? 'p' : CONCLUSION_MAL.has(c) ? 'f' : 'w'
      }
    } else if (typeof o.state === 'string') {
      const s = o.state.toUpperCase()
      tipo = s === 'SUCCESS' ? 'p' : s === 'FAILURE' || s === 'ERROR' ? 'f' : 'w'
    } else {
      continue
    }
    r.total++
    if (tipo === 'p') r.pasando++
    else if (tipo === 'f') r.fallando++
    else r.pendientes++
  }
  r.estado =
    r.fallando > 0
      ? 'fallando'
      : r.pendientes > 0
        ? 'pendientes'
        : r.pasando > 0
          ? 'pasando'
          : 'sin-checks'
  return r
}

export function parsearPr(json: string): PrGithub | undefined {
  let o: unknown
  try {
    o = JSON.parse(json)
  } catch {
    return undefined
  }
  if (typeof o !== 'object' || o === null) return undefined
  const x = o as Record<string, unknown>
  if (typeof x.number !== 'number' || typeof x.url !== 'string') return undefined
  const estado = x.state === 'CLOSED' || x.state === 'MERGED' ? x.state : 'OPEN'
  const mergeable = x.mergeable === 'MERGEABLE' || x.mergeable === 'CONFLICTING' ? x.mergeable : 'UNKNOWN'
  return {
    numero: x.number,
    titulo: typeof x.title === 'string' ? x.title : '',
    url: x.url,
    estado,
    borrador: x.isDraft === true,
    mergeable,
    checks: resumirChecks(x.statusCheckRollup),
  }
}

export function clasificarErrorGh(stderr: string): 'sin-pr' | 'sin-auth' | 'error' {
  if (/no (open )?pull requests? found/i.test(stderr)) return 'sin-pr'
  if (/gh auth login|not logged|authentication/i.test(stderr)) return 'sin-auth'
  return 'error'
}

/** Binario inexistente que no rechaza (el shell devuelve 127 o stderr con ENOENT). */
export function pareceNoEncontrado(r: { exitCode: number; stderr: string }): boolean {
  return r.exitCode !== 0 && (r.exitCode === 127 || /ENOENT/.test(r.stderr))
}

export function candidatosGh(platform?: string): string[] {
  return platform === 'windows' ? [GH_WINDOWS, 'gh'] : ['gh']
}

/** Ms que faltan para el próximo refresco: 0 si toca ya (nunca, vencido o reloj hacia atrás). */
export function esperaRefresco(ultimo: number | undefined, ahora: number): number {
  if (ultimo === undefined) return 0
  const pasado = ahora - ultimo
  if (pasado < 0 || pasado >= REFRESCO_MS) return 0
  return REFRESCO_MS - pasado
}

function iconoChecks(c: ResumenChecks): string {
  return c.estado === 'pasando' ? ' ✓' : c.estado === 'fallando' ? ' ✗' : c.estado === 'pendientes' ? ' ●' : ''
}

function textoCambios(n: number): string {
  return n === 0 ? 'limpio' : `${n} sin commit`
}

export function cabeceraGithub(e: EstadoGithub | null, abierto: boolean): string {
  const flecha = abierto ? '▾' : '▸'
  if (e === null) return `GitHub · cargando… ${flecha}`
  if (!e.esRepo) return `GitHub · no es un repo git ${flecha}`
  const partes = ['GitHub', e.rama ?? 'HEAD separado', textoCambios(e.cambios)]
  if (e.pr) partes.push(`PR #${e.pr.numero}${iconoChecks(e.pr.checks)}`)
  return `${partes.join(' · ')} ${flecha}`
}

const ESTADO_PR: Record<PrGithub['estado'], string> = {
  OPEN: 'abierta',
  CLOSED: 'cerrada',
  MERGED: 'fusionada',
}

export function lineasGithub(e: EstadoGithub): LineaGithub[] {
  const out: LineaGithub[] = []
  let rama = e.rama ?? 'HEAD separado'
  if (e.adelante > 0) rama += ` ↑${e.adelante}`
  if (e.detras > 0) rama += ` ↓${e.detras}`
  rama += e.cambios === 0 ? ' · sin cambios' : ` · ${e.cambios} ${e.cambios === 1 ? 'cambio' : 'cambios'} sin commit`
  out.push({ clave: 'rama', texto: rama })

  if (e.pr) {
    const pr = e.pr
    const estado = pr.estado === 'OPEN' && pr.borrador ? 'borrador' : ESTADO_PR[pr.estado]
    const titulo = pr.titulo.length > 60 ? `${pr.titulo.slice(0, 59).trimEnd()}…` : pr.titulo
    out.push({ clave: 'pr', texto: `PR #${pr.numero}: ${titulo} (${estado})`, href: pr.url })
    const c = pr.checks
    if (c.total === 0) {
      out.push({ clave: 'checks', texto: 'sin checks', dim: true })
    } else {
      const trozos: string[] = []
      if (c.pasando > 0) trozos.push(`✓ ${c.pasando} pasando`)
      if (c.fallando > 0) trozos.push(`✗ ${c.fallando} fallando`)
      if (c.pendientes > 0) trozos.push(`● ${c.pendientes} pendientes`)
      out.push({
        clave: 'checks',
        texto: trozos.join(' · '),
        color: c.fallando > 0 ? 'error' : c.pendientes > 0 ? 'warning' : 'success',
      })
    }
    if (pr.estado === 'OPEN') {
      if (pr.mergeable === 'MERGEABLE') out.push({ clave: 'mergeable', texto: 'se puede fusionar', color: 'success' })
      else if (pr.mergeable === 'CONFLICTING') out.push({ clave: 'mergeable', texto: 'con conflictos', color: 'error' })
      else out.push({ clave: 'mergeable', texto: 'GitHub aún lo calcula', dim: true })
    }
  } else {
    switch (e.gh) {
      case 'sin-gh':
        out.push({ clave: 'gh', texto: 'Sin GitHub CLI (gh): solo estado local', dim: true })
        break
      case 'sin-auth':
        out.push({ clave: 'gh', texto: 'gh sin sesión: ejecuta gh auth login', color: 'warning' })
        break
      case 'sin-pr':
        out.push({ clave: 'gh', texto: 'Sin PR para esta rama', dim: true })
        break
      case 'sin-rama':
        out.push({ clave: 'gh', texto: 'HEAD separado: sin PR', dim: true })
        break
      case 'error':
        out.push({ clave: 'gh', texto: 'No se pudo consultar GitHub', color: 'error' })
        break
      default:
        break
    }
  }
  out.push({ clave: 'actualizado', texto: `actualizado ${horaCorta(e.at)}`, dim: true })
  return out
}
