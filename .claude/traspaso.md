# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-24.

## Publicado

- `v0.8.0-alpha.4` sobre `123951e` (`desarrollo`), 2026-12-21: Spec 14 completa (#13).
- En `desarrollo`, con su etiqueta pendiente (las crea el dueño):
  - `v0.8.0-alpha.5` sobre `62b0a76`: Specs 4, 5, 9, 11, 21, 15 y 22. Los contratos del Editor están en
    `docs/agents/editor-clips.md` y `docs/agents/editor-declaracion.md`.
  - `v0.8.0-alpha.6` sobre `f5f17e1`: Spec 12 (#11), una sola base de Python para los estilos de video.
  - `v0.8.0-alpha.7` sobre `6a46d8b`: Spec 7 (#6), escrituras seguras y sin ciclos entre módulos. SQLite espera a que el
    dueño corra `npm run medir-datos` y decida.
  - `v0.8.0-alpha.8` sobre `add8ea0`: Spec 23 (#142), una sola biblioteca de imágenes.
  - `v0.8.0-alpha.9` sobre `fe048c5`: Spec 6 (#5), la seguridad. El HTML que hace un agente corre aislado de Hermit
    (`shared/aparte.ts`, `server/servir.ts`).

## En curso

Cada spec tiene su rama, y su plan con las decisiones está en los comentarios de su issue. Los PR ya aceptados se juntan
en una rama `spec/NN-union`, que pasa el CI una sola vez y luego avanza la de la spec.

- Spec 8 (#7), `spec/08-modulos`: de `server/recortes.ts` faltan las rutas (#476); de `redes`, la foto en varias páginas
  (#474). Después, `etapas` y el estudio de Flow.
- Spec 10 (#9), `spec/10-web`: el Editor, por partes. Sigue la escala quieta al arrastrar (#459) y luego las capas (#460).
- Spec 17 (#27), `spec/17-rendimiento`: «Mis videos» (#445) y luego la 17.F (#449); la 17.C (#446) y la 17.E (#448),
  cuando la Spec 10 esté en `desarrollo`.
- Spec 18 (#39), `spec/18-segundo-motor`: solo se evalúa un segundo motor de video; no cambia nada de lo que hay.
- Spec 19 (#26), `spec/19-pantallas`: todas las pantallas desde 900×600. Falta la 19.F (#438) y, al final y sola, la
  19.G (#439).
- Spec 20 (#40), `spec/20-chat`: el chat del estudio. El servidor y las skills (#469, #470) van ahora; las pantallas,
  cuando las Specs 10 y 19 estén en `desarrollo`.

## Sigue

- Plan completo en #15. Spec 13 (#12), los dos idiomas: el plan y los borradores de sus 25 issues están en sus
  comentarios, y empieza después de las Specs 8, 10, 19 y 20. Spec 16 (#17), la licencia, espera la decisión del dueño.
- Le toca al dueño, en su equipo, antes de una versión: exportar un video real de cada tipo y medir
  `npm run medir-exportar -- 2m` (meta: 66 s o menos).
- El CI de Mac a veces no consigue máquina en GitHub y cancela el trabajo sin correrlo: se repite. En el Mac Intel, el
  reloj de CPU del hilo marca a veces de más, y por eso la prueba de los 50 ms juzga la mediana de tres pasadas (#395, de
  momento solo en `spec/08-modulos`).
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta, y el de Codex lo arranca Hermit solo si lo encuentra.
