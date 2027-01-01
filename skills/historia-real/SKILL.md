---
name: historia-real
description: Hace un documental narrado de una historia real —el ascenso y la caída de una empresa, una persona o un invento— sin que el usuario grabe nada, largo para YouTube (8 a 12 minutos, con capítulos) o corto para redes (65 a 90 segundos). Mapas con rutas, años que avanzan, documentos con la frase subrayada, fotos de archivo con fecha y lugar, cifras con su gráfica y antes y ahora, cada dato con su fuente. Úsala cuando pidan contar la historia de una marca, un fundador o un producto que subió y cayó.
---

# Historia real

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Antes de empezar lee de la base
[`LEEME.md`](../video-base/LEEME.md) (los errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md),
[`DURACION.md`](../video-base/DURACION.md), [`VOZ.md`](../video-base/VOZ.md), [`MATERIAL.md`](../video-base/MATERIAL.md) y
[`PORTADA.md`](../video-base/PORTADA.md). Con la línea `Serie:`, el tema sale de
[`SERIES.md`](../video-base/SERIES.md). Si el mensaje trae `Lote:`, [`LOTE.md`](../video-base/LOTE.md). Para un cambio en
un video ya hecho, [`CONVERSAR.md`](../video-base/CONVERSAR.md).

No es el documental (ahí habla el usuario a cámara) ni misterio y crimen (un caso sin resolver): aquí se sabe cómo acaba y
la pregunta es por qué.

## Lo que no se negocia

- **Todo lo que sale en pantalla es cierto y tiene su fuente.** Cada cifra, fecha y cita está en
  `fuentes/investigacion.md`; `--revisa` no deja seguir si falta una. Lo que sostiene la historia lleva dos fuentes
  distintas. Si no la encuentras, no va.
- **De una persona viva, solo lo publicado y probado.** Una acusación se cuenta como acusación: quién acusa y en qué quedó.
- **Ninguna persona real hecha con IA**, ni su cara ni su voz. Las imágenes son de archivo, con su licencia.
  Una sola excepción, y solo con `"aspecto": "comic"`: una persona **que ya murió** puede salir dibujada como personaje de
  cómic, que no es su retrato fotográfico, **en hechos con fuente**. Sin palabras que no dijo, sin escenas humillantes ni
  íntimas. Nunca una persona viva, nunca un menor que se pueda reconocer como alguien real, nunca fotorrealista y nunca con
  su voz. Todo lo demás de esta regla sigue igual.
- **Cada imagen es la del hecho.** Si no la hay, usa lo que el estilo dibuja: `mapa`, `documento`, `cifra`, `ano`. Una
  genérica (`"ilustra": true`) solo acompaña algo genérico, como un paisaje o un objeto: nunca hace de la escena, de la
  persona ni de la prueba (regla 6 de [`MATERIAL.md`](../video-base/MATERIAL.md)).
  En el cómic, los dibujos hacen de la escena porque se ve que son dibujos; `FUENTES.md` lo dice, y en pantalla no va ningún
  aviso.
- El proyecto va en la carpeta de la línea `Carpeta:`, tal cual. Sin ella, `historia-<tema>`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical.

- **`Formato: vertical`** (1080×1920): la historia corta, 65 a 90 s. La imagen cambia cada 3 a 5 s. Sin capítulos. La
  portada va de primer cuadro.
- **`Formato: horizontal`** (1920×1080, YouTube): la larga, 8 a 12 min, en capítulos de 1 a 2 minutos. La imagen cambia
  cada 4 a 8 s. `portada.png` es la miniatura, y `capitulos.txt`, los tiempos para la descripción.

Con `Duración: 65 a 90 s` (para monetizar, [`DURACION.md`](../video-base/DURACION.md)), la corta lleva `"monetizar": true` en
momentos.json y de 200 a 230 palabras: `hacer.py` para si la voz o el video terminado miden otra cosa. A la larga no le toca.
Si el usuario pide otra cosa, `"version": "larga"` o `"corta"`, y con `Duración:`, `"dura": <segundos>` en momentos.json.

## Pasos

