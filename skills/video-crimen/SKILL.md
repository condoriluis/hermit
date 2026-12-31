---
name: video-crimen
description: Hace un video de misterio o true crime sobre un caso real sin resolver, vertical (TikTok, Reels, Shorts) o largo para YouTube con capítulos. El caso se investiga delante de quien mira, sobre una mesa de trabajo — la hora, el mapa del recorrido, el recorte de prensa subrayado, el plano del lugar, lo que dijo cada testigo, el tablero que une pistas y las teorías a favor y en contra — y acaba en lo que sigue abierto. Cada dato con su fuente. Úsala cuando pidan un caso real, una desaparición, un misterio o un video de true crime.
---

# Misterio y Crimen

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Antes de empezar lee de la base
[`LEEME.md`](../video-base/LEEME.md) (los errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md),
[`DURACION.md`](../video-base/DURACION.md), [`VOZ.md`](../video-base/VOZ.md), [`MATERIAL.md`](../video-base/MATERIAL.md) y
[`PORTADA.md`](../video-base/PORTADA.md). Con la línea `Serie:`, el caso sale de
[`SERIES.md`](../video-base/SERIES.md). Si el mensaje trae `Lote:`, [`LOTE.md`](../video-base/LOTE.md). Para un cambio en
un video ya hecho, [`CONVERSAR.md`](../video-base/CONVERSAR.md).

**El caso no está resuelto, y quien mira lo investiga contigo**: cada pista entra cuando se dice y se une a las demás. Si ya
se sabe quién y por qué, no es este estilo: es «Historia real».

**Todo pasa en una sola mesa.** Cada momento tiene en ella su sitio y la cámara va de uno a otro, se acerca a lo que importa y
se aleja: lo que ya se vio se queda donde estaba, y antes de las preguntas se ve entera. Dónde va cada papel, la luz y el
recorrido salen solos; tú dices qué hay en cada momento.

## Lo que no se negocia

- **Todo lo que sale es cierto y tiene su fuente**, en `fuentes/investigacion.md`. `--revisa` no deja seguir si falta una.
- **Sospechoso, acusado y condenado no son lo mismo.** Cada persona lleva su `estado` ante la justicia, que tiene que
  decirlo su hecho. A quien no tiene condena no se le llama culpable: se dice quién lo acusa, de qué y en qué quedó.
- **De una persona viva, solo lo publicado y probado**, en dos fuentes distintas. Si no tiene condena, su nombre y su foto van
  solo si el caso no se entiende sin ellos, con su `desenlace` («Nunca fue acusado») y dicho también en el guion donde se la nombra.
- **Un menor no se identifica:** ni su nombre ni su cara («N.», «la niña»).
- **La foto de una víctima, solo con su licencia escrita.** Sin ella, su ficha lleva un dibujo.
- **Sin morbo.** Se dice qué pasó, no se describe la violencia. Nada de sangre, cuerpos ni recreaciones.
- **Ninguna persona real hecha con IA**, ni su cara ni su voz.
- **Cada imagen es del caso.** Si no la hay, usa lo que la mesa dibuja: `mapa`, `plano`, `cronologia`, `documento`, `prueba`.
  Una genérica (`"ilustra": true` en vez de `fecha` y `lugar`) solo acompaña algo genérico, como un paisaje o un objeto:
  nunca hace de la escena, de la persona ni de la prueba (regla 6 de [`MATERIAL.md`](../video-base/MATERIAL.md)).
- El proyecto va en la carpeta de la línea `Carpeta:`, tal cual. Sin ella, `crimen-<tema>`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Cada uno se compone para sí.

- **`Formato: vertical`** (1080×1920): el caso corto, de 65 a 90 s, sin capítulos. La portada va de primer cuadro.
- **`Formato: horizontal`** (1920×1080, YouTube): el largo, de 8 a 12 min, en capítulos de 1 a 2 minutos. `portada.png` es la
  miniatura, y `capitulos.txt`, los tiempos para la descripción.

Con `Duración: 65 a 90 s` (para monetizar), la corta lleva `"monetizar": true` en expediente.json y de 200 a 230 palabras. Si el
usuario pide otra cosa, `"version": "larga"` o `"corta"`, y con `Duración:`, `"dura": <segundos>`.

## Pasos

