// Estado de GitHub: E/S contra el motor (git y gh). La lógica pura está en github.ts.

import type { CoreEngineInterface } from 'claude-code'

import { candidatosGh, clasificarErrorGh, parsearPr, parsearStatusBranch, pareceNoEncontrado } from './github'
import type { EstadoGh, EstadoGithub, PrGithub } from './github'

export type DolarGithub = Pick<CoreEngineInterface, 'process' | 'session'>

// undefined: sin probar; null: no hay gh; string: el binario que funciona.
let ghResuelto: string | null | undefined

export function olvidarGh(): void {
  ghResuelto = undefined
}

/** Lee el estado local y el de GitHub. Nunca lanza. */
export async function leerEstadoGithub($: DolarGithub, ahora: number): Promise<EstadoGithub> {
  const noRepo: EstadoGithub = { at: ahora, esRepo: false, cambios: 0, adelante: 0, detras: 0, gh: 'error' }
  try {
    let cwd: string | undefined
    try {
      cwd = await $.session.cwd()
    } catch {
      cwd = undefined
    }

    let local: ReturnType<typeof parsearStatusBranch>
    try {
      const r = await $.process.run(['git', '-c', 'core.fsmonitor=false', 'status', '--porcelain=v1', '--branch'], { cwd, timeoutMs: 5000 })
      if (r.exitCode !== 0) return noRepo
      local = parsearStatusBranch(r.stdout)
    } catch {
      return noRepo
    }

    const base: EstadoGithub = {
      at: ahora,
      esRepo: true,
      rama: local.rama,
      cambios: local.cambios,
      adelante: local.adelante,
      detras: local.detras,
      gh: 'sin-gh',
    }
    if (local.rama === undefined) return { ...base, gh: 'sin-rama' }
    if (ghResuelto === null) return base

    let platform: string | undefined
    try {
      platform = (await $.session.info()).platform
    } catch {
      platform = undefined
    }
    const candidatos = typeof ghResuelto === 'string' ? [ghResuelto] : candidatosGh(platform)
    const args = ['pr', 'view', '--json', 'number,title,url,state,isDraft,mergeable,statusCheckRollup']
    for (const bin of candidatos) {
      let r: { exitCode: number; stdout: string; stderr: string }
      try {
        r = await $.process.run([bin, ...args], { cwd, timeoutMs: 15000 })
      } catch (err) {
        if (/ENOENT/.test(String((err as { message?: unknown } | null)?.message ?? err))) continue
        return { ...base, gh: 'error' }
      }
      if (pareceNoEncontrado(r)) continue
      ghResuelto = bin
      if (r.exitCode === 0) {
        const pr: PrGithub | undefined = parsearPr(r.stdout)
        return pr ? { ...base, gh: 'ok', pr } : { ...base, gh: 'error' }
      }
      const gh: EstadoGh = clasificarErrorGh(r.stderr)
      return { ...base, gh }
    }
    ghResuelto = null
    return base
  } catch {
    return noRepo
  }
}