1. **El proyecto:** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> [--vertical]`.
2. **La investigación**, en `fuentes/investigacion.md`. Entra a cada página y copia de ahí; no cites de memoria.

   ```markdown
   ## H3 · La quiebra
   - Dato: Se declaró en quiebra el 19 de enero de 2012, con 6,750 millones de dólares en deudas.
   - Cita: «Palabra por palabra, como está en la fuente»
   - Estado: probado
   - Fuente: Nombre del medio, 19 ene 2012 — https://…
   - Fuente: Otro medio, 19 ene 2012 — https://…

   ## Imágenes
   - Imagen: fuentes/imagenes/planta.jpg — Archivo Nacional, dominio público, https://…
   ```

   `Estado: acusación` si nadie lo ha probado; `Viva: sí` si habla de una persona viva (y entonces dos fuentes). Un número
   que calculas tú («en 17 años») se escribe también en su `Dato`. Las imágenes que bajes con una referencia (`commons:`,
   `archive:`, `nasa:`, `mixkit:`) se anotan solas en `FUENTES.md`; las que pongas a mano, en `## Imágenes`.
3. **El guion**, en `guion.md`, con sus seis partes como títulos, en este orden (los títulos no se dicen):

   | Parte | Qué cuenta |
   |---|---|
   | `## Caída` | El peor momento, con su fecha y su cifra. Es el arranque: sin saludo ni presentación |
   | `## Origen` | De dónde salió, con una escena concreta |
   | `## Ascenso` | Qué hizo bien, y hasta dónde llegó |
   | `## Error` | La decisión, y quién avisó |
   | `## Consecuencia` | Lo que costó, y a quién |
   | `## Idea` | Una frase que queda, que no se diga al principio |

   Son 2.7 palabras por segundo: de 175 a 240 la corta, de 1,300 a 1,950 la larga. Frases cortas, verbos de acción, nada de
   «increíble». En la larga, cada capítulo cierra con la **pregunta** que abre el siguiente: se dice, y su título la repite.
4. **Lo que se ve**, en `momentos.json` (abajo).
5. **La revisión:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`. Tarda un segundo y dice todo lo
   que falla de una vez. No pidas la voz hasta que pase: después cada cambio cuesta.
6. **La voz**, en `fuentes/voz/`, según la línea `Voz:` ([`VOZ.md`](../video-base/VOZ.md)). Tranquila, de quien cuenta lo que vio.
   **La música**, según la línea `Música:`, en `public/musica.mp3`: `hacer.py` la nivela y la baja mientras se habla.
7. **El video:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta>`, de fondo. Con `Imágenes: con ChatGPT…`,
   `Imágenes: genéralas con Gemini…` o `Imágenes: genéralas en Google Flow con <modelo>…`, suma `--imagenes chatgpt`,
   `--imagenes gemini` o `--imagenes "<modelo>"` para la portada. Uno largo se dibuja por partes de un minuto: si se
   corta, la corrida que sigue empieza en la que faltaba.
8. **Mira `revision/hoja.png` y la portada.** Que ninguna letra tape lo importante de su foto (`foco` la mueve), que se
   entienda sin sonido y que no haya dos seguidas parecidas. Lo que no te guste se cambia en `momentos.json` y se corre otra vez.
9. **La entrega:** el video, en la larga lo de `capitulos.txt` para la descripción, y lo que `FUENTES.md` marque por revisar.

## momentos.json

```json
{
  "formato": "vertical",
  "titulo": "Radio Albor: la fábrica que no abrió una carta",
  "portada_titulo": "La fábrica que se apagó",
  "aspecto": { "letra": "cartel", "color": "oxido", "trama": "papel" },
  "momentos": [
    { "palabra": "En marzo de 1978", "foto": "fuentes/imagenes/fabrica.jpg", "fecha": "Marzo de 1978", "lugar": "Valparaíso", "hecho": "H1" },
    { "palabra": "Todo empezó", "ano": 1931, "que": "Elena Albor abre un taller en su cocina", "hecho": "H2" }
  ]
}
```

`palabra` son las primeras palabras del guion donde entra (con `vez` si se repiten y hace falta). `hecho`, de dónde sale lo
que se ve: `"H1"` o `["H1", "H4"]`. `corrige`, arriba, es `{"lo que se oyó": "como se escribe"}`: los nombres que la
transcripción oiga mal en los subtítulos.