1. **El proyecto:** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> [--vertical]`.
2. **La investigación**, en `fuentes/investigacion.md`. Entra a cada página y copia de ahí; no cites de memoria.

   ```markdown
   ## H8 · El socio
   - Dato: Según la fiscalía, mintió sobre la hora. Fue sospechoso y nunca hubo cargos contra él.
   - Cita: «Palabra por palabra, como está en la fuente; lo tachado o cortado, con …»
   - Estado: acusación
   - Viva: sí
   - Fuente: Nombre del medio, 3 feb 1988 — https://…
   - Fuente: Archivo judicial, auto de archivo — https://…

   ## Preguntas abiertas
   - Pregunta: ¿Quién cerró el taller por dentro? — quién la deja abierta, https://…

   ## Imágenes
   - Imagen: fuentes/evidencia/taller.jpg — Archivo Municipal, dominio público, https://…
   ```

   `Estado: probado` o `acusación`; `Viva: sí` si habla de una persona viva. Un número que calculas tú se escribe también en su
   `Dato`. Lo que bajes con una referencia (`commons:`, `archive:`…) se anota solo en `FUENTES.md`.
3. **El guion**, en `guion.md`, con sus cuatro partes como títulos, en este orden (los títulos no se dicen):

   | Parte | Qué cuenta |
   |---|---|
   | `## Lo último que se supo` | El arranque: la hora, el sitio y lo que no cuadra. Sin saludo |
   | `## La investigación` | Las pistas en el orden en que aparecieron: dónde, qué se encontró, quién vio qué |
   | `## Las teorías` | Dos o más, cada una con lo que la sostiene y lo que la tumba |
   | `## Lo que sigue abierto` | Lo que nadie ha explicado. Acaba con sus preguntas, dichas tal cual |

   Son 2.7 palabras por segundo: de 175 a 240 la corta, de 1,300 a 1,950 la larga. **Las cifras, las horas y las fechas van con
   dígitos** («a las 23:42», «7 minutos»): escritas con letras, la revisión no las ve y no puede compararlas con su fuente.
4. **Lo que se ve**, en `expediente.json` (abajo).
5. **La revisión:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`. Tarda un segundo y dice todo lo
   que falla de una vez. No pidas la voz hasta que pase.
6. **La voz**, en `fuentes/voz/`, según la línea `Voz:` ([`VOZ.md`](../video-base/VOZ.md)). Grave y pausada, sin actuar el miedo.
   **La música y el ambiente** los hace `hacer.py` para cada caso. Con la línea `Música:`, la del usuario va en
   `public/musica.mp3` y manda.
7. **El video:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta>`, de fondo. Con `Imágenes: con ChatGPT…`,
   `Imágenes: genéralas con Gemini…` o `Imágenes: genéralas en Google Flow con <modelo>…`, suma `--imagenes chatgpt`,
   `--imagenes gemini` o `--imagenes "<modelo>"` para la portada. Se dibuja por partes de un minuto: si se corta, sigue en
   la que faltaba.
8. **Mira `revision/hoja.png` y la portada.** Que se entienda sin sonido y que ninguna pieza tape otra. Lo que no te guste se
   cambia en `expediente.json` y se corre otra vez.
9. **La entrega:** el video, en la larga lo de `capitulos.txt` para la descripción, y lo que `FUENTES.md` marque por revisar.

## expediente.json

```json
{
  "formato": "vertical",
  "titulo": "Las llaves de Nora",
  "portada_titulo": "Cerrado por dentro",
  "aspecto": { "epoca": "archivador", "color": "ambar" },
  "personas": {
    "abel": { "nombre": "Abel Rondán", "papel": "Socio de la imprenta", "estado": "sospechoso", "viva": false, "hecho": "H8" }
  },
  "tablero": {
    "piezas": [
      { "id": "abel", "persona": "abel" },
      { "id": "taller", "tipo": "lugar", "nombre": "El taller", "nota": "Cerrado por dentro" }
    ],
    "hilos": [["abel", "taller", "?"]]
  },
  "momentos": [
    { "palabra": "A las 23:42", "hora": "23:42", "dia": "Martes 14 de octubre de 1987", "que": "La última llamada", "hecho": "H1" },
    { "palabra": "Primera teoría", "teoria": { "que": "Se fue por su voluntad", "dibujo": "maleta",
      "favor": [{ "que": "Sacó dinero ese lunes", "dibujo": "dinero" }], "contra": [{ "que": "Dejó el pasaporte", "dibujo": "pasaporte" }] }, "hecho": "H5" },
    { "palabra": "Nunca hubo cargos", "tablero": ["taller", "abel"], "hecho": ["H3", "H8"] },
    { "palabra": "Esto es todo", "mesa": true },
    { "palabra": "¿Quién cerró", "preguntas": ["¿Quién cerró el taller por dentro?"] }
  ]
}
```

