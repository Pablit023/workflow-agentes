# Cómo trabajamos en este repo

## Issues y prioridades

Cada pieza de trabajo tiene su issue. Todas llevan una etiqueta de prioridad:

| Etiqueta | Cuándo |
| --- | --- |
| `prioridad: alta` | Bloquea otras piezas o rompe el plugin. |
| `prioridad: media` | Necesario para la versión, pero no bloquea. |
| `prioridad: baja` | Mejora, pulido o documentación. |

Y una de tipo: `tipo: feature`, `tipo: bug`, `tipo: docs`.

## Ramas y PRs

- Una rama por issue: `feat/<n>-<nombre>`, `fix/<n>-<nombre>` o `docs/<n>-<nombre>`.
- Cada PR cierra su issue con `Closes #<n>` en la descripción.
- La descripción del PR explica qué cambia, por qué y cómo se ha probado.

## Commits

Mensajes con [Conventional Commits](https://www.conventionalcommits.org/es/) (`feat:`, `fix:`, `docs:`, `chore:`) y en español.
Cada commit lleva a Pablo como coautor:

```
Co-authored-by: Pablito <pablitoserapio@gmail.com>
```
