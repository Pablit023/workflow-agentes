# Desarrollo en local

## Cargar el plugin desde la carpeta

Arranca Claude Code apuntando a tu copia del repo:

```
claude --plugin-dir C:\ruta\a\workflow-agentes
```

En una sesión interactiva, Claude Code recarga el mod al terminar cada turno en el que cambies sus archivos.

## Comprobar el plugin

```
claude plugin validate . --strict
```

Lee el manifiesto, los agentes y el módulo de hooks como lo hará Claude Code, y avisa de lo que rechazaría. Usa `--strict`, la misma comprobación que ejecuta la CI (ver [Integración continua](#integración-continua)).

```
claude plugin test .
```

Ejecuta los tests de `tests/` contra el propio motor: el panel en las distintas superficies (terminal, escritorio, VS Code, móvil), el árbol, las fases y preguntas de los agentes, la sección Uso, las figuras de texto y SVG, la suma de tokens y el cálculo de costes. Lo que cubre cada archivo está en [docs/panel.md](panel.md#código-y-tests).

## Comprobar tipos

Claude Code deja los tipos de su API en `.claude-plugin/types/` la primera vez que carga el mod (esa carpeta está en `.gitignore`). Después:

```
npx -p typescript@5 tsc -p .
```

## Scripts de `scripts/`

- `node scripts/comprobar-modelos.mjs`: comprueba que la tabla de modelos del panel (`MODELO_FRONTMATTER`) coincide con el `model:` de `agents/*.md`, y que los valores por defecto de `userConfig` en `.claude-plugin/plugin.json` coinciden con `AJUSTES_POR_DEFECTO` de `hooks/ajustes.ts`. Sale con error si algo no cuadra. Lo ejecuta la CI.
- `node scripts/generar-imagenes.mjs`: regenera `docs/images/arbol.svg` y `docs/images/personajes.svg` a partir de `personajeSvg` de `hooks/dibujo.ts`, así que las imágenes del README salen del mismo código que el panel. Necesita Node 22.6 o superior. En Node 22.6 a 23.5 hay que añadir `--experimental-strip-types`:

```
node --experimental-strip-types scripts/generar-imagenes.mjs
```

Si cambias un muñequito, vuelve a generar las imágenes y revisa el diff de `docs/images/`.

## Probar el workflow de verdad

1. Carga el plugin con `--plugin-dir`.
2. Abre un proyecto de prueba y escribe `/workflow-agentes:workflow añade un test para la función X`.
3. Mira el panel: deberían aparecer el Director, luego el Explorador o el Planificador, y así sucesivamente.
4. Para probar el enrutado, pide algo imposible tal cual (por ejemplo, usar una API que no existe) y comprueba que el Director replanifica y, al final, te hace una pregunta.

## Integración continua

El workflow `.github/workflows/ci.yml` se ejecuta en cada pull request y en cada push a `main`. Hace dos cosas en `ubuntu-latest`:

1. `claude plugin validate . --strict`
2. `claude plugin test .`

No necesita secretos ni credenciales: solo instala Claude Code y ejecuta las comprobaciones sobre el repo.

La CI usa la versión de Claude Code fijada en el propio `ci.yml`, en la línea `npm install -g @anthropic-ai/claude-code@2.1.334`. Para actualizarla:

1. Cambia el número de versión en esa línea.
2. Abre un pull request y comprueba que la CI pasa con la nueva versión.

Las actions (`actions/checkout`, `actions/setup-node`) están fijadas por SHA de commit, con la versión en un comentario al lado. Para actualizarlas, cambia el SHA y el comentario a la vez, y revisa `ci.yml` y `release.yml`.

## Publicar una versión

1. Sube `version` en `.claude-plugin/plugin.json`.
2. Añade una sección `## [X.Y.Z] - fecha` en `CHANGELOG.md` con los cambios.
3. Abre un pull request a `main`.
4. Al fusionarlo, `.github/workflows/release.yml` crea el tag `vX.Y.Z` y la release de GitHub con las notas de esa sección.

Reglas del workflow:

- Solo se lanza cuando cambia `.claude-plugin/plugin.json` en `main`, o a mano con `workflow_dispatch`. En ambos casos solo publica si se ejecuta sobre `main`: lanzado desde otra rama, el job se omite.
- Decide por la release, no por el tag: si la release `vX.Y.Z` ya existe, no hace nada y termina en verde con un mensaje claro.
- Si la release no existe pero el tag `vX.Y.Z` sí, crea la release sobre ese tag.
- Si no existen ni el tag ni la release, crea el tag sobre el commit actual y la release a la vez.
- Si el `CHANGELOG.md` no tiene la sección `## [X.Y.Z]` con contenido, el workflow falla. Añádela y relanza.
- Para relanzarlo a mano, ve a Actions, elige **Release**, selecciona la rama `main` y pulsa **Run workflow** (`workflow_dispatch`).

## Etiquetas de versiones anteriores

Las versiones 0.1.0 a 0.1.4 no tienen tag. Para que funcionen los enlaces de comparación del `CHANGELOG.md`, créalos a mano una vez, cada uno sobre el merge de su versión:

| Tag | Commit |
| --- | --- |
| `v0.1.0` | `99c9740` |
| `v0.1.1` | `d02cf90` |
| `v0.1.2` | `35e70e0` |
| `v0.1.3` | `35a54b4` |
| `v0.1.4` | `77c2aa8` |

```
git tag -a vX.Y.Z <sha> -m "vX.Y.Z"
git push origin --tags
```

Si quieres también sus releases, no sirve lanzar el workflow a mano, porque lee la versión actual de `plugin.json`. Créalas con la CLI, con las notas de su sección del changelog en un archivo:

```
gh release create vX.Y.Z --verify-tag --notes-file notas.md
```

## Icono

El icono del plugin está en `.claude-plugin/icon.png` (512 × 512 px). Su fuente editable es `.claude-plugin/icon.svg`. Si cambias el dibujo, regenera el PNG desde el SVG.

El directorio de Anthropic exige un PNG o JPEG cuadrado de entre 512 y 2048 px y menos de 2 MB. Según el aviso del validador (`ICON_MISSING` de `claude plugin validate`), el icono se toma solo la primera vez que se envía el plugin al portal; las versiones siguientes no lo actualizan.
