import { expect, test } from 'claude-code/testing'

import {
  MODELO_FRONTMATTER,
  ROLES,
  cambiados,
  conAjuste,
  decidirEsfuerzo,
  decidirModelo,
  etiquetaBoton,
  etiquetaModelo,
  normalizarConfig,
  rolDelPlugin,
  siguienteEsfuerzo,
  siguienteModelo,
  type ConfigModelos,
} from '../hooks/modelos'

const VACIA: ConfigModelos = { v: 1, roles: {} }

test('normalizarConfig: basura devuelve config vacía', () => {
  for (const basura of [null, undefined, 'x', 3, [], {}, { v: 2, roles: {} }, { v: 1 }, { v: 1, roles: null }]) {
    expect(normalizarConfig(basura)).toEqual(VACIA)
  }
})

test('normalizarConfig: descarta solo lo inválido y conserva lo válido', () => {
  const r = normalizarConfig({
    v: 1,
    roles: {
      revisor: { modelo: 'sonnet', esfuerzo: 'high' },
      tester: { modelo: 'gpt', esfuerzo: 'low' },
      programador: { modelo: 'nope', esfuerzo: 'nope' },
      inventado: { modelo: 'opus' },
      director: null,
      explorador: 'x',
    },
  })
  expect(r).toEqual({
    v: 1,
    roles: { revisor: { modelo: 'sonnet', esfuerzo: 'high' }, tester: { esfuerzo: 'low' } },
  })
})

test('siguienteModelo y siguienteEsfuerzo completan el ciclo', () => {
  expect(siguienteModelo(undefined)).toBe('haiku')
  expect(siguienteModelo('haiku')).toBe('sonnet')
  expect(siguienteModelo('sonnet')).toBe('opus')
  expect(siguienteModelo('opus')).toBeUndefined()

  expect(siguienteEsfuerzo(undefined)).toBe('low')
  expect(siguienteEsfuerzo('low')).toBe('medium')
  expect(siguienteEsfuerzo('medium')).toBe('high')
  expect(siguienteEsfuerzo('high')).toBe('xhigh')
  expect(siguienteEsfuerzo('xhigh')).toBe('max')
  expect(siguienteEsfuerzo('max')).toBeUndefined()
})

test('conAjuste es inmutable, borra campos y elimina roles vacíos', () => {
  const orig: ConfigModelos = { v: 1, roles: { revisor: { modelo: 'haiku' } } }
  const copia = JSON.stringify(orig)

  const a = conAjuste(orig, 'revisor', { esfuerzo: 'high' })
  expect(a.roles.revisor).toEqual({ modelo: 'haiku', esfuerzo: 'high' })
  expect(JSON.stringify(orig)).toBe(copia)

  const b = conAjuste(a, 'revisor', { modelo: undefined })
  expect(b.roles.revisor).toEqual({ esfuerzo: 'high' })

  const c = conAjuste(b, 'revisor', { esfuerzo: undefined })
  expect(c.roles).toEqual({})
  expect('revisor' in c.roles).toBe(false)

  const d = conAjuste(VACIA, 'tester', { modelo: 'opus' })
  expect(d.roles.tester).toEqual({ modelo: 'opus' })
  expect(VACIA.roles).toEqual({})
})

test('cambiados cuenta roles con ajuste', () => {
  expect(cambiados(VACIA)).toBe(0)
  expect(cambiados({ v: 1, roles: { revisor: { modelo: 'opus' }, tester: { esfuerzo: 'low' } } })).toBe(2)
})

test('rolDelPlugin', () => {
  expect(rolDelPlugin('workflow-agentes:revisor')).toBe('revisor')
  expect(rolDelPlugin('general-purpose')).toBeUndefined()
  expect(rolDelPlugin('otro:revisor')).toBeUndefined()
  expect(rolDelPlugin('workflow-agentes:desconocido')).toBeUndefined()
  expect(rolDelPlugin(undefined)).toBeUndefined()
})

test('decidirModelo', () => {
  const config: ConfigModelos = { v: 1, roles: { revisor: { modelo: 'haiku' } } }
  const tipo = 'workflow-agentes:revisor'
  expect(decidirModelo({ config, tipo })).toEqual({ model: 'haiku' })
  expect(decidirModelo({ config, tipo, pedido: 'opus' })).toEqual({})
  expect(decidirModelo({ config, tipo, fork: true })).toEqual({})
  expect(decidirModelo({ config, tipo, resume: true })).toEqual({})
  expect(decidirModelo({ config, tipo: 'otro:revisor' })).toEqual({})
  expect(decidirModelo({ config, tipo: 'workflow-agentes:tester' })).toEqual({})
  expect(decidirModelo({ config: VACIA, tipo })).toEqual({})
})

test('decidirEsfuerzo', () => {
  const config: ConfigModelos = { v: 1, roles: { revisor: { esfuerzo: 'high' } } }
  const tipo = 'workflow-agentes:revisor'
  expect(decidirEsfuerzo({ config, tipo })).toEqual({ effort: 'high', origen: 'panel' })
  expect(decidirEsfuerzo({ config, tipo, pedido: 'low' })).toEqual({ origen: 'pedido' })
  expect(decidirEsfuerzo({ config, tipo, fork: true })).toEqual({})
  expect(decidirEsfuerzo({ config: VACIA, tipo })).toEqual({})
})

test('etiquetaModelo', () => {
  expect(etiquetaModelo({ modelo: 'claude-sonnet-5-5' })).toBe('sonnet')
  expect(etiquetaModelo({ modelo: 'claude-sonnet-5-5', origenModelo: 'panel' })).toBe('sonnet (panel)')
  expect(etiquetaModelo({ modelo: 'claude-opus-5-5', origenModelo: 'pedido' })).toBe('opus (pedido)')
  expect(etiquetaModelo({ modelo: 'claude-sonnet-5-5', esfuerzo: 'high' })).toBe('sonnet · high')
  expect(etiquetaModelo({ modelo: 'claude-sonnet-5-5', origenModelo: 'panel', esfuerzo: 'high' })).toBe(
    'sonnet (panel) · high',
  )
  expect(etiquetaModelo({})).toBe('')
  expect(etiquetaModelo({ esfuerzo: 'high' })).toBe('')
})

test('etiquetaBoton', () => {
  expect(etiquetaBoton('modelo', 'revisor', { modelo: 'haiku' })).toBe('modelo: haiku')
  expect(etiquetaBoton('modelo', 'revisor')).toBe('modelo: por defecto (opus)')
  expect(etiquetaBoton('modelo', 'explorador', {})).toBe('modelo: por defecto (haiku)')
  expect(etiquetaBoton('esfuerzo', 'revisor', { esfuerzo: 'high' })).toBe('esfuerzo: high')
  expect(etiquetaBoton('esfuerzo', 'revisor')).toBe('esfuerzo: por defecto')
})

// El arnés no permite leer archivos (ni $.fs ni node:fs), así que no se puede comparar con agents/*.md.
// Solo se comprueba que el mapa cubre todos los roles con alias válidos.
test('MODELO_FRONTMATTER cubre todos los roles con alias válidos', () => {
  expect(Object.keys(MODELO_FRONTMATTER).sort()).toEqual([...ROLES].sort())
  for (const rol of ROLES) expect(['haiku', 'sonnet', 'opus']).toContain(MODELO_FRONTMATTER[rol])
})
