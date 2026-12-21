---

name: revisar-pr
description: Revisa el PR de un agente en Hermit (comprobaciones propias, diff contra la issue, test antes del arreglo, CI en los 3 sistemas), deja el comentario de revisión y pide la fusión al dueño. Úsala cuando un agente entregue un PR.
---

# Revisar un PR

Lo hace el agente principal. Lee antes `AGENTS.md`, `.claude/lecciones.md` y `.claude/traspaso.md`.

1. **Contexto.** La issue que cierra (`Closes #N`) y el PR:
   `gh api repos/condoriluis/hermit/pulls/<n>` y `gh api repos/condoriluis/hermit/pulls/<n>/files`.
2. **Alcance.** Cada archivo cambiado está en **Files** de la issue: compara a mano la lista de `pulls/<n>/files`
   con Files. La guardia `archivos` lo comprueba también, pero solo desde que `.github/workflows/archivos.yml` está en
   `main` (`pull_request_target` corre desde la rama por defecto); hasta entonces no corre y tu comparación es la única.
   El cambio cumple su Acceptance sin salirse de Out of scope.
3. **Comprobaciones propias.** En la rama del PR, dentro de su copia de trabajo: `npm run typecheck`, `npm test` y
   `npm run comprobar-skills`. No te fíes del reporte del agente.
4. **Test antes del arreglo.** El test nuevo falla sin el arreglo: córrelo sobre la rama base o revirtiendo el arreglo
   en local.
5. **Sin parches.** El arreglo quita la causa y no esconde el síntoma. Los archivos sin formato llevan antes su commit
   de formato, y los commits son de `condoriluis` con los trailers.
6. **El CI.** `gh api repos/condoriluis/hermit/commits/<sha>/check-runs`: `calidad` y `comprobar` en Windows, Mac
   (Intel y Apple Silicon) y Linux, todos en verde, y `archivos` también en verde una vez que la guardia esté en `main`
   (antes no aparece). Un PR que cambia la guardia trae además `archivos (versión del PR)`. Un PR hacia `spec/...` no
   corre `calidad` ni `comprobar` (sus workflows solo se disparan con PR hacia `main` o `desarrollo`): solo `archivos`,
   cuando esté en `main`, y los sistemas se prueban en el PR final de la spec.
7. **El comentario.** Uno de revisión en el PR (`gh api repos/condoriluis/hermit/issues/<n>/comments -f body=...`): qué
   comprobaste, qué encontraste y el veredicto, en inglés, con el pie de Claude Code.
8. **La fusión.** Si hay algo que cambiar, se lo devuelves al agente. Si está bien, pides la fusión al dueño como dice
   `.claude/lecciones.md` («El dueño»). Con su «sí»: «Rebase and merge»
   (`gh api -X PUT repos/condoriluis/hermit/pulls/<n>/merge -f merge_method=rebase`).
9. **Limpieza.** Cierra la issue si no se cerró sola (solo se cierra sola al llegar a `main`), retira `bloqueado` de las
   que liberó, y borra la copia de trabajo y la rama local del agente (`git worktree remove`, `git branch -D`). La rama
   remota la borra GitHub al fusionar si el repo lo tiene activado; ninguna sesión puede borrarla a mano.
