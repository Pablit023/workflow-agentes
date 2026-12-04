# Panel de agentes

El panel aparece junto al chat de Claude Code la primera vez que trabaja un agente del workflow. También se abre con `/agentes`.

Tiene cuatro secciones, de arriba abajo: **Uso**, **Ahora**, **Historial** y **Tokens y coste**.

El panel muestra todos los subagentes de la sesión, no solo los del workflow.

## Qué muestra

### Uso

La cabecera dice `Uso · HH:MM` con la hora del último repintado. Debajo hay una fila por cada medida:

- **5 h** y **Semana**: el porcentaje del límite de cada ventana y cuánto falta para que reinicie (`reinicia en …`).
- **Gasto**: solo aparece si la suscripción tiene límite de gasto.
- **Contexto**: cuánto ocupa la ventana de contexto de la sesión, con tokens usados y total.

Ejemplo:

```
Uso · 10:02
5 h ━━━━━━────── 52% · reinicia en 3h 10m
Semana ━━━━━━━━━━── 84% · reinicia en 4d 6h
Contexto ━━━━━─────── 41% · 82,0k/200k
```

La barra usa `━` para lo consumido y `─` para lo libre. El color depende del porcentaje:

| Nivel | Desde | Color |
| --- | --- | --- |
| Normal | — | Verde (tema `success`) |
| Aviso | 80 % | Ámbar (tema `warning`) |
| Crítico | 95 % | Rojo (tema `error`) |

Sin datos, la fila sale en gris:

- Los límites solo existen con suscripción y tras la primera respuesta. Hasta entonces la fila dice `Límites · sin datos (solo con suscripción, tras la primera respuesta)`.
- Si Claude Code aún no ha medido el contexto, la fila dice `Contexto · sin datos`.

La sección se refresca cada vez que Claude Code mide la sesión (evento `session.measure`). Mientras haya agentes activos, además, el panel se repinta cada minuto para que las horas y duraciones no se queden congeladas.

### Ahora

Un árbol con el Director arriba y, debajo, los subagentes que trabajan. Cada nodo lleva su propio muñequito, con la herramienta de su rol:

| Rol | Herramienta (SVG) | Glifo en terminal |
| --- | --- | --- |
| Director | Megáfono | » |
| Planificador | Lápiz y papel | ✎ |
| Revisor | Lupa | ⌕ |
| Programador | Portátil | ≡ |
| Tester | Probeta | ∆ |
| Investigador | Libro | ☰ |
| Explorador | Brújula | ⌖ |
| Documentador | Pluma | § |

Cada agente pasa por estas fases:

| Fase | Cuándo | Qué se ve |
| --- | --- | --- |
| Reposo | El Director no tiene trabajo | Sentado en un taburete, con una `z`. Gris. |
| Llegando | Los primeros 1,5 s tras lanzarse | Un sobre baja hasta la mano. |
| Trabajando | Mientras trabaja | Mueve su herramienta. |
| Preguntando | El informe hace una pregunta | Mano levantada y un `?` violeta (`#8B5CF6`). El nombre pasa a `? Nombre · pregunta: …`. |
| Entregando | Durante 2,5 s tras terminar | Un avión de papel y un check. El nombre pasa a `→ Nombre · entregado ✓ · 1m 12s`. |

Un agente fallido o detenido desaparece del árbol al momento y pasa al Historial.

El Director también tiene fases. En reposo sale en gris. Si acaba de entregar, muestra `· entregó ✓ · 1m 12s` (sin "en espera") y conserva su color; pasada la despedida vuelve a gris y `· en espera`. Si ha hecho una pregunta, muestra en violeta `· pregunta: …`.

#### Cómo se dibuja en cada superficie

- **Terminal**: cada nodo son dos líneas de texto de 7 columnas. Estas son las figuras de cada fase (ejemplo con Programador y Director):

