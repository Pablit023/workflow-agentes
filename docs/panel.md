# Panel de agentes

El panel aparece junto al chat de Claude Code la primera vez que trabaja un agente del workflow. También se abre con `/agentes`.

## Qué muestra

**Ahora**: los agentes que están trabajando, con su modelo, la hora a la que empezaron, su consumo hasta el momento y la tarea que tienen.

**Historial**: los agentes que ya terminaron, del más reciente al más antiguo, con un icono de estado:

| Icono | Estado |
| --- | --- |
| ● | Trabajando |
| ✓ | Completado |
| ✗ | Fallido |
| ■ | Detenido |

**Tokens y coste**: el consumo agrupado por tipo de agente (con cuántas veces se ha lanzado), el total de los agentes y el coste de la sesión completa que calcula Claude Code (incluye la conversación principal).

El panel muestra todos los subagentes de la sesión, no solo los del workflow.

## Cómo se cuentan los tokens

- `↑` es la **entrada**: tokens sin caché + leídos de la caché + escritos en la caché.
- `↓` es la **salida**, incluido el pensamiento.

Se suman al final de cada turno del subagente, con las cifras que devuelve la API.

## Cómo se estima el coste

`hooks/precios.ts` tiene los precios públicos de la API de Anthropic por millón de tokens (consultados el 2026-12-04):

| Modelo | Entrada | Salida | Lectura de caché |
| --- | --- | --- | --- |
| Opus 5.5 | $4 | $20 | $0,20 |
| Sonnet 5.5 | $2 | $10 | $0,10 |
| Haiku 5.5 | $0,10 | $0,50 | $0,01 |

La escritura en caché cuesta 1,25 veces la entrada (caché de 5 minutos) o 2 veces (caché de 1 hora). La tabla incluye también modelos anteriores; si aparece un modelo que no está, se usa el precio del modelo actual de su familia y el panel lo indica.

**Es una estimación.** Con un plan de suscripción, Bedrock, Vertex o precios negociados, lo que pagas es otra cosa. No uses estas cifras para facturar.

Para actualizar los precios, edita la tabla `TABLA` en `hooks/precios.ts` y el test `tests/coste.test.tsx`.
