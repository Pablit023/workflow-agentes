import { expect, test } from 'claude-code/testing'

import { MODELO_REFERENCIA, ahorroFrenteAOpus, costeEstimado, textoAhorro } from '../hooks/precios'

const M = 1_000_000
const SONNET = 'claude-sonnet-5-5' // 10 $/M salida
const OPUS = 'claude-opus-5-5' // 20 $/M salida
const HAIKU = 'claude-haiku-5-5' // 0,5 $/M salida
const FABLE = 'claude-fable-5-2' // 40 $/M salida

const cerca = (x: number, y: number) => expect(Math.abs(x - y) < 1e-6).toBe(true)

function gasto(modelo: string | undefined, salida: number, entrada = 0) {
  const tokens = { entrada, salida, lecturaCache: 0, escrituraCache: 0 }
  const c = modelo
    ? costeEstimado(modelo, {
        input_tokens: entrada,
        output_tokens: salida,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      })
    : undefined
  return { modelo, tokens, costeUsd: c?.usd ?? 0, precioAproximado: c ? !c.exacto : false }
}

test('la referencia es Opus', () => {
  expect(MODELO_REFERENCIA).toBe(OPUS)
})

test('sonnet con 1M de salida: ahorra la mitad frente a opus', () => {
  const a = ahorroFrenteAOpus([gasto(SONNET, M)])!
  cerca(a.real, 10)
  cerca(a.opus, 20)
  cerca(a.ahorro, 10)
  cerca(a.pct, 50)
  expect(a.sinPrecio).toBe(0)
  expect(a.aproximado).toBe(false)
  expect(textoAhorro(a)).toBe('Ahorro estimado frente a todo en Opus: $10,00 (50 %)')
})

test('mezcla de opus y haiku', () => {
  const a = ahorroFrenteAOpus([gasto(OPUS, M), gasto(HAIKU, M)])!
  cerca(a.real, 20.5)
  cerca(a.opus, 40)
  cerca(a.ahorro, 19.5)
  cerca(a.pct, 48.75)
  expect(textoAhorro(a)).toBe('Ahorro estimado frente a todo en Opus: $19,50 (49 %)')
})

test('todo con opus: sin ahorro', () => {
  const a = ahorroFrenteAOpus([gasto(OPUS, M), gasto(OPUS, M / 2)])!
  cerca(a.ahorro, 0)
  expect(textoAhorro(a)).toBe('Sin ahorro apreciable frente a Opus')
})

test('modelo desconocido o ausente se excluye y marca aproximado', () => {
  for (const modelo of [undefined, 'gpt-x']) {
    const a = ahorroFrenteAOpus([gasto(SONNET, M), gasto(modelo, M)])!
    expect(a.sinPrecio).toBe(1)
    expect(a.aproximado).toBe(true)
    cerca(a.real, 10)
    cerca(a.opus, 20)
    expect(textoAhorro(a)).toBe(
      'Ahorro estimado frente a todo en Opus: ~$10,00 (50 %) · sin contar 1 agente(s) de modelo desconocido',
    )
  }
})

test('solo modelos desconocidos: sin base de comparación', () => {
  expect(ahorroFrenteAOpus([gasto('gpt-x', M)])).toBeUndefined()
})

test('modelo más caro que opus: coste extra', () => {
  const a = ahorroFrenteAOpus([gasto(FABLE, M)])!
  cerca(a.real, 40)
  cerca(a.opus, 20)
  cerca(a.ahorro, -20)
  expect(textoAhorro(a)).toBe('Coste extra frente a todo en Opus: $20,00 (100 %)')
})

test('lista vacía o con tokens a cero: undefined', () => {
  expect(ahorroFrenteAOpus([])).toBeUndefined()
  expect(ahorroFrenteAOpus([gasto(SONNET, 0), gasto(OPUS, 0)])).toBeUndefined()
})

test('las entradas con tokens a cero no cuentan como sin precio', () => {
  const a = ahorroFrenteAOpus([gasto('gpt-x', 0), gasto(SONNET, M)])!
  expect(a.sinPrecio).toBe(0)
  expect(a.aproximado).toBe(false)
})
