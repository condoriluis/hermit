---
name: por-dentro
description: Hace un video que abre un objeto, una máquina o una parte del cuerpo en 3D y enseña cómo funciona por dentro, vertical (TikTok, Reels, Shorts) u horizontal (YouTube): se separa en piezas con su nombre, se corta por donde interesa, se ve lo que corre dentro y el mecanismo se mueve con su relación de verdad, con voz y subtítulos. También explica algo enorme, con gente y de cerca: por qué un puente se mueve, qué para un ascensor, cómo aguanta un edificio un terremoto. El modelo se construye con datos y cada afirmación lleva su fuente. Úsala cuando pidan cómo funciona o qué hay dentro de un candado, un motor, un reloj, una cámara, el corazón, el oído o cualquier aparato, o por qué no se cae un puente o un rascacielos.
---

# Por dentro

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Lee antes su [`LEEME.md`](../video-base/LEEME.md) (los
errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md), [`VOZ.md`](../video-base/VOZ.md) e
[`IDIOMA.md`](../video-base/IDIOMA.md). Para un cambio en un video ya hecho, [`CONVERSAR.md`](../video-base/CONVERSAR.md).
Varios a la vez: [`LOTE.md`](../video-base/LOTE.md). Antes de construir nada, [`OBJETO.md`](OBJETO.md).

## La esencia

**El objeto es el escenario.** Está ahí desde el primer cuadro hasta el último: se abre, se corta, se mueve, y la cámara va a
donde la voz señala. Se responde una pregunta, no se enumeran piezas, en cuatro partes (`guion.md`):

1. **`## Pregunta`**: la primera frase, de hasta 12 palabras. «¿Cómo sabe un candado que es tu llave?», no «Partes de un candado».
2. **`## Abrir`**: qué hay dentro, y qué hace falta para entender lo demás. Nada que luego no se use.
3. **`## Funciona`**: la cadena completa: esto empuja aquello, y por eso pasa lo otro. Aquí va el «¿y si…?».
4. **`## Respuesta`**: la misma pregunta, contestada en una frase que ya se puede entender.

La voz dice el porqué; la imagen, el qué. Nunca «como podemos ver».

## Lo que no se negocia

- **Primero los hechos.** `hechos.json` se escribe antes que el guion, con la página de cada fuente abierta: nunca de memoria.
  Cada hecho lleva su `fuente`; `--revisa` no deja pasar uno sin ella, ni una cifra, un mes o una cita entre comillas que no
  estén ahí.
- **El mecanismo es verdad.** Una pieza se mueve por la relación que tiene (los dientes, la leva, el perfil de la llave), no
  porque quede bien. Las medidas que importan salen de una fuente.
- **Lo simplificado se anota**: `simplificado` lleva qué se quitó, y sale en `FUENTES.md`. El video no lo avisa; una `nota` es para lo que ayuda a entender.
- **El modelo es tuyo**: se construye con datos ([`OBJETO.md`](OBJETO.md)). Sin modelos bajados, sin marcas, logos ni diseños de nadie.
- **Un video de salud informa.** Con `"tema": "salud"`, explica cómo funciona el cuerpo sano: ni diagnósticos ni consejos.
- El proyecto va en la ruta completa de la línea `Carpeta:`. Sin ella, `dentro-<tema>`.

## Formato

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical. Cada uno se compone para su cuadro.

- **`Formato: vertical`** (1080×1920): la corta, de 65 a 90 s y 175 a 240 palabras, con cinco tratamientos o más. La portada va de
  primer cuadro.
- **`Formato: horizontal`** (1920×1080, YouTube): la larga, de 3,5 a 10 min, con seis tratamientos o más y tres `capitulo` o más.
  `portada.png` es la miniatura y `capitulos.txt`, los tiempos para la descripción.

Si el usuario pide otra cosa, `"version": "larga"` o `"corta"`, y `"dura": 300` si pide unos segundos. Con `Duración: 65 a 90 s`
([`DURACION.md`](../video-base/DURACION.md)), `"monetizar": true`: `hacer.py` para si la voz o el video miden otra cosa.

## El aspecto y el escenario

Uno de cada uno por video, por el tema. Que dos videos no se parezcan empieza aquí: ni el mismo `aspecto` con el mismo
`escenario`, ni el mismo orden de tratamientos que el anterior: `--revisa` lo avisa. Si lo pidió el
usuario o es una serie, `"aspecto_fijo": true`.

