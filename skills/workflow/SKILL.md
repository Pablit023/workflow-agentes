---
name: workflow
description: Arranca el workflow de agentes para una tarea de desarrollo. Úsala cuando el usuario escriba /workflow o /workflow-agentes:workflow, pida "usa el equipo de agentes", "que lo haga el Director" o quiera que una tarea grande se divida entre Planificador, Programador, Tester y Revisor.
---

# Workflow de agentes

Entrega la tarea al **Director** y deja que él coordine al equipo.

1. Lanza el agente `workflow-agentes:director` con la herramienta Agent. Pásale en el prompt:
   - la tarea del usuario, con sus palabras exactas;
   - el contexto que ya tengas (archivos relevantes, restricciones, lo que el usuario haya dicho antes).
2. Cuando el Director termine, resume al usuario lo que se hizo, lo que queda pendiente y cualquier pregunta que el Director haya devuelto.
3. Si el Director devuelve una **pregunta para el usuario** (porque la tarea siguió fallando después de replanificar), hazla tal cual y espera la respuesta antes de volver a lanzarlo.

No hagas tú el trabajo de los especialistas: el valor del workflow está en que cada agente use su modelo y su rol.

El panel de agentes se abre con `/agentes` y muestra quién trabaja, en qué, y los tokens y el coste estimado por agente.
