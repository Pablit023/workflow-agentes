# Panel de agentes

El panel se abre solo al empezar cada sesión (arranque, `/clear`, `resume` o `fork`) y la primera vez que trabaja un agente del workflow. También se abre con `/agentes`. Las recargas del plugin no lo reabren, así que si lo cierras sigue cerrado hasta la siguiente sesión. Para que no se abra al empezar, desactiva `abrirPanelAlEmpezar` en `/config`.

En la app de escritorio el panel aún no está conectado al empezar la sesión: queda abierto sin dibujar y aparece en cuanto se conecta. En un terminal estrecho (menos de 144 columnas, o 110 si ya lo abriste antes) espera a que lo abras con `/agentes` o a que el terminal se ensanche.

Tiene ocho secciones, de arriba abajo: **Uso**, **Ahora**, **Historial**, **Tokens y coste** (con el ahorro frente a Opus), **GitHub**, **Tablero**, **Modelos** y **Avisos**. **GitHub**, **Tablero** y **Modelos** son bloques plegables.

El panel muestra todos los subagentes de la sesión, no solo los del workflow.

## Qué muestra

Orden de las secciones y sus subsecciones:

1. Uso (con el botón de relevo y el de informe justo debajo).
2. Ahora.
3. Historial.
4. Tokens y coste.
5. GitHub (plegable).
6. Tablero (plegable, ver [Tablero compartido](#tablero-compartido)).
7. Modelos (plegable, ver [Ajuste por rol](#ajuste-por-rol)).
8. Avisos del equipo (fila fija al final).

### Uso

La cabecera dice `Uso · HH:MM` con la hora del último repintado. Debajo hay una fila por cada medida:

- **5 h** y **Semana**: el porcentaje del límite de cada ventana y cuánto falta para que reinicie (`reinicia en …`).
- **Gasto**: solo aparece si la suscripción tiene límite de gasto.
- **Contexto**: cuánto ocupa el contexto de la sesión sobre un límite de **400k tokens** por defecto (ajuste `limiteContexto`, ver [Ajustes](#ajustes); conviene igualarlo al umbral de autocompactación), o sobre la ventana del modelo si es menor; con tokens usados y límite. Desde el 80 % (`umbralAvisoPct`) añade `· relevo pronto`, y desde el 95 % (`umbralRelevoPct`) `· relevo necesario` (ver [Relevo de sesión](#relevo-de-sesión)).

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

Los 80 % y 95 % son los de los límites de 5 h y de la semana, y no cambian. En la fila Contexto, los umbrales son `umbralAvisoPct` y `umbralRelevoPct` (ver [Ajustes](#ajustes)).

Sin datos, la fila sale en gris:

- Los límites solo existen con suscripción y tras la primera respuesta. Hasta entonces la fila dice `Límites · sin datos (solo con suscripción, tras la primera respuesta)`.
- Si Claude Code aún no ha medido el contexto, la fila dice `Contexto · sin datos`.

La sección se refresca cada vez que Claude Code mide la sesión (evento `session.measure`). Mientras haya agentes activos, además, el panel se repinta cada minuto para que las horas y duraciones no se queden congeladas.

Justo debajo de Uso aparece el botón **Relevo: resumir y empezar sesión limpia** (tecla `r`). Es primario cuando el contexto no es normal y secundario si no. Mientras el relevo está en marcha, el botón se cambia por `guardando relevo…` y, cuando se guarda, por `relevo guardado en <ruta>`. Detalle en [Relevo de sesión](#relevo-de-sesión).

Debajo del de relevo está el botón **Informe: guardar historial en Markdown**. Ver [Informe del historial](#informe-del-historial).

### Ahora

Tiene dos vistas, que se cambian con el botón **Vista** de su cabecera:

- **Escenario** (por defecto): tarjetas grandes con personajes animados y los mensajes que se pasan los agentes. Ver [Vista de escenario](#vista-de-escenario).
- **Simple**: el árbol de siempre, descrito a continuación.

En el terminal no hay SVG: se ve siempre el árbol de texto y no salen los botones.

La vista simple es un árbol con el Director arriba y, debajo, los subagentes que trabajan. Cada nodo lleva su propio muñequito, con la herramienta de su rol:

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

- **Escritorio, VS Code y móvil** (vista simple): cada muñequito es un SVG de 32 px animado con CSS (solo `transform` y `opacity`). En escritorio, al pasar el ratón aparece la tarea del agente. En VS Code el SVG se muestra como imagen, así que no tiene ese tooltip; el texto alternativo sí está.
- Con `prefers-reduced-motion` las animaciones se apagan y cada muñequito queda en su postura.

### Vista de escenario

Un solo dibujo SVG, interactivo (al pasar el ratón por una tarjeta sale el nombre y la tarea). Ocupa todo el ancho del panel y no tiene fondo propio, así que se ve sobre el del panel, como la vista simple. Se adapta al ancho: de 2 tarjetas por fila en un panel estrecho a 6 en uno muy ancho (más o menos una columna por cada 240 px, para que la letra se lea), y se vuelve a dibujar cuando el panel cambia de ancho.

- **Tarjetas**: Claude (la conversación principal) va siempre la primera. Detrás van los Directores y el resto de agentes visibles, por orden de llegada, tantas por fila como quepan. Cada tarjeta lleva:
  - arriba, el modelo y unos puntos con el esfuerzo;
  - una insignia de estado arriba a la derecha: tres puntos mientras trabaja, `?` violeta si pregunta, check verde si entregó, aspa roja si falló y triángulo ámbar `!` si edita un archivo que otro agente activo también editó;
  - el personaje grande en su pose, el nombre en mayúsculas y la tarea (o la pregunta);
  - abajo, una barra (con brillo mientras trabaja, verde al entregar, roja al fallar, violeta al preguntar) y el tiempo.
- **Claude** cambia según la sesión: trabaja mientras responde, pregunta cuando espera tu respuesta y se queda quieto entre mensajes.
- **Mensajes en vuelo**:
  - un sobre vuela de quien da el encargo al agente durante sus primeros 1,5 s;
  - un avión de papel vuelve con el informe durante 2,2 s al entregar;
  - un bocadillo violeta con `?` va y viene mientras la pregunta sigue vigente;
  - un pósit vuela de la tarjeta del autor al tablero cuando se escribe una nota;
  - una línea discontinua y un rayo unen a los que editan el mismo archivo.

  El encargo y el informe van entre el agente y su padre si este también está en escena; si no, con Claude. Las animaciones de una sola vez continúan donde iban aunque el panel se repinte.
- **Tablero**: un corcho con las notas más recientes, tantas como columnas haya (de 2 a 5), cada una con una chincheta del color de su autor. Arriba a la derecha dice cuántas hay en total. La que acaba de llegar aparece con un pequeño salto.
- **En espera**: los roles del equipo que no tienen tarjeta, dormidos y en miniatura.
- Caben 12 tarjetas. Si hay más agentes, la última dice `+N agentes más`.
- Con `prefers-reduced-motion` las animaciones se apagan.

El botón **Personajes** elige el estilo:

| Rol | Gotas (accesorio) | Nuevos (silueta) |
| --- | --- | --- |
| Claude | Cascos con micro | Bocadillo de conversación con un destello |
| Director | Gorra de mando con estrella | Cápsula alta con gorra |
| Planificador | Lápiz en la cabeza | Hexágono con lápiz |
| Programador | Gorra hacia atrás | Monitor con `>_` |
| Tester | Gafas de laboratorio | Matraz con burbujas |
| Revisor | Gafas y pajarita | Búho con gafas |
| Investigador | Salacot | Detective con sombrero |
| Explorador | Linterna frontal | Bolita con periscopio y luz |
| Documentador | Boina | Libro abierto con pluma |

Las dos preferencias se guardan en el almacén del plugin con la clave `vista` (`{ v: 1, modo, personajes }`) y valen para todos los proyectos y sesiones. Si el guardado falla, sale el toast `No se pudo guardar la preferencia de vista` y el panel conserva el cambio hasta que se cierre la sesión.

Los colores del escenario son los de la tabla de [Iconos y colores](#iconos-y-colores), salvo Claude (`#D97757`), Director (`#F2C14E`), Tester (`#E8833A`) y Documentador (`#D4A373`), que cambian para distinguirse mejor en las tarjetas.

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
- Pasan 30 minutos sin señales (ajuste `inactividadFantasmasMin`, ver [Ajustes](#ajustes)), si es un agente de Workflow (no sale en la lista del motor) o si el motor no responde.
- Se acaba la sesión o se empieza una nueva (`startup`, `resume`, `clear` o `fork`) con el agente todavía trabajando.

Un cierre no se deshace: ninguna señal posterior vuelve a poner el agente en "trabajando". Si llega su informe más tarde, la línea pasa a su estado real y deja de llevar la marca.

### Tokens y coste

El consumo agrupado por tipo de agente (con cuántas veces se ha lanzado), el total de los agentes y el coste de la sesión completa que calcula Claude Code (incluye la conversación principal).

Debajo de **Total agentes** sale una línea con el ahorro frente a hacer todo con Opus. Ver [Ahorro estimado](#ahorro-estimado).

### GitHub

Un bloque plegable entre **Tokens y coste** y **Modelos**, plegado por defecto. Se eligió plegable y no pestañas para que **Ahora** se vea siempre, y por coherencia con **Modelos**. Detalle en [GitHub en el panel](#github-en-el-panel).

La cabecera resume el estado en una línea:

```
GitHub · feat/33-notificaciones-github-ahorro · 3 sin commit · PR #40 ✓ ▸
```

Desplegado, muestra la rama, la PR, sus checks, si se puede fusionar y la hora de la última lectura.

### Ajuste por rol

Un bloque plegable entre **GitHub** y **Avisos** para elegir modelo y esfuerzo por rol. Ver [Modelos](#modelos).

### Avisos del equipo

Una fila fija al final del panel, siempre visible, con dos botones: **Sonido** y **Notificaciones**. Detalle en [Avisos y sonido](#avisos-y-sonido).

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
★ Director · sonnet · desde 10:02:11 · ↑12,3k ↓3,0k · ~$0,21
│ Añadir árbol de agentes al panel
├─ ◆ Planificador · sonnet · desde 10:02:40 · ↑8,1k ↓1,2k · ~$0,05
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

Los umbrales son `umbralAvisoPct` (80 % por defecto) y `umbralRelevoPct` (95 % por defecto). Si el de relevo no es mayor que el de aviso, la pareja vuelve a 80 y 95.

| Contexto | Qué se ve |
| --- | --- |
| Desde `umbralAvisoPct` | Un toast, una vez por sesión, y `· relevo pronto` en la fila Contexto. El botón se resalta. |
| Desde `umbralRelevoPct` | `· relevo necesario` en la fila Contexto. |

Los avisos salen en todas las superficies. Lo que cambia entre superficies es el relevo automático.

### Cómo se lanza

- **Manual**: el comando `/relevo` o el botón del panel (tecla `r`). Funciona en todas las superficies. Si hay un turno en marcha, avisa de que esperes a que termine y vuelvas a pulsar.
- **Automático**: solo al `umbralRelevoPct` o más (95 % por defecto), solo con `relevoAutomatico` activo, y solo si se cumplen todas estas condiciones:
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

En la app de escritorio y en VS Code, Claude Code arranca por el SDK y el panel se conecta después, así que al empezar la sesión `$.session.surfaces()` todavía está vacío. Para saber si hay una persona delante, la entrega mira también `CLAUDE_CODE_ENTRYPOINT` (`cli`, `claude-desktop` o `claude-vscode`) y `CLAUDE_CODE_SESSION_ATTENDED=1`. Un `claude -p` o un script del SDK no cumplen nada de eso y dejan el relevo pendiente para la siguiente sesión.

Por la misma razón, si el relevo se entrega antes de que haya superficie, el aviso "Relevo de la sesión anterior cargado" queda en espera y sale una sola vez, con lo primero que llegue: la conexión del panel (`session.attach`) o el primer mensaje del usuario. El aviso en espera se guarda también en el almacén, así que una recarga del plugin no lo pierde. Solo sale en la sesión en la que se entregó el relevo.

El almacén guarda en `relevo-aviso:<hash>` el diagnóstico del aviso: `{ sesion, texto?, at, conexiones, mostrado? }`. `texto` está mientras el aviso espera. `conexiones` son las últimas cinco superficies que se conectaron, con su hora. `mostrado` dice por dónde salió (`inmediato`, `attach` o `prompt`), cuándo y con qué superficies.

Cada intento de entrega anota su resultado en el almacén, en `relevo-entrega:<hash>`: `{ motivo, source, superficies, entrada, at }`. El `motivo` es `entregado`, `sin-persona`, `sin-relevo`, `origen` (un `resume`, `compact` o `fork`), `caducado`, `ya-entregado` o `error`. Sirve para saber por qué no llegó un relevo.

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

Es el bloque plegable que va entre GitHub y Avisos. La cabecera `Modelos ▸` lo despliega (`▾` cuando está abierto). Si hay algún rol con ajuste, la cabecera dice `Modelos (N cambiados)`.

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

Esta configuración no es la de [Ajustes](#ajustes). Los ajustes de `/config` van en `userConfig` de `plugin.json`, y el modelo y el esfuerzo por rol van en el almacén, como se ha dicho.

### Qué se ve en Ahora

Cada fila de **Ahora** muestra el modelo efectivo y de dónde sale:

| Texto | Significado |
| --- | --- |
| `sonnet` | El del frontmatter. No hay ajuste. |
| `haiku (panel)` | Lo puso el panel. |
| `opus (pedido)` | Lo pidió Claude en la llamada `Agent`. |

Si se aplicó un esfuerzo, se añade ` · high` (o el que sea). Por ejemplo: `▲ Tester · haiku (panel) · high`.

### Limitación

`MODELO_FRONTMATTER` en `hooks/modelos.ts` es una copia del frontmatter de `agents/*.md`. Lo usan el texto de los botones y la heurística de [Opus para poco](#opus-para-poco). Si cambias el `model` de un agente, cambia también esa constante. Si no, el texto del botón no coincidirá con el modelo real. La CI lo comprueba con `scripts/comprobar-modelos.mjs` y falla si no coinciden.

## Alertas de coste

El panel avisa cuando un agente cuesta mucho y cuando usa Opus para una tarea pequeña.

### Umbrales

| Constante (valor por defecto) | Ajuste | Valor | Marca en el panel | Color |
| --- | --- | --- | --- | --- |
| `UMBRAL_COSTE_AVISO` | `costeAvisoUsd` | 1 $ | `· coste alto` | Amarillo (tema `warning`) |
| `UMBRAL_COSTE_ALERTA` | `costeAlertaUsd` | 3 $ | `· coste muy alto` | Rojo (tema `error`) |

Los umbrales que se aplican son los del ajuste (ver [Ajustes](#ajustes)). Las constantes son los valores por defecto. La alerta debe ser mayor que el aviso: si no lo es, las dos vuelven a 1 $ y 3 $.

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
> - Si Opus viene del frontmatter del rol (hoy solo el revisor) y nadie lo pidió, es lo esperado: solo se avisa con salida < OPUS_SALIDA_MINIMA y encargo < OPUS_BRIEF_CORTO.
> - En el resto (Opus pedido explícitamente, o roles sin Opus de serie) se avisa con salida < OPUS_SALIDA_PEQUENA, o < OPUS_SALIDA_MEDIA con un encargo < OPUS_BRIEF_CORTO.

En resumen:

- No aplica al Director. Tampoco aplica si el usuario eligió Opus en el panel.
- Para el revisor, que trae Opus de serie (y cualquier rol al que se le ponga Opus en su frontmatter), la regla es más estricta: solo avisa con salidas muy pequeñas.
- El aviso es un toast y una marca amarilla `· opus para poco`. El texto del toast tiene esta forma: `Revisor usa Opus para una tarea pequeña (850 tokens de salida): ¿basta Sonnet?`.

| Constante | Valor | Uso |
| --- | --- | --- |
| `OPUS_SALIDA_PEQUENA` | 2000 | Salida por debajo de la cual Opus casi seguro sobra. |
| `OPUS_SALIDA_MEDIA` | 5000 | Salida por debajo de la cual Opus sobra si el encargo era corto. |
| `OPUS_BRIEF_CORTO` | 300 | Caracteres del encargo por debajo de los cuales es corto. |
| `OPUS_SALIDA_MINIMA` | 800 | Salida por debajo de la cual sobra Opus en los roles que lo traen de serie (revisor), si el encargo era corto. |

### Dónde se cambian

Los umbrales y las constantes de Opus están al principio de `hooks/alertas.ts`. Los textos de los avisos están en el mismo archivo (`textoAlertaCoste` y `textoOpusParaPoco`), y las marcas en `marcaAlerta`. Si cambias un umbral, revisa también `tests/alertas.test.tsx` y `tests/alertas-panel.test.tsx`.

## Ahorro estimado

Debajo de **Total agentes** sale una línea que compara lo que han costado los agentes con lo que habrían costado haciendo lo mismo con Opus:

| Resultado | Texto |
| --- | --- |
| Ahorro de al menos medio céntimo | `Ahorro estimado frente a todo en Opus: $0,12 (38 %)`. En verde. |
| Más caro que Opus | `Coste extra frente a todo en Opus: $0,03 (12 %)`. En gris. |
| Diferencia menor de medio céntimo | `Sin ahorro apreciable frente a Opus`. En gris. |

El porcentaje es el ahorro dividido entre el coste con Opus.

### Cómo se calcula

- Para cada agente, se suma su coste real (`costeUsd`) y se compara con el coste de **sus mismos tokens** (entrada, salida, lectura y escritura de caché) al precio de `claude-opus-5-5`.
- Ese modelo es `MODELO_REFERENCIA` en `hooks/precios.ts`, el modelo actual de la familia Opus.
- Un agente que ya va en Opus 5.5 cuenta con su coste real en las dos sumas.
- Solo cuentan los agentes. El turno principal no entra.
- Si ningún agente tiene un precio conocido, la línea no sale.

### Limitaciones

- Un agente con modelo vacío o sin precio queda fuera de las dos sumas. El texto añade `· sin contar N agente(s) de modelo desconocido`, y el importe lleva `~`.
- El `~` también sale si algún agente usa un precio que se deduce de su familia.
- La escritura de caché se recalcula como caché de 5 minutos. Si el agente usó caché de 1 hora, la cifra puede diferir.

Es una estimación con los precios de `hooks/precios.ts`, la misma que el resto de costes del panel.

## GitHub en el panel

El bloque **GitHub** lee el estado de la carpeta de trabajo con `git` y, si está disponible, con `gh`. No cambia nada en el repo.

### Cabecera

| Texto | Significado |
| --- | --- |
| `GitHub · cargando… ▸` | Aún no hay ninguna lectura. |
| `GitHub · no es un repo git ▸` | La carpeta no es un repo git. |
| `GitHub · <rama> · limpio ▸` | Rama sin cambios sin commit. |
| `GitHub · <rama> · 3 sin commit ▸` | Hay cambios sin commit. |
| `· PR #40 ✓` | La PR de la rama tiene todos sus checks pasando. |
| `· PR #40 ✗` | Algún check falla. |
| `· PR #40 ●` | Hay checks pendientes. |

La flecha es `▸` plegado y `▾` desplegado. Si la rama no tiene PR, la cabecera no muestra la parte de la PR.

### Desplegado

```
feat/33-notificaciones-github-ahorro ↑1 · 3 cambios sin commit
PR #40: Avisos, GitHub y ahorro en el panel (abierta)
✓ 4 pasando · ● 2 pendientes
GitHub aún lo calcula
actualizado 12:41
```

- **Rama**: con `↑` (commits por delante del remoto) y `↓` (por detrás), y los cambios sin commit. `↑` y `↓` solo salen si su número es mayor que cero.
- **PR**: su número, su título (recortado a 60 caracteres) y su estado: `abierta`, `borrador`, `fusionada` o `cerrada`. El título es un enlace que se puede pulsar.
- **Checks**: `✓` pasando, `✗` fallando y `●` pendientes. Sin checks sale `sin checks`. Verde si todo pasa, ámbar si hay pendientes y rojo si alguno falla.
- **Fusión**: solo para PR abiertas. `se puede fusionar` en verde, `con conflictos` en rojo y `GitHub aún lo calcula` en gris, cuando GitHub no ha terminado de calcularlo.
- **Hora**: `actualizado HH:MM` de la última lectura.

### Mensajes sin PR

| Caso | Texto |
| --- | --- |
| No está `gh` | `Sin GitHub CLI (gh): solo estado local` |
| `gh` sin sesión | `gh sin sesión: ejecuta gh auth login` (en ámbar) |
| La rama no tiene PR | `Sin PR para esta rama` |
| HEAD separado (sin rama) | `HEAD separado: sin PR` |
| Fallo, incluido el tiempo de 15 s | `No se pudo consultar GitHub` (en rojo). Se reintenta en el siguiente refresco. |

### Comandos

- Estado local: `git -c core.fsmonitor=false status --porcelain=v1 --branch`.
- PR: `gh pr view --json number,title,url,state,isDraft,mergeable,statusCheckRollup`.
- Sin shell: los dos se ejecutan con `$.process.run` y argumentos separados.
- En Windows, `gh` se busca primero en `C:\Program Files\GitHub CLI\gh.exe` y, si no existe, como `gh` del PATH. En el resto de sistemas solo se prueba `gh`.
- Si no encuentra `gh`, no lo vuelve a buscar hasta que termine la sesión.

### Cuándo se actualiza

- Al iniciar la sesión, al abrir el panel con `/agentes` y al terminar cada turno de la conversación principal (no de los subagentes).
- Como mucho una lectura por minuto, contado desde el inicio de la última lectura. Si llega una petición antes de que pase ese minuto, o mientras hay una lectura en curso, no se lee de nuevo en el momento: se programa un único refresco diferido para cuando se cumpla el minuto.
- No hay botón manual, y el panel nunca consulta GitHub al pintarse.

## Tablero compartido

El tablero es una lista de notas cortas que el equipo deja para los demás: decisiones, archivos tocados y avisos. Se ve en el bloque plegable **Tablero** del panel.

### Herramienta

La herramienta es `mcp__workflow-agentes__tablero`, con dos acciones:

| Acción | Parámetros | Qué hace |
| --- | --- | --- |
| `escribir` | `texto` (obligatorio, máximo 500 caracteres) y `archivos` (hasta 10 rutas, opcional) | Añade una nota. |
| `leer` | `n` (de 1 a 50, 10 por defecto) | Devuelve las últimas `n` notas. |

Ejemplo de nota que deja un subagente:

```
accion: escribir
texto: Cambio la validación del email en el formulario; el test de alta queda pendiente.
archivos: ["src/forms/alta.ts", "tests/alta.test.ts"]
```

- Pueden usarla la conversación principal, el Director y los subagentes. El autor de cada nota es el rol que la escribió (`director`, `tester`...). Lo que escribe la conversación principal sale como `claude`. Un agente que el panel no reconoce aparece como `subagente`.
- Las notas se guardan por proyecto, con la clave de store `tablero:<hash>`. Cada nota lleva la sesión en la que se escribió.
- Límites: se guardan como máximo 50 notas (FIFO, la más antigua sale primero) y unos 30 KB en total. Las de más de 7 días se purgan.
- Los caracteres `<` y `>` se cambian por `‹` y `›`, para que una nota no pueda imitar las etiquetas del bloque de contexto.

### Panel

La cabecera dice `Tablero (N) ▸` (`▾` cuando está abierto). Desplegado, muestra las últimas 5 notas, la más reciente primero. Sin notas dice `Sin notas todavía.`.

### Aviso de colisión

Si dos agentes activos editan el mismo archivo con `Edit`, `Write` o `NotebookEdit`, el plugin avisa:

- con un toast del tipo `X y Y están editando …`, una sola vez por pareja de agentes y archivo;
- con la marca `⚠ mismo archivo` en los dos nodos del árbol, mientras sigan trabajando.

Reglas:

- Las rutas se comparan sin distinguir mayúsculas y con las barras normalizadas.
- Las ediciones de la conversación principal (sin `agentId`) se guardan como `claude` y en el aviso salen como «Claude». Solo cuentan si son posteriores al inicio del subagente: lo que Claude tocó antes de lanzarlo no es colisión. En el árbol se marca solo la fila del subagente, porque la conversación principal no tiene fila.
- El Director es un subagente más: sus ediciones llevan su propio id y, si choca con otro agente, se marca su fila.
- No se vigila `MultiEdit`.

## Contexto automático

Al lanzarse un subagente del equipo (`workflow-agentes:*`) con la herramienta `Agent`, el plugin añade al final del prompt un bloque `<contexto-workflow-agentes>` con:

- la carpeta de trabajo;
- la rama, la del bloque GitHub del panel si ya se leyó;
- hasta 5 notas del tablero relevantes. Primero van las que coinciden por ruta con los archivos del encargo, luego las de la misma sesión y luego las más recientes.

El bloque ocupa 1200 caracteres como máximo y va marcado como contexto, no como instrucciones. No se añade en las reanudaciones (`resume`), porque ahí se ignoraría el cambio, ni a los agentes que no son del plugin.

El encargo que muestra el panel sigue siendo el original: el largo y la primera línea se miden sin el bloque.

## Ajustes

Los ajustes del plugin se editan desde `/config`, sin tocar archivos. Están declarados en `userConfig` de `.claude-plugin/plugin.json`:

| Ajuste | Título | Por defecto | Rango | Descripción |
| --- | --- | --- | --- | --- |
| `costeAvisoUsd` | Aviso de coste (USD) | 1 | 0,01 a 1000 | Coste estimado de un agente a partir del cual se muestra un aviso. |
| `costeAlertaUsd` | Alerta de coste (USD) | 3 | 0,01 a 1000 | Coste estimado de un agente a partir del cual la alerta es grave. Debe ser mayor que el aviso. |
| `limiteContexto` | Límite de contexto (tokens) | 400000 | 10000 a 10000000 | Tamaño de contexto sobre el que se calcula el porcentaje usado. Conviene igualarlo al umbral de autocompactación. |
| `inactividadFantasmasMin` | Inactividad de agentes (minutos) | 30 | 1 a 1440 | Minutos sin señales de vida tras los que un agente en marcha se da por detenido. |
| `relevoAutomatico` | Relevo automático | true | sí o no | Si está activo, al llegar al umbral de relevo se guarda el resumen y se empieza una sesión limpia (solo en terminal). El relevo manual funciona siempre. |
| `umbralAvisoPct` | Aviso de contexto (%) | 80 | 1 a 100 | Porcentaje de contexto usado a partir del cual se avisa de que pronto conviene un relevo. |
| `umbralRelevoPct` | Umbral de relevo (%) | 95 | 1 a 100 | Porcentaje de contexto usado a partir del cual se lanza el relevo automático. Debe ser mayor que el aviso. |
| `abrirPanelAlEmpezar` | Abrir el panel al empezar | true | sí o no | Si está activo, el panel del equipo de agentes se abre solo al empezar cada sesión, sin escribir /agentes. |

Reglas:

- Al cambiar un ajuste, el plugin se recarga y el nuevo valor vale en el siguiente cálculo.
- Un valor no válido (tipo incorrecto, `NaN`, infinito o fuera de rango) vuelve al por defecto, solo en esa clave.
- Las parejas incoherentes vuelven a sus valores por defecto. Si `costeAlertaUsd` no es mayor que `costeAvisoUsd`, las dos pasan a 1 y 3. Si `umbralRelevoPct` no es mayor que `umbralAvisoPct`, las dos pasan a 80 y 95. Una pareja incoherente no afecta a la otra.
- Los umbrales de contexto solo afectan a la fila Contexto y al relevo. Los límites de 5 h y de la semana siguen en 80 % y 95 %.
- Con `relevoAutomatico` en `false`, el relevo automático no se lanza, pero el manual sigue funcionando.

Los valores por defecto están en `AJUSTES_POR_DEFECTO` de `hooks/ajustes.ts`. La CI comprueba con `scripts/comprobar-modelos.mjs` que coinciden con `userConfig`.

## Informe del historial

El comando `/agentes-informe`, o el botón **Informe: guardar historial en Markdown** del panel, escribe el historial de agentes de la sesión en un archivo Markdown:

```
<CLAUDE_CONFIG_DIR o ~/.claude>/workflow-agentes/informes/<proyecto>-AAAA-MM-DD-HHmmss.md
```

El nombre del proyecto se toma de la carpeta, con los espacios, acentos y barras saneados.

El informe tiene:

- una fila por ejecución, con agente, tarea, modelo (y esfuerzo si lo hay), duración, tokens, coste y estado;
- los totales por estado, y los tokens y el coste de los subagentes;
- el coste de la sesión, con `≈` si es aproximado y `(parcial)` si hay agentes con precio desconocido;
- el ahorro estimado frente a Opus (ver [Ahorro estimado](#ahorro-estimado)).

Un coste aproximado lleva `≈` en su fila. Si no hay ejecuciones, el informe se guarda igual, sin tabla. Si no se puede escribir, sale un toast de error y el panel sigue funcionando. Cuando se guarda, la ruta sale en un toast.

## Avisos y sonido

El panel avisa cuando el equipo necesita a la persona, para que no haya que estar mirando el panel.

### Cuándo avisa

| Hito | Texto de la notificación |
| --- | --- |
| El Director entrega (completado) | `El Director ha entregado: <descripción>` |
| El Director falla | `El Director ha fallado: <descripción>` |
| El Director pregunta | `Director pregunta: <pregunta>` |
| Un agente `workflow-agentes:*` pregunta | `Tester pregunta: <pregunta>` |

- La descripción es la que dio quien lanzó el agente (o su encargo, si no hay descripción). El texto se recorta a 200 caracteres.
- Un Director **detenido** no avisa, porque normalmente lo ha parado la propia persona.
- Un subagente que termina o falla no avisa. Solo avisan el Director y los agentes del equipo que preguntan.

### Cómo avisa

- **Notificación del sistema** con título **Equipo de agentes**, por el canal de notificaciones que tenga el usuario (`$.ui.notify`).
- Si la notificación no se envía (no hay canal, está desactivada o falla), sale un **toast** con el mismo texto.
- **Sonido**: tres avisos cortos generados en código, sin archivos de audio en el repo. Se reproducen con `$.audio.play`:

| Motivo | Sonido |
| --- | --- |
| Entrega | Dos notas que suben. |
| Fallo | Dos notas que bajan. |
| Pregunta | Dos toques. |

> **Limitación del SDK**: `$.audio.play` solo suena en macOS o en una app de escritorio compatible. En una terminal de Linux o Windows no suena. Ahí lo que se oye es la propia notificación, por ejemplo la campana del terminal si ese es el canal.

### Interruptores

La fila **Avisos** tiene dos botones, `Sonido: sí/no` y `Notificaciones: sí/no`. Los dos vienen activados.

- Con **Notificaciones** apagadas no hay ni notificación ni toast.
- **Sonido** es independiente: puede sonar aunque las notificaciones estén apagadas.
- Las preferencias se recuerdan por usuario en el store del plugin, con la clave `avisos` y el valor `{v:1, sonido, notificaciones}`, igual que `modelos`. Si no se pueden guardar, sale el toast `No se pudo guardar la preferencia de avisos`.

### Sin duplicados

Hay un aviso por agente y motivo. Si el mismo agente vuelve a informar del mismo motivo, no se repite. Si el agente se reanuda, puede volver a avisar. La lista de avisos ya dados vive en memoria, con los últimos 200, y se borra al terminar la sesión.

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
| `hooks/precios.ts` | Tabla de precios, cálculo del coste estimado y ahorro frente a Opus (`ahorroFrenteAOpus`, `textoAhorro`). |
| `hooks/avisos.ts` | Avisos y sonido, lógica pura: qué motivo avisa, textos, los tres sonidos (WAV sintetizados en código) y las preferencias. |
| `hooks/github.ts` | Estado de GitHub, lógica pura: parseo de `git status` y de `gh pr view`, checks, cabecera y líneas del desplegable. |
| `hooks/github-motor.ts` | Estado de GitHub, E/S: ejecuta `git` y `gh` con `$.process.run` y resuelve el binario de `gh`. |
| `hooks/modelos.ts` | Modelo y esfuerzo por rol, lógica pura: ciclos de los botones, decisión del modelo y del esfuerzo, etiquetas. |
| `hooks/alertas.ts` | Alertas de coste y "Opus para poco", lógica pura: umbrales, niveles, la regla de Opus y los textos. |
| `hooks/relevo.ts` | Relevo de sesión, lógica pura: resumen, marco de entrega, guardas y avisos. |
| `hooks/relevo-motor.ts` | Relevo de sesión, E/S: escribe el `.md`, el registro del almacén y el estado de git. |
| `hooks/relevo-flujo.ts` | Relevo de sesión, orquestación: herramienta, `/relevo`, `/clear`, aviso automático y entrega. |
| `hooks/ajustes.ts` | Ajustes de `/config`, lógica pura: valores por defecto (`AJUSTES_POR_DEFECTO`), validación, parejas incoherentes y lectura de la configuración. |
| `hooks/tablero.ts` | Tablero, lógica pura: validación de notas, FIFO, tamaño, notas relevantes, bloque de contexto y detección de colisiones. |
| `hooks/tablero-motor.ts` | Tablero, E/S: store `tablero:<hash>`, la herramienta y el contexto que se añade al lanzar un subagente. |
| `hooks/informe.ts` | Informe del historial, lógica pura: nombre del archivo, tabla, totales y coste de la sesión. |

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
- `ahorro.test.tsx`: ahorro frente a Opus: la referencia, las fórmulas, agentes sin precio y los textos.
- `ahorro-panel.test.tsx`: la línea de ahorro en el panel: con ahorro, sin ahorro y sin agentes.
- `avisos.test.tsx`: lógica pura de avisos: preferencias por defecto, motivos, textos, claves y el WAV de los sonidos.
- `avisos-panel.test.tsx`: avisos en el panel: notificación, toast de respaldo, sonido, interruptores, sin duplicados y que el informe llega igual si fallan los avisos.
- `github.test.tsx`: lógica pura de GitHub: parseo de `git status` y de `gh pr view`, checks, cabecera y líneas.
- `github-motor.test.tsx`: E/S de GitHub con procesos simulados: binarios de Windows y de Linux, sesión, PR inexistente, HEAD separado y JSON roto.
- `github-panel.test.tsx`: sección GitHub en el panel: cabecera, desplegado, refresco con tope de un minuto y mensajes de error.
- `ajustes.test.tsx`: valores por defecto, validación y rangos, parejas incoherentes, `fijarAjustes`, y que los umbrales, el límite de contexto y la inactividad siguen los ajustes en el panel.
- `tablero.test.tsx`: notas (validación, límites, FIFO, tamaño), notas relevantes, bloque de contexto (incluido el caso de una nota hostil), colisiones, la herramienta y la sección Tablero del panel.
- `informe.test.tsx`: nombre del archivo, tabla y totales del informe, coste aproximado y de sesión, `/agentes-informe` y el botón del panel.

Los tests de GitHub no usan `git` ni `gh` reales: el proceso está simulado.
