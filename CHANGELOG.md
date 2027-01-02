# Cambios

Versiones con [SemVer](https://semver.org/lang/es/). `package.json` lleva la versión que se construye (`0.9.0`); cada spec
terminado se marca con un tag de git `v0.8.0-alpha.N`. Lo que se publica a los usuarios sale de la rama `venta`.

## 0.9.0

- **Video explicativo** estrena el aspecto «truco»: trucos del huerto, la cocina y la casa que pasan a la vista en 3D, con la
  tierra abierta para ver por qué funcionan (#842).
- **Datos animados** estrena el aspecto «mundo»: los datos se cuentan con cosas, personas y lugares en 3D (#837).
- **Por dentro** estrena el aspecto «gigante»: un puente, un ascensor y un edificio en un terremoto, explicados de cerca y con
  gente (#841).
- **Historia real** estrena el aspecto «cómic»: historias verdaderas con dibujos propios, que se cambian desde el Editor (#836).
- Un video con golpes secos ya no se pierde al final por el sonido: si al comprimirlo el pico pasa de −1 dBTP, todos los estilos
  lo bajan solos, sin volver a dibujar la imagen, como ya hacía el Editor (#845).
- Con una voz de verdad, los videos ya no se paran por una cifra («74» y «setenta y cuatro» son la misma), y los subtítulos
  llevan las palabras y los signos del guion. Además, el cómic cuida la memoria, los títulos del mundo no se cortan en Windows,
  los decimales van iguales en toda la pantalla, los rótulos de un truco no tapan nada, el sonido queda por debajo de −1 dBTP y
  cancelar no deja restos (#847).
- En «Nuevo chat» los estilos usan toda la pantalla y la barra para escribir flota abajo, en una línea que crece al usarla. Qué
  hace cada estilo se abre desde su nombre (#852).
- «Gigante» y «truco» salen con la calidad de los demás estilos, dure lo que dure el video (#850).
- Las etapas de un video se leen como escenas, tablas y fichas, sin JSON ni nombres técnicos (#835).
- Los videos ya no llevan avisos como «Imagen ilustrativa» o «Hecho con IA» en pantalla; las fuentes siguen en su archivo
  (#833).

## 0.8.1

- La ventana ya no se queda en «no responde» la primera vez que se abre una versión: los archivos de los estilos se
  preparan sin detenerla, y mientras tanto dice «Preparando Hermit…» (#830).
- Los datos de la app instalada dicen que su página es este repo, y no el anterior (#828).

## 0.8.0

### Spec 16: licencia

- Hermit pasa a código abierto, con la Apache 2.0 sin la cláusula que prohibía venderla (`docs/adr/0019-licencia-apache.md`).
  Los videos siguen siendo de quien los hace, y el nombre y el logo de Hermit no entran en la licencia.
- Los instaladores llevan la licencia (`LICENSE`) y los avisos de lo que es de otros (`NOTICE`).

### Spec 13: español latino e inglés

- Hermit se puede usar en inglés: el idioma se elige en la bienvenida y en Opciones → Idioma, también en la app que se
  vende.
- Una instalación nueva empieza en el idioma de la computadora. Quien ya usaba Hermit sigue en español al actualizar, aunque
  no tenga ningún hilo.

## v0.8.0-alpha.2

### Spec 2: red de seguridad del código

- Biome (`biome.json`) para formato y lint de TypeScript, TSX y JSON, con el estilo de siempre: sin punto y coma,
  comillas simples, 2 espacios, 120 de ancho. `npm run lint`, `npm run formato -- <archivo>` y
  `npm run comprobar-formato`.
- Formato por archivo: cada archivo se formatea en su propio commit antes de que un spec lo toque.
- `ruff.toml` para Python (solo errores reales), `.editorconfig` y `cargo fmt` en el módulo nativo.
- CI `Calidad`: bloquea el formato de lo que cambia, Python y el formato de Rust; el lint de Biome y clippy avisan.
- Flujo de ramas: cada spec entra a `desarrollo` por PR; `main` la recibe cuando todo está terminado.

## v0.8.0-alpha.1

Primer commit del repo: el código de Hermit 0.7.8, sin el historial anterior, más el spec 1.

### Spec 1: sin referencias regionales, base para español latino e inglés

- Fechas y cifras con una sola constante, `IDIOMA` (`shared/idioma.ts`), en `es-419`, en lugar de `es-MX` escrito en
  cada archivo.
- Lo que se pide a la IA (descripciones de redes y YouTube, comunidad) y las skills van en «español latino».
- Sin modismos ni ejemplos de un solo país en skills, documentación y anuncios.
- Voz por defecto de `reel-collage`: `es-US-AlonsoNeural`.
- `licencias`: fechas de los correos en la hora de La Paz y moneda por defecto `USD` en la migración `0011`. Una base
  de datos que ya la aplicó no cambia.
