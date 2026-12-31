---
name: reel-collage
description: Hace un video de comedia en collage de papel recortado, vertical (TikTok, Reels, Shorts) u horizontal (YouTube), sobre cualquier tema o sobre un guion que traiga el usuario. Un presentador dibujado, o el usuario con sus fotos recortadas, cuenta algo absurdo muy en serio y cada frase se ve mientras se dice. Úsala cuando pidan un reel de comedia, un sketch en collage, otro como el anterior o uno con sus fotos.
---

# Comedia en collage

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Antes de empezar lee de la base
[`LEEME.md`](../video-base/LEEME.md) (los errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md),
[`DURACION.md`](../video-base/DURACION.md), [`VOZ.md`](../video-base/VOZ.md) y [`PORTADA.md`](../video-base/PORTADA.md).
Con la línea `Serie:`, el tema sale de [`SERIES.md`](../video-base/SERIES.md). Si el mensaje trae `Lote:`,
[`LOTE.md`](../video-base/LOTE.md). Para un cambio en un video ya hecho, [`CONVERSAR.md`](../video-base/CONVERSAR.md).

Un video de aquí es una mesa llena de papel recortado: figuras impresas en puntos, con su borde blanco de tijera y su sombra,
cinta, hojas rasgadas y manos que meten cosas en el cuadro. Quien cuenta habla en serio; lo absurdo está en lo que pasa. Tres
palabras lo sostienen:

- **Literal.** Cada frase se ve mientras se dice. Una que no se puede ver se cambia.
- **Seco.** La voz es tranquila, de quien explica un trámite. Nadie anuncia que esto es un chiste.
- **Con forma.** Cada video tiene una estructura (abajo) y acaba donde ella manda, no donde se terminaron las ideas.

## Lo que no se negocia

- **Funciona sin fotos.** Hay cuatro presentadores dibujados. Si el usuario quiere salir él, pone sus recortes («Con sus fotos»).
- **Cada frase tiene su acción** en `escenas.json`. `--revisa` no deja seguir si una se queda sin la suya.
- **El arranque es una escena propia**, dibujada: algo le pasa a alguien y un letrero dice de qué va. No se abre con el clip de
  otra persona ni con su comentario.
- **Un dato que se dice de verdad es verdadero** y lleva su hecho en `fuentes/investigacion.md`. Lo inventado se nota inventado.
- **Ninguna persona real en un golpe o en ridículo**, ni hecha con IA. El de enfrente es una cosa, un bicho o un presentador.
- El proyecto va en la carpeta de la línea `Carpeta:`, tal cual. Sin ella, `reel-<tema>`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Los dos se componen aparte: en vertical
hay dos en el cuadro, juntos, y la orilla de una mesa abajo; en horizontal, uno a cada lado y las cosas en las esquinas.

- **`Formato: vertical`** (1080×1920): la portada va de primer cuadro.
- **`Formato: horizontal`** (1920×1080): `portada.png` es la miniatura y no entra en el video.

Sin la línea `Duración:`, de 25 a 45 s (de 70 a 125 palabras). Con `Duración: 65 a 90 s` (para monetizar,
[`DURACION.md`](../video-base/DURACION.md)), `"monetizar": true`, de 200 a 230 palabras y **dos situaciones**: la segunda
abre con `"situacion": true` y complica la primera, no la repite. `hacer.py` para si la voz o el video miden otra cosa.

## Pasos

1. **El proyecto:** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> [--formato horizontal]`.
2. **`fuentes/investigacion.md`.** Si todo es inventado, dilo ahí en una línea. Si cuenta algo de verdad, un apartado
   `## H1 · <qué>` por hecho, con su `- Dato:`, su `- Estado: probado` y sus `- Fuente:`. Las imágenes que pongas a mano, en
   `## Imágenes`: `- Imagen: fuentes/imagenes/x.jpg — de quién es, con qué licencia, dirección`.
