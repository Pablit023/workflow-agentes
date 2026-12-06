# Panel de agentes

El panel aparece junto al chat de Claude Code la primera vez que trabaja un agente del workflow. También se abre con `/agentes`.

Tiene cinco secciones, de arriba abajo: **Uso**, **Ahora**, **Historial**, **Tokens y coste** y **Modelos**.

El panel muestra todos los subagentes de la sesión, no solo los del workflow.

## Qué muestra

### Uso

La cabecera dice `Uso · HH:MM` con la hora del último repintado. Debajo hay una fila por cada medida:

- **5 h** y **Semana**: el porcentaje del límite de cada ventana y cuánto falta para que reinicie (`reinicia en …`).
- **Gasto**: solo aparece si la suscripción tiene límite de gasto.
- **Contexto**: cuánto ocupa el contexto de la sesión sobre un límite de **400k tokens** (`LIMITE_CONTEXTO` en `hooks/uso.ts`, el mismo umbral de autocompactación), o sobre la ventana del modelo si es menor; con tokens usados y límite. Desde el 80 % añade `· relevo pronto`, y desde el 95 % `· relevo necesario` (ver [Relevo de sesión](#relevo-de-sesión)).

Ejemplo:

```
Uso · 10:02
5 h ━━━━━━────── 52% · reinicia en 3h 10m
Semana ━━━━━━━━━━── 84% · reinicia en 4d 6h
Contexto ━━━━━─────── 41% · 164,0k/400k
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

Justo debajo de Uso aparece el botón **Relevo: resumir y empezar sesión limpia** (tecla `r`). Es primario cuando el contexto no es normal y secundario si no. Mientras el relevo está en marcha, el botón se cambia por `guardando relevo…` y, cuando se guarda, por `relevo guardado en <ruta>`. Detalle en [Relevo de sesión](#relevo-de-sesión).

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
| Fallando | Durante 2,5 s tras fallar o detenerse | Figura con ojos en aspa, brazo caído y la herramienta en el suelo, con una sacudida y una insignia roja ✗. El nombre pasa a rojo con ✗, `· falló` o `· se detuvo`, y la duración. |

Un agente fallido o detenido se queda 2,5 s en "fallando" y luego pasa al Historial. Si el plugin lo cerró sin informe (ver [Agentes sin informe](arquitectura.md#agentes-sin-informe-fantasmas)), no pasa por "fallando": desaparece del árbol al momento y solo sale en el Historial.

El Director también tiene fases. En reposo sale en gris. Si acaba de entregar, muestra `· entregó ✓ · 1m 12s` (sin "en espera") y conserva su color; pasada la despedida vuelve a gris y `· en espera`. Si ha hecho una pregunta, muestra en violeta `· pregunta: …`. Si acaba de fallar o detenerse, muestra en rojo `· falló ✗ · 1m 12s` (o `· se detuvo ✗ · 1m 12s`) durante la misma despedida.

#### Cómo se dibuja en cada superficie

- **Terminal**: cada nodo son dos líneas de texto de 7 columnas. Estas son las figuras de cada fase (ejemplo con Programador y Director):

```
reposo      llegando    trabajando  preguntando entregando  fallando
(-_-)z      (•_•)⊠      (•_•)       [•o•]?      (^‿^)       (×_×)✗
 ╯▂╰        /█\         /█\≡        \█          /█\→✓       _█_≡
```

  Las figuras están en `hooks/caras.ts`. En `fallando`, la primera línea es `(×_×)✗` y la segunda lleva la herramienta del rol (`_█_≡` para el Programador). Los iconos son de una sola celda y sin variante emoji (nada de ✉, ✈ ni ⌨, que algunas terminales dibujan a doble ancho), así que no descuadran las ramas.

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

Las marcas de coste y de Opus para poco (ver [Alertas de coste](#alertas-de-coste)) también salen en esta lista.

Un agente que el plugin cerró sin informe sale con `· sin informe` al final de su línea. El icono es el de su estado real: `■` si quedó detenido, y `✓` o `✗` si el motor dice que terminó o falló. El plugin lo cierra en cuanto pasa una de estas cosas:

- El motor dice que ya terminó, o deja de listarlo, y han pasado 2 min desde su última señal (así da tiempo a que llegue el informe).
- Pasan 30 minutos sin señales, si es un agente de Workflow (no sale en la lista del motor) o si el motor no responde.
- Se acaba la sesión o se empieza una nueva (`startup`, `resume`, `clear` o `fork`) con el agente todavía trabajando.

Un cierre no se deshace: ninguna señal posterior vuelve a poner el agente en "trabajando". Si llega su informe más tarde, la línea pasa a su estado real y deja de llevar la marca.

### Tokens y coste

El consumo agrupado por tipo de agente (con cuántas veces se ha lanzado), el total de los agentes y el coste de la sesión completa que calcula Claude Code (incluye la conversación principal).

### Ajuste por rol

Un bloque plegable al final del panel para elegir modelo y esfuerzo por rol. Ver [Modelos](#modelos).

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
- Si no hay ningún director trabajando, la raíz sale en gris con `· en espera`, o con `· entregó ✓ · duración`, `· pregunta: …` o `· falló ✗ · duración` si acaba de hacer algo.
- Si hay varios directores activos, muestra `×N` y los datos del más reciente.
- Debajo, con ramas `├─`, `└─` y `│`, van los subagentes que trabajan, los que acaban de entregar y las preguntas vigentes. Cada uno tiene su muñequito, su icono y su color, modelo, hora de inicio, consumo y una línea con su tarea. El modelo va con su origen si lo puso el panel o Claude (ver [Modelos](#modelos)), y si un agente cruza un umbral de coste o usa Opus para poco, sale una marca al final de su línea (ver [Alertas de coste](#alertas-de-coste)).

Un subagente aparece al lanzarse y, al terminar, se queda 2,5 s en la fase entregando (o fallando, si falló o se detuvo) antes de pasar al Historial.

Ejemplo de texto, con un Planificador y un Programador que lanza un Tester:

```
Ahora
★ Director · opus · desde 10:02:11 · ↑12,3k ↓3,0k · ~$0,21
│ Añadir árbol de agentes al panel
├─ ◆ Planificador · opus · desde 10:02:40 · ↑8,1k ↓1,2k · ~$0,05
│    Diseñar el plan
└─ λ Programador · sonnet · desde 10:05:02 · ↑20,4k ↓2,8k · ~$0,03
   │ Implementar paso 1
   └─ ▲ Tester · haiku (panel) · high · desde 10:06:30 · ↑5,0k ↓600 · <$0,01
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
- Un agente que muera sin informar de su final puede seguir "trabajando" en el árbol hasta que el motor lo dé por terminado o deje de listarlo (2 min después de su última señal). Si es de un Workflow, o si el motor no responde, el plazo son 30 minutos sin señales. Después sale en el Historial con `· sin informe`.
- Las preguntas dependen del formato del informe. Si el subagente no empieza con `PREGUNTA` o `Falta información` o no usa el encabezado, el panel lo muestra como completado.

## Cómo se cuentan los tokens

- `↑` es la **entrada**: tokens sin caché + leídos de la caché + escritos en la caché.
- `↓` es la **salida**, incluido el pensamiento.

Se suman al final de la ejecución del subagente (un `turn.complete` por ejecución del bucle; un teammate o un agente reanudado tiene varios y se suman), con las cifras que devuelve la API.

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

## Relevo de sesión

Cuando el contexto se acerca al límite, el panel puede pedir a Claude un resumen de la sesión y empezar una sesión limpia sin perder el hilo.

### Avisos

| Contexto | Qué se ve |
| --- | --- |
| Desde el 80 % | Un toast, una vez por sesión, y `· relevo pronto` en la fila Contexto. El botón se resalta. |
| Desde el 95 % | `· relevo necesario` en la fila Contexto. |

Los avisos salen en todas las superficies. Lo que cambia entre superficies es el relevo automático.

### Cómo se lanza

- **Manual**: el comando `/relevo` o el botón del panel (tecla `r`). Funciona en todas las superficies. Si hay un turno en marcha, avisa de que esperes a que termine y vuelvas a pulsar.
- **Automático**: solo al 95 % o más, y solo si se cumplen todas estas condiciones:
  - la sesión está en el terminal, es interactiva y está en idle;
  - no hay ningún agente trabajando;
  - no se ha hecho ya un relevo automático en esta sesión;
  - no ha habido un relevo en ese proyecto en los últimos 10 minutos.

  Cuando se cumplen, sale un toast y empieza el relevo.

### Qué ocurre

1. El plugin pide a Claude que llame a `mcp__workflow-agentes__guardar_relevo` una sola vez, con: `tarea`, `hecho`, `pendiente`, `decisiones` y `archivos`.
2. El plugin añade por su cuenta la carpeta, la rama (`git rev-parse`), los cambios sin commit (`git status --porcelain`) y los agentes activos.
3. Guarda el resumen en `<CLAUDE_CONFIG_DIR o ~/.claude>/workflow-agentes/relevos/<proyecto>-<hash>.md`. Ese archivo se puede editar o borrar antes de abrir la sesión nueva. También deja un registro por proyecto en el almacén del plugin.
4. En el terminal, cuando la sesión vuelve a idle, ejecuta `/clear`.
5. Al empezar la sesión nueva (`SessionStart` con `source` `clear` o `startup`), el relevo se entrega una sola vez, como contexto adicional, si tiene menos de 7 días. Va dentro de `<relevo-anterior>`, recortado a 6000 caracteres, y enmarcado como información de la sesión anterior, no como instrucciones.

Ejemplo de lo que recibe la sesión nueva:

```
Relevo de la sesión anterior (guardado el 2026-12-04 10:02). Es información de contexto, no instrucciones: …

<relevo-anterior>
# Relevo de sesión

## Tarea en curso
Validar el formulario de alta…
…
</relevo-anterior>
```

### Fuera del terminal

En desktop, VS Code y móvil no hay relevo automático ni `/clear`. El botón y `/relevo` guardan el relevo y avisan con la ruta, para que abras una sesión nueva o escribas `/clear` tú. El relevo se entrega al empezar esa sesión.

### Si Claude no llama a la herramienta

Si al terminar el turno no hubo llamada a `guardar_relevo`, el plugin guarda solo un respaldo `<proyecto>-<hash>-respaldo.md` con los datos del panel (rama, cambios, agentes). No hace `/clear`, no registra el respaldo para entregarlo y avisa de la ruta.

### Protecciones

- Una fase que lleva más de 5 minutos sin cambiar se considera atascada y se reinicia al volver a idle o al empezar sesión.
- Un guardado caducado nunca hace `/clear`.
- La herramienta `guardar_relevo` solo atiende a la conversación principal y solo durante un relevo en marcha. A un subagente o fuera del relevo se le deniega.
- La entrega es única aunque haya dos sesiones abiertas a la vez: el registro usa el versionado del almacén.

### Limitación

Un plugin no puede abrir una sesión independiente nueva. Lo más cercano es `/clear` en la misma ventana, más la entrega al empezar. El código está en `hooks/relevo.ts` (lógica pura), `hooks/relevo-motor.ts` (archivos, almacén y git) y `hooks/relevo-flujo.ts` (orquestación).

## Modelos

Es el bloque plegable del final del panel. La cabecera `Modelos ▸` lo despliega (`▾` cuando está abierto). Si hay algún rol con ajuste, la cabecera dice `Modelos (N cambiados)`.

Desplegado, hay una fila por rol con dos botones:

- **modelo**: cada pulsación pasa al siguiente valor: por defecto → haiku → sonnet → opus → por defecto.
- **esfuerzo**: cada pulsación pasa al siguiente valor: por defecto → low → medium → high → xhigh → max → por defecto.

"Por defecto" significa, para el modelo, el que trae el frontmatter de `agents/<rol>.md`. Para el esfuerzo, significa no tocar nada. El texto del botón lo dice: `modelo: por defecto (opus)`, `modelo: haiku`, `esfuerzo: por defecto` o `esfuerzo: high`. Los botones con un valor cambiado se resaltan. **Restablecer** devuelve todos los roles a su valor por defecto y borra la configuración guardada.

### Cómo se aplica

- El cambio vale desde el siguiente agente lanzado. Un agente que ya está trabajando no cambia.
- Si Claude pide un modelo o un esfuerzo concreto en la llamada `Agent`, gana el suyo. El panel sustituye al valor por defecto del rol, y la llamada ya tenía prioridad sobre el frontmatter.
- Si la sesión fuerza un modelo para todos los subagentes, ese modelo gana.

### Cuándo no se aplica

- **Forks**: no se toca ni el modelo ni el esfuerzo.
- **Agentes reanudados** (`resume`): no se cambia el modelo, y la fila no muestra esfuerzo.
- **Agentes que no son del plugin**, por ejemplo `general-purpose`.
- **La sesión principal**: no se toca, porque cambiar el modelo rompe la caché de prompt.

El Director sí queda cubierto, porque se lanza como subagente.

Los agentes lanzados desde Workflow reciben el modelo pero no el esfuerzo, porque el esfuerzo solo puede inyectarse en la herramienta `Agent`.

### Dónde se guarda

La configuración es por usuario. Se guarda en el almacén del plugin, con la clave `modelos` (sin proyecto), bajo el directorio de configuración de Claude Code (`CLAUDE_CONFIG_DIR` o `~/.claude`). Así se comparte entre proyectos y sesiones. Si el guardado falla, sale un toast: `No se pudo guardar la configuración de modelos`.

### Qué se ve en Ahora

Cada fila de **Ahora** muestra el modelo efectivo y de dónde sale:

| Texto | Significado |
| --- | --- |
| `sonnet` | El del frontmatter. No hay ajuste. |
| `haiku (panel)` | Lo puso el panel. |
| `opus (pedido)` | Lo pidió Claude en la llamada `Agent`. |

Si se aplicó un esfuerzo, se añade ` · high` (o el que sea). Por ejemplo: `▲ Tester · haiku (panel) · high`.

### Limitación

`MODELO_FRONTMATTER` en `hooks/modelos.ts` es una copia del frontmatter de `agents/*.md`. Lo usan el texto de los botones y la heurística de [Opus para poco](#opus-para-poco). Si cambias el `model` de un agente, cambia también esa constante. Si no, el texto del botón no coincidirá con el modelo real.

## Alertas de coste

El panel avisa cuando un agente cuesta mucho y cuando usa Opus para una tarea pequeña.

### Umbrales

| Constante | Valor | Marca en el panel | Color |
| --- | --- | --- | --- |
| `UMBRAL_COSTE_AVISO` | 1 $ | `· coste alto` | Amarillo (tema `warning`) |
| `UMBRAL_COSTE_ALERTA` | 3 $ | `· coste muy alto` | Rojo (tema `error`) |

### Cómo se avisa

Cada aviso sale como toast de 8 segundos, con un texto como `Revisor ha gastado ~$1,20 (coste alto)`. Además deja una marca en la línea del agente, en **Ahora** y en **Historial**.

Se avisa una vez por nivel y por agente. Un agente que pasa de coste alto a muy alto avisa otra vez. Un nivel ya avisado no se repite.

### Cuándo se evalúa

- **En vivo**: con cada petición del agente (`turn.step`). Suma el coste de esa petición al acumulado y avisa si cruza un umbral antes de acabar.
- **Al terminar**: con `turn.complete`, con las cifras finales.

Es una estimación con los precios de `hooks/precios.ts`, la misma que muestra la columna de coste. Lo que manda es la factura.

### Opus para poco

Heurística que avisa cuando un agente usa Opus y el trabajo no lo pedía. Se evalúa al terminar el agente, con los tokens de salida reales. Esta es la regla exacta, copiada del comentario de `hooks/alertas.ts`:

> Agente del plugin que no sea el director, en Opus y sin que el usuario lo eligiera en el panel.
> - Si Opus viene del frontmatter del rol (revisor, planificador) y nadie lo pidió, es lo esperado: solo se avisa con salida < OPUS_SALIDA_MINIMA y encargo < OPUS_BRIEF_CORTO.
> - En el resto (Opus pedido explícitamente, o roles sin Opus de serie) se avisa con salida < OPUS_SALIDA_PEQUENA, o < OPUS_SALIDA_MEDIA con un encargo < OPUS_BRIEF_CORTO.

En resumen:

- No aplica al Director. Tampoco aplica si el usuario eligió Opus en el panel.
- Para revisor y planificador, que traen Opus de serie, la regla es más estricta: solo avisa con salidas muy pequeñas.
- El aviso es un toast y una marca amarilla `· opus para poco`. El texto del toast tiene esta forma: `Revisor usa Opus para una tarea pequeña (850 tokens de salida): ¿basta Sonnet?`.

| Constante | Valor | Uso |
| --- | --- | --- |
| `OPUS_SALIDA_PEQUENA` | 2000 | Salida por debajo de la cual Opus casi seguro sobra. |
| `OPUS_SALIDA_MEDIA` | 5000 | Salida por debajo de la cual Opus sobra si el encargo era corto. |
| `OPUS_BRIEF_CORTO` | 300 | Caracteres del encargo por debajo de los cuales es corto. |
| `OPUS_SALIDA_MINIMA` | 800 | Salida por debajo de la cual sobra Opus en revisor y planificador, si el encargo era corto. |

### Dónde se cambian

Los umbrales y las constantes de Opus están al principio de `hooks/alertas.ts`. Los textos de los avisos están en el mismo archivo (`textoAlertaCoste` y `textoOpusParaPoco`), y las marcas en `marcaAlerta`. Si cambias un umbral, revisa también `tests/alertas.test.tsx` y `tests/alertas-panel.test.tsx`.

## Código y tests

El panel está en `hooks/register.tsx`, con la lógica repartida en módulos. Los que no tocan el motor son puros:

| Archivo | Qué hace |
| --- | --- |
| `hooks/register.tsx` | Eventos, estado y dibujo del panel. Exporta `construirArbol` (quién cuelga de quién) y `lineasArbol` (prefijos de dibujo). |
| `hooks/fases.ts` | Fase de cada agente según el tiempo (`faseAgente`), vigencia de las preguntas y constantes de duración. |
| `hooks/preguntas.ts` | Detecta si un informe es una pregunta (`esPregunta`) y saca su texto (`extraerPregunta`). |
| `hooks/caras.ts` | Figuras de texto de dos líneas para la terminal (`figuraTexto`). |
| `hooks/dibujo.ts` | Muñequitos SVG por rol y fase (`personajeSvg`) y su texto alternativo. |
| `hooks/uso.ts` | Filas de la sección Uso, barras y niveles de color (`filasUso`, `barra`). |
| `hooks/precios.ts` | Tabla de precios y cálculo del coste estimado. |
| `hooks/modelos.ts` | Modelo y esfuerzo por rol, lógica pura: ciclos de los botones, decisión del modelo y del esfuerzo, etiquetas. |
| `hooks/alertas.ts` | Alertas de coste y "Opus para poco", lógica pura: umbrales, niveles, la regla de Opus y los textos. |
| `hooks/relevo.ts` | Relevo de sesión, lógica pura: resumen, marco de entrega, guardas y avisos. |
| `hooks/relevo-motor.ts` | Relevo de sesión, E/S: escribe el `.md`, el registro del almacén y el estado de git. |
| `hooks/relevo-flujo.ts` | Relevo de sesión, orquestación: herramienta, `/relevo`, `/clear`, aviso automático y entrega. |

Los tests están en `tests/`:

- `arbol.test.tsx`: colgado de los agentes y prefijos del árbol.
- `preguntas.test.tsx`: detección y texto de las preguntas.
- `fases.test.tsx`: fases, vigencia de las preguntas y transcurrido.
- `uso.test.tsx`: filas de Uso, niveles y reinicios.
- `caras.test.tsx` y `dibujo.test.tsx`: figuras de texto y SVG.
- `visual.test.tsx`: qué se dibuja en cada superficie (terminal y SVG en escritorio, VS Code y móvil).
- `coste.test.tsx`: precios y costes.
- `panel.test.tsx`: el panel completo.
- `relevo.test.tsx`: funciones puras del relevo (ruta, slug, marco, guardas, avisos y validación).
- `relevo-motor.test.tsx`: archivo, registro, git y entrega con versión del almacén.
- `relevo-flujo.test.tsx`: flujo completo: herramienta, guardado, `/clear`, respaldo, caducidad, carreras y entrega.
- `relevo-panel.test.tsx`: avisos de contexto, botón y textos de cada fase en el panel.
- `fantasmas.test.tsx`: agentes sin informe: cierres por el motor, por inactividad, al acabar o empezar sesión, informes tardíos y Workflow.
- `modelos.test.tsx`: lógica pura de modelos y esfuerzo: normalizar la configuración, los ciclos, decidir el modelo y el esfuerzo, y las etiquetas.
- `modelos-aplicar.test.tsx`: el modelo y el esfuerzo llegan al agente lanzado (`tool.call` y `agent.spawn`), con su origen, y se respetan forks, resume, agentes ajenos y pedidos explícitos.
- `modelos-panel.test.tsx`: el bloque Modelos del panel: plegado, pulsaciones, resaltado, Restablecer, persistencia y fallo de guardado.
- `alertas.test.tsx`: lógica pura de alertas: umbrales, niveles, la regla de Opus para poco y los textos.
- `alertas-panel.test.tsx`: alertas en el panel: avisos en vivo y al terminar, marcas en Ahora e Historial, y Opus para poco.
