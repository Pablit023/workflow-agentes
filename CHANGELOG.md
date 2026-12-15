# Changelog

Todos los cambios relevantes de este proyecto se documentan en este archivo.

El formato sigue [Keep a Changelog 1.1.0](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [0.1.17] - 2026-12-15

### Corregido

- En la app de escritorio, el escenario seguía saliendo diminuto, metido en un cuadro de unos 150 px de alto. El escritorio dibuja el escenario en un marco, y como no se le daba tamaño, el marco se quedaba en su alto por defecto. Ahora el panel le pasa el ancho del panel y el alto que le corresponde (#72).

## [0.1.16] - 2026-12-15

### Corregido

- El escenario se veía tan pequeño que no se leían los textos: metía una tarjeta por cada 165 px de panel y la superficie encogía el dibujo hasta caber. Ahora pone una por cada 240 px (2 en un panel normal, hasta 6 en uno muy ancho), así que cada tarjeta se dibuja más grande, y la tarea, el tiempo, el modelo y las notas del tablero llevan letra mayor (#70).

## [0.1.15] - 2026-12-13

### Corregido

- El escenario del panel salía con un ancho fijo y un fondo oscuro propio, así que se quedaba metido en un recuadro pequeño. Ahora ocupa todo el ancho del panel, sin fondo propio, y se adapta a él: de 2 a 6 tarjetas por fila según el ancho, y el tablero enseña tantas notas como columnas (de 2 a 5). Dos rayos de mismo archivo ya no caen en el mismo hueco (#68).

## [0.1.14] - 2026-12-13

### Añadido

- Vista de escenario en la sección **Ahora** del panel: una tarjeta grande por agente activo (Claude primero), con su personaje animado, modelo, esfuerzo, tarea, barra y tiempo; los roles libres en miniatura («En espera»); el tablero de corcho con las tres últimas notas; y los mensajes entre agentes animados: sobre con el encargo, avión de papel con el informe, bocadillo violeta con la pregunta, pósit que vuela al tablero y rayo entre los que editan el mismo archivo (#66).
- Botón **Vista** para cambiar entre el escenario y el árbol de siempre, y botón **Personajes** para elegir el estilo del escenario: **gotas** (las de siempre, con un accesorio por rol) o **nuevos** (una silueta distinta por rol). Las dos preferencias se guardan en el almacén (clave `vista`) y valen para todas las sesiones. En el terminal se sigue viendo el árbol de texto (#66).

## [0.1.13] - 2026-12-10

### Corregido

- El aviso de mismo archivo no vigilaba `NotebookEdit`. Ahora una edición de notebook (`notebook_path`) cuenta igual que `Edit` y `Write` (#63).
- El aviso de mismo archivo llamaba «Director» a la conversación principal y ponía la marca en la fila del Director. Ahora sus ediciones se guardan como `claude` y el aviso dice «Claude». La fila del Director solo se marca cuando el propio subagente Director está en la colisión (#64).

## [0.1.12] - 2026-12-07

### Añadido

- El panel del equipo se abre solo al empezar cada sesión (arranque, `/clear`, `resume` o `fork`), sin escribir `/agentes`. No se reabre en las recargas del plugin. Se desactiva con el ajuste `abrirPanelAlEmpezar` (#61).

### Corregido

- El aviso "Relevo de la sesión anterior cargado" seguía sin verse en la app de escritorio. Ahora el aviso en espera se guarda también en el almacén, para que no se pierda en una recarga, y sale con `session.attach` o con el primer mensaje del usuario, lo que llegue antes. `relevo-aviso:<hash>` anota las conexiones de superficie y por dónde salió el aviso (#60).

## [0.1.11] - 2026-12-07

### Corregido

- El aviso "Relevo de la sesión anterior cargado" no se veía en la app de escritorio: se lanzaba antes de que se conectara el panel. Ahora espera a `session.attach` (#58).
- Las notas del tablero escritas desde la conversación principal salían firmadas como `[director]`. Ahora salen como `[claude]`; el Director, que es un subagente, sigue firmando como `[director]` (#55).

## [0.1.10] - 2026-12-07

### Corregido

- El relevo no se entregaba en la app de escritorio ni en VS Code: al empezar la sesión `surfaces()` aún está vacío y la entrega se descartaba en silencio. Ahora también cuentan `CLAUDE_CODE_ENTRYPOINT` y `CLAUDE_CODE_SESSION_ATTENDED`, y cada intento anota su motivo en `relevo-entrega:<hash>` (#56).

## [0.1.9] - 2026-12-07

### Añadido

- Tablero compartido entre el Director y los subagentes: la herramienta `mcp__workflow-agentes__tablero` deja o lee notas cortas (`accion` `escribir` o `leer`). Se guarda por proyecto, con la sesión en cada nota, y la sección plegable "Tablero" del panel muestra las últimas 5 (#47).
- Aviso de colisión: si dos agentes activos editan el mismo archivo con Edit o Write, sale un toast y una marca "⚠ mismo archivo" en sus nodos mientras sigan trabajando (#47).
- Contexto automático para los subagentes del equipo: al lanzarlos, el encargo recibe un bloque `<contexto-workflow-agentes>` con la carpeta, la rama y hasta 5 notas relevantes del tablero. No se añade en las reanudaciones (parte de #44).
- Ajustes del plugin en `/config`: coste de aviso y de alerta, límite de contexto, minutos de inactividad, relevo automático y umbrales de contexto (#48).
- Informe del historial: el comando `/agentes-informe` y el botón "Informe: guardar historial en Markdown" escriben una tabla por ejecución con totales, coste y ahorro frente a Opus (#49).
- Generador de imágenes de la documentación: `scripts/generar-imagenes.mjs` regenera `docs/images/*.svg` a partir de los muñequitos del panel (#50).

### Cambiado

- Los umbrales de coste (1 $ y 3 $), el límite de contexto (400k) y los umbrales de contexto (80 % y 95 %) pasan a ser ajustes. Sus valores por defecto no cambian (#48).
- `scripts/comprobar-modelos.mjs` también comprueba que los valores por defecto de `userConfig` coinciden con `AJUSTES_POR_DEFECTO` (#48).

## [0.1.8] - 2026-12-07

### Cambiado

- Modo ligero del Director: se salta el Explorador y el Planificador cuando el encargo ya dice dónde y qué hacer, una sola pasada del Revisor salvo hallazgos graves y suite completa solo al final o ante cambios de riesgo (#41).
- El Director continúa al mismo agente con SendMessage para corregir o seguir su trabajo, en vez de lanzar otro que empieza de cero (#42).
- Modelos por defecto más baratos: Director y Planificador en Sonnet; Opus solo para el Revisor (#43).
- Encargos con objetivo, rutas conocidas, qué no tocar y formato de respuesta breve, y trabajo en paralelo de los encargos independientes (#44, #45).
- La CI comprueba que la tabla de modelos del panel (`MODELO_FRONTMATTER`) coincide con el `model:` de `agents/*.md` (`scripts/comprobar-modelos.mjs`) (#46).

### Corregido

- Un agente reanudado reutiliza su entrada del panel y ya no suma sus tokens y su coste dos veces (#40).

## [0.1.7] - 2026-12-07

### Añadido

- Avisos cuando el Director entrega, falla o pregunta, y cuando un agente `workflow-agentes:*` pregunta: notificación del sistema (con toast si no se puede enviar) y sonido. Interruptores de sonido y notificaciones en el panel (#33).
- Sección GitHub plegable en el panel: rama, cambios sin commit, PR con sus checks y si se puede fusionar. Usa `git` y `gh` si están instalados (#34).
- Ahorro estimado frente a todo en Opus en "Tokens y coste": cuánto cuestan los agentes frente a hacer lo mismo, con los mismos tokens, con el modelo de referencia Opus 5.5 (#35).

### Cambiado

- Orden del panel: GitHub entre "Tokens y coste" y "Modelos", y Avisos al final (#33, #34).

## [0.1.6] - 2026-12-06

### Añadido

- Bloque "Modelos" en el panel /agentes: modelo (Haiku/Sonnet/Opus/por defecto) y esfuerzo (low…max/por defecto) por rol, botón Restablecer, configuración persistente por usuario, aplicada desde el siguiente agente lanzado. Si Claude pide un modelo o esfuerzo explícito, gana el suyo (#31).
- Alertas de coste por agente: toast y marca en árbol e historial al pasar de 1 $ (aviso) y 3 $ (alerta), también en vivo mientras el agente trabaja (#32).
- Aviso "opus para poco" cuando un agente del equipo usa Opus para una tarea pequeña (#32).

### Cambiado

- El árbol muestra el modelo efectivo, su origen (panel/pedido) y el esfuerzo (#31).

## [0.1.5] - 2026-12-05

### Añadido

- Integración continua (`.github/workflows/ci.yml`): en cada pull request y en cada push a `main` valida el plugin (`claude plugin validate . --strict`) y ejecuta sus tests (`claude plugin test .`) con Claude Code fijado a la 2.1.334 (#28).
- Workflow de release (`.github/workflows/release.yml`): al subir la versión en `plugin.json` en `main` crea el tag `vX.Y.Z` y la release de GitHub con las notas de esta sección del changelog (#29).
- Este `CHANGELOG.md` (#29).
- Icono del plugin (`.claude-plugin/icon.png`, con su fuente `icon.svg`): el Director con su megáfono, referenciado desde `plugin.json` (#26).
- Formularios de issues (`feature.yml`, `bug.yml`, `docs.yml`) y `config.yml` que desactiva los issues en blanco (#30).

### Cambiado

- La plantilla de pull request pasa a incluir lista de comprobaciones, versión y changelog (#30).
- Las antiguas plantillas de issue en Markdown (`bug.md`, `feature.md`) se sustituyen por los formularios nuevos (#30).

## [0.1.4] - 2026-12-05

### Corregido

- Panel: ya no aparecen agentes fantasma en el árbol de agentes activos (#23, PR #36).
- Panel: la despedida de un agente se muestra con ✗ cuando termina con fallo (#23, PR #36).
- Documentación actualizada con estos arreglos (#23, PR #36).

## [0.1.3] - 2026-12-05

### Cambiado

- El límite de contexto pasa a 400k tokens (#21, PR #22).

## [0.1.2] - 2026-12-04

### Añadido

- Relevo de sesión cuando se acaba el contexto (#19, PR #20).

## [0.1.1] - 2026-12-04

### Añadido

- Árbol invertido de agentes activos en el panel (#15, PR #16). Se fusionó antes de subir la versión y se publicó con 0.1.1.
- Panel visual: muñequitos animados, mensajes, estado «preguntando» y cabecera de uso (#17, PR #18).

## [0.1.0] - 2026-12-04

### Añadido

- Estructura base del plugin (#1, PR #7).
- Agentes especialistas (#2, PR #8).
- Director con enrutado de fallos y escalado (#3, PR #9).
- Panel del equipo junto al chat (#4, PR #10).
- Tokens y coste estimado por agente (#5, PR #11).
- Documentación: README, arquitectura, enrutado, panel y desarrollo (#6, PR #12).

### Corregido

- Nombre real del comando `/workflow-agentes:workflow` (#13, PR #14).

[0.1.9]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.8...v0.1.9
[0.1.8]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/Pablit023/workflow-agentes/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/Pablit023/workflow-agentes/releases/tag/v0.1.0
