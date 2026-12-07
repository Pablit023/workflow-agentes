import { expect, test } from 'claude-code/testing'
import {
  GH_WINDOWS,
  REFRESCO_MS,
  cabeceraGithub,
  candidatosGh,
  clasificarErrorGh,
  esperaRefresco,
  lineasGithub,
  parsearPr,
  parsearStatusBranch,
  pareceNoEncontrado,
  resumirChecks,
} from '../hooks/github'
import type { EstadoGithub, PrGithub } from '../hooks/github'

const AT = 1_700_000_000_000

test('status: rama con upstream, ahead/behind y cambios', () => {
  const r = parsearStatusBranch('## feat/x...origin/feat/x [ahead 2, behind 3]\n M a.ts\n?? b.ts\n')
  expect(r.rama).toBe('feat/x')
  expect(r.adelante).toBe(2)
  expect(r.detras).toBe(3)
  expect(r.cambios).toBe(2)
})

test('status: solo ahead', () => {
  const r = parsearStatusBranch('## main...origin/main [ahead 1]\n')
  expect(r.rama).toBe('main')
  expect(r.adelante).toBe(1)
  expect(r.detras).toBe(0)
  expect(r.cambios).toBe(0)
})

test('status: sin upstream', () => {
  const r = parsearStatusBranch('## local\n')
  expect(r.rama).toBe('local')
  expect(r.adelante).toBe(0)
})

test('status: No commits yet', () => {
  expect(parsearStatusBranch('## No commits yet on main\n?? a\n').rama).toBe('main')
  expect(parsearStatusBranch('## No commits yet on main\n?? a\n').cambios).toBe(1)
})

test('status: HEAD separado no tiene rama', () => {
  const r = parsearStatusBranch('## HEAD (no branch)\n M a\n')
  expect(r.rama).toBe(undefined)
  expect(r.cambios).toBe(1)
})

test('status: CRLF y vacío', () => {
  const r = parsearStatusBranch('## dev...origin/dev [behind 1]\r\n M a\r\n')
  expect(r.rama).toBe('dev')
  expect(r.detras).toBe(1)
  expect(r.cambios).toBe(1)
  const v = parsearStatusBranch('')
  expect(v.rama).toBe(undefined)
  expect(v.cambios).toBe(0)
})

test('checks: mixto con fallo', () => {
  const r = resumirChecks([
    { __typename: 'CheckRun', status: 'IN_PROGRESS', conclusion: '' },
    { __typename: 'StatusContext', state: 'ERROR' },
    { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' },
  ])
  expect(r.estado).toBe('fallando')
  expect(r.fallando).toBe(1)
  expect(r.pendientes).toBe(1)
  expect(r.pasando).toBe(1)
  expect(r.total).toBe(3)
})

test('checks: todo pasando (SUCCESS + SKIPPED)', () => {
  const r = resumirChecks([
    { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SKIPPED' },
  ])
  expect(r.estado).toBe('pasando')
  expect(r.pasando).toBe(2)
})

test('checks: pendientes', () => {
  const r = resumirChecks([
    { __typename: 'CheckRun', status: 'QUEUED' },
    { __typename: 'StatusContext', state: 'PENDING' },
  ])
  expect(r.estado).toBe('pendientes')
  expect(r.pendientes).toBe(2)
})

test('checks: vacío, null y no array dan sin-checks', () => {
  expect(resumirChecks([]).estado).toBe('sin-checks')
  expect(resumirChecks(null).estado).toBe('sin-checks')
  expect(resumirChecks({ a: 1 }).estado).toBe('sin-checks')
  expect(resumirChecks('x').total).toBe(0)
})

test('parsearPr: válido', () => {
  const pr = parsearPr(
    JSON.stringify({
      number: 7,
      title: 'Titulo',
      url: 'https://github.com/o/r/pull/7',
      state: 'OPEN',
      isDraft: true,
      mergeable: 'MERGEABLE',
      statusCheckRollup: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }],
    }),
  )
  expect(pr?.numero).toBe(7)
  expect(pr?.titulo).toBe('Titulo')
  expect(pr?.url).toBe('https://github.com/o/r/pull/7')
  expect(pr?.estado).toBe('OPEN')
  expect(pr?.borrador).toBe(true)
  expect(pr?.mergeable).toBe('MERGEABLE')
  expect(pr?.checks.estado).toBe('pasando')
})

