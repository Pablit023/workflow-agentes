/** Estado en el que está una ejecución de un agente. */
export type EstadoAgente = 'trabajando' | 'completado' | 'fallido' | 'detenido' | 'preguntando'

/** Una ejecución de un subagente, tal como la muestra el panel. */
export type EjecucionAgente = {
  /** Id del subagente que da el motor (`agentId`). */
  id: string
  /** Tipo de agente tal como se lanzó (`workflow-agentes:programador`, `Explore`...). */
  tipo: string
  /** Descripción corta de la tarea que dio quien lo lanzó. */
  descripcion: string
  /** Primeras líneas del encargo, para ver la tarea con más detalle. */
  encargo: string
  /** Modelo con el que corre (id o alias). */
  modelo: string
  estado: EstadoAgente
  /** Si termina preguntando: primera línea útil de la pregunta (máx. 160 caracteres). */
  pregunta?: string
  /** Agente que lo lanzó; ausente si lo lanzó la conversación principal. */
  padre?: string
  /** Momento de inicio y de fin, en milisegundos. */
  inicio: number
  fin?: number
  /** Instante (ms) de la última señal del agente (`turn.step` o `turn.complete`). */
  ultimaActividad?: number
  /** True si lo lanzó `agent()` de Workflow: no tendrá `agent.report` ni sale en `$.agent.list()`. */
  workflow?: true
  /** True si el plugin lo cerró sin que el agente enviara `agent.report`. */
  sinInforme?: true
  /** Tokens acumulados de todos sus turnos, como los da la API. */
  tokens: TokensAgente
  /** Coste estimado en dólares según la tabla de precios del plugin. */
  costeUsd: number
  /** True si algún turno usó un modelo sin precio conocido (o deducido por familia). */
  precioAproximado: boolean
  /** Esfuerzo (`effort`) con el que corre, si se conoce. */
  esfuerzo?: string
  /** Quién fijó el modelo: el ajuste del panel o quien lanzó el agente. */
  origenModelo?: 'panel' | 'pedido'
  /** Quién fijó el esfuerzo: el ajuste del panel o quien lanzó el agente. */
  origenEsfuerzo?: 'panel' | 'pedido'
  /** Largo en caracteres del encargo completo (para la heurística de Opus de más). */
  largoEncargo?: number
  /** Nivel de coste ya avisado, para no repetir el aviso. */
  alertaCoste?: 'aviso' | 'alerta'
  /** True si se avisó de que Opus era demasiado para esta tarea. */
  opusDeMas?: true
}

export type TokensAgente = {
  /** Entrada sin caché. */
  entrada: number
  salida: number
  /** Entrada servida desde la caché. */
  lecturaCache: number
  /** Entrada escrita en la caché. */
  escrituraCache: number
}

/** Fase del relevo de sesión. */
export type FaseRelevo = 'inactivo' | 'pidiendo' | 'guardado' | 'limpiando'

declare module 'claude-code' {
  interface PluginState {
    'workflow-agentes': {
      ejecuciones: Shaped<EjecucionAgente[]>
      /** Contador que fuerza el repintado del panel (timers y medidas de sesión). */
      pulso: number
      /** Modelo y esfuerzo ajustados por rol desde el panel. */
      modelos: Shaped<{ v: 1; roles: Record<string, { modelo?: string; esfuerzo?: string }> }>
      /** Avisos (sonido y notificación) activados desde el panel. */
      avisos: Shaped<{ v: 1; sonido: boolean; notificaciones: boolean }>
      /** Vista del panel (árbol simple o escenario) y estilo de los personajes. */
      vista: Shaped<{ v: 1; modo: 'simple' | 'escenario'; personajes: 'gotas' | 'nuevos' }>
      /** Si la sección de modelos del panel está desplegada. */
      modelosAbierto: boolean
      /** Últimas notas del tablero compartido (la copia completa vive en $.store). */
      tablero: Shaped<{ id: string; texto: string; archivos?: string[]; autor: string; agentId?: string; sesion?: string; ts: number }[]>
      /** Si la sección del tablero del panel está desplegada. */
      tableroAbierto: boolean
      /** Ids de agentes que editan un archivo que otro agente activo también editó. */
      colisiones: string[]
      /** Estado de git y GitHub de la carpeta de trabajo (null hasta la primera lectura). */
      github: Shaped<{
        at: number
        esRepo: boolean
        rama?: string
        cambios: number
        adelante: number
        detras: number
        gh: 'ok' | 'sin-gh' | 'sin-auth' | 'sin-pr' | 'error' | 'sin-rama'
        pr?: {
          numero: number
          titulo: string
          url: string
          estado: 'OPEN' | 'CLOSED' | 'MERGED'
          borrador: boolean
          mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
          checks: {
            pasando: number
            fallando: number
            pendientes: number
            total: number
            estado: 'pasando' | 'fallando' | 'pendientes' | 'sin-checks'
          }
        }
      } | null>
      /** Si la sección de GitHub del panel está desplegada. */
      githubAbierto: boolean
      /** Relevo de sesión: fase actual y, si se guardó, cuándo, dónde y si llevaba resumen. */
      relevo: {
        fase: FaseRelevo
        /** Cuándo cambió de fase por última vez (caducidad) o se guardó el relevo. */
        at?: number
        ruta?: string
        completo?: boolean
        /** Token de la petición en curso: solo ella puede pasar a 'guardado'. */
        peticionAt?: number
      }
    }
  }
}
