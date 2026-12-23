# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-23.

## Publicado

- `v0.8.0-alpha.4` sobre `123951e` (`desarrollo`), 2026-12-21: Spec 14 completa (#13).
- En `desarrollo`, sin etiqueta todavía (la próxima, `v0.8.0-alpha.5`, la crea el dueño sobre `a35d103`):
  - Spec 4 completa (#3, PR #112): el router del servidor en una tabla ordenada (`server/rutas.ts`, `server/rutas/`).
  - Spec 21 completa (#47, PR #193): el Editor de clips exporta solo lo que cambió. Mide (21.A), rehace la capa de
    subtítulos solo si cambió (21.B), una exportación sin cambios es inmediata (21.C), caché por tramo (21.D), y
    codificación por hardware, avance que solo sube con el tiempo que falta, y «Cancelar» (21.E).
  - Arreglos: #91, #97, #103, #108, #109, #113 y #114.

## En curso

- Spec 15 (#14), todo editable desde el Editor, en la rama `spec/15-editable`:
  - Hechos: el contrato de declaración (15.O, `docs/agents/editor-declaracion.md`), los cambios por capa
    (15.P, `public/edicion.json` con `capas` y su huella), y la regla de que un texto quepa (#186: baja hasta el 70 % y
    avisa si no cabe o si se tapa con otra capa).
  - Editables: Publicidad, Crimen, Top, Política, la historia narrada, el Documental y el Reel de comedia. El Diff se
    declara de solo lectura (#199). Video explicativo y Stickman dicen en su skill qué se cambia en el Editor (#200).
  - El MCP `editor` ve las pistas declaradas antes del primer guardado (#202).
  - Siguen las fases de audio y exportación (15.N y las demás de la auditoría de #14 y #164): ya pueden empezar, porque
    la Spec 21 está en `desarrollo`.
- Spec 23 (#142), la biblioteca de imágenes, en la rama `spec/23-biblioteca`: fases 23.1 a 23.6 hechas; falta la 7.
- Spec 22 (#82), estilos y animaciones de subtítulos: la 22.B (T1, T2, T5, T7 y T8) ya puede empezar.

## Sigue

- Plan completo en #15. Pendientes: Spec 15 (#14), 22 (#82), 23 (#142), 16 (#17), 17 (#27), 18 (#39), 19 (#26) y
  20 (#40).
- El dueño mide la exportación por hardware en su equipo: `npm run medir-exportar -- 2m`, meta 66 s o menos.
- El CI de Mac con chip Apple a veces no consigue máquina en GitHub y cancela el trabajo sin correrlo: se repite una vez,
  más tarde.
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta. Los scripts de humo de la Spec 4 lo simulan (ver los PR #106 y #111).
