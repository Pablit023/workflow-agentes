# Enrutado de fallos y escalado

El Director decide a quién va cada fallo según su tipo. Las reglas completas están en [agents/director.md](../agents/director.md); aquí se explican con ejemplos.

## Tipos de fallo

| Tipo | Ejemplo | A quién va |
| --- | --- | --- |
| **Implementación** | Un test falla porque una función devuelve `null` cuando la lista está vacía. | **Programador**, con la salida completa del error. |
| **Diseño o arquitectura** | El plan dice "añade un campo a la tabla", pero la tabla la genera otro servicio que no controlamos. | **Planificador**, con el plan anterior y la explicación. |
| **Falta de información** | Nadie sabe si la librería de fechas admite zonas horarias en la versión instalada. | **Investigador** con la pregunta, y luego **Planificador** con la respuesta. |

## Escalado

```mermaid
stateDiagram-v2
    [*] --> Programador
    Programador --> Tester: hecho
    Tester --> [*]: pasa
    Tester --> Programador: fallo de implementación (intento n)
    Programador --> Planificador: 3 fallos seguidos en lo mismo (2 si el error es idéntico)
    Planificador --> Programador: plan nuevo, contador a cero
    Programador --> Usuario: sigue fallando tras replanificar
    Usuario --> [*]
```

1. El Director lleva un contador **por problema**: mismo paso y mismo error o síntoma.
2. Al tercer fallo seguido del Programador en lo mismo (o al segundo, si el error es idéntico), deja de reintentar y lo trata como fallo de diseño: va al Planificador con los intentos y los errores.
3. Con el plan nuevo, el contador vuelve a cero.
4. Si después de replanificar vuelve a fallar en lo mismo, o el Planificador no encuentra otra vía, el Director para y devuelve un bloque `## Pregunta para el usuario`. La skill `/workflow-agentes:workflow` se lo hace llegar al usuario tal cual y espera su respuesta.

## Por qué así

- Reintentar el mismo arreglo una y otra vez gasta tokens sin avanzar: si un Programador en Sonnet no lo consigue en 2-3 intentos, suele ser que el enfoque está mal, y eso lo decide mejor el Planificador, que replanifica con la visión de conjunto.
- La falta de información no se arregla programando: primero hay que saber, y luego replanificar con lo que se sabe.
- El usuario solo entra cuando el equipo ya ha agotado sus opciones, y recibe una pregunta concreta, no un "no he podido".