3. **El guion**, en `guion.md`, según [`GUION.md`](GUION.md).
4. **Las escenas**, en `escenas.json`, según [`ESCENAS.md`](ESCENAS.md).
5. **La revisión:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`. Tarda un segundo y dice todo lo
   que falla de una vez. No pidas la voz hasta que pase.
6. **Mira unos cuadros** antes de gastar: `python -I -B -X utf8 <skill>/scripts/cuadro.py <carpeta> --t 1,6,12,20 --salida
   <carpeta>/revision/c.png`. No necesita voz: estima los tiempos.
7. **La voz**, en `fuentes/voz/`, según la línea `Voz:` ([`VOZ.md`](../video-base/VOZ.md)). **La música:** con la línea
   `Música:`, en `public/musica.mp3`. Sin ella, `hacer.py` compone una que dura lo que el video y cambia con sus escenas. Los
   efectos son los de `assets/efectos/`, y caen en los golpes.
8. **El video:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta>`, de fondo. Con `Imágenes: con ChatGPT…`,
   `Imágenes: genéralas con Gemini…` o `Imágenes: genéralas en Google Flow con <modelo>…`, suma `--imagenes chatgpt`,
   `--imagenes gemini` o `--imagenes "<modelo>"` para la portada. Sin ella, la portada se compone
   con las piezas del video: el lugar del gancho, los dos y `portada_titulo` en su papel.
9. **Mira `revision/hoja.png` y la portada.** Que se entienda sin sonido, que nada tape una cara y que no haya dos planos seguidos
   iguales. Lo que no te guste se cambia en `escenas.json` y se corre otra vez.
10. **La entrega:** el video, el guion y lo que `FUENTES.md` marque por revisar. El audio no lo oyes: dilo.

## Con sus fotos

`"elenco": {"yo": "mio"}` pone al usuario en lugar de un presentador. Sus recortes viven en `<skill>/personaje/`, que es suyo y no
se comparte; `nuevo.py` los copia a `personaje/` del proyecto. Se imprimen y se recortan como los demás.

La primera vez pídele, en un solo mensaje, fotos de cuerpo entero con la misma ropa y fondo liso. Las de base son `parado`,
`explica`, `senala`, `sorpresa`, `victoria` y `busto` (de la cintura para arriba, a cámara). Las que más sirven después:
`corre`, `carga` (los brazos arriba), `lanza`, `patea`, `agachado`, `vuela`. Si falta una, sale la más parecida. Mira a la
derecha en todas.

`python <skill>/scripts/recortar.py <pose>=<foto> … --guardar` las recorta y las guarda. Escribe `personaje/POSES.md` con la voz que
eligió y una fila por pose. En `fuentes/investigacion.md`, `- Imagen: personaje/ — fotos del usuario, suyas`.

## En el Editor

Cada letrero, etiqueta, cifra, sello y línea de subtítulos es una capa con sus palabras y su tramo; cada figura, objeto, hoja y
mano, la suya; cada foto, su fila de material; la voz, la música y cada efecto, su pista. Lo que cambie el usuario queda en
`public/edicion.json`, y su «Renderizar» (`scripts/final.py`) dibuja con ello.

## Los proyectos de antes

Uno sin `escenas.json` tiene sus escenas en `src/Reel.tsx` y sus textos en `src/textos.json`. Se abre, se edita y se dibuja como
siempre, con `scripts/final.py`; `scripts/revisar.py <segundos>` saca su hoja. La plantilla con la que se hizo está en
`reel-de-antes/`, para consultarla. No lo pases a la forma nueva si no lo piden.

## Lo que hay dentro

`scripts/`: `nuevo.py`, `hacer.py`, `cuadro.py`, `final.py` y `escenas.py` (lo que `--revisa` comprueba); `recortar.py`,
para las fotos del usuario; los demás son de los proyectos de antes. `components/`: `director.py` (planos, capas y pasos
de una escena a otra), `actos.py` (las acciones), `catalogo.py` (qué hay: lugares, medidas, estructuras), `lugares.py`,
`papel.py` (imprimir y recortar), `aspecto.py` y `partitura.py` (la música).
`assets/`: las figuras y los objetos, dibujados con los programas de `taller/`, como la música y los efectos: no son de nadie más.
