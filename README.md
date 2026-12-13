# workflow-agentes

[![CI](https://github.com/Pablit023/workflow-agentes/actions/workflows/ci.yml/badge.svg)](https://github.com/Pablit023/workflow-agentes/actions/workflows/ci.yml)

Plugin de Claude Code con un equipo de agentes coordinados por un **Director**, más un panel junto al chat que muestra en directo qué agente trabaja, en qué, y cuántos tokens y dinero (estimado) lleva gastados.

## Instalación

```
/plugin install workflow-agentes --marketplace Pablit023/workflow-agentes
```

## Uso

| Comando | Qué hace |
| --- | --- |
| `/workflow-agentes:workflow <tarea>` | Entrega la tarea al Director, que la divide y la reparte entre el equipo. |
| `/agentes` | Abre el panel del equipo. También se abre solo al empezar cada sesión (ajuste `abrirPanelAlEmpezar`) y la primera vez que trabaja un agente del workflow. |
| `/relevo` | Pide a Claude un resumen de la sesión, lo guarda y empieza una sesión limpia. Ver [Relevo de sesión](#relevo-de-sesión). |
| `/agentes-informe` | Guarda el historial de agentes de la sesión como informe Markdown. Ver [Informe del historial](#informe-del-historial). |

Los comandos de un plugin llevan su nombre delante: escribe `/workflow-agentes` y el menú te muestra lo que trae. Si acabas de instalarlo, abre una sesión nueva (o reinicia la app) para que aparezca.

También puedes pedir en lenguaje natural "que lo haga el equipo de agentes" o lanzar un agente concreto, por ejemplo `workflow-agentes:explorador`.

## El equipo

| Agente | Modelo | Rol |
| --- | --- | --- |
| Director | sonnet | Divide el trabajo, delega y enruta los fallos. |
| Planificador | sonnet | Diseña el plan y replanifica. |
| Revisor | opus | Revisa el cambio terminado. No edita. |
| Programador | sonnet | Implementa un paso y corrige errores. |
| Tester | sonnet | Escribe y ejecuta tests. Solo toca tests. |
| Investigador | sonnet | Busca la información que falta. |
| Explorador de código | haiku | Mapea el repo. Solo lectura. |
| Documentador | haiku | Documenta lo terminado. |

## Cómo fluye el trabajo

```mermaid
flowchart TD
    U([Usuario]) -->|/workflow-agentes:workflow| D{Director}
    D --> E[Explorador]
    D --> P[Planificador]
    P --> PR[Programador]
    PR --> T[Tester]
    T -->|pasa| R[Revisor]
    R -->|aprobado| DOC[Documentador]
    DOC --> D

    T -->|fallo de implementación| PR
    R -->|fallo de implementación| PR
    PR -->|fallo de diseño| P
    T -->|fallo de diseño| P
    R -->|fallo de diseño| P
    PR -->|falta información| I[Investigador]
    I --> P
    PR -->|2-3 fallos seguidos| P
    P -->|sigue fallando tras replanificar| U
```

El detalle del enrutado y del escalado está en [docs/enrutado-de-fallos.md](docs/enrutado-de-fallos.md).

## El panel

El panel tiene ocho secciones, de arriba abajo: **Uso** (límites de la suscripción y contexto), **Ahora** (el equipo trabajando), **Historial**, **Tokens y coste** (con el ahorro frente a Opus), **GitHub** (un bloque plegable con la rama, la PR y sus checks), **Tablero** (un bloque plegable con las últimas notas del equipo), **Modelos** (un bloque plegable) y **Avisos** (sonido y notificaciones).

En el escritorio, VS Code y el móvil, **Ahora** se ve por defecto como un **escenario**: una tarjeta grande por agente activo, con Claude primero, y los mensajes que se pasan animados. El sobre lleva el encargo, el avión de papel el informe y el bocadillo violeta la pregunta. El pósit vuela al tablero de corcho y un rayo une a los que editan el mismo archivo. Los roles libres esperan dormidos en miniatura. Ocupa todo el ancho del panel y pone más tarjetas por fila cuanto más ancho es.

![Escenario del panel con personajes gota: Claude, el Director y cuatro subagentes, el tablero y los roles en espera](docs/images/escenario-gotas.svg)

Dos botones junto a **Ahora** lo cambian, y la elección se guarda para todas las sesiones:

- **Vista**: `escenario` o `simple`. En la vista simple el Director va arriba y los subagentes cuelgan de él en forma de árbol, cada uno con su muñequito pequeño.
- **Personajes** (solo en el escenario): `gotas`, las de siempre con un accesorio por rol, o `nuevos`, una silueta distinta por rol (un monitor para el Programador, un matraz para el Tester, un búho para el Revisor...).

![El mismo escenario con los personajes nuevos](docs/images/escenario-nuevos.svg)

En el terminal se ve siempre el árbol, dibujado con texto.

![Árbol de agentes del panel (vista simple): el Director con cinco subagentes en distintas fases](docs/images/arbol.svg)

![Los ocho personajes del equipo, uno por rol](docs/images/personajes.svg)

Estas imágenes se generan con el código real de los muñequitos; para regenerarlas: `node scripts/generar-imagenes.mjs` (node 22.6 o superior; en 22.6-23.5 añade `--experimental-strip-types`).

```
Uso · 12:41
5 h ━━━━━━────── 52% · reinicia en 3h 10m
Contexto ━━━━━─────── 41% · 164,0k/400k

Ahora
★ Director · sonnet · desde 12:40:58 · ↑61,0k ↓5,4k · ~$0,32
│ Implementar validación del formulario
└─ λ Programador · sonnet · desde 12:41:05 · ↑48,2k ↓3,1k · ~$0,05
     Implementar validación del formulario

Historial
✓ Planificador · Plan de la validación · 1m 12s · ↑22,0k ↓4,8k · ~$0,19
✓ Explorador · Mapa de /src/forms · 18s · ↑15,3k ↓900 · <$0,01

Tokens y coste
Director · 1× · ↑61,0k ↓5,4k · ~$0,32
Planificador · 1× · ↑22,0k ↓4,8k · ~$0,19
Programador · 1× · ↑48,2k ↓3,1k · ~$0,05
Explorador · 1× · ↑15,3k ↓900 · <$0,01
Total agentes · ↑146,5k ↓14,2k · ~$0,56
Sesión completa según Claude Code: ~$0,61
```

Los costes son **estimaciones** con los precios públicos de la API; si usas un plan de suscripción, Bedrock o Vertex, lo que pagas es otra cosa. Más en [docs/panel.md](docs/panel.md).

**Modelos** deja elegir el modelo y el esfuerzo de cada agente desde el panel, sin editar archivos. El cambio vale desde el siguiente agente lanzado y se guarda por usuario. Las **alertas de coste** avisan con un toast y una marca cuando un agente supera 1 $ (coste alto) o 3 $ (coste muy alto), y cuando Opus parece excesivo para una tarea pequeña. Detalle en [Modelos](docs/panel.md#modelos) y [Alertas de coste](docs/panel.md#alertas-de-coste).

**Avisos** lanza una notificación del sistema y un sonido cuando el Director entrega, falla o pregunta, y cuando un agente del equipo pregunta. Se pueden apagar el sonido y las notificaciones desde el panel. **GitHub** muestra la rama, los cambios sin commit y la PR con sus checks, si tienes `gh` instalado. Y **Tokens y coste** dice cuánto se ahorra frente a hacer todo con Opus. Detalle en [GitHub en el panel](docs/panel.md#github-en-el-panel), [Avisos y sonido](docs/panel.md#avisos-y-sonido) y [Ahorro estimado](docs/panel.md#ahorro-estimado).

**Tablero** es una lista compartida de notas cortas (decisiones, archivos, avisos) que el Director y los subagentes dejan y leen con la herramienta `mcp__workflow-agentes__tablero`. Si dos agentes activos editan el mismo archivo, el panel avisa con un toast y una marca "⚠ mismo archivo". Detalle en [Tablero compartido](docs/panel.md#tablero-compartido).

## Contexto automático

Al lanzar un subagente del equipo, el plugin añade al encargo un bloque `<contexto-workflow-agentes>` con la carpeta, la rama y hasta 5 notas del tablero relevantes para ese archivo o esa sesión. Es contexto, no instrucciones, y no se añade al reanudar un agente. Detalle en [Contexto automático](docs/panel.md#contexto-automático).

## Ajustes

Los umbrales se cambian desde `/config`, sin editar archivos: coste de aviso y de alerta, límite de contexto, minutos de inactividad de los agentes, relevo automático y umbrales de contexto. Un valor no válido vuelve al de por defecto. Lista completa en [Ajustes](docs/panel.md#ajustes).

## Informe del historial

`/agentes-informe`, o el botón "Informe: guardar historial en Markdown" del panel, escribe en `<CLAUDE_CONFIG_DIR o ~/.claude>/workflow-agentes/informes/` un `.md` con una fila por ejecución (agente, tarea, modelo, duración, tokens, coste y estado), los totales y el ahorro frente a Opus. La ruta sale en un toast. Detalle en [Informe del historial](docs/panel.md#informe-del-historial).

## Relevo de sesión

Cuando el contexto se llena, el plugin guarda un resumen de la sesión para seguir el trabajo en una sesión limpia, sin perder la tarea, lo hecho ni lo pendiente.

- **Al 80 %** (`umbralAvisoPct`): aparece un aviso (una vez por sesión) y la fila Contexto del panel dice `· relevo pronto`.
- **Al 95 %** (`umbralRelevoPct`): la fila dice `· relevo necesario`.
- **Relevo manual**: escribe `/relevo` o pulsa el botón "Relevo: resumir y empezar sesión limpia" del panel (tecla `r`). Si hay un turno en marcha, pide esperar a que termine y volver a pulsar.
- **Relevo automático**: solo en el terminal, con la sesión libre y sin agentes trabajando, al 95 % o más. Ocurre una vez por sesión y no se repite en el mismo proyecto durante 10 minutos. Se apaga con `relevoAutomatico` en `/config`; el manual sigue funcionando.

Al relevar:

1. Claude resume la sesión con la herramienta `guardar_relevo`: tarea, hecho, pendiente, decisiones y archivos.
2. El plugin añade por su cuenta la carpeta, la rama, los cambios sin commit y los agentes activos.
3. Guarda un `.md` en `<CLAUDE_CONFIG_DIR o ~/.claude>/workflow-agentes/relevos/`. Puedes editarlo o borrarlo antes de abrir la sesión nueva.
4. En el terminal ejecuta `/clear`. Fuera del terminal (escritorio, VS Code, móvil) no puede hacerlo: avisa para que abras una sesión nueva o escribas `/clear`.
5. Al empezar la sesión nueva, el relevo se entrega una sola vez como contexto adicional, si tiene menos de 7 días. Llega como información de la sesión anterior, no como instrucciones.

Si Claude no llama a la herramienta, se guarda solo un respaldo `*-respaldo.md` con los datos del panel. En ese caso no se hace `/clear` y el respaldo no se entrega.

Un plugin no puede abrir una sesión independiente. Lo más cercano es `/clear` en la misma ventana más la entrega al empezar. Más detalle en [docs/panel.md](docs/panel.md#relevo-de-sesión).

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Enrutado de fallos y escalado](docs/enrutado-de-fallos.md)
- [Panel de agentes](docs/panel.md)
- [Desarrollo en local](docs/desarrollo.md)
- [Cómo contribuir](CONTRIBUTING.md)
- [Cambios por versión](CHANGELOG.md)

## Créditos

Inspirado en Dalibex/agent-team-kit (MIT); los personajes, dibujos y código son propios.

## Licencia

[MIT](LICENSE)
