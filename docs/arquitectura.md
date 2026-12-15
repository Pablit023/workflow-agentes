# Arquitectura

El plugin tiene tres partes independientes que viven en la misma carpeta:

```
.claude-plugin/
  plugin.json         manifiesto del plugin
  marketplace.json    para instalarlo desde GitHub
agents/               un .md por agente, con su modelo en el frontmatter
skills/workflow/      skill /workflow-agentes:workflow: entrega la tarea al Director
hooks/
  hooks.json          declara el módulo de hooks del panel
  register.tsx        el panel: escucha los eventos de subagente y lo pinta
  fases.ts            fase visual de cada agente según el tiempo (puro)
  preguntas.ts        detecta los informes que son una pregunta (puro)
  caras.ts            figuras de texto de cada rol para la terminal (puro)
  dibujo.ts           muñequitos SVG de cada rol y fase (puro)
  escena.ts           vista de escenario: tarjetas, personajes, tablero y mensajes en un SVG (puro)
  vista.ts            preferencias de vista del panel: modo y estilo de personajes (puro)
  uso.ts              filas y barras de la sección Uso (puro)
  precios.ts          tabla de precios, coste estimado y ahorro frente a Opus
  modelos.ts          modelo y esfuerzo por rol: lógica pura (ciclos, decisiones, etiquetas)
  alertas.ts          alertas de coste y de Opus para poco: lógica pura (umbrales, reglas, textos)
  relevo.ts           relevo de sesión: lógica pura (resumen, marco, guardas, avisos)
  relevo-motor.ts     relevo de sesión: E/S contra archivos, almacén y git
  relevo-flujo.ts     relevo de sesión: herramienta, /relevo, /clear, aviso automático y entrega
  avisos.ts           avisos y sonido: lógica pura (motivos, textos, WAV, preferencias)
  github.ts           estado de GitHub: lógica pura (parseo de git y gh, checks, textos)
  github-motor.ts     estado de GitHub: E/S con $.process.run (git y gh, sin shell)
  ajustes.ts          ajustes de /config: lógica pura (valores por defecto, validación, coherencia)
  tablero.ts          tablero compartido: lógica pura (notas, FIFO, contexto, colisiones)
  tablero-motor.ts    tablero compartido: E/S (store, herramienta y contexto al lanzar)
  informe.ts          informe del historial: lógica pura (tabla, totales, nombre del archivo)
types/index.d.ts      contrato del estado que guarda el panel
scripts/              comprobar-modelos.mjs (CI) y generar-imagenes.mjs (docs/images)
tests/                tests del panel (claude plugin test); cada módulo tiene los suyos
                      (relevo*, modelos*, alertas*, ahorro*, avisos*, github*, ajustes*, tablero*, informe*,
                      escena*, vista*); vista-simple.ts monta el panel en la vista simple
```

## Agentes

Cada agente es un archivo Markdown con frontmatter:

```yaml
---
name: programador
description: Cuándo usarlo (Claude lo lee para decidir).
tools: Read, Grep, Glob, Edit, Write, Bash, PowerShell
model: sonnet
---
```

Claude Code los registra con el prefijo del plugin: `workflow-agentes:programador`. El Director es el único que tiene la herramienta `Agent`, así que es quien lanza a los demás.

Las herramientas de cada agente limitan lo que puede hacer: el Explorador solo tiene `Read`, `Grep` y `Glob`; el Revisor no tiene `Edit` ni `Write`.

### Contrato entre agentes

Todos los especialistas terminan su respuesta con un **estado** que el Director sabe leer:

| Estado | Lo devuelve |
| --- | --- |
| `hecho` / `pasa` / `aprobado` | Cuando todo va bien. |
| `fallo de implementación` | Programador, Tester, Revisor. |
| `fallo de diseño` | Programador, Tester, Revisor. |
| `falta información` | Cualquiera. |

Así el Director no tiene que adivinar qué ha pasado para decidir a quién va el siguiente encargo.

## Panel

