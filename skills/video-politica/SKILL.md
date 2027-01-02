---
name: video-politica
description: Hace un análisis político y económico con sus pruebas a la vista («Política sin filtro»), corto para redes (65 a 90 segundos) o largo para YouTube (8 a 12 minutos, con capítulos), de cualquier país y de cualquier lado. El documento con la frase subrayada, la cifra con su gráfica, antes y después, quién decide y quién paga, la promesa contra el resultado y siempre la otra versión, cada dato con su fuente en pantalla. Úsalo cuando pidan un video de política, de un gobierno, de una medida económica, de un presupuesto o de una promesa electoral.
---

# Política sin filtro

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Antes de empezar lee de la base
[`LEEME.md`](../video-base/LEEME.md) (los errores ya vistos), [`FORMATO.md`](../video-base/FORMATO.md),
[`DURACION.md`](../video-base/DURACION.md), [`VOZ.md`](../video-base/VOZ.md), [`MATERIAL.md`](../video-base/MATERIAL.md),
[`PORTADA.md`](../video-base/PORTADA.md) y [`FLOW.md`](../video-base/FLOW.md) (con qué se hacen las imágenes: la línea
`Imágenes:`). Con la línea `Serie:`, el tema sale de [`SERIES.md`](../video-base/SERIES.md). Si el mensaje trae `Lote:`,
[`LOTE.md`](../video-base/LOTE.md). Para un cambio en un video ya hecho, [`CONVERSAR.md`](../video-base/CONVERSAR.md).

«Sin filtro» es que se ve la prueba, no que se grita. Cada escena lleva en pantalla su número de prueba y de dónde sale: quien
no esté de acuerdo puede ir a mirarla.

Todo pasa sobre una mesa, con una sola luz: los papeles caen, se firman y se sellan; lo que se cuenta está en maqueta, y la
cámara va a lo que se dice. Nada espera vacío: cada cosa llega cuando la nombra la voz. Eso lo dibuja el código; tú eliges qué
se pone en la mesa.

## Lo que no se negocia

- **Todo tiene su fuente.** Cada cifra, fecha, nombre y cita está en `fuentes/investigacion.md`; `--revisa` no deja seguir si
  falta uno. Una cifra, una promesa o un antes y después llevan dos fuentes distintas. Si no la encuentras, no va.
- **La otra versión va siempre**, corta o larga: qué respondió, con su fecha, o que se le preguntó y no contestó. No es una frase
  suelta: lleva la cifra o el documento que la respalda y, al menos, 12 de cada 100 palabras del guion.
- **Ni un delito ni una intención sin la sentencia de un tribunal.** Se cuenta qué se firmó, cuánto costó y a quién le tocó. Si
  alguien acusa, se dice quién y en qué va, y en pantalla sale «Acusación» con su estado y su fecha: investigada, en juicio, con
  absolución, archivada o sin causa abierta. Lo que dijo alguien va en su cita. «Mintió», «a propósito» o «se lo robaron» no
  son un dato: `--revisa` los para.
- **El cierre pregunta con los hechos delante y no insinúa.** Bien: «¿Qué debería exigir el próximo contrato?». Mal: una
  pregunta que ya trae al culpable dentro.
- **La misma vara para todos.** Al gobierno y a la oposición se les pide lo mismo: la misma clase de fuente, el mismo verbo, el
  mismo tiempo para responder. El acento de `aspecto` no es el color de ningún partido de ese país: míralo antes de elegir.
- **Las cuentas, completas.** Las gráficas salen siempre desde cero. Un porcentaje dice de qué, en `de`, y el dinero de años
  distintos, si se descontó la inflación, en `precios`. Sale en pantalla, y `--revisa` lo pide.
- **Ninguna persona real hecha con IA**, ni su cara ni su voz. De una figura pública, su foto con licencia
  ([`MATERIAL.md`](../video-base/MATERIAL.md)) o ninguna. Una imagen hecha con IA (`"ilustra": "ia"`) nunca hace de
  documento, de prueba ni de persona; en pantalla no se dice.