- `palabra`: las primeras palabras del guion donde entra (con `vez` si se repiten). `hecho`: de dónde sale lo que se ve.
- `personas`: `estado` es `víctima`, `desaparecida`, `testigo`, `persona de interés`, `sospechoso`, `acusado`, `condenado`,
  `absuelto` o `investigador`. `viva` siempre; `"menor": true` si lo era. Con su `foto` va su `licencia`; sin ella sale
  una silueta de archivo, sin rasgos: `silueta` es `corto`, `melena`, `mono`, `rizado`, `sombrero` o `gorra`, según tu fuente. `desenlace`: en qué quedó, junto a
  su nombre en el tablero.
- `tablero`: todas las piezas (hasta 12; `tipo`: `lugar`, `prueba` u `hora`) y sus hilos. Con `"?"`, el hilo sale punteado: es
  una sospecha. Cada momento `tablero` dice cuáles entran ahí; las de antes siguen puestas.
- `corrige`: `{"lo que se oyó": "como se escribe"}`, para los nombres que la transcripción oiga mal. `idioma`: `"en"` si el video va en inglés.

| Tratamiento | Cómo se escribe | Para qué |
|---|---|---|
| `hora` | `"hora": "23:42", "que", "dia"` | El minuto en que pasa algo: el reloj gira hasta ahí |
| `mapa` | `{"titulo", "paradas": [{"nombre", "hora", "lon", "lat"}]}` | El recorrido, parada a parada (hasta 6). De un barrio, `x` e `y` de 0 a 100 en vez de `lon` y `lat`, con sus `calles` (`{"nombre", "puntos", "ancha"}`) y su `agua`. `"seguro": false`: nadie confirmó que llegó ahí |
| `recorte` | `{"medio", "fecha", "titular", "texto", "marca"}` | La prensa: `marca` es la frase que se subraya. Va tal cual en una `Cita` |
| `documento` | `{"titulo", "organo", "fecha", "paginas": ["…"], "marca"}` | Un informe, página a página (hasta 3). `[reservado]` sale tachado |
| `cronologia` | `{"titulo", "camino", "hitos": [{"cuando", "que", "dibujo"}], "hueco": {"tras": 2, "texto"}}` | Lo que pasó, hora a hora, a lo largo de un camino de noche: en cada hito se enciende una luz y, si todos llevan su hora, un reloj corre hasta ella. `camino`: `calle` (alguien va a pie, y en el `hueco` se le pierde y no vuelve a verse), `via` (un tren, que en el `hueco` sigue a oscuras) o `hilo`, para lo demás. En el `hueco`, el rato que nadie explica, la luz se apaga |
| `plano` | `{"lugar", "salas": [{"nombre", "x", "y", "ancho", "alto", "suelo"}], "puertas": [{"x", "y", "pared"}], "muebles": [{"mueble", "x", "y", "gira"}], "marcas": [{"x", "y", "que", "dibujo"}], "recorrido"}` | El lugar construido y visto desde arriba, en metros: se encienden sus salas y lo que se nombra se queda con su luz. `suelo`: `madera`, `baldosa`, `cemento` o `alfombra`. `mueble`, solo los que diga tu fuente: `prensa`, `mesa`, `escritorio`, `silla`, `cama`, `sofa`, `estante`, `armario`, `cajas`, `cocina`, `alfombra` o `coche` |
| `testimonios` | `[{"persona", "dice", "marca", "cuando"}]` | Lo que dijo cada testigo, uno o dos frente a frente |
| `tablero` | `["id", "id"]` | Las piezas que se suman y cómo se unen |
| `teoria` | `{"que", "dibujo", "favor": [{"que", "dibujo"}], "contra": [{"que", "dibujo"}]}` | Una explicación contada con piezas, una o dos de cada lado: lo que la sostiene queda atado a ella y a lo que no, se le corta el hilo |
| `ficha` | `"ficha": "<persona>", "que"` | Quién es, con el sello de su estado |
| `prueba` | `{"nombre", "que", "dibujo"}` o con `foto` | Un objeto en su bolsa, de cerca y luego con su etiqueta. Los dibujos: `llave`, `telefono` (de disco), `movil`, `coche`, `barca`, `carta`, `nota`, `reloj`, `casa`, `huella`, `camara`, `bolso`, `zapato`, `linterna`, `cinta`, `dinero`, `libro`, `maleta`, `puerta`, `ropa`, `ticket`, `sello`, `cuadro`, `pasaporte` |
| `foto`, `clip` | `"foto": "<ruta o referencia>", "fecha", "lugar", "muestra"`; opcionales `forma` (`plena`, `mesa`, `lupa`) y `foco` `[x, y]`. El clip, `desde` y `velocidad` | El sitio o la cosa. `muestra`: `lugar`, `objeto` o `persona` (y entonces `persona`) |
| `capitulo` | `"capitulo": "<título>", "pregunta": "¿…?", "dibujo"` | Solo en la larga. El primero abre la investigación |
| `mesa` | `"mesa": true` | Siempre justo antes de las preguntas: la cámara se aleja y se ve todo lo que se sabe. Dilo («Esto es todo lo que se sabe») |
| `preguntas` | `["¿…?", "¿…?"]` | El último momento, siempre: las de `## Preguntas abiertas` |

