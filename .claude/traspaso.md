# Traspaso

Dónde quedó el trabajo. Se reescribe entero al cerrar cada spec o versión, en una página como máximo. Se lee con
`AGENTS.md` y `.claude/lecciones.md`. Reescrito el 2026-12-25.

## Hecho

- La app entera en español y en inglés (Spec 13, #12), con el instalador, los correos y las páginas de pago. Las pantallas
  que solo abre el creador siguen en español, por decisión del dueño.
- Presentaciones, explicativos y Stickman en inglés: textos, cifras y guía (#632, #633, #635). La portada con IA pide su
  título en el idioma del video (#642). Todo entró con el PR final de `spec/13-estilos-ingles`.
- En ese mismo PR, arreglos de fallos que había en español: cifras que cambiaban en los explicativos (#637), los tiempos y
  los subtítulos de Stickman (#639), y la entrega de un artículo (#644) y de una publicación de Facebook (#646), que no
  salía.
- La última etiqueta es `v0.8.0-alpha.14`. No hay arreglos sueltos a medias.
- Qué specs están hechas y cuáles no: #15.

## Falta para ofrecer el inglés en esos tres estilos

Su card todavía no lo ofrece; de todas, solo «Imágenes con IA» lo hace. Para abrirlo en cada uno se añade
`"idiomas": ["es-419", "en"]` a su card en `cards.json`, después de esto:

- **Los tres:** que el dueño vea una pieza terminada en inglés.
- **Explicativos y Stickman:** además, la voz en inglés. Falta medir cuándo se dice cada palabra; el estudio está en #631.

## Espera al dueño

- Crear la etiqueta `v0.8.0-alpha.15` sobre `47297fc` (Spec 13: la app en dos idiomas).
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

1. Con la grabación y el «sí» del dueño, la voz en inglés; luego, abrir el inglés en cada estilo y cerrar #12.
2. Antes de desplegar el Worker de `licencias/`, aplicar su migración `0015_idioma.sql` (`docs/agents/publicacion.md`).
3. #352, un pico de sonido al exportar mezclas de golpes secos: decidir si vale la pena.

## Para quien pruebe

- El CI de un PR hacia `desarrollo` corre en 4 sistemas: Ubuntu, Windows y dos Mac. A veces no consigue máquina de Mac en
  GitHub y cancela el trabajo sin correrlo: se repite. Una prueba que falla de verdad no se repite: se arregla.
- Las pruebas con navegador esperan con `ESPERA` (`web/src/navegador-de-prueba.ts`), el único límite. No sirve para medir
  velocidad ni para probar que algo no aparece: eso lleva su propio tope.
- Windows no borra una carpeta hasta que su proceso acaba de salir (`rm` con reintentos), y en Mac «seleccionar todo» es
  `ControlOrMeta+a`. En el Editor, se mide cuando acabó su animación de entrada.
- En las pruebas con el servidor real, los agentes van simulados: en la nube, el programa de Claude Code responde sin
  iniciar sesión y gasta, y el de Codex lo arranca Hermit solo si lo encuentra.
