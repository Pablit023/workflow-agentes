# Cómo trabajamos en este repo

## Issues y prioridades

Cada pieza de trabajo tiene su issue. Todas llevan una etiqueta de prioridad:

| Etiqueta | Cuándo |
| --- | --- |
| `prioridad: alta` | Bloquea otras piezas o rompe el plugin. |
| `prioridad: media` | Necesario para la versión, pero no bloquea. |
| `prioridad: baja` | Mejora, pulido o documentación. |

Y una de tipo: `tipo: feature`, `tipo: bug`, `tipo: docs`.

Para abrir un issue usa los formularios de `.github/ISSUE_TEMPLATE/` (propuesta de mejora, fallo o documentación). Cada formulario pone su etiqueta de tipo sola. No se admiten issues en blanco.

## Ramas y PRs

- Una rama por issue: `feat/<n>-<nombre>`, `fix/<n>-<nombre>` o `docs/<n>-<nombre>`.
- Cada PR cierra su issue con `Closes #<n>` en la descripción.
- La descripción del PR explica qué cambia, por qué y cómo se ha probado. La plantilla de `.github/pull_request_template.md` ya trae los apartados: rellénalos y no borres el `Closes #<n>`.
- Antes de pedir revisión, pasa `claude plugin validate . --strict` y `claude plugin test .`. La CI hace lo mismo (ver [Integración continua](docs/desarrollo.md#integración-continua)).
- Si el PR sube la versión, sube también `.claude-plugin/plugin.json` y añade su sección en `CHANGELOG.md`. Así se publica la release al fusionar (ver [Publicar una versión](docs/desarrollo.md#publicar-una-versión)).

## Commits

Mensajes con [Conventional Commits](https://www.conventionalcommits.org/es/) (`feat:`, `fix:`, `docs:`, `chore:`) y en español.
Cada commit lleva a Pablo como coautor:

```
Co-authored-by: Pablito <pablitoserapio@gmail.com>
```
