# Desarrollo en local

## Cargar el plugin desde la carpeta

Arranca Claude Code apuntando a tu copia del repo:

```
claude --plugin-dir C:\ruta\a\workflow-agentes
```

En una sesión interactiva, Claude Code recarga el mod al terminar cada turno en el que cambies sus archivos.

## Comprobar el plugin

```
claude plugin validate .
```

Lee el manifiesto, los agentes y el módulo de hooks como lo hará Claude Code, y avisa de lo que rechazaría.

```
claude plugin test .
```

Ejecuta los tests de `tests/` contra el propio motor: el panel en las distintas superficies (terminal, escritorio, VS Code, móvil), la suma de tokens y el cálculo de costes.

## Comprobar tipos

Claude Code deja los tipos de su API en `.claude-plugin/types/` la primera vez que carga el mod (esa carpeta está en `.gitignore`). Después:

```
npx -p typescript@5 tsc -p .
```

## Probar el workflow de verdad

1. Carga el plugin con `--plugin-dir`.
2. Abre un proyecto de prueba y escribe `/workflow añade un test para la función X`.
3. Mira el panel: el Director aparece arriba en "Ahora" y, debajo de él, el Explorador o el Planificador como ramas del árbol. Cada subagente desaparece de "Ahora" al terminar y pasa a "Historial".
4. Para probar el enrutado, pide algo imposible tal cual (por ejemplo, usar una API que no existe) y comprueba que el Director replanifica y, al final, te hace una pregunta.
