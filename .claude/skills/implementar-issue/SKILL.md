---

name: implementar-issue
description: Implementa una issue de Hermit de principio a fin (rama, test que falla, arreglo, comprobaciones, commits y PR) y reporta al agente principal. Úsala cuando te asignen una issue para programar.
---

# Implementar una issue

Antes que nada, lee `AGENTS.md`, `.claude/lecciones.md`, `.claude/traspaso.md` y `CONTRIBUTING.md`. Ellos mandan; esto
es el orden de los pasos.

1. **La issue.** `gh api repos/condoriluis/hermit/issues/<n> --jq .body`. Lee Goal, Read first, Acceptance, Out of
   scope, **Files**, **Depends on** y **Parallel with**. Si una issue de «Depends on» sigue abierta, para y repórtalo.
   Solo puedes cambiar lo que lista **Files**: el principal lo revisa a mano, y la guardia de CI `archivos`
   (`scripts/archivos-del-issue.ts`) rechaza el resto desde que esté en `main` (antes no corre; ver
   `docs/agents/issue-tracker.md`). Si de verdad hace falta otro archivo, pídeselo al principal antes de tocarlo.
2. **La rama.** `gh api user --jq .login` debe decir `condoriluis`. Luego `git fetch origin` y crea la rama desde
   `origin/desarrollo`, o desde `origin/spec/NN-...` si la issue es fase de una spec. Nunca desde `main` ni desde lo que
   tenga tu copia de trabajo.
3. **Formato primero.** Cada archivo que vas a cambiar y que aún no tiene el formato de Biome va en un commit solo de
   formato (`npm run formato -- <archivo>`), antes de tu cambio. Nunca Biome sobre una carpeta.
4. **Un test que falla.** Escribe primero el test que muestra el fallo y córrelo para verlo fallar
   (`node --import tsx --test <archivo>`).
5. **El arreglo.** El más pequeño que quita la causa, sin parches. Lee la cabecera del módulo y `docs/agents/mapa.md`.
6. **Comprobaciones.** `npm run typecheck`, `npm test` y `npm run comprobar-skills`, todas en verde. Los `.md`, `.json`
   y `.ts` que tocas pasan `npx biome check <archivo>`.
7. **Commits.** Autor `condoriluis` con el correo `noreply` de la cuenta
   (`git -c user.name=condoriluis -c user.email=108288574+condoriluis@users.noreply.github.com commit`), mensaje en
   español y los trailers `Co-Authored-By` y `Claude-Session` al final.
8. **El PR.** Push de tu rama y PR por `gh api` REST hacia la rama de la que saliste, en inglés, con
   `.github/PULL_REQUEST_TEMPLATE.md` y `Closes #<n>` en la descripción.
9. **El CI.** Espera los checks de tu último commit
   (`gh api repos/condoriluis/hermit/commits/<sha>/check-runs`) y arregla lo que falle. Un PR hacia `spec/...` corre
   `calidad` y `comprobar` solo en Ubuntu: los otros sistemas los pide el principal.
10. **El reporte.** Al principal, nunca al dueño: URL del PR, commits, archivos, el test que falla sin el arreglo, las
    comprobaciones y el estado del CI. Nunca fusiones.