- **Cada foto es la del hecho.** Si no la hay, dibújalo: gráfica, mapa, documento o línea de tiempo. Una genérica
  (`"ilustra": true`) solo acompaña algo genérico, como un paisaje o un objeto: nunca hace del hecho, de la persona ni de la
  prueba, y el titular no la presenta como tal (regla 6 de [`MATERIAL.md`](../video-base/MATERIAL.md)). Sale sin número de
  prueba ni fuente: si la escena prueba algo, no lleva una genérica. En una
  acusación, `--revisa` no la deja.
- El proyecto va en la carpeta de la línea `Carpeta:`, tal cual. Sin ella, `politica-<tema>`.

## Formato y duración

El mensaje trae `Formato: vertical` o `Formato: horizontal`; sin la línea, vertical.

- **`Formato: vertical`** (1080×1920): el análisis corto. Algo cambia en pantalla cada 4 a 7 s. Sin capítulos. La portada va
  de primer cuadro.
- **`Formato: horizontal`** (1920×1080, YouTube): el largo, de 8 a 12 min, en capítulos de 1 a 2 minutos. Algo cambia cada 5 a
  9 s. `portada.png` es la miniatura, y `capitulos.txt`, los tiempos para la descripción.

Si el usuario pide otra cosa, `"version": "larga"` o `"corta"`, y con `Duración:`, `"dura": <segundos>` en `montaje.json`.

**Estructura de 65 a 90 segundos**, la corta de siempre. Con `Duración: 65 a 90 s` ([`DURACION.md`](../video-base/DURACION.md)),
además, `"monetizar": true`: `hacer.py` para si la voz o el video miden otra cosa. Son 200–230 palabras, contadas sobre unos
80 s:

- **0–6 s, `## Gancho`:** la cifra o la decisión, sin saludo. Que se entienda qué está en juego.
- **6–22 s, `## Decisión`:** quién decidió qué y en qué fecha.
- **22–42 s, `## Impacto`:** lo que cambió, medido, y a quién le tocó pagarlo.
- **42–58 s, `## Pruebas`:** el documento, con su página, y lo que alguien que lo vivió dijo.
- **58–70 s, `## La otra versión`:** qué respondieron y qué dicen los datos de esa respuesta.
- **70–80 s, `## Cierre`:** dos o tres hechos y la pregunta.

En la larga son las mismas seis partes, de 1.300 a 1.950 palabras: el primer capítulo abre la decisión, y «La otra versión»
lleva su propio desarrollo, no una frase.

**Subtítulos de impacto**, sin comillas: en una letra del mismo diseño, de una a tres palabras en vertical y una línea en horizontal. Las cifras y las
fechas van en el color vivo del análisis. Las palabras de conflicto, no: eso ya es opinar.

## Pasos

1. **El proyecto:** `python -I -B -X utf8 <skill>/scripts/nuevo.py <carpeta> [--vertical]`.
2. **La investigación**, en `fuentes/investigacion.md`. Entra a cada página y copia de ahí; no cites de memoria. Primero el
   papel (la ley, el acta, el presupuesto, la auditoría) y luego la prensa.

   ```markdown
   ## H5 · El informe de la contraloría
   - Dato: El informe 14, en su página 22, revisó el cambio de partida.
   - Cita: «Palabra por palabra, como está en la fuente»
   - Estado: probado
   - Fuente: Contraloría de la Ciudad, informe 14, p. 22, 2 jun 2025 — https://…
   - Fuente: Otro medio, 3 jun 2025 — https://…

   ## Imágenes
   - Imagen: fuentes/imagenes/obra.jpg — Archivo Municipal, dominio público, https://…
   ```

   Lo que va antes de la dirección en la primera `Fuente` **sale en pantalla**, en un renglón: nombre, documento, página y fecha.
   En vertical caben unas 30 letras; si no, sale con menos detalle. `Estado: acusación` si no hay sentencia, y entonces
   `- Causa: en investigación, 22 ene 2025` (o `en juicio`, `absuelto`, `archivada`, `sin causa`) con la fecha de lo último que se
   sabe; `Viva: sí` si habla de una persona viva (y entonces dos fuentes). Un número que
   calculas tú se escribe también en su `Dato`, y si nadie contestó, un hecho dice a quién se escribió y cuándo. Una imagen
   hecha con IA lo dice en su línea, que pasa a `FUENTES.md`: `- Imagen: fuentes/imagenes/aula.jpg — Hecha con IA`.
