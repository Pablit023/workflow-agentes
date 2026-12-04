# workflow-agentes

Plugin de Claude Code con un equipo de agentes coordinados por un **Director**, más un panel junto al chat que muestra en directo qué agente trabaja, en qué, y cuántos tokens y dinero (estimado) lleva gastados.

## Instalación

```
/plugin install workflow-agentes --marketplace Pablit023/workflow-agentes
```

## Uso

| Comando | Qué hace |
| --- | --- |
| `/workflow-agentes:workflow <tarea>` | Entrega la tarea al Director, que la divide y la reparte entre el equipo. |
| `/agentes` | Abre el panel del equipo (se abre solo la primera vez que trabaja un agente del workflow). |

Los comandos de un plugin llevan su nombre delante: escribe `/workflow-agentes` y el menú te muestra lo que trae. Si acabas de instalarlo, abre una sesión nueva (o reinicia la app) para que aparezca.

También puedes pedir en lenguaje natural "que lo haga el equipo de agentes" o lanzar un agente concreto, por ejemplo `workflow-agentes:explorador`.

## El equipo

| Agente | Modelo | Rol |
| --- | --- | --- |
| Director | opus | Divide el trabajo, delega y enruta los fallos. |
| Planificador | opus | Diseña el plan y replanifica. |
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

El panel tiene cuatro secciones: **Uso** (límites de la suscripción y contexto), **Ahora** (el árbol de agentes), **Historial** y **Tokens y coste**.

En **Ahora** el Director va arriba y los subagentes que trabajan cuelgan de él en forma de árbol. Cada agente tiene su muñequito con una herramienta propia (megáfono, lupa, portátil, probeta...): se pone a trabajar al llegar, levanta la mano cuando pregunta y lanza un avión de papel al entregar. En terminal se dibuja con texto; en el escritorio, VS Code y el móvil, con SVG animado.

```
Uso · 12:41
5 h ━━━━━━────── 52% · reinicia en 3h 10m
Contexto ━━━━━─────── 41% · 82,0k/200k

Ahora
★ Director · opus · desde 12:40:58 · ↑61,0k ↓5,4k · ~$0,32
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

## Documentación

- [Arquitectura](docs/arquitectura.md)
- [Enrutado de fallos y escalado](docs/enrutado-de-fallos.md)
- [Panel de agentes](docs/panel.md)
- [Desarrollo en local](docs/desarrollo.md)
- [Cómo contribuir](CONTRIBUTING.md)

## Créditos

Inspirado en Dalibex/agent-team-kit (MIT); los personajes, dibujos y código son propios.

## Licencia

[MIT](LICENSE)
