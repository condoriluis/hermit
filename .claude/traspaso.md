# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-22.

## Publicado

- `v0.8.0-alpha.4` sobre `123951e` (`desarrollo`), 2026-12-21: Spec 14 completa (#13).
- En `desarrollo`, sin etiqueta todavía (la próxima, `v0.8.0-alpha.5`, la crea el dueño):
  - Spec 4 completa (#3, PR #112): el router del servidor sale de `server/index.ts` (de 1.301 a 379 líneas). Las rutas
    están en una tabla ordenada (`server/rutas.ts`, `server/rutas/`), y `server/rutas.test.ts` fija la lista y su orden.
  - Arreglos: Devin sin red ya no tumba el servidor (#97); la vista previa de los subtítulos es igual a cualquier tamaño
    (#91); las 17 fuentes de subtítulos son locales y las mismas en la previa y en el export (#103); las flechas y la
    barra de progreso del Editor avanzan desde donde está la vista previa (#108).

## En curso

- Spec 21 (#47), exportación rápida del Editor de clips, en la rama `spec/21-exportar`:
  - Fases hechas: 21.A (#52, medir) y 21.B (#80, la capa de subtítulos solo se rehace si cambió).
  - Con agente: 21.C (#98, una exportación sin cambios es inmediata y se codifica una vez).
  - Siguen: 21.D (caché por tramo) y 21.E (caché de Whisper, progreso y cancelar), y luego el PR final.
- Spec 22 (#82), estilos y animaciones de subtítulos. La auditoría 22.A (#83) está hecha y el dueño aprobó 8 estilos y 6
  animaciones. Arreglados T3 (#91) y T4 (#103). La 22.B (T1, T2, T5, T7 y T8) espera a la Spec 21, porque toca `unir.py`.
- Arreglos con agente hacia `desarrollo`: #113 (restos de un renombrado viejo) y #114 (errores en la consola al arrastrar
  el cabezal).
- Bloqueada: #109 (quitar del repo el nombre de un producto de terceros). Empieza cuando se fusionen #98, #113 y #114.

## Sigue

- Plan completo en #15. Pendientes: Spec 15 (#14, todo editable desde el Editor), Spec 16 (#17), 17 (#27), 18 (#39),
  19 (#26) y 20 (#40).
- Descarga de Flow que falló en la copia de prueba del dueño: falta su evidencia en `data/flow/fallos/*-bajar.*`.
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta. Los scripts de humo de la Spec 4 lo simulan (ver los PR #106 y #111).
