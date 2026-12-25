# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-25.

## Hecho

- `desarrollo` está en `47297fc`: la app entera en español y en inglés (Spec 13, #12), con el instalador, los correos y
  las páginas de pago. Las pantallas que solo abre el creador siguen en español, por decisión del dueño.
- La última etiqueta es `v0.8.0-alpha.14`. No hay arreglos sueltos a medias.
- Qué specs están hechas y cuáles no: #15.

## Listo, sin entrar en `desarrollo`

La rama `spec/13-estilos-ingles` ya tiene todo lo de `desarrollo` y añade:

- Presentaciones, explicativos y Stickman en inglés: textos, cifras y guía (#632, #633, #635). La portada con IA pide su
  título en el idioma del video (#642).
- Arreglos de fallos que hoy pasan en español: cifras que cambiaban en los explicativos (#637), los tiempos y los
  subtítulos de Stickman (#639), y la entrega de un artículo (#644) y de una publicación de Facebook (#646), que no salía.

Falta su PR hacia `desarrollo`, el CI en los 3 sistemas (los PR hacia una rama `spec/...` no lo corren) y el «sí» del dueño.

Esos tres estilos todavía no ofrecen el inglés; de las cards, solo «Imágenes con IA» lo ofrece. Para abrirlo en cada uno
se añade `"idiomas": ["es-419", "en"]` a su card en `cards.json`, después de esto:

- **Los tres:** que el dueño vea una pieza terminada en inglés.
- **Explicativos y Stickman:** además, la voz en inglés. Falta medir cuándo se dice cada palabra; el estudio está en #631.

## Espera al dueño

- Crear la etiqueta `v0.8.0-alpha.15` sobre `47297fc` (Spec 13: la app en dos idiomas).
- El «sí» para que `spec/13-estilos-ingles` entre en `desarrollo`.
- Para la voz en inglés: una grabación suya en inglés y el «sí» a descargar el alineador, de unos 360 MB. Con la grabación
  se mide primero si hace falta.
- `video-el-diff`: una cifra que corre con miles y decimales acaba distinta (`$1,234.50` termina en `$123450`). Su
  plantilla solo se toca con su «sí».
- Spec 16 (#17), la licencia y la firma de Windows: falta aclarar las condiciones de SignPath.
- SQLite (Spec 7, #6): que corra `npm run medir-datos` en su computadora.
- Spec 18 (#39), un segundo motor de video: medido y no adoptado (ADR 0018). Sigue abierta solo por si quiere medirlo en
  su computadora.
- Antes de una versión para clientes, en su computadora: instalar y abrir Hermit por primera vez en español y en inglés,
  hablar en inglés con un agente real, exportar un video real de cada tipo, medir `npm run medir-exportar -- 2m`
  (meta: 66 s o menos), y cerrar, apagar y actualizar Hermit con algo trabajando.

## Sigue

1. Abrir el PR de `spec/13-estilos-ingles` hacia `desarrollo` y dejar su CI en verde.
2. Con la grabación y el «sí» del dueño, la voz en inglés; luego, abrir el inglés en cada estilo y cerrar #12.
3. Antes de desplegar el Worker de `licencias/`, aplicar su migración `0015_idioma.sql` (`docs/agents/publicacion.md`).
4. #352, un pico de sonido al exportar mezclas de golpes secos: decidir si vale la pena.

## Para quien pruebe

- El CI de Mac a veces no consigue máquina en GitHub y cancela el trabajo sin correrlo: se repite. Una prueba que falla de
  verdad no se repite: se arregla.
- Las pruebas con navegador esperan con `ESPERA` (`web/src/navegador-de-prueba.ts`), el único límite. No sirve para medir
  velocidad ni para probar que algo no aparece: eso lleva su propio tope.
- Windows no borra una carpeta hasta que su proceso acaba de salir (`rm` con reintentos), y en Mac «seleccionar todo» es
  `ControlOrMeta+a`. En el Editor, se mide cuando acabó su animación de entrada.
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta, y el de Codex lo arranca Hermit solo si lo encuentra.