| `aspecto` | Se ve | Va con |
|---|---|---|
| `estudio` | Una foto de producto: metal, madera, reflejos y sombra de verdad | Cerraduras, herramientas, motores, relojes, aparatos |
| `lamina` | Una lámina de tinta y aguada sobre papel, sin suelo | El cuerpo, la naturaleza, inventos antiguos |
| `cristal` | De noche, con la cáscara de vidrio y lo de dentro encendido | Electrónica, óptica, energía, lo que nunca se ve |
| `gigante` | Una construcción enorme en su ciudad, con gente que lo vive, y cortada por donde trabaja | Puentes, ascensores, edificios y terremotos |

**Con `gigante`, lee [`GIGANTE.md`](GIGANTE.md)**: no lleva `objeto.json` ni `escenario`, y sus momentos se escriben de otra manera. Es
el recomendado cuando lo que se abre no cabe en una mesa.

`escenario` da el lugar, la luz y el color: `noche`, `taller` (banco de madera), `garaje`, `clinica` (claro), `vino`, `arena`
(claro) o `mar`. Elige el que contraste con el objeto: latón sobre verde, músculo sobre papel.

## `hechos.json`: lo que se sabe

```json
{"tema": "salud",
 "fuentes": {"anatomia": {"nombre": "OpenStax, 19.1", "url": "https://…"}},
 "hechos": [{"id": "cuerdas", "dato": "Las cuerdas sujetan las hojas para que no cedan hacia la aurícula", "fuente": "anatomia"}],
 "simplificado": [{"que": "Las paredes de dentro son lisas"}]}
```

`fuente` puede ser una lista. `tema` solo va si es de salud. Lo que dice la voz con un número (en cifra o en letra) está en un `dato`.

## `momentos.json`: lo que se ve en cada palabra

```json
{"formato": "vertical", "aspecto": "estudio", "escenario": "taller", "portada_titulo": "Tu candado te mide",
 "momentos": [
  {"palabra": "cómo", "entero": true, "titulo": "¿Cómo sabe que es tu llave?", "vars": {"fuera": [1.1, 0]},
   "pasos": [{"palabra": "la mide", "fantasma": ["cuerpo"], "az": 8}]},
  {"palabra": "ahora entra", "mecanismo": ["llave", "tambor"], "corte": "frente", "hecho": "linea",
   "pasos": [{"palabra": "gira", "vars": {"giro": 0.25}, "nombres": ["leva"]}]}]}
```

`palabra` es la del guion en que entra, en orden (`vez` si se repite). Cada momento lleva **un** tratamiento:

| Tratamiento | Qué cuenta |
|---|---|
| `"entero": true` | El objeto como se conoce |
| `"abierto": true` | Se separa en piezas, cada una hacia su lado; o `["tambor", "llave"]`, mirando esas |
| `"corte": "frente"` | Se corta y se ve la sección: `frente`, `lado`, `techo`, `{"plano": "frente", "d": 0.1}` o uno de `cortes` de `objeto.json` |
| `"detalle": ["leva"]` | La cámara va a una pieza |
| `"mecanismo": ["llave", "perno-1"]` | Unas piezas mueven a otras. Pide `hecho` |
| `"flujo": ["sangre"]` | Lo que corre por dentro (`caminos`). Pide `hecho` |
| `"escala": "moneda-2-euros"` | Al lado de algo conocido, a su medida (`moneda-2-euros`, `tarjeta`). Pide `hecho` y `medida` en el objeto |
| `"cambio": "otra-llave"` | ¿Y si…? Una de `variantes`; o `true` con las `vars` que serían otras. Pide `hecho` |
| `"texto": "…"`, `"capitulo": "…"` | Una idea a lo grande, o el nombre de un capítulo, con el objeto detrás |

Dentro de un momento, **`pasos`** cambia lo que se ve en cada palabra. En el momento o en un paso:

- **La cámara**: `mira` (piezas, o `"todo"`), `az` y `el` (grados: 0 es de frente; `el` sube), `fov`, y `entra`: `"corta"` para un corte
  seco; si no, vuela. De un `corte` a otro distinto va siempre en seco. El encuadre se calcula solo, en cada formato.
- **La mesa** es una en cada toma, de corte seco a corte seco, a la altura de lo más bajo que se ve en ella. Si lo de abajo se va o
  llega (la llave que sale), empieza la toma con `"entra": "corta"`: así el objeto se apoya, y no flota.
