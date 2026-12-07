import { expect, test } from 'claude-code/testing'
import { leerEstadoGithub, olvidarGh } from '../hooks/github-motor'
import { GH_WINDOWS } from '../hooks/github'

const AHORA = 1_700_000_000_000
const PR_JSON = JSON.stringify({
  number: 9,
  title: 'T',
  url: 'https://x/pull/9',
  state: 'OPEN',
  isDraft: false,
  mergeable: 'MERGEABLE',
  statusCheckRollup: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }],
})

type Resp = { exitCode: number; stdout?: string; stderr?: string } | 'no-existe' | 'timeout'

// Se simula el subconjunto Pick<'process'|'session'> con un objeto propio que registra las llamadas.
function motor(
  respuestas: (argv: string[]) => Resp,
  o: { platform?: string; infoLanza?: boolean } = {},
) {
  const llamadas: string[][] = []
  const inits: unknown[] = []
  const $ = {
    session: {
      cwd: async () => '/proyecto',
      info: async () => {
        if (o.infoLanza) throw new Error('sin info')
        return { platform: o.platform }
      },
    },
    process: {
      run: async (argv: readonly string[], init?: unknown) => {
        llamadas.push([...argv])
        inits.push(init)
        const r = respuestas([...argv])
        if (r === 'no-existe') throw new Error('ENOENT')
        if (r === 'timeout') throw new Error('gh timed out after 15000ms')
        return { stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...r }
      },
    },
  }
  return { $: $ as never, llamadas, inits }
}

const esGit = (a: string[]) => a[0] === 'git'
const GIT_OK = { exitCode: 0, stdout: '## feat/x...origin/feat/x [ahead 1]\n M a\n' }
const ghLlamadas = (l: string[][]) => l.filter(a => a[0] !== 'git')

test('git + gh con PR: gh ok, PR parseada y cwd', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : { exitCode: 0, stdout: PR_JSON }), { platform: 'linux' })
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.esRepo).toBe(true)
  expect(e.at).toBe(AHORA)
  expect(e.rama).toBe('feat/x')
  expect(e.adelante).toBe(1)
  expect(e.cambios).toBe(1)
  expect(e.gh).toBe('ok')
  expect(e.pr?.numero).toBe(9)
  expect(e.pr?.checks.estado).toBe('pasando')
  expect((m.inits[0] as { cwd: string }).cwd).toBe('/proyecto')
  expect((m.inits[1] as { cwd: string }).cwd).toBe('/proyecto')
})

test('git con exit distinto de 0: no es repo y no llama a gh', async () => {
  olvidarGh()
  const m = motor(() => ({ exitCode: 128, stderr: 'fatal' }))
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.esRepo).toBe(false)
  expect(ghLlamadas(m.llamadas).length).toBe(0)
})

test('git que lanza: no es repo y no llama a gh', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? 'no-existe' : { exitCode: 0 }))
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.esRepo).toBe(false)
  expect(ghLlamadas(m.llamadas).length).toBe(0)
})

test('linux sin gh: sin-gh y la segunda llamada no invoca gh (caché)', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : 'no-existe'), { platform: 'linux' })
  const e1 = await leerEstadoGithub(m.$, AHORA)
  expect(e1.gh).toBe('sin-gh')
  expect(e1.esRepo).toBe(true)
  expect(ghLlamadas(m.llamadas).length).toBe(1)
  const e2 = await leerEstadoGithub(m.$, AHORA + 1)
  expect(e2.gh).toBe('sin-gh')
  expect(ghLlamadas(m.llamadas).length).toBe(1)
  olvidarGh()
  await leerEstadoGithub(m.$, AHORA + 2)
  expect(ghLlamadas(m.llamadas).length).toBe(2)
})

