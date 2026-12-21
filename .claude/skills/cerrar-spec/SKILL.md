---

name: cerrar-spec
description: Cierra una spec de Hermit cuando todas sus fases están fusionadas en su rama (PR final hacia desarrollo, CI en los 3 sistemas, plan #15 al día, traspaso reescrito) y deja la etiqueta al dueño. Úsala al terminar la última fase de una spec.
---

# Cerrar una spec

Lo hace el agente principal. Lee antes `AGENTS.md`, `.claude/lecciones.md` y `.claude/traspaso.md`.

1. **Todo dentro.** Cada sub-issue de la spec está cerrada
   (`gh api repos/condoriluis/hermit/issues/<spec>/sub_issues`) y su PR fusionado en `spec/NN-<nombre>`.
2. **El PR final.** De `spec/NN-<nombre>` hacia `desarrollo`, en inglés, con lo que cambia la spec entera y
   `Closes #<spec>`. La guardia `archivos` deja pasar una rama `spec/...` sin mirar sus archivos: cada fase ya pasó la
   suya (la guardia, si ya estaba en `main`, o la revisión a mano de Files).
3. **El CI en los 3 sistemas.** Es la primera vez que la spec corre en Windows, Mac y Linux (`calidad` y `comprobar`
   solo se disparan con PR hacia `main` o `desarrollo`): espera `calidad` y los 4 `comprobar` en verde y arregla lo que
   falle con una issue y su PR hacia la spec.
4. **La fusión.** Pídela al dueño como dice `.claude/lecciones.md` («El dueño»). Con su «sí», «Rebase and merge».
5. **El plan.** Actualiza la issue del plan (#15): la spec queda hecha y se dice cuál sigue.
6. **El traspaso.** Reescribe `.claude/traspaso.md` entero, en una página: lo publicado, lo que está en curso y lo que
   sigue. Va por su propia issue y PR, como todo cambio.
7. **La etiqueta.** La crea el dueño, nunca una sesión. Dile sobre qué commit de `desarrollo` y con qué nombre.
