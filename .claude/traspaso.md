# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-25.

## Publicado

- `v0.8.0-alpha.4` sobre `123951e` (`desarrollo`), 2026-12-21: Spec 14 completa (#13).
- En `desarrollo`, con su etiqueta pendiente (las crea el dueño):

  | Etiqueta          | Sobre     | Qué trae                                                                      |
  | ----------------- | --------- | ----------------------------------------------------------------------------- |
  | `v0.8.0-alpha.5`  | `62b0a76` | Specs 4, 5, 9, 11, 21, 15 y 22                                                |
  | `v0.8.0-alpha.6`  | `f5f17e1` | Spec 12: una sola base de Python para los estilos de video                    |
  | `v0.8.0-alpha.7`  | `6a46d8b` | Spec 7: escrituras seguras y sin ciclos entre módulos                         |
  | `v0.8.0-alpha.8`  | `add8ea0` | Spec 23: una sola biblioteca de imágenes                                      |
  | `v0.8.0-alpha.9`  | `fe048c5` | Spec 6: la seguridad                                                          |
  | `v0.8.0-alpha.10` | `bffc903` | Spec 8: el servidor, en módulos                                               |
  | `v0.8.0-alpha.11` | `c8cbd55` | Spec 19: las pantallas, desde 900×600                                         |
  | `v0.8.0-alpha.12` | `3f73d80` | Spec 10: la web, en piezas y sin perder ediciones                             |
  | `v0.8.0-alpha.13` | `5ee1552` | Spec 17: búsqueda y galerías rápidas; el aviso antes de cerrar (#528)         |
  | `v0.8.0-alpha.14` | `7cca81b` | Spec 20: el chat del estudio sabe qué miras, y deshace el último turno        |

## En curso

Arreglos sueltos hacia `desarrollo`, cada uno con su issue:

- #545: la onda de un audio desaparece al acercar el zoom. Es lo único que faltaba de la fase E de la Spec 14, ya medida;
  la F (Rust) no se hace: el servidor no se detiene más de 17 ms.
- #546: un programa que no arranca no debe cerrar el servidor.
- #548: en el estudio de imágenes, la que espera a Google Flow bloquea a las demás.

## Sigue

- El plan completo está en #15. Spec 13 (#12), los dos idiomas, ya puede empezar: su plan, las diez decisiones para el
  dueño y los borradores de sus 25 issues están en sus comentarios. Antes de crearlas hay que repasar sus listas de
  archivos: el código cambió desde entonces.
- Spec 16 (#17), la licencia y la firma de Windows: espera la decisión del dueño.
- SQLite (Spec 7, #6): espera a que el dueño corra `npm run medir-datos`.
- Spec 18 (#39): un segundo motor de video, medido y no adoptado por ahora (ADR 0018).
- Antes de una versión para clientes, en la computadora del dueño: exportar un video real de cada tipo, medir
  `npm run medir-exportar -- 2m` (meta: 66 s o menos), y cerrar, apagar y actualizar Hermit con algo trabajando.

## Para quien pruebe

- El CI de Mac a veces no consigue máquina en GitHub y cancela el trabajo sin correrlo: se repite. Una prueba que falla de
  verdad no se repite: se arregla.
- Windows no borra una carpeta hasta que su proceso acaba de salir (`rm` con reintentos), y en Mac «seleccionar todo» es
  `ControlOrMeta+a`. En el Editor, se mide cuando acabó su animación de entrada.
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta, y el de Codex lo arranca Hermit solo si lo encuentra.
