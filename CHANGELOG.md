# Cambios

Versiones con [SemVer](https://semver.org/lang/es/). `package.json` lleva la versión que se construye (`0.8.0`); cada spec
terminado se marca con un tag de git `v0.8.0-alpha.N`. Lo que se publica a los usuarios sale de la rama `venta` como
`0.8.0`, mayor que la `0.7.8` instalada.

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