| Tratamiento | Cómo se escribe | Para qué |
|---|---|---|
| `foto` | `"foto": "<ruta o referencia>", "fecha", "lugar"`; opcionales `forma` (`plena`, `copia`, `partida`), `foco` `[x, y]`, `natural` (sin virar el color) | El archivo. Si es genérica, `"ilustra": true` en vez de `fecha` y `lugar` |
| `clip` | `"clip": "…", "desde", "velocidad"`, y lo mismo que la foto | Archivo en movimiento |
| `mapa` | `{"titulo", "lugares": [{"nombre", "lon", "lat"}], "ruta"}` | Dónde pasó, o el viaje: la ruta se dibuja en el orden de la lista (de 1 a 6). `"ruta": false`, solo los puntos. Uno solo sale de cerca, con su país debajo: el de hoy, o el que digas en su `"pais"` (`false`, ninguno) |
| `ano` | `"ano": 1931, "que", "dia"` | El salto en el tiempo: la regla corre desde el año anterior que salió |
| `documento` | `{"medio", "fecha", "titular", "texto", "marca", "clase"}` | Un periódico, o `"clase": "informe"`. `marca` es la frase que se subraya. Lo escrito va tal cual en una `Cita` de su hecho. Con la imagen del original, `foto` y `zona` `[x, y, ancho, alto]` de la frase, de 0 a 1 |
| `cifra` | `{"valor", "que", "serie": [["1961", 3200], ["1978", 140]]}` | Lo que subió o cayó. Hasta 5 puntos son barras; con más, una línea |
| `comparacion` | `{"antes": {"foto", "rotulo"}, "ahora": {"foto", "rotulo"}}` | El mismo lugar o la misma cosa, entonces y hoy |
| `frase` | `"frase": "…", "de": "Quién, dónde, cuándo"` | Una cita. Sin `de`, la idea que queda (va sobre papel). Detrás lleva la foto más cercana; la que cierra, la del arranque |
| `capitulo` | `"capitulo": "<título>", "pregunta": "¿…?"` | Solo en la larga. El primero abre el origen |

**El ritmo.** Dos seguidos nunca llevan el mismo tratamiento; la corta usa cinco distintos o más, y la larga, siete o más.
Pon lo que se dice en ese segundo: el año cuando se dice el año, el mapa cuando alguien viaja. Primero el archivo de verdad;
el dibujo, donde aclara algo.

**El aspecto se elige para la historia**, no por costumbre: una acería no se ve como una casa de modas. `--revisa`
avisa si repites la letra y el color, el orden de los tratamientos o el arranque de una de las últimas seis, y dice qué
aspectos están libres: cámbialo. Si el usuario pidió ese aspecto, o es una `Serie:` que lo conserva, pon
`"aspecto_fijo": true` en `momentos.json` y del aspecto no avisa.

- `letra`: `prensa` (diario clásico), `cartel` (condensada, grande), `fabrica` (industrial), `maquina` (de escribir),
  `gala` (moda y lujo), `titular` (portada de hoy), `tecnica` (inventos y software). Cada una trae su alineación, su manera
  de enseñar las fotos y su rótulo de fecha.
- `color`: `oxido`, `cobalto`, `botella`, `vino`, `petroleo`, `grafito` (oscuros), `arena`, `niebla`, `mostaza` (claros).
- `trama`: `papel`, `cuadricula`, `puntos`, `lisa`.

**En cómic.** Con `"aspecto": "comic"` en lugar de esos tres, la historia se cuenta con personajes y escenas dibujados, con
viñetas, onomatopeyas y cámara: es para una corta, sobre todo una hazaña o un rescate. Lee [`COMIC.md`](COMIC.md), que cambia
las partes del guion, `momentos.json` y los pasos 4 a 8.

**La portada** lleva `portada_titulo`, de 2 a 5 palabras, en la letra y el color de la historia sobre su primera foto. Dice lo
que se perdió, no el tema.

## En el Editor

Cada letra, rótulo, documento y línea de subtítulos es una capa con sus palabras y su tramo; cada foto y clip, su fila de
material; y la voz, la música y cada efecto, su pista. Lo que cambie el usuario queda en `public/edicion.json`, y su
«Renderizar» (`scripts/final.py`) vuelve a dibujar con ello. También puede poner
su foto o su clip en lugar de uno tuyo (`material`; regla 5 de [`MATERIAL.md`](../video-base/MATERIAL.md)), menos en un
documento fotografiado: su frase va marcada en ese papel. Tú, para cambiar una foto, su ruta en `momentos.json` y `hacer.py`.

## Lo que hay dentro

`scripts/`: `nuevo.py`, `hacer.py`, `final.py` y `revisar.py` (lo que `--revisa` comprueba). Las fuentes, los vecinos y los
capítulos son de `video-base`: `hechos.py`, `variedad.py` y `capitulos.py`.
Lo del cómic: `scripts/comic_video.py`, `scripts/dibujos.py` y `components/comic*.py`.
`components/`: `director.py` (los tratamientos, en los dos formatos), `aspecto.py` (letras y colores) y `mapa.py`.
Las costas y las fronteras del mapa son de Natural Earth ([de dónde salen](../video-base/assets/mapa/LEEME.md)) y son las de
hoy: en una historia de otro siglo no hables de ellas como si fueran las de entonces.
