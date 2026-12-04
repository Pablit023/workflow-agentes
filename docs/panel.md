# Panel de agentes

El panel aparece junto al chat de Claude Code la primera vez que trabaja un agente del workflow. También se abre con `/agentes`.

## Qué muestra

**Ahora**: un árbol con los agentes que están trabajando. El Director va arriba y los subagentes cuelgan de él.

**Historial**: los agentes que ya terminaron, del más reciente al más antiguo, con un icono de estado:

| Icono | Estado |
| --- | --- |
| ✓ | Completado |
| ✗ | Fallido |
| ■ | Detenido |

**Tokens y coste**: el consumo agrupado por tipo de agente (con cuántas veces se ha lanzado), el total de los agentes y el coste de la sesión completa que calcula Claude Code (incluye la conversación principal).

El panel muestra todos los subagentes de la sesión, no solo los del workflow.

## Cómo se dibuja "Ahora"

- **★ Director** va siempre arriba. Si hay un director trabajando, sale en su color, con modelo, hora de inicio y consumo. Debajo va su tarea.
- Si no hay ningún director trabajando, la raíz sale en gris con `· en espera`.
- Si hay varios directores activos, muestra `×N` y los datos del más reciente.
- Debajo, con ramas `├─`, `└─` y `│`, van los subagentes que están trabajando. Cada uno tiene su icono y su color, modelo, hora de inicio, consumo y una línea con su tarea.
- Un subagente aparece al lanzarse y desaparece del árbol al terminar. Pasa al Historial.

Ejemplo, con un Planificador y un Programador que lanza un Tester:

```
Ahora
★ Director · opus · desde 10:02:11 · ↑12,3k ↓3,0k · ~$0,21
│ Añadir árbol de agentes al panel
├─ ◆ Planificador · opus · desde 10:02:40 · ↑8,1k ↓1,2k · ~$0,05
│    Diseñar el plan
└─ λ Programador · sonnet · desde 10:05:02 · ↑20,4k ↓2,8k · ~$0,03
   │ Implementar paso 1
   └─ ▲ Tester · sonnet · desde 10:06:30 · ↑5,0k ↓600 · <$0,01
        Escribir tests del árbol
```

El formato del consumo es el mismo que en el resto del panel: `↑` entrada, `↓` salida y el coste estimado.

### Dónde cuelga cada subagente

- Cuelga de su padre si este es otro subagente que también está trabajando. Así salen los nietos anidados.
- En cualquier otro caso cuelga de la raíz:
  - si se lanzó desde la conversación principal (no tiene padre), aunque la raíz esté gris;
  - si su padre es un director;
  - si su padre ya terminó.
- Si hay un ciclo entre padres, los agentes implicados cuelgan de la raíz.

### Iconos y colores

| Tipo | Icono | Color |
| --- | --- | --- |
| Director | ★ | Tema `claude` |
| Planificador | ◆ | `#5B8DEF` |
| Revisor | ◎ | `#B07CE8` |
| Programador | λ | `#3FB68B` |
| Tester | ▲ | `#E0A030` |
| Investigador | ◈ | `#E06C9F` |
| Explorador | ◐ | `#3BB8C4` |
| Documentador | ¶ | `#9AA5B1` |
| Otro (p. ej. `general-purpose`) | • | Color de texto normal |

Los iconos son de una sola celda, no emojis. Así se pueden colorear y no descuadran las ramas en las terminales de Windows. Para cambiarlos o cambiar los colores, edita la tabla `ESTILOS` en `hooks/register.tsx`.

### Limitaciones

- En terminales con ancho de carácter "wide" para ambiguos (locales CJK), los símbolos pueden desalinear las ramas.
- En terminales de 16 colores, los colores hex se aproximan al más cercano.
- Un agente que muera sin informar de su final puede quedarse en "trabajando" en el árbol. Es el mismo comportamiento que tenía antes el panel.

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

## Código y tests

La lógica del árbol está en `hooks/register.tsx` como funciones puras: `construirArbol` decide quién cuelga de quién y `lineasArbol` aplana el árbol con sus prefijos de dibujo. Sus tests están en `tests/arbol.test.tsx`.