test('parsearPr: inválido, sin url y mergeable raro', () => {
  expect(parsearPr('no json')).toBe(undefined)
  expect(parsearPr('null')).toBe(undefined)
  expect(parsearPr('5')).toBe(undefined)
  expect(parsearPr(JSON.stringify({ number: 1 }))).toBe(undefined)
  const pr = parsearPr(JSON.stringify({ number: 1, url: 'u', mergeable: 'RARO', state: 'MERGED' }))
  expect(pr?.mergeable).toBe('UNKNOWN')
  expect(pr?.estado).toBe('MERGED')
  expect(pr?.borrador).toBe(false)
  expect(pr?.titulo).toBe('')
})

test('clasificarErrorGh', () => {
  expect(clasificarErrorGh('no pull requests found for branch "x"')).toBe('sin-pr')
  expect(clasificarErrorGh('To get started with GitHub CLI, please run:  gh auth login')).toBe('sin-auth')
  expect(clasificarErrorGh('boom')).toBe('error')
})

test('pareceNoEncontrado', () => {
  expect(pareceNoEncontrado({ exitCode: 127, stderr: '' })).toBe(true)
  expect(pareceNoEncontrado({ exitCode: 1, stderr: "El término 'gh' no se reconoce como cmdlet" })).toBe(false)
  expect(pareceNoEncontrado({ exitCode: 1, stderr: 'spawn gh ENOENT' })).toBe(true)
  expect(pareceNoEncontrado({ exitCode: 1, stderr: 'no pull requests found for branch "x"' })).toBe(false)
  expect(pareceNoEncontrado({ exitCode: 1, stderr: 'algo raro' })).toBe(false)
})

test('candidatosGh', () => {
  expect(candidatosGh('windows')).toEqual([GH_WINDOWS, 'gh'])
  expect(candidatosGh('linux')).toEqual(['gh'])
  expect(candidatosGh(undefined)).toEqual(['gh'])
})

test('esperaRefresco', () => {
  expect(REFRESCO_MS).toBe(60000)
  expect(esperaRefresco(undefined, AT)).toBe(0)
  expect(esperaRefresco(AT, AT + 10_000)).toBe(50_000)
  expect(esperaRefresco(AT, AT + 60_000)).toBe(0)
  expect(esperaRefresco(AT, AT - 5)).toBe(0)
})

function estado(p: Partial<EstadoGithub> = {}): EstadoGithub {
  return { at: AT, esRepo: true, rama: 'feat/x', cambios: 0, adelante: 0, detras: 0, gh: 'sin-gh', ...p }
}

function pr(p: Partial<PrGithub> = {}): PrGithub {
  return {
    numero: 3,
    titulo: 'Mi PR',
    url: 'https://x/pull/3',
    estado: 'OPEN',
    borrador: false,
    mergeable: 'MERGEABLE',
    checks: { pasando: 2, fallando: 0, pendientes: 0, total: 2, estado: 'pasando' },
    ...p,
  }
}

function porClave(e: EstadoGithub, clave: string) {
  return lineasGithub(e).find(l => l.clave === clave)
}

test('cabecera: cargando, no repo, rama y PR', () => {
  expect(cabeceraGithub(null, false)).toBe('GitHub · cargando… ▸')
  expect(cabeceraGithub(null, true)).toBe('GitHub · cargando… ▾')
  expect(cabeceraGithub(estado({ esRepo: false }), true)).toBe('GitHub · no es un repo git ▾')
  expect(cabeceraGithub(estado({ cambios: 2 }), false)).toBe('GitHub · feat/x · 2 sin commit ▸')
  expect(cabeceraGithub(estado({ rama: undefined }), false)).toBe('GitHub · HEAD separado · limpio ▸')
  expect(cabeceraGithub(estado({ gh: 'ok', pr: pr() }), false)).toBe('GitHub · feat/x · limpio · PR #3 ✓ ▸')
  const f = pr({ checks: { pasando: 0, fallando: 1, pendientes: 0, total: 1, estado: 'fallando' } })
  expect(cabeceraGithub(estado({ gh: 'ok', pr: f }), false)).toBe('GitHub · feat/x · limpio · PR #3 ✗ ▸')
})

