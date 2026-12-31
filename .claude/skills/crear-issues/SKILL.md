---

name: crear-issues
description: Parte una spec o un pedido de Hermit en issues para agentes (una área, tamaño mediano, Files completo, dependencias y paralelos), con etiquetas y sub-issues. Úsala al convertir un plan en trabajo para agentes.
---

# Crear issues para agentes

Lee antes `AGENTS.md`, `.claude/lecciones.md`, `docs/agents/issue-tracker.md` y `docs/agents/triage-labels.md`.

1. **Una área por issue, de tamaño mediano.** Lo que un agente termina en una rama y un PR, sin tocar el área de otro.
2. **El formato.** El de `.github/ISSUE_TEMPLATE/agente.yml`, en inglés: Kind, Goal, Read first, Acceptance, Out of
   scope, **Files**, **Depends on** y **Parallel with**.
3. **Files completo.** Cada ruta que el trabajo toca, una por línea, también tests, docs y `package.json` si cambian.
   Una ruta que termina en `/` cubre su carpeta; úsala solo cuando la issue de verdad es dueña de esa carpeta. La guardia
   de CI `archivos` rechaza el PR que cambie algo que no esté ahí desde que esté en `main` (antes no corre y quien revisa
   compara a mano; ver `docs/agents/issue-tracker.md`).
4. **Paralelo.** Dos issues van en «Parallel with» solo si no comparten ningún archivo de Files. Si comparten, una va en
   «Depends on» de la otra.
5. **Crear.** Con `gh api repos/condoriluis/hermit/issues -f title=... -F body=@<archivo>` y las etiquetas de
   `docs/agents/triage-labels.md`: `ready-for-agent` si está lista; `bloqueado` si tiene bloqueantes abiertos. Una spec
   lleva `especificacion` y nunca `ready-for-agent`.
6. **Relaciones.** Sub-issue de su spec
   (`gh api -X POST repos/condoriluis/hermit/issues/<spec>/sub_issues -F sub_issue_id=<id>`) y bloqueos nativos
   (`.../issues/<n>/dependencies/blocked_by -F issue_id=<id>`), con el `.id` numérico de la issue, no su número.
