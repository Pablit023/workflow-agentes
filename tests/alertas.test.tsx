import { expect, test } from 'claude-code/testing'

import {
  OPUS_SALIDA_MINIMA,
  esOpusParaPoco,
  marcaAlerta,
  nivelCoste,
  subeAlerta,
  textoAlertaCoste,
  textoOpusParaPoco,
} from '../hooks/alertas'
import { dolares, tokensCorto } from '../hooks/precios'

test('nivelCoste: umbrales', () => {
  expect(nivelCoste(0.99)).toBeUndefined()
  expect(nivelCoste(1)).toBe('aviso')
  expect(nivelCoste(2.99)).toBe('aviso')
  expect(nivelCoste(3)).toBe('alerta')
  expect(nivelCoste(undefined)).toBeUndefined()
})

test('subeAlerta: solo avisa al subir de nivel', () => {
  expect(subeAlerta(undefined, 1.2)).toBe('aviso')
  expect(subeAlerta('aviso', 1.5)).toBeUndefined()
  expect(subeAlerta('aviso', 3.5)).toBe('alerta')
  expect(subeAlerta('alerta', 10)).toBeUndefined()
  expect(subeAlerta(undefined, 3.5)).toBe('alerta')
  expect(subeAlerta(undefined, 0.5)).toBeUndefined()
})

const OPUS = 'claude-opus-5-5'
const REV = 'workflow-agentes:revisor'

test('esOpusParaPoco: casos que sí', () => {
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 500, origenModelo: 'pedido' })).toBe(true)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 4000, largoEncargo: 100, origenModelo: 'pedido' })).toBe(true)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: 'workflow-agentes:programador', salida: 500 })).toBe(true)
})

test('esOpusParaPoco: revisor con opus de serie solo avisa con salida mínima y encargo corto', () => {
  // opus por defecto (frontmatter), encargo largo: no avisa aunque la salida sea mediana
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 1500, largoEncargo: 1000 })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 500, largoEncargo: 100 })).toBe(true)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 500, largoEncargo: 1000 })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: OPUS_SALIDA_MINIMA, largoEncargo: 100 })).toBe(false)
  // el planificador ya no trae opus de serie (sonnet): en opus rige la regla general
  expect(esOpusParaPoco({ modelo: OPUS, tipo: 'workflow-agentes:planificador', salida: 1500, largoEncargo: 100 })).toBe(true)
  // opus pedido explícitamente: rige la regla general
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 1500, origenModelo: 'pedido' })).toBe(true)
  // programador con opus pedido
  expect(
    esOpusParaPoco({ modelo: OPUS, tipo: 'workflow-agentes:programador', salida: 500, origenModelo: 'pedido' }),
  ).toBe(true)
})

test('esOpusParaPoco: casos que no', () => {
  expect(esOpusParaPoco({ modelo: 'claude-sonnet-5-5', tipo: REV, salida: 500 })).toBe(false)
  expect(esOpusParaPoco({ tipo: REV, salida: 500 })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: 'workflow-agentes:director', salida: 500 })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 500, origenModelo: 'panel' })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: 'general-purpose', salida: 500 })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 4000, largoEncargo: 1000, origenModelo: 'pedido' })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 6000, largoEncargo: 100, origenModelo: 'pedido' })).toBe(false)
  expect(esOpusParaPoco({ modelo: OPUS, tipo: REV, salida: 4000, origenModelo: 'pedido' })).toBe(false)
})

test('textos de alerta usan los formateadores de precios', () => {
  const t = textoAlertaCoste('Revisor', 1.2, 'aviso')
  expect(t).toContain('Revisor')
  expect(t).toContain(dolares(1.2))
  expect(t).toContain('coste alto')
  expect(t).not.toContain('muy alto')
  expect(textoAlertaCoste('Revisor', 3.5, 'alerta')).toContain('coste muy alto')

  const o = textoOpusParaPoco('Revisor', 850)
  expect(o).toContain('Revisor')
  expect(o).toContain(tokensCorto(850))
  const o2 = textoOpusParaPoco('Tester', 12_345)
  expect(o2).toContain(tokensCorto(12_345))
})

test('marcaAlerta: textos y colores', () => {
  expect(marcaAlerta({})).toEqual([])
  expect(marcaAlerta({ alertaCoste: 'aviso' })).toEqual([{ texto: ' · coste alto', color: 'warning' }])
  expect(marcaAlerta({ alertaCoste: 'alerta' })).toEqual([{ texto: ' · coste muy alto', color: 'error' }])
  expect(marcaAlerta({ opusDeMas: true })).toEqual([{ texto: ' · opus para poco', color: 'warning' }])
  expect(marcaAlerta({ alertaCoste: 'alerta', opusDeMas: true })).toEqual([
    { texto: ' · coste muy alto', color: 'error' },
    { texto: ' · opus para poco', color: 'warning' },
  ])
})