test('líneas: rama con adelante/detrás y cambios', () => {
  const l = porClave(estado({ adelante: 1, detras: 2, cambios: 1 }), 'rama')
  expect(l?.texto).toBe('feat/x ↑1 ↓2 · 1 cambio sin commit')
  expect(porClave(estado({ cambios: 3 }), 'rama')?.texto).toBe('feat/x · 3 cambios sin commit')
  expect(porClave(estado(), 'rama')?.texto).toBe('feat/x · sin cambios')
  expect(porClave(estado(), 'actualizado')?.dim).toBe(true)
})

test('líneas: gh sin-gh, sin-auth, sin-pr, error, sin-rama', () => {
  expect(porClave(estado({ gh: 'sin-gh' }), 'gh')?.texto).toBe('Sin GitHub CLI (gh): solo estado local')
  const auth = porClave(estado({ gh: 'sin-auth' }), 'gh')
  expect(auth?.texto).toBe('gh sin sesión: ejecuta gh auth login')
  expect(auth?.color).toBe('warning')
  expect(porClave(estado({ gh: 'sin-pr' }), 'gh')?.texto).toBe('Sin PR para esta rama')
  const err = porClave(estado({ gh: 'error' }), 'gh')
  expect(err?.texto).toBe('No se pudo consultar GitHub')
  expect(err?.color).toBe('error')
  expect(porClave(estado({ gh: 'sin-rama', rama: undefined }), 'gh')?.texto).toBe('HEAD separado: sin PR')
  expect(porClave(estado({ gh: 'ok' }), 'gh')).toBe(undefined)
})

test('líneas: PR ok con href y checks', () => {
  const e = estado({ gh: 'ok', pr: pr() })
  expect(porClave(e, 'pr')?.texto).toBe('PR #3: Mi PR (abierta)')
  expect(porClave(e, 'pr')?.href).toBe('https://x/pull/3')
  expect(porClave(e, 'checks')?.texto).toBe('✓ 2 pasando')
  expect(porClave(e, 'checks')?.color).toBe('success')
  expect(porClave(e, 'mergeable')?.texto).toBe('se puede fusionar')
  expect(porClave(e, 'gh')).toBe(undefined)
})

test('líneas: borrador, checks fallando y conflictos en error', () => {
  const p = pr({
    borrador: true,
    mergeable: 'CONFLICTING',
    checks: { pasando: 1, fallando: 1, pendientes: 1, total: 3, estado: 'fallando' },
  })
  const e = estado({ gh: 'ok', pr: p })
  expect(porClave(e, 'pr')?.texto).toBe('PR #3: Mi PR (borrador)')
  const c = porClave(e, 'checks')
  expect(c?.texto).toBe('✓ 1 pasando · ✗ 1 fallando · ● 1 pendientes')
  expect(c?.color).toBe('error')
  expect(porClave(e, 'mergeable')?.color).toBe('error')
  expect(porClave(e, 'mergeable')?.texto).toBe('con conflictos')
})

test('líneas: sin checks, pendientes y PR cerrada sin mergeable', () => {
  const sin = pr({ checks: { pasando: 0, fallando: 0, pendientes: 0, total: 0, estado: 'sin-checks' } })
  expect(porClave(estado({ gh: 'ok', pr: sin }), 'checks')?.texto).toBe('sin checks')
  const pend = pr({ checks: { pasando: 0, fallando: 0, pendientes: 2, total: 2, estado: 'pendientes' } })
  expect(porClave(estado({ gh: 'ok', pr: pend }), 'checks')?.color).toBe('warning')
  const cerrada = estado({ gh: 'ok', pr: pr({ estado: 'CLOSED' }) })
  expect(porClave(cerrada, 'mergeable')).toBe(undefined)
  expect(porClave(cerrada, 'pr')?.texto).toBe('PR #3: Mi PR (cerrada)')
  const unk = estado({ gh: 'ok', pr: pr({ mergeable: 'UNKNOWN' }) })
  expect(porClave(unk, 'mergeable')?.dim).toBe(true)
})