- **El objeto**: `vars` (`{"giro": 0.25}` va hasta ahí; `[0, 1]`, a paso parejo; `"+1.2/s"`, sin parar), `abre` (de 0 a 1), `corte` (o
  `null`), `fuera` (piezas que no se ven), `solo` (nada más que esas), `fantasma` (de vidrio; `true`, todas las `cascara`), `brilla`, `caminos`.
- **Los rótulos**: `nombres`, ids de pieza o de `puntos` del objeto, o `{"perno-2": "Sube de más"}`. Se colocan solos, sin tapar nada, y se
  quedan hasta que cambia el plano. Si no caben, `--revisa` lo dice.
- `tarda`: los segundos que tarda en llegar (1,3 si no se dice).

`vars` sigue de un momento a otro; todo lo demás empieza de cero en cada uno.

Además, en el momento: `titulo` (**lo que pasa**, no el nombre de la pieza; se va al cambiar el plano), `nota` y `hecho` (el id
cuya fuente se enseña, o varios).

- El primer momento es el objeto con `titulo`, y ya pasa algo: la llave entra, el corazón late.
- **Cada frase tiene su gesto**, en la palabra que lo nombra. Si la voz dice «gira», gira ahí.
- Nada se queda quieto más de 4 s, ni el mismo plano más de 7: `--revisa` lo para. Alterna entero, mediano y muy cerca.
- Un rótulo por palabra que se dice, no todos a la vez. Hasta cuatro juntos. Si uno no cabe sin caer sobre otra pieza, `hacer.py`
  aleja o corre ese plano; si aun así lo rechaza, acerca la cámara (`mira`) o cámbialo por `brilla`.
- Pasa de `abierto` a `corte` y a `mecanismo`: separado se entiende qué hay; cortado, dónde está; en marcha, para qué.
- `idioma: "en"` pone en inglés lo que escribe el estilo y lee así las cifras del guion.
- `corrige`: `{"mitral": "mitral"}`, lo que la transcripción oye mal.

## Pasos

0. **Proyecto.** `python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]`.
1. **Investigación.** Con la línea `Serie:`, el tema es el de su archivo ([`SERIES.md`](../video-base/SERIES.md)). Busca, abre la
   página y escribe `hechos.json`. En `fuentes/investigacion.md`, de dónde sale cada cosa, las medidas del objeto, con qué otra
   fuente las comparaste y cuál no pudiste abrir.
2. **El objeto.** Con `gigante`, nada: ya está hecho. `objeto.json`, como dice [`OBJETO.md`](OBJETO.md), mirándolo con `cuadro.py` hasta que parezca de verdad.
3. **Guion y momentos.**
4. **`python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`.** Sin red ni voz. Dice junto todo lo que falla,
   hasta la pieza que se nombra y no se ve. Lo que no pasa se corrige en el guion o se busca su fuente: **no se cambia el dato
   para que pase**.
5. **Voz.** Como diga la línea `Voz:` (`VOZ.md`), en `fuentes/voz/`. Música opcional en `public/musica.mp3`, de más de un minuto.
6. **Video.** El mismo comando sin `--revisa`, de fondo: voz, montaje, sonido a −14 LUFS, render y portada. Con
   `Imágenes: con ChatGPT…`, `Imágenes: genéralas con Gemini…` o `Imágenes: genéralas en Google Flow con <modelo>…`, suma
   `--imagenes chatgpt`, `--imagenes gemini` o `--imagenes "<modelo>"` y la portada sale con eso. Sin la línea, la dibuja el
   estilo con su objeto.
7. **Revisión.** Mira `revision/hoja.png` y `portada.png` ([`PORTADA.md`](../video-base/PORTADA.md)): que se entienda sin sonido, que
   se mueva lo que dice la voz y que cada rótulo señale lo suyo.
8. **Entrega.** `out/dentro-<nombre>.mp4`, tras `node <base>/scripts/comprobar.mjs`. Dale al usuario `FUENTES.md` para la descripción.

En el Editor se cambian los títulos, las notas, los rótulos (que siguen pegados a su pieza) y los subtítulos. El objeto, la
cámara y los tiempos no: cambian en `objeto.json` y `momentos.json`, y se corre `hacer.py` otra vez.

**El proyecto entregado queda limpio**: nada de scripts ni registros sueltos en la raíz ni en `fuentes/`; lo de un solo uso
va a `$TEMP`.