El panel es un *mod* de Claude Code: un módulo de hooks (`hooks/register.tsx`) que se engancha a eventos del motor y dibuja un panel junto al chat. Escucha:

| Evento | Para qué |
| --- | --- |
| `agent.spawn` | Inicio de un subagente: lo apunta como "trabajando" (con `workflow` si viene de un Workflow), barre fantasmas y programa el paso de "llegando" a "trabajando". Si es un rol del plugin sin modelo pedido, fork ni resume, reescribe `model` con el del panel y anota el origen y el esfuerzo que dejó `tool.call`. Olvida los avisos ya dados de ese id (puede reutilizarse). Una reanudación (`resume`) pasa por este mismo evento: no hay evento `agent.launch`. |
| `turn.complete` (con `agentId`) | Fin de la ejecución del subagente (uno por ejecución del bucle; un teammate o un agente reanudado tiene varios y se suman): suma tokens y coste, marca `ultimaActividad` y evalúa las alertas de coste y de Opus para poco con los tokens reales. Si es un `agent()` de Workflow, que no tiene `agent.report`, lo cierra ahí mismo según `reason` (completado, fallido o detenido). Nunca revive a un agente cerrado. |
| `turn.complete` (sin `agentId`) | Turno de la conversación principal: refresca el estado de GitHub, como mucho una lectura por minuto (ver [GitHub en el panel](panel.md#cuándo-se-actualiza)). |
| `turn.step` (con `agentId`) | Cada paso del bucle del subagente: marca `ultimaActividad`, como mucho una vez por minuto y agente. Es una señal de vida de respaldo. Además suma el coste de esa petición al acumulado y da la alerta de coste en vivo, si cruza un umbral. |
| `tool.call` (con `tool: 'Agent'`) | Antes de lanzar un rol del plugin, inyecta `effort` del panel (nunca `model`) y guarda la decisión por `tool_use_id`, para que `agent.spawn` la recoja. Fork y agentes ajenos pasan sin tocar. |
| `agent.report` | Fin del subagente: completado (o pregunta), fallido o detenido. Programa la despedida (`entregando` o `fallando`). Un informe tardío de un agente cerrado sin informe manda sobre ese cierre. Lanza el aviso si es el Director (entrega, falla o pregunta) o un agente `workflow-agentes:*` que pregunta: notificación o toast, y sonido (ver [Avisos y sonido](panel.md#avisos-y-sonido)). |
| `tool.call` (con `tool: 'mcp__workflow-agentes__tablero'`) | Atiende la herramienta del tablero (`escribir` o `leer`) y actualiza la copia del panel. El autor es el rol del agente que llama. |
| `command.run` (`agentes-informe`) | Guarda el informe del historial en `informes/` y devuelve la ruta en un toast (ver [Informe del historial](panel.md#informe-del-historial)). |
| `session.measure` | Nueva medida de la sesión (contexto, límites): repinta la sección Uso y evalúa el aviso y el relevo automático del contexto, con los umbrales de los ajustes. |
| `session.state` | Cambio de estado de la sesión. Al quedar idle completa el relevo en curso (respaldo o `/clear`). |
| `session.start` | Registra los comandos `/agentes` y `/relevo` y la herramienta `guardar_relevo`. Barre los agentes inactivos (los que el motor ya no ve o terminó, y los que llevan 30 min sin señal) y rearma el reloj. No cierra todos los agentes, porque este evento también salta en recargas en caliente con agentes vivos. Lee la configuración de modelos y las preferencias de avisos, y refresca GitHub. |
| `session.end` | Cancela los timers (también el refresco diferido de GitHub), olvida el binario de `gh` y los avisos ya dados, pasa el evento (`next(e)`) y, después, cierra como detenidos sin informe a los que seguían trabajando, si queda margen (`next.budget`). Con `reason: 'unload'` (plugin desactivado, agentes vivos) no barre. |
| `tool.call` (con `tool: 'mcp__workflow-agentes__guardar_relevo'`) | Llamadas a la herramienta del relevo. El resto pasa sin tocar. |
| `classic.SessionStart` | Entrega el relevo guardado al empezar sesión (`clear` o `startup`). Con `startup`, `resume`, `clear` o `fork` cierra como sin informe a todos los que seguían trabajando y, con `abrirPanelAlEmpezar`, abre el panel. Solo `compact` no barre. |
| `session.attach` | Una superficie se conecta (escritorio, móvil): saca el aviso del relevo que esperaba y anota la conexión en `relevo-aviso:<hash>`. |
| `prompt.submit` | Si `session.attach` no llegó, el primer mensaje del usuario saca el aviso del relevo en espera. |
| `ui.render` sobre el `Pane` | Dibuja el panel. |
| `command.run` | Los comandos `/agentes` y `/relevo`. `/agentes` además lee la configuración de modelos y las preferencias de avisos, y refresca GitHub. |

### Estado

Los datos se guardan con `atom`, `read` y `update` de `claude-code`, en el estado de sesión del host (sobrevive a una recarga del código). Los átomos son:

- `ejecuciones` (clave `workflow-agentes.ejecuciones`): la lista de subagentes, con su estado, tokens y coste. Su contrato está en `types/index.d.ts`.
- `pulso` (clave `workflow-agentes.pulso`): un contador que no guarda nada. Se incrementa para obligar al panel a repintarse.
- `relevo` (clave `workflow-agentes.relevo`): la fase del relevo de sesión (`inactivo`, `pidiendo`, `guardado`, `limpiando`), cuándo cambió, la ruta del resumen y el token de la petición en curso.
- `modelos` (clave `workflow-agentes.modelos`, shape `modelos-1`): el modelo y el esfuerzo por rol, en la forma `{ v: 1, roles }`. Es la copia que lee el panel y la que se muestra en el bloque Modelos.
- `modelosAbierto` (clave `workflow-agentes.modelosAbierto`): si el bloque Modelos está desplegado.
- `avisos` (clave `workflow-agentes.avisos`, shape `avisos-1`): las preferencias de sonido y notificaciones, en la forma `{ v: 1, sonido, notificaciones }`. Es la copia que lee el panel.
- `github` (clave `workflow-agentes.github`, shape `github-1`): el estado de git y GitHub de la carpeta de trabajo, o `null` hasta la primera lectura. Lo escribe `refrescarGithub` en `register.tsx`.
- `githubAbierto` (clave `workflow-agentes.githubAbierto`): si el bloque GitHub está desplegado.
- `tablero` (clave `workflow-agentes.tablero`, shape `tablero-1`): las últimas notas del tablero, que lee la sección Tablero del panel.
- `tableroAbierto` (clave `workflow-agentes.tableroAbierto`): si el bloque Tablero está desplegado.
- `colisiones` (clave `workflow-agentes.colisiones`): los archivos que dos agentes activos están editando, para la marca "⚠ mismo archivo" y el toast.

Si cambian los campos de `EjecucionAgente` de forma incompatible, se sube la etiqueta `shape` del átomo para descartar lo que guardó la versión anterior. Desde la 0.1.1 la etiqueta es `ejecuciones-3`, sin cambios en la 0.1.2, la 0.1.4, la 0.1.6 ni la 0.1.7: los campos nuevos `ultimaActividad`, `workflow` y `sinInforme` (0.1.1) y `esfuerzo`, `origenModelo`, `origenEsfuerzo`, `largoEncargo`, `alertaCoste` y `opusDeMas` (0.1.6) son opcionales y compatibles. Solo se sube si cambia la forma de forma incompatible.

Los átomos se declaran con literales en cada archivo que los usa (`register.tsx` y `relevo-flujo.ts`), porque el motor lo exige.

El almacén del plugin (`store`) guarda además dos claves por proyecto, con el hash de la carpeta normalizada:

- `relevo:<hash>`: el registro del último relevo (ruta, instante, si está entregado y si llevaba resumen). Es lo que lee la entrega al empezar sesión.
- `relevo-ultimo:<hash>`: el instante del último relevo, para el enfriamiento de 10 minutos del automático.
- `tablero:<hash>`: las notas del tablero del proyecto (máximo 50, unos 30 KB, purga de las de más de 7 días). Cada nota guarda su autor, su sesión y su instante. Lo escribe `tablero-motor.ts`, y `register.tsx` lo copia al átomo `tablero`.

Además hay una clave sin proyecto, `modelos`, con la configuración de modelo y esfuerzo por rol. La escribe `escribirConfig` en `register.tsx`. Las escrituras van en una cola (`colaEscrituras`), una detrás de otra. Mientras haya cambios sin terminar de guardar (`escriturasPendientes`), la lectura usa el átomo y no el store, para no pisar un cambio reciente. Si una escritura falla, sale un toast y el átomo conserva el cambio.

También sin proyecto, la clave `avisos` guarda `{ v: 1, sonido, notificaciones }`. La escribe `cambiarAviso` en `register.tsx`, por la misma cola de escrituras. Mientras haya cambios sin guardar (`escriturasAvisos`), la lectura usa el átomo. El estado de GitHub no se guarda en el store: se lee con `$.process.run` en cada refresco y solo vive en el átomo `github`.

La clave `vista`, también sin proyecto, guarda `{ v: 1, modo, personajes }`: la vista de **Ahora** (`escenario` o `simple`) y el estilo de los personajes (`gotas` o `nuevos`). La escribe `cambiarVista` por la misma cola y la lee `leerVista` al empezar la sesión y con `/agentes`. Mientras haya cambios sin guardar (`escriturasVista`), la lectura usa el átomo `vista`.

`ui.render` lee `pulso` al empezar. Así el panel se repinta cuando cambia el contador, aunque no cambie la lista.

### Repintado en el tiempo

Las fases visuales cambian con el tiempo, no solo con los eventos. Para que el panel cambie sin que llegue otro evento, `register.tsx` usa dos cosas de `$.clock`:

- `$.clock.after(ms, …)`: un temporizador de un solo disparo. `agent.spawn` lo programa a `SOBRE_MS` (1,5 s), para pasar de "llegando" a "trabajando". `agent.report` lo programa a `DESPEDIDA_MS` (2,5 s), para quitar la fase "entregando" o "fallando". El temporizador hace `pulsar`, que incrementa `pulso`. Los temporizadores se guardan en un `Set` del módulo. El refresco diferido de GitHub también usa `$.clock.after`, pero se guarda aparte, en `githubDiferido`: si llega una petición antes de que pase el minuto desde la última lectura (o mientras hay una en curso), se programa un único temporizador para cuando se cumpla el minuto, y al dispararse llama a `refrescarGithub`.
- `$.clock.every(60_000, …)`: un reloj de un minuto. Solo corre mientras haya actividad (algún agente en una fase visible). Se arma en `session.start`, al lanzar un agente, al recibir un informe y al cerrar un agente de Workflow en su `turn.complete`, siempre que haya actividad. En cada tick repinta, barre los agentes sin señal (ver [Agentes sin informe](#agentes-sin-informe-fantasmas)) y vuelve a comprobar la actividad: si ya no hay ningún agente visible ni pregunta vigente, se cancela solo, y se rearma con el siguiente agente. `session.end` cancela también todos los timers (`reiniciarTemporizadores`). Los timers son del módulo, así que se comparten entre sesiones (limitación conocida). Así las horas y duraciones se actualizan sin gastar un timer cuando no hay nada.

Si `$.clock` falla, `repintarEn` y `armarReloj` lo ignoran: el panel sigue funcionando, solo sin animación ni refresco de minutos.

Los hooks de `agent.spawn` y `agent.report` llevan `.catch(...)`: si el panel falla, el agente se lanza y su informe llega igual.

### Fases y preguntas

`hooks/fases.ts` decide la fase de cada agente con `faseAgente(una, ahora, lista)`:

- `trabajando` dentro de `SOBRE_MS` es `llegando`; después, `trabajando`.
- `completado` dentro de `DESPEDIDA_MS` es `entregando`; después no se muestra.
- `preguntando` es `preguntando` mientras `preguntaVigente` diga que sí. Esa función mira que el padre siga trabajando, que no haya lanzado un hermano posterior y que no hayan pasado `PREGUNTA_MAX_MS` (30 min).
- `fallido` y `detenido` son `fallando` durante `DESPEDIDA_MS` (2,5 s) desde su `fin`, en rojo con ✗. Los cerrados sin informe (`sinInforme`) no tienen fase: desaparecen al momento. Después de la despedida, ninguno se muestra.

`hooks/preguntas.ts` decide si un informe es una pregunta (`esPregunta`) y saca su texto (`extraerPregunta`, máximo 160 caracteres). En `agent.report`, solo se mira el texto si el estado es `completed`. Si lo es, el estado pasa a `preguntando` y se guarda el campo `pregunta`.

### Agentes sin informe (fantasmas)

`agent.report` no llega en todos los casos: los `agent()` de Workflow no lo envían, y un subagente puede morir sin informar. Sin ayuda, ese agente se quedaría "trabajando" para siempre. `register.tsx` lo cierra con `barrerFantasmas` y `cerrarFantasmas` (`hooks/fases.ts`), en dos niveles:

- **Fuente principal: `$.agent.list()`** (`estadosMotor`). El estado que da el motor manda:
  - `running`, `waiting`, `pending` o `idle`: sigue vivo. No se cierra por tiempo.
  - `completed`, `failed` o `killed`: se cierra con su estado real (`completado`, `fallido` o `detenido`).
  - No aparece en la lista y no es de Workflow: se cierra como `detenido`.
  - En los tres casos, solo tras `GRACIA_MS` (2 min) desde su última señal, para no adelantarse a un `agent.report` que aún viene de camino.
- **Respaldo: `INACTIVIDAD_MAX_MS`, 30 min sin señales.** Vale para los agentes de Workflow (no salen en la lista) y para todos cuando la lista del motor no está disponible.
- **Agente remoto de Workflow**: no tiene bucle local (sin `turn.step` ni `turn.complete`), así que solo lo cierra la regla de 30 min.
- **Última señal** (`ultimaSenal`): el máximo entre su inicio, su `ultimaActividad` (`turn.step` o `turn.complete`) y la de sus descendientes que siguen trabajando.
- **Al cerrar**: `sinInforme: true`, y `fin` igual a la última señal. Si el cierre es al acabar o empezar sesión, `fin` es el momento del cierre. Un completado sin informe no pasa por "entregando", y un fallido o detenido sin informe no pasa por "fallando" (`faseAgente`).
- **No es reversible**: una señal posterior no lo devuelve a "trabajando". Solo un `agent.report` tardío manda: quita `sinInforme` y pone el estado y el `fin` del informe.
- **Dónde se barre**:
  - en el tick del reloj de 60 s, con la fuente del motor;
  - en `session.start` y en `agent.spawn`, con la misma fuente, sin cerrar a los vivos;
  - en `session.end` (tras pasar el evento y si queda margen; con `unload` no se barre, porque el plugin se desactiva pero los agentes siguen vivos) y en `classic.SessionStart` con `startup`, `resume`, `clear` o `fork`, todos los que siguen trabajando, porque al acabar o empezar una sesión nadie sigue vivo. Con `compact` no se barre.

En el panel, un cierre sin informe no pasa por `fallando`: sale directamente en el Historial. Su icono es el de su estado real (`■` detenido, o `✓` / `✗` si el motor dijo completado / fallido), seguido de `· sin informe`.

### El árbol de "Ahora"

La sección "Ahora" dibuja un árbol: el Director en la raíz y, debajo, los subagentes que trabajan o están en "entregando", "preguntando" o "fallando". Para eso `hooks/register.tsx` exporta:

- `construirArbol(lista, ahora)`: función pura. Elige el director activo (el más reciente si hay varios) y, si no hay ninguno, el último que entregó o preguntó. Decide el padre de cada subagente visible y guarda la fase de cada nodo.
- `lineasArbol(arbol)`: función pura. Aplana el árbol en profundidad y devuelve el prefijo de dibujo (`├─`, `└─`, `│`) de cada fila.
- `estiloAgente(tipo)` y `ESTILOS`: icono y color por tipo de agente. Los tipos ajenos al plugin usan el estilo neutro.

### Ajustes

`userConfig` de `.claude-plugin/plugin.json` declara los ajustes, que se editan desde `/config`. `hooks/ajustes.ts` guarda `AJUSTES_POR_DEFECTO`, valida cada valor (si no es válido, vuelve al por defecto de esa clave) y corrige las parejas incoherentes (`costeAlertaUsd` ≤ `costeAvisoUsd`, `umbralRelevoPct` ≤ `umbralAvisoPct`). `fijarAjustes` guarda la copia activa en el módulo, y `ajustesActuales()` la lee: el panel, el relevo y la inactividad de los agentes la usan. Al cambiar la configuración, el plugin se recarga. `scripts/comprobar-modelos.mjs` comprueba en la CI que `userConfig` y `AJUSTES_POR_DEFECTO` tienen los mismos valores por defecto.

### Tablero y contexto

- `hooks/tablero.ts` es lógica pura: valida las notas (texto ≤ 500 caracteres, hasta 10 archivos), mantiene la lista FIFO de 50 notas, recorta a unos 30 KB, elige las notas relevantes (por ruta, luego por sesión, luego recientes), arma el bloque `<contexto-workflow-agentes>` (máximo 1200 caracteres) y detecta colisiones entre agentes activos.
- `hooks/tablero-motor.ts` hace la E/S: la clave `tablero:<hash>` del store, la herramienta `mcp__workflow-agentes__tablero` y la lectura para el contexto.
- En `agent.spawn`, un agente del plugin que no se reanuda recibe el bloque de contexto al final del prompt. El panel sigue midiendo el encargo original.
- Las ediciones (`Edit`, `Write` y `NotebookEdit`) de los subagentes activos alimentan el mapa de colisiones. Las de la conversación principal se guardan como `claude` (`AUTOR_PRINCIPAL`) y cuentan solo si son posteriores al inicio del subagente.

### Modelos y alertas

El modelo y el esfuerzo del panel se aplican en dos eventos que comparten `tool_use_id`:

1. `tool.call` con `tool: 'Agent'`. Si el `subagent_type` es de un rol del plugin, `decidirEsfuerzo` decide el esfuerzo. Si hay uno, se pone en `effort` de la llamada. La decisión se guarda en `esfuerzosPendientes`, por `tool_use_id` (máximo 50 entradas).
2. `agent.spawn`. Recoge la decisión por `tool_use_id` y la borra. Decide el modelo con `decidirModelo` y lo pone en `model` antes de llamar a `next(e)`. Así sabe si el modelo lo pidió Claude (`origenModelo: 'pedido'`) o lo puso el panel (`'panel'`). Anota el esfuerzo que trae la decisión.

```
tool.call (Agent)  ──► esfuerzosPendientes[tool_use_id]  ──► agent.spawn (la recoge y la borra)
  effort del panel                                            model del panel + origen
```

Si `agent.spawn` no encuentra decisión (la llamada no pasó por `tool.call`, como en un agente de Workflow), lee la configuración del store y aplica solo el modelo. Sin decisión previa no se muestra ningún esfuerzo.

Un fallo en cualquiera de los dos hooks nunca bloquea el lanzamiento: se lanza el agente con lo que traiga.

**Por qué no se usa `turn.step` para cambiar el modelo de la sesión principal.** `turn.step` sirve para medir a los subagentes (su coste y su señal de vida). Cambiar el modelo de la conversación principal rompe la caché de prompt, y el panel solo ajusta lo que se lanza como subagente. Por eso el plugin no toca la sesión principal.

Las alertas de coste se evalúan en `turn.step` (en vivo) y en `turn.complete` (al terminar). Su lógica está en `hooks/alertas.ts`, y el detalle y los umbrales en [docs/panel.md](panel.md#alertas-de-coste).

### Dibujo: terminal y SVG

Cada nodo se dibuja con `figuraNodo`, que elige la superficie:

- **Terminal** (`e.surface === 'terminal'`): `figuraTexto(rol, fase)` de `hooks/caras.ts` da dos líneas de texto de 7 columnas.
- **Escritorio, VS Code y móvil**: `personajeSvg(...)` de `hooks/dibujo.ts` devuelve un SVG de 64 unidades, con CSS para las animaciones (`transform` y `opacity`), sin scripts ni referencias externas. Usa `prefers-reduced-motion` para apagarlas. `altPersonaje` da el texto alternativo.

En la vista de escenario, la sección entera es un solo `<Svg isInteractive>` con `escenaSvg(datos)` de `hooks/escena.ts`, y `altEscena` da el texto alternativo. `datosEscena` en `register.tsx` prepara los datos: la tarjeta de Claude (con el estado de `session.state`, el modelo de `$.session.model()` y el inicio de `session.usage`), una tarjeta por agente con fase visible, las tres últimas notas del tablero y los roles libres. `session.state` repinta el panel para que la tarjeta de Claude siga a la sesión. `medidaEscena(bodyColumns)` elige las columnas de tarjetas (de 2 a 6, una por cada 240 px) a partir del ancho del panel en celdas, a unos 7,8 px por celda, y da el ancho del dibujo: el del panel con un 5 % de margen. `tamanoEscena` saca de él el alto, y los dos van tanto en el SVG como en los props `width` y `height` del `Svg`. Hacen falta los dos: el escritorio dibuja el `Svg` interactivo en un marco, y sin tamaño el marco se queda en su alto por defecto (unos 150 px) y encoge el dibujo hasta no leerse. Un cambio de ancho vuelve a lanzar el render. Las animaciones de una sola vez (sobre, avión, pósit) llevan un `animation-delay` negativo con el tiempo ya pasado, como los muñequitos. El SVG no pasa de los 131072 caracteres del elemento: en el peor caso (12 tarjetas todas en choque, notas largas y todos los roles en espera) ronda los 76 000.

`hooks/uso.ts` no depende del motor: recibe `$.session.usage()` y devuelve las filas de la sección Uso con su nivel (`normal`, `aviso`, `critico`) y su color de tema.

Los tests de estas funciones están en `tests/`. Las reglas de colgado, las fases y la tabla de iconos están en [docs/panel.md](panel.md).

### Tipos

`types/index.d.ts` declara:

- `EstadoAgente`: `trabajando`, `completado`, `fallido`, `detenido` y `preguntando`.
- `EjecucionAgente.pregunta`: primera línea útil de la pregunta, si el agente termina preguntando.
- `EjecucionAgente.ultimaActividad`: instante (ms) de la última señal del agente (`turn.step` o `turn.complete`). Sirve para detectar fantasmas.
- `EjecucionAgente.workflow`: `true` si lo lanzó `agent()` de Workflow. Esos no tienen `agent.report` ni salen en `$.agent.list()`.
- `EjecucionAgente.sinInforme`: `true` si el plugin lo cerró sin que llegara `agent.report`.
- `EjecucionAgente.esfuerzo`: esfuerzo aplicado al agente (`low`, `medium`, `high`, `xhigh`, `max`), si lo hay.
- `EjecucionAgente.origenModelo`: `'panel'` si el modelo lo puso el panel, `'pedido'` si lo pidió Claude. Sin valor, es el del frontmatter.
- `EjecucionAgente.origenEsfuerzo`: quién fijó el esfuerzo: `'panel'` o `'pedido'`.
- `EjecucionAgente.largoEncargo`: largo en caracteres del encargo (`prompt`). Lo usa la regla de Opus para poco.
- `EjecucionAgente.alertaCoste`: nivel de coste ya avisado, `'aviso'` o `'alerta'`. Así no se repite un aviso.
- `EjecucionAgente.opusDeMas`: `true` si ya saltó la alerta de Opus para poco.
- `FaseRelevo`: `inactivo`, `pidiendo`, `guardado` y `limpiando`.
- `PluginState['workflow-agentes']`: los átomos `ejecuciones`, `pulso`, `relevo`, `modelos`, `modelosAbierto`, `avisos`, `github`, `githubAbierto`, `tablero`, `tableroAbierto` y `colisiones`.
- `PluginState['workflow-agentes'].avisos`: `{ v: 1; sonido: boolean; notificaciones: boolean }`.
- `PluginState['workflow-agentes'].github`: el estado de la carpeta (rama, cambios sin commit, adelante y detrás), `gh` (`ok`, `sin-gh`, `sin-auth`, `sin-pr`, `error` o `sin-rama`) y, si hay PR, su número, título, estado, checks y si se puede fusionar. `null` hasta la primera lectura.

Los campos nuevos de `EjecucionAgente` son opcionales. Por eso el shape de `ejecuciones` sigue en `ejecuciones-3`.

## Relevo de sesión

Cuando el contexto llega al 95 %, el plugin guarda un resumen de la sesión y la reinicia con `/clear`. Lo que sigue es el flujo de la 0.1.2; el detalle de uso está en [docs/panel.md](panel.md#relevo-de-sesión).

### Módulos

- `hooks/relevo.ts`: sin motor. Umbrales por defecto (`UMBRAL_AVISO` 80, `UMBRAL_RELEVO` 95; el plugin usa los de `hooks/ajustes.ts` si se cambian), caducidad (7 días), enfriamiento (10 min), esquema de la herramienta, `componerRelevo`, `marcoEntrega`, `debeEntregar`, `debeRelevarAuto` y `avisoContexto`.
- `hooks/relevo-motor.ts`: E/S. `guardarRelevo` escribe el `.md` y el registro; `leerRelevoPendiente` y `marcarEntregado` gestionan la entrega; `estadoRepo` ejecuta `git rev-parse` y `git status --porcelain`.
- `hooks/relevo-flujo.ts`: orquestación. `iniciarRelevo`, `atenderHerramienta`, `alCambiarEstado`, `evaluarRelevo` y `entregaPendiente`. Las variables del módulo (token de la petición, enfriamiento en memoria, avisos ya dados) no sobreviven a una recarga; el átomo `relevo` sí.

Las escrituras de estado ocurren en handlers o en `onPress`, nunca en `ui.render`.

### Secuencia

1. `iniciarRelevo` pasa la fase de `inactivo` a `pidiendo` (con un token único) y envía a Claude el texto que le pide llamar a `mcp__workflow-agentes__guardar_relevo`.
2. Claude llama a la herramienta. `tool.call` la atiende: solo la conversación principal, solo en fase `pidiendo`, y valida el resumen (`tarea` obligatoria; listas de textos, máx. 40 ítems de 300 caracteres). Guarda y pasa a `guardado` solo si la petición sigue siendo la misma (compare-and-set).
3. Cuando la sesión vuelve a `idle` (`session.state`):
   - si la fase está atascada (más de 5 min sin cambiar, o sin petición viva tras una recarga), la reinicia a `inactivo` y no limpia;
   - si está en `pidiendo` tras haber estado ocupada, Claude no llamó a la herramienta: escribe un respaldo `-respaldo.md` sin registrarlo;
   - si está en `guardado`, ejecuta `/clear` (solo en terminal y con el comando disponible) y vuelve a `inactivo`.
4. `evaluarRelevo` (en `session.measure` y tras cada idle) mira el porcentaje de `$.session.usage()` y decide el aviso y el relevo automático.
5. `SessionStart` con `source` `clear` o `startup` llama a `entregaPendiente`. Marca el registro como entregado con el versionado del almacén: si dos sesiones lo piden a la vez, solo una lo recibe. El texto va en `additionalContext` dentro de `<relevo-anterior>`, recortado a 6000 caracteres.

### Tests

Los tests de esta parte son `relevo.test.tsx`, `relevo-motor.test.tsx`, `relevo-flujo.test.tsx` y `relevo-panel.test.tsx`, listados en [docs/panel.md](panel.md#código-y-tests).
