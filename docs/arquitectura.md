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
  precios.ts          tabla de precios y cálculo del coste estimado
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
| `agent.spawn` | Inicio de un subagente: lo apunta como "trabajando". |
| `turn.complete` (con `agentId`) | Fin de cada turno del subagente: suma sus tokens y su coste. |
| `agent.report` | Fin del subagente: completado, fallido o detenido. |
| `ui.render` sobre el `Pane` | Dibuja el panel. |
| `command.run` | El comando `/agentes`. |

Los datos se guardan en `$.state` (clave `workflow-agentes.ejecuciones`), que sobrevive a las recargas del mod. El contrato de ese estado está en `types/index.d.ts`; si cambian sus campos, se sube la etiqueta `shape` del `atom` para descartar lo que guardó la versión anterior.

Los hooks de `agent.spawn` y `agent.report` llevan `.catch(...)`: si el panel falla, el agente se lanza y su informe llega igual.

### El árbol de "Ahora"

La sección "Ahora" dibuja un árbol: el Director en la raíz y, debajo, los subagentes que trabajan. Para eso `hooks/register.tsx` exporta:

- `construirArbol(lista)`: función pura. Elige el director (el más reciente si hay varios) y decide el padre de cada subagente activo.
- `lineasArbol(arbol)`: función pura. Aplana el árbol en profundidad y devuelve el prefijo de dibujo (`├─`, `└─`, `│`) de cada fila.
- `estiloAgente(tipo)` y `ESTILOS`: icono y color por tipo de agente. Los tipos ajenos al plugin usan el estilo neutro.

Los tests de estas funciones están en `tests/arbol.test.tsx`. Las reglas de colgado y la tabla de iconos están en [docs/panel.md](panel.md).
