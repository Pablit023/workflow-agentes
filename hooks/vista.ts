// Preferencias de vista del panel: árbol simple o escenario, y estilo de los personajes (puro).

/** Clave del store del usuario donde se guardan las preferencias de vista. */
export const CLAVE_VISTA = 'vista'

export type ModoVista = 'simple' | 'escenario'
export type EstiloPersonajes = 'gotas' | 'nuevos'

export type PrefsVista = { v: 1; modo: ModoVista; personajes: EstiloPersonajes }

export const VISTA_POR_DEFECTO: PrefsVista = { v: 1, modo: 'escenario', personajes: 'gotas' }

/** Lo que no sea un valor conocido toma el valor por defecto. */
export function normalizarVista(x: unknown): PrefsVista {
  const o = typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {}
  return {
    v: 1,
    modo: o.modo === 'simple' || o.modo === 'escenario' ? o.modo : VISTA_POR_DEFECTO.modo,
    personajes:
      o.personajes === 'gotas' || o.personajes === 'nuevos' ? o.personajes : VISTA_POR_DEFECTO.personajes,
  }
}

/** Cambia el modo o el estilo al otro valor. */
export function alternarVista(p: PrefsVista, campo: 'modo' | 'personajes'): PrefsVista {
  const n = normalizarVista(p)
  return campo === 'modo'
    ? { ...n, modo: n.modo === 'simple' ? 'escenario' : 'simple' }
    : { ...n, personajes: n.personajes === 'gotas' ? 'nuevos' : 'gotas' }
}

/** Texto de los botones del panel. */
export function etiquetaVista(p: PrefsVista, campo: 'modo' | 'personajes'): string {
  return campo === 'modo'
    ? `Vista: ${p.modo === 'simple' ? 'simple' : 'escenario'}`
    : `Personajes: ${p.personajes === 'gotas' ? 'gotas' : 'nuevos'}`
}