3. **El guion**, en `guion.md`, con las seis partes de arriba como títulos, en ese orden (los títulos no se dicen). **Las
   cifras, con números** («40 comedores», «2 años»): una escrita con letras no se comprueba sola. Frases cortas, con sujeto:
   «el pleno aprobó», no «se aprobó».
4. **Lo que se ve**, en `montaje.json` (abajo).
5. **La revisión:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta> --revisa`. Tarda un segundo y dice todo lo que
   falla de una vez. No pidas la voz hasta que pase. Si avisa de una tarjeta cortada o debajo del subtítulo, acorta su texto.
6. **La voz**, en `fuentes/voz/`, según la línea `Voz:` ([`VOZ.md`](../video-base/VOZ.md)): firme y tranquila, sin ironía.
   **La música**, según la línea `Música:`, en `public/musica.mp3`: `hacer.py` la nivela y la baja mientras se habla.
7. **El video:** `python -I -B -X utf8 <skill>/scripts/hacer.py --en <carpeta>`, de fondo. Con `Imágenes: con ChatGPT…`,
   `Imágenes: genéralas con Gemini…` o `Imágenes: genéralas en Google Flow con <modelo>…`, suma `--imagenes chatgpt`,
   `--imagenes gemini` o `--imagenes "<modelo>"` para la portada. Uno largo se dibuja por partes de un minuto: si se corta, la
   corrida que sigue empieza en la que faltaba.
8. **Mira `revision/hoja.png` y la portada:** que se entienda sin sonido y que ninguna letra tape lo importante de su foto
   (`foco` la mueve). Lo que no te guste se cambia en `montaje.json` y se corre otra vez.
9. **La entrega:** el video; en la larga, lo de `capitulos.txt`; y `FUENTES.md`, que trae las fuentes de cada prueba con su
   número para pegarlas en la descripción, y lo que quede por revisar. Si lleva imágenes hechas con IA, recuerda al usuario
   activar el interruptor de IA de la red al subirlo (regla 7 de [`MATERIAL.md`](../video-base/MATERIAL.md)).

## montaje.json

```json
{
  "formato": "vertical",
  "titulo": "Cuarenta comedores: qué pasó con el plan",
  "portada_titulo": "¿Y los comedores?",
  "aspecto": { "diseno": "gaceta", "color": "imprenta" },
  "escenas": [
    {
      "palabra": "Hoy funcionan", "hecho": "H1",
      "promesa": { "promesa": "Un comedor en 40 escuelas", "resultado": "Abiertos en junio de 2025", "meta": 40, "logrado": 12, "unidad": "comedores" }
    },
    {
      "palabra": "El 3 de marzo", "hecho": "H2",
      "decisiones": { "titulo": "Quién decidió y cuándo", "pasos": [
        { "fecha": "Mar 2023", "que": "Se aprueba el plan", "quien": "El pleno" },
        { "palabra": "En junio", "fecha": "Jun 2024", "que": "4,1 millones pasan al estadio", "quien": "La alcaldía" },
        { "palabra": "Y en mayo", "fecha": "May 2025", "que": "Se cierra el plan", "quien": "La alcaldía" }
      ] }
    }
  ]
}
```

`palabra` son las primeras palabras del guion donde entra (de una a tres seguidas, en orden; con `vez` si se repiten). Las
partes marcadas con ● también pueden llevar la suya, y entran al decirse. `hecho`, de dónde sale lo que se ve: `"H1"` o
`["H1", "H4"]`. `corrige`, arriba, es `{"lo que se oyó": "como se escribe"}`. `"idioma": "en"` pone los rótulos en inglés.

| Tratamiento | Cómo se escribe | Para qué |
|---|---|---|
| `documento` | `{"emisor", "titulo", "pagina", "fecha", "texto", "marca", "claro"}` | El papel oficial. `texto` va tal cual en una `Cita` de su hecho, `marca` es la frase que se subraya y `claro`, lo mismo en la lengua de la calle. Con la imagen del original, `foto` y `zona` `[x, y, ancho, alto]` de la frase, de 0 a 1 |
| `cifra` | `{"valor", "que", "unidad", "serie": [["2023", 1900], ["2025", 2300]], "meta": {"valor", "que"} ●, "dibujo", "de", "precios"}` | Lo que subió o bajó, en columnas de pie en la mesa y desde cero: el dinero, en monedas. `meta`, lo que decía el plan: su marca llega al decirlo, con lo que falta en hueco. `dibujo`, de qué se habla (los de `promesa`); con `pilar`, las columnas son pilares |
| `antes_despues` | `{"antes": {"rotulo", "valor" o "foto"}, "despues": {…} ●, "cambio", "maqueta", "de", "precios"}` | La misma medida (un `valor` con su número) en dos columnas, o el mismo lugar en dos fotos. `maqueta`, lo que costó eso, al lado (las de `quien`) |
| `decisiones` | `{"titulo", "pasos": [{"fecha", "que", "quien"} ●], "plano", "precios"}`, de 3 a 5 | Quién firmó qué, en orden: cada decisión es un papel que cae, se firma y se sella. Con `plano`, `puente` o `edificio`, la obra crece con cada una y se queda sin acabar: solo si no se acabó |
| `quien` | `{"decide": {"quien", "que", "maqueta"} ●, "paga": {…} ●, "recibe": {…} ●}` | Quién decide, quién paga y, si lo hay, quién recibe, cada uno con su maqueta, y las monedas que van de uno a otro. `maqueta`: `ayuntamiento`, `ministerio`, `casas`, `estadio`, `obra`, `empresa`, `escuela`, `hospital`, `puente` o `terreno` |
| `promesa` | `{"promesa", "resultado", "meta", "logrado", "unidad", "dibujo"} ●` | Lo prometido, uno a uno sobre la mesa y con su luz puesta; en su `palabra` se apagan los que no se hicieron. `dibujo`, lo que se cuenta: `comedor`, `escuela`, `casa`, `hospital`, `pilar`, `arbol`, `farola`, `cama`, `persona`, `obrero` o `edificio` |
| `declaracion` | `{"texto", "quien", "cargo", "donde", "fecha", "contexto", "foto"}` | Lo que alguien dijo, tal cual, con lo que hace falta saber para entenderlo. Si `donde` es una radio, una entrevista o un pleno, suena en la mesa una grabadora; si es por escrito, su papel y una lupa. Sin `foto` no hay cara |
| `mapa` | `{"titulo", "lugares": [{"nombre", "dato", "lon", "lat"} ●], "cruza": {"en", "valor", "que"} ●}`, hasta 4 | Solo si el lugar importa. Un hecho de la escena dice el nombre y sus coordenadas, copiadas de una fuente («Cádiz está en 36,53 N, 6,29 O»): si no, `--revisa` no pasa. Un lugar que no existe va con `"inventado": true`, `x` e `y` de 0 a 1 en vez de coordenadas e `isla` si lo es, y en pantalla dice «Mapa inventado». `cruza`, lo que se tarda de uno a otro, con su reloj: `en` es `ferri` o `camino` |
| `foto` | `{"archivo", "fecha", "lugar", "titular", "foco"}` | El archivo. Si es genérica, `"ilustra": true` en vez de `fecha` y `lugar`; hecha con IA, `"ilustra": "ia"` |
| `version` | `{"quien", "fecha", "texto" o "sin_respuesta", "cifra": {"valor", "que", "dibujo"} ●, "intentos": [{"fecha", "como"} ●], "datos": {"texto"} ●}` | La otra versión, en su carta: llega a la misma mesa que las pruebas y se abre cuando la voz la lee. `cifra` es la que la respalda, contada uno a uno si lleva `dibujo` y no pasa de 200, o en grande si es una `maqueta` de `quien`; `intentos`, con `sin_respuesta`, cuándo y cómo se le preguntó; y `datos`, lo que dicen los datos de esa respuesta |
| `cierre` | `{"hechos": [{"texto", "hecho"} ●], "pregunta": {"texto"} ●}`, 2 o 3 | La última escena, siempre: cada prueba vuelve a la mesa, en pequeño y con su número, y encima la pregunta |
| `capitulo` | `{"titulo", "dibujo"}` | Solo en la larga. El primero abre la decisión. `dibujo`, de qué va, en grande: uno de `promesa` o una `maqueta`; si no, lo primero que se ve después |

`de` acaba la frase «Porcentaje…»: «del presupuesto de 2025». `precios` es `"corrientes"` (sin descontar la inflación), el año al
que se pasaron (`2025`), o `false` si no es dinero.

**El ritmo.** Dos seguidas nunca llevan el mismo tratamiento, ni son las dos solo texto (`declaracion` sin `foto`, `version` sin `cifra` ni
`intentos`, `capitulo`, `cierre`); la corta usa cinco distintos o más, y la larga, siete o más. Pon
lo que se dice en ese segundo, y alarga o acorta cada escena según lo que cuenta: todas iguales suenan a plantilla.

**El aspecto se elige por el tema**, no por costumbre. `--revisa` avisa si repites el de uno de los últimos análisis, su orden o
su arranque, y dice cuáles están libres. Si el usuario pidió ese, o es una `Serie:` que lo conserva, `"aspecto_fijo": true`.

- `diseno`: cada uno con su lugar, su luz y su manera de mover las cosas. `gaceta` (el archivo del diario oficial, con su lámpara:
  leyes, historia, justicia), `presupuesto` (el estudio de planos, de día: dinero y contratos), `pleno` (el hemiciclo a oscuras,
  con un foco: votaciones y promesas), `auditoria` (la oficina de los archivadores, con luz fría: cuentas e informes), `barrio`
  (el tablón de corcho, con sol: escuelas, salud, vivienda, transporte).
- `color`: `pizarra`, `ladrillo`, `tiza` (oscuros), `imprenta`, `salvia`, `cielo` (claros).

**La portada** lleva `portada_titulo`, de 2 a 5 palabras, en la letra y los colores del análisis. Dice lo que está en juego, y ni
acusa ni insinúa: es lo que más gente ve. Sin una hecha con IA, va sobre la primera foto del hecho o, si no hay, sobre la mesa del
diseño con la primera prueba.

## Si hay elecciones cerca

Pon `"elecciones": true`. Las reglas cambian de un país a otro y de un año a otro: búscalas en la autoridad electoral de ese
país, no de memoria, y dile al usuario qué encontraste, con su enlace y su fecha.

- La veda: desde cuándo y qué no se puede publicar.
- Las encuestas: qué hay que decir (quién la hizo, muestra, fechas, margen) y hasta cuándo se pueden difundir.
- Si el video cuenta como propaganda, y qué pide entonces.
- Las mismas preguntas, el mismo tiempo y el mismo orden de trato para todas las candidaturas.
- Lo que pide cada red a un contenido político y a una imagen hecha con IA: la marca se pone al subirlo.

## En el Editor

Cada letra, rótulo, documento y línea de subtítulos es una capa con sus palabras y su tramo; cada foto, su fila de material; y
la voz, la música y cada efecto, su pista. Lo que cambie el usuario queda en `public/edicion.json`, y su «Renderizar»
(`scripts/final.py`) vuelve a dibujar con ello. También puede poner su foto en lugar de una tuya (`material`; regla 5 de
[`MATERIAL.md`](../video-base/MATERIAL.md)), menos en un documento fotografiado: su frase va marcada en ese papel.

## Un video de los de antes

Uno cuyas escenas llevan `imagen` y `titular`, sin `aspecto`, se corrige en su `montaje.json` y se rehace con el mismo `hacer.py`:
sale como salía. No le pongas `aspecto`: eso pide sus hechos y todas sus escenas nuevas. No lo pases al estilo nuevo si no te lo
piden.

## Lo que hay dentro

`scripts/`: `nuevo.py`, `hacer.py` (que llama a `analizar.py`), `final.py` y `revisar.py` (lo que `--revisa` comprueba).
`components/`: `analisis.py` (los tratamientos, en los dos formatos), `aspecto.py` (diseños y colores), `maqueta.py` (los cinco
lugares y lo que se cuenta sobre la mesa), `objetos.py` (papeles, sellos, monedas, grabadora), `mapa.py`, y `director.py`, el de
los videos de antes. `assets/analisis.css` y `assets/disenos/`, los papeles de cada diseño. `assets/mesa/`, el papel, el
sello, la moneda, la madera y la luz, hechos aquí por código: no son de nadie.