```
reposo      llegando    trabajando  preguntando entregando
(-_-)z      (•_•)⊠      (•_•)       [•o•]?      (^‿^)
 ╯▂╰        /█\         /█\≡        \█          /█\→✓
```

  Las figuras están en `hooks/caras.ts`. Los iconos son de una sola celda y sin variante emoji (nada de ✉, ✈ ni ⌨, que algunas terminales dibujan a doble ancho), así que no descuadran las ramas.

- **Escritorio, VS Code y móvil**: cada muñequito es un SVG de 32 px animado con CSS (solo `transform` y `opacity`). En escritorio, al pasar el ratón aparece la tarea del agente. En VS Code el SVG se muestra como imagen, así que no tiene ese tooltip; el texto alternativo sí está.
- Con `prefers-reduced-motion` las animaciones se apagan y cada muñequito queda en su postura.

### Historial

Los agentes que ya terminaron, del más reciente al más antiguo, con un icono de estado:

| Icono | Estado |
| --- | --- |
| ✓ | Completado |
| ✗ | Fallido |
| ■ | Detenido |
| ? | Pregunta (ver [Qué cuenta como pregunta](#qué-cuenta-como-pregunta)) |

Un agente que termina con una pregunta aparece aquí con `?`. Mientras la pregunta siga vigente, también sale en el árbol.

### Tokens y coste

El consumo agrupado por tipo de agente (con cuántas veces se ha lanzado), el total de los agentes y el coste de la sesión completa que calcula Claude Code (incluye la conversación principal).

## Qué cuenta como pregunta

Un subagente que termina con estado `completed` pasa a la fase **preguntando** si su informe cumple una de estas reglas:

- Su primera línea útil, sin adornos de markdown (`#`, `>`, `**`, `_`), empieza por `PREGUNTA`, `PREGUNTAS`, `QUESTION` o `QUESTIONS` en mayúsculas.
- Su primera línea es un encabezado que es exactamente `Pregunta(s)` o `Question(s)` (`## Preguntas`, `# Questions`, con `:` y texto detrás si se quiere; `## Preguntas frecuentes` no cuenta).
- Su primera línea, sin adornos, empieza por `Falta información` (también `FALTA INFORMACIÓN` o sin tilde). Es lo que devuelven los subagentes del plugin cuando necesitan preguntar. `No falta información` no cuenta.
- Es un informe del Director y su última sección es el encabezado `## Pregunta para el usuario`. En el informe de cualquier otro agente, o con otro encabezado detrás, no cuenta.

La pregunta que muestra el panel es el texto de esa línea, sin la marca, o la primera línea no vacía bajo el encabezado (en `Falta información`, lo que sigue a los dos puntos). Se recorta a 160 caracteres.

```
PREGUNTA: ¿Quieres que el cambio también toque la API pública?
```

Muestra `? Tester · pregunta: ¿Quieres que el cambio también toque la API pública?`.

Una pregunta sigue visible hasta que pasa una de estas cosas:

- Si la lanzó otro agente, el padre lanza otro hijo después de la pregunta o termina.
- Si la lanzó la conversación principal (no tiene padre), no hay padre que vigilar: solo caduca.
- Pasan **30 minutos** sin que pase nada de lo anterior.

El Director funciona igual: su pregunta sigue en la raíz hasta que arranca otro Director o pasan 30 minutos.

Un informe que no sigue ninguno de estos formatos no se detecta como pregunta.

## Cómo se dibuja "Ahora"

- **★ Director** va siempre arriba. Si hay un director trabajando, sale en su color, con modelo, hora de inicio y consumo. Debajo va su tarea.
- Si no hay ningún director trabajando, la raíz sale en gris con `· en espera`, o con `· entregó ✓ · duración` / `· pregunta: …` si acaba de hacer algo.
- Si hay varios directores activos, muestra `×N` y los datos del más reciente.
- Debajo, con ramas `├─`, `└─` y `│`, van los subagentes que trabajan, los que acaban de entregar y las preguntas vigentes. Cada uno tiene su muñequito, su icono y su color, modelo, hora de inicio, consumo y una línea con su tarea.

Un subagente aparece al lanzarse y, al terminar, se queda 2,5 s en la fase entregando antes de pasar al Historial.

Ejemplo de texto, con un Planificador y un Programador que lanza un Tester:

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

El muñequito va a la izquierda de cada fila, así que el dibujo real es más ancho que este ejemplo.

### Dónde cuelga cada subagente

- Cuelga de su padre si este es otro subagente que también está trabajando. Así salen los nietos anidados.
- En cualquier otro caso cuelga de la raíz:
  - si se lanzó desde la conversación principal (no tiene padre), aunque la raíz esté gris;
  - si su padre es un director;
  - si su padre ya terminó.
- Si hay un ciclo entre padres, los agentes implicados cuelgan de la raíz.

### Iconos y colores

| Tipo | Icono | Color (terminal) | Color (SVG) |
| --- | --- | --- | --- |
| Director | ★ | Tema `claude` | `#D97757` |
| Planificador | ◆ | `#5B8DEF` | `#5B8DEF` |
| Revisor | ◎ | `#B07CE8` | `#B07CE8` |
| Programador | λ | `#3FB68B` | `#3FB68B` |
| Tester | ▲ | `#E0A030` | `#E0A030` |
| Investigador | ◈ | `#E06C9F` | `#E06C9F` |
| Explorador | ◐ | `#3BB8C4` | `#3BB8C4` |
| Documentador | ¶ | `#9AA5B1` | `#9AA5B1` |
| Otro (p. ej. `general-purpose`) | • | Color de texto normal | `#6B7280` |

Los iconos son de una sola celda, no emojis. Así se pueden colorear y no descuadran las ramas en las terminales de Windows. Para cambiarlos o cambiar los colores, edita la tabla `ESTILOS` en `hooks/register.tsx` (y `COLOR_SVG` en `hooks/dibujo.ts` para los muñequitos).

### Limitaciones

- En terminales con ancho de carácter "wide" para ambiguos (locales CJK), los símbolos pueden desalinear las ramas y las figuras.
- En terminales de 16 colores, los colores hex se aproximan al más cercano.
- Un agente que muera sin informar de su final puede quedarse en "trabajando" en el árbol. Es el mismo comportamiento que tenía antes el panel.
- Las preguntas dependen del formato del informe. Si el subagente no empieza con `PREGUNTA` o `Falta información` o no usa el encabezado, el panel lo muestra como completado.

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

El panel está en `hooks/register.tsx`, con la lógica repartida en módulos puros (sin motor):

| Archivo | Qué hace |
| --- | --- |
| `hooks/register.tsx` | Eventos, estado y dibujo del panel. Exporta `construirArbol` (quién cuelga de quién) y `lineasArbol` (prefijos de dibujo). |
| `hooks/fases.ts` | Fase de cada agente según el tiempo (`faseAgente`), vigencia de las preguntas y constantes de duración. |
| `hooks/preguntas.ts` | Detecta si un informe es una pregunta (`esPregunta`) y saca su texto (`extraerPregunta`). |
| `hooks/caras.ts` | Figuras de texto de dos líneas para la terminal (`figuraTexto`). |
| `hooks/dibujo.ts` | Muñequitos SVG por rol y fase (`personajeSvg`) y su texto alternativo. |
| `hooks/uso.ts` | Filas de la sección Uso, barras y niveles de color (`filasUso`, `barra`). |
| `hooks/precios.ts` | Tabla de precios y cálculo del coste estimado. |

Los tests están en `tests/`:

- `arbol.test.tsx`: colgado de los agentes y prefijos del árbol.
- `preguntas.test.tsx`: detección y texto de las preguntas.
- `fases.test.tsx`: fases, vigencia de las preguntas y transcurrido.
- `uso.test.tsx`: filas de Uso, niveles y reinicios.
- `caras.test.tsx` y `dibujo.test.tsx`: figuras de texto y SVG.
- `visual.test.tsx`: qué se dibuja en cada superficie (terminal y SVG en escritorio, VS Code y móvil).
- `coste.test.tsx`: precios y costes.
- `panel.test.tsx`: el panel completo.
