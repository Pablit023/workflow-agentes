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
  uso.ts              filas y barras de la sección Uso (puro)
  precios.ts          tabla de precios y cálculo del coste estimado
  relevo.ts           relevo de sesión: lógica pura (resumen, marco, guardas, avisos)
  relevo-motor.ts     relevo de sesión: E/S contra archivos, almacén y git
  relevo-flujo.ts     relevo de sesión: herramienta, /relevo, /clear, aviso automático y entrega
types/index.d.ts      contrato del estado que guarda el panel
tests/                tests del panel (claude plugin test)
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
| `agent.spawn` | Inicio de un subagente: lo apunta como "trabajando" y programa el paso de "llegando" a "trabajando". |
| `turn.complete` (con `agentId`) | Fin de cada turno del subagente: suma sus tokens y su coste. |
| `agent.report` | Fin del subagente: completado (o pregunta), fallido o detenido. Programa la despedida de "entregando". |
| `session.measure` | Nueva medida de la sesión (contexto, límites): repinta la sección Uso y evalúa el aviso y el relevo automático del contexto. |
| `session.state` | Cambio de estado de la sesión. Al quedar idle completa el relevo en curso (respaldo o `/clear`). |
| `session.start` | Registra los comandos `/agentes` y `/relevo` y la herramienta `guardar_relevo`. |
| `tool.call` | Llamadas a `mcp__workflow-agentes__guardar_relevo`. El resto pasa sin tocar. |
| `classic.SessionStart` | Entrega el relevo guardado al empezar sesión (`clear` o `startup`). |
| `ui.render` sobre el `Pane` | Dibuja el panel. |
| `command.run` | Los comandos `/agentes` y `/relevo`. |

### Estado

Los datos se guardan en `$.state` con tres átomos:

- `ejecuciones` (clave `workflow-agentes.ejecuciones`): la lista de subagentes, con su estado, tokens y coste. Su contrato está en `types/index.d.ts`.
- `pulso` (clave `workflow-agentes.pulso`): un contador que no guarda nada. Se incrementa para obligar al panel a repintarse.
- `relevo` (clave `workflow-agentes.relevo`): la fase del relevo de sesión (`inactivo`, `pidiendo`, `guardado`, `limpiando`), cuándo cambió, la ruta del resumen y el token de la petición en curso.

Si cambian los campos de `EjecucionAgente`, se sube la etiqueta `shape` del átomo para descartar lo que guardó la versión anterior. Desde la 0.1.1 la etiqueta es `ejecuciones-3`, sin cambios en la 0.1.2.

Los átomos se declaran con literales en cada archivo que los usa (`register.tsx` y `relevo-flujo.ts`), porque el motor lo exige.

El almacén del plugin (`store`) guarda además dos claves por proyecto, con el hash de la carpeta normalizada:

- `relevo:<hash>`: el registro del último relevo (ruta, instante, si está entregado y si llevaba resumen). Es lo que lee la entrega al empezar sesión.
- `relevo-ultimo:<hash>`: el instante del último relevo, para el enfriamiento de 10 minutos del automático.

`ui.render` lee `pulso` al empezar. Así el panel se repinta cuando cambia el contador, aunque no cambie la lista.

### Repintado en el tiempo

Las fases visuales cambian con el tiempo, no solo con los eventos. Para que el panel cambie sin que llegue otro evento, `register.tsx` usa dos cosas de `$.clock`:

- `$.clock.after(ms, …)`: un temporizador de un solo disparo. `agent.spawn` lo programa a `SOBRE_MS` (1,5 s), para pasar de "llegando" a "trabajando". `agent.report` lo programa a `DESPEDIDA_MS` (2,5 s), para quitar la fase "entregando". El temporizador hace `pulsar`, que incrementa `pulso`. Los temporizadores se guardan en un `Set` del módulo.
- `$.clock.every(60_000, …)`: un reloj de un minuto. Solo corre mientras haya actividad (algún agente en una fase visible). Se arma al lanzar un agente o al recibir un informe si sigue habiendo actividad. En cada tick repinta y vuelve a comprobar la actividad: si ya no hay ningún agente visible ni pregunta vigente, se cancela solo, y se rearma con el siguiente agente. `session.end` cancela también todos los timers (`reiniciarTemporizadores`). Los timers son del módulo, así que se comparten entre sesiones (limitación conocida). Así las horas y duraciones se actualizan sin gastar un timer cuando no hay nada.