test('windows: primero GH_WINDOWS; si no existe, gh', async () => {
  olvidarGh()
  const m = motor(
    a => (esGit(a) ? GIT_OK : a[0] === GH_WINDOWS ? 'no-existe' : { exitCode: 0, stdout: PR_JSON }),
    { platform: 'windows' },
  )
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.gh).toBe('ok')
  const g = ghLlamadas(m.llamadas)
  expect(g[0]?.[0]).toBe(GH_WINDOWS)
  expect(g[1]?.[0]).toBe('gh')
  // La caché recuerda el binario que funcionó.
  await leerEstadoGithub(m.$, AHORA + 1)
  const g2 = ghLlamadas(m.llamadas)
  expect(g2.length).toBe(3)
  expect(g2[2]?.[0]).toBe('gh')
})

test('windows: si GH_WINDOWS existe no se prueba gh', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : { exitCode: 0, stdout: PR_JSON }), { platform: 'windows' })
  await leerEstadoGithub(m.$, AHORA)
  const g = ghLlamadas(m.llamadas)
  expect(g.length).toBe(1)
  expect(g[0]?.[0]).toBe(GH_WINDOWS)
})

test('gh con exitCode 127 se trata como inexistente', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : { exitCode: 127, stderr: 'gh: command not found' }), {
    platform: 'linux',
  })
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.gh).toBe('sin-gh')
})

test('stderr de no pull requests: sin-pr', async () => {
  olvidarGh()
  const m = motor(
    a => (esGit(a) ? GIT_OK : { exitCode: 1, stderr: 'no pull requests found for branch "feat/x"' }),
    { platform: 'linux' },
  )
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.gh).toBe('sin-pr')
  expect(e.pr).toBe(undefined)
})

test('stderr de autenticación: sin-auth', async () => {
  olvidarGh()
  const m = motor(
    a =>
      esGit(a)
        ? GIT_OK
        : { exitCode: 4, stderr: 'To get started with GitHub CLI, please run:  gh auth login' },
    { platform: 'linux' },
  )
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.gh).toBe('sin-auth')
})

test('JSON roto: error', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : { exitCode: 0, stdout: '{no json' }), { platform: 'linux' })
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.gh).toBe('error')
  expect(e.pr).toBe(undefined)
})

test('HEAD separado: sin-rama sin llamar a gh', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? { exitCode: 0, stdout: '## HEAD (no branch)\n' } : { exitCode: 0 }))
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.esRepo).toBe(true)
  expect(e.gh).toBe('sin-rama')
  expect(ghLlamadas(m.llamadas).length).toBe(0)
})

test('session.info que lanza: se comporta como no Windows', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : { exitCode: 0, stdout: PR_JSON }), { infoLanza: true })
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.gh).toBe('ok')
  const g = ghLlamadas(m.llamadas)
  expect(g.length).toBe(1)
  expect(g[0]?.[0]).toBe('gh')
})

test('gh con timeout: error, y la segunda llamada vuelve a invocar gh (no se cachea como sin gh)', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : 'timeout'), { platform: 'linux' })
  const e1 = await leerEstadoGithub(m.$, AHORA)
  expect(e1.gh).toBe('error')
  expect(e1.esRepo).toBe(true)
  expect(e1.rama).toBe('feat/x')
  expect(ghLlamadas(m.llamadas).length).toBe(1)
  const e2 = await leerEstadoGithub(m.$, AHORA + 1)
  expect(e2.gh).toBe('error')
  expect(ghLlamadas(m.llamadas).length).toBe(2)
})

test('windows: timeout del primer candidato no prueba el segundo y da error', async () => {
  olvidarGh()
  const m = motor(a => (esGit(a) ? GIT_OK : a[0] === GH_WINDOWS ? 'timeout' : { exitCode: 0, stdout: PR_JSON }), {
    platform: 'windows',
  })
  const e = await leerEstadoGithub(m.$, AHORA)
  expect(e.gh).toBe('error')
  const g = ghLlamadas(m.llamadas)
  expect(g.length).toBe(1)
  expect(g[0]?.[0]).toBe(GH_WINDOWS)
})
