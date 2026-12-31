# Hermit pasa a Apache 2.0, sin la cláusula contra la reventa

Fecha: 2026-12-29

Estado: **Aceptada** por el dueño, el 2026-12-21 y otra vez el 2026-12-29 (#17).

## Contexto

Hermit se publicaba con la Apache 2.0 más la Commons Clause, que prohíbe venderla. Con esa condición el código se puede leer
y cambiar, pero no es código abierto según la OSI. El dueño quiere que lo sea, y el servicio que firma gratis los
instaladores de Windows (SignPath Foundation) solo acepta proyectos con una licencia de la OSI.

## Decisión

- `LICENSE` es el texto de la Apache 2.0, sin nada añadido, para que GitHub y cualquier herramienta la reconozcan.
- Lo que antes aclaraba esa cláusula va en `NOTICE`: lo que cada quien hace con Hermit es suyo, y el nombre y el logo no
  entran en la licencia (su sección 6), así que una copia modificada lleva los suyos.
- Los instaladores de los tres sistemas llevan `LICENSE` y `NOTICE`. Antes no los llevaban.

## Consecuencias

- Cualquiera puede vender Hermit o una copia suya, si conserva la licencia y los avisos. El dueño lo aceptó sabiéndolo.
- Lo que se publica con esta licencia ya no se le puede retirar a quien lo recibió. Lo publicado antes sigue con la suya.
- El apoyo mensual sigue siendo opcional y no cambia.
- Todo el código es del dueño: no hay aportes de otras personas a los que pedir permiso.

## Lo que falta para firmar con SignPath

Leído en resúmenes de un buscador el 2026-12-29: su página de condiciones no se pudo abrir. Se comprueba antes de pedirla.

- **Nada con dueño privado dentro del instalador.** `@anthropic-ai/claude-agent-sdk` va dentro (`PAQUETES`, en
  `scripts/compilar.mjs`) y no es abierto. Tendría que bajarse al elegir Claude, como ya se baja el SDK de Cursor.
- **El apoyo mensual y lo que solo abre la llave del creador:** no se sabe si lo aceptan. Se les pregunta.
- Si no puede ser, un certificado de pago, que `scripts/compilar.mjs` ya admite (ADR 0017).
