# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-24.

## Publicado

- `v0.8.0-alpha.4` sobre `123951e` (`desarrollo`), 2026-12-21: Spec 14 completa (#13).
- En `desarrollo`, sin etiqueta todavía (la próxima, `v0.8.0-alpha.5`, la crea el dueño sobre `62b0a76`):
  - Spec 4 (#3): el router del servidor en una tabla ordenada (`server/rutas.ts`).
  - Spec 5 (#4): todo cuerpo de un pedido se lee con esquema y tope.
  - Spec 6, fases A a D (#5): «Abrir carpeta» seguro, IPC solo de Hermit, llave del panel por cabecera, CSP paso 1.
  - Spec 9 (#8): los tipos compartidos por dominio, en `shared/tipos/`.
  - Spec 11 (#10): el Worker de `licencias` en módulos.
  - Spec 21 (#47): el Editor exporta solo lo que cambió.
  - Specs 15 y 22 (#14 y #82, PR #407): todo se edita desde el Editor, con estilos y animaciones de subtítulos,
    transiciones y animaciones de clips. Los contratos están en `docs/agents/editor-clips.md` y
    `docs/agents/editor-declaracion.md`.

## En curso

Cada spec tiene su rama, y su plan con las decisiones está en los comentarios de su issue.

- Spec 7 (#6), `spec/07-persistencia`: fases A a D hechas. Falta ponerla al día (#413). SQLite espera a que el dueño corra
  `npm run medir-datos` y decida.
- Spec 8 (#7), `spec/08-modulos`: `en-vivo` y el almacén de Flow, hechos. Sigue `server/recortes.ts`, un PR a la vez,
  empezando por la portada (#411). `redes` (#385) espera a la Spec 7; `etapas` y el estudio de Flow, a la 23.
- Spec 10 (#9), `spec/10-web`: partes A a F hechas. Sigue el Editor (#410), y después las piezas que lo hacen más rápido
  (10.H a 10.K): medir con un perfil antes de escribir esas issues.
- Spec 12 (#11), `spec/12-skills`: falta la 12.D (#412).
- Spec 23 (#142), la biblioteca de imágenes, `spec/23-biblioteca`: fases 1 a 6 hechas, falta la 7. Está muy atrás de
  `desarrollo` y choca en `server/flow/index.ts`, `server/estudio-imagenes.test.ts` y `web/src/Iconos.tsx`.

## Sigue

- Plan completo en #15. Sin empezar: Spec 13 (#12), 16 (#17), 17 (#27), 18 (#39), 19 (#26) y 20 (#40), y la 6.E.
- Le toca al dueño, en su equipo, antes de una versión: exportar un video real de El Diff y de otro estilo, y medir
  `npm run medir-exportar -- 2m` (meta: 66 s o menos).
- El CI de Mac a veces no consigue máquina en GitHub y cancela el trabajo sin correrlo: se repite. En el Mac Intel, el
  reloj de CPU del hilo marca a veces de más, y por eso la prueba de los 50 ms juzga la mediana de tres pasadas (#395, de
  momento solo en `spec/08-modulos`).
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta.