**El ritmo.** La corta cambia cada 3 a 6 s y usa cinco tratamientos distintos o más; la larga, cada 4 a 9 s y siete o más (foto,
clip, capítulo, mesa y preguntas no cuentan). Dos seguidos no son iguales, salvo las teorías, ni son los dos de solo letras (`recorte`,
`documento`, `testimonios`, `preguntas` y un `capitulo` sin `dibujo`). En la larga, uno de cada tres llena el cuadro: mapa, plano, cronología, documento, clip, capítulo o foto
`plena` o con `lupa`. **Cada cosa entra en la palabra que la nombra**: escribe en la parada, el hito o la pieza lo que dice el guion. Mapas y planos los dibujas tú con los datos de tus fuentes: no
bajes ninguno, y si no sabes dónde estaba algo, no lo marques.

**El aspecto se elige por cuándo pasó y qué caso es.** `--revisa` avisa si uno de los últimos seis lleva el mismo, y dice cuáles
están libres. Si el usuario pidió ese, o es una `Serie:`, `"aspecto_fijo": true`.

- `epoca`: `hemeroteca` (hasta los años cuarenta), `archivador` (de los cincuenta a los setenta, o un expediente en papel), `cinta`
  (los ochenta y noventa), `pantalla` (del 2000 para acá), `campo` (el monte, el mar, una carretera), `sumario` (lo que se
  cuenta desde el juzgado). Cada una trae sus dos letras, su superficie (madera, corcho, metal, vidrio, lona o fieltro), su luz, cómo
  sujeta los papeles, su música y su ambiente.
- `color`: `ambar`, `rojo`, `hielo`, `marea`, `oliva`, `violeta` (oscuros) y `lino` (claro).
- `musica`: `cuerdas`, `pulso`, `sintetizador`, `latido`, `campanas`, `piano` o `ninguno`. `ambiente`: `sala`, `lluvia`, `cinta`,
  `ciudad`, `viento`, `mar` o `ninguno`. Sin ellos, los de la época; la melodía cambia con el título.

**La portada** lleva `portada_titulo`, de 2 a 5 palabras: lo que no cuadra, no el tema.

## En el Editor

Cada letra, papel, pieza del tablero y línea de subtítulos es una capa con sus palabras y su tramo (su sitio en la mesa no se
cambia ahí); cada foto y clip, su fila de material; y la voz,
la música, el ambiente y cada efecto, su pista. Lo que cambie el usuario queda en `public/edicion.json`, y su «Renderizar»
(`scripts/final.py`) vuelve a dibujar con ello. También puede poner su foto o su clip en lugar de uno tuyo (`material`; regla 5 de
[`MATERIAL.md`](../video-base/MATERIAL.md)).

## Un proyecto de antes

Uno con `escenas.json` se hace como se hacía, con el mismo `hacer.py`: su cabecera dice qué lleva. No le pongas un
`expediente.json`; para pasar ese caso a lo de ahora, crea otro proyecto.

## Lo que hay dentro

`scripts/`: `nuevo.py`, `hacer.py` y `final.py`. `components/`: `caso.py` (de los datos al video), `revisar.py` (lo que `--revisa`
comprueba), `expediente.py` (los tratamientos, en los dos formatos), `camara.py` (los sitios en la mesa y el
recorrido), `texturas.py` (la superficie y el papel), `aspecto.py`, `mapas.py`, `maquetas.py` (el camino de noche y la planta
construida), `objetos.py` (las cosas con cuerpo), `retratos.py`
(las siluetas), `dibujos.py` (los de trazo) y `ambiente.py` (la
música y el ambiente). De los proyectos de antes: `director.py`, `musica.py` y `cuadros_render.cjs`.