Si `$.clock` falla, `repintarEn` y `armarReloj` lo ignoran: el panel sigue funcionando, solo sin animación ni refresco de minutos.

Los hooks de `agent.spawn` y `agent.report` llevan `.catch(...)`: si el panel falla, el agente se lanza y su informe llega igual.

### Fases y preguntas

`hooks/fases.ts` decide la fase de cada agente con `faseAgente(una, ahora, lista)`:

- `trabajando` dentro de `SOBRE_MS` es `llegando`; después, `trabajando`.
- `completado` dentro de `DESPEDIDA_MS` es `entregando`; después no se muestra.
- `preguntando` es `preguntando` mientras `preguntaVigente` diga que sí. Esa función mira que el padre siga trabajando, que no haya lanzado un hermano posterior y que no hayan pasado `PREGUNTA_MAX_MS` (30 min).
- `fallido` y `detenido` no tienen fase: no se muestran.

`hooks/preguntas.ts` decide si un informe es una pregunta (`esPregunta`) y saca su texto (`extraerPregunta`, máximo 160 caracteres). En `agent.report`, solo se mira el texto si el estado es `completed`. Si lo es, el estado pasa a `preguntando` y se guarda el campo `pregunta`.

### El árbol de "Ahora"

La sección "Ahora" dibuja un árbol: el Director en la raíz y, debajo, los subagentes que trabajan o están en "entregando" o "preguntando". Para eso `hooks/register.tsx` exporta:

- `construirArbol(lista, ahora)`: función pura. Elige el director activo (el más reciente si hay varios) y, si no hay ninguno, el último que entregó o preguntó. Decide el padre de cada subagente visible y guarda la fase de cada nodo.
- `lineasArbol(arbol)`: función pura. Aplana el árbol en profundidad y devuelve el prefijo de dibujo (`├─`, `└─`, `│`) de cada fila.
- `estiloAgente(tipo)` y `ESTILOS`: icono y color por tipo de agente. Los tipos ajenos al plugin usan el estilo neutro.

### Dibujo: terminal y SVG

Cada nodo se dibuja con `figuraNodo`, que elige la superficie:

- **Terminal** (`e.surface === 'terminal'`): `figuraTexto(rol, fase)` de `hooks/caras.ts` da dos líneas de texto de 7 columnas.
- **Escritorio, VS Code y móvil**: `personajeSvg(...)` de `hooks/dibujo.ts` devuelve un SVG de 64 unidades, con CSS para las animaciones (`transform` y `opacity`), sin scripts ni referencias externas. Usa `prefers-reduced-motion` para apagarlas. `altPersonaje` da el texto alternativo.

`hooks/uso.ts` no depende del motor: recibe `$.session.usage()` y devuelve las filas de la sección Uso con su nivel (`normal`, `aviso`, `critico`) y su color de tema.

Los tests de estas funciones están en `tests/`. Las reglas de colgado, las fases y la tabla de iconos están en [docs/panel.md](panel.md).

### Tipos

`types/index.d.ts` declara:

- `EstadoAgente`: `trabajando`, `completado`, `fallido`, `detenido` y `preguntando`.
- `EjecucionAgente.pregunta`: primera línea útil de la pregunta, si el agente termina preguntando.
- `FaseRelevo`: `inactivo`, `pidiendo`, `guardado` y `limpiando`.
- `PluginState['workflow-agentes']`: los átomos `ejecuciones`, `pulso` y `relevo`.

## Relevo de sesión

Cuando el contexto llega al 95 %, el plugin guarda un resumen de la sesión y la reinicia con `/clear`. Lo que sigue es el flujo de la 0.1.2; el detalle de uso está en [docs/panel.md](panel.md#relevo-de-sesión).

### Módulos

- `hooks/relevo.ts`: sin motor. Umbrales (`UMBRAL_AVISO` 80, `UMBRAL_RELEVO` 95), caducidad (7 días), enfriamiento (10 min), esquema de la herramienta, `componerRelevo`, `marcoEntrega`, `debeEntregar`, `debeRelevarAuto` y `avisoContexto`.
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
