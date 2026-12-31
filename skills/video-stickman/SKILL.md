---
name: video-stickman
description: Hace videos de historias con un stickman de dibujo metido en un mundo 3D pintado, verticales (TikTok, Reels, Shorts) u horizontales (YouTube), de 35–45 s o de 65–90 s — la cámara se coloca sola por planos, 14 lugares, seis aspectos y cinco melodías según el tema, subtítulos palabra a palabra, la voz del usuario o generada, música propia y efectos CC0. Personajes dibujados a mano sobre mundo 3D, salas pintadas, y un revisor automático que caza lo que atraviesa antes de renderizar. Úsala cuando pidan un short de stickman, de monigotes, una historia animada (real o de ficción), «otro tema» de este estilo o arreglar un short que «atraviesa cosas» o tiene «planos malos».
---

# Video stickman (dibujado en mundo 3D)

Es el kit `estudio-stickman`: un proyecto Remotion + Three.js donde **los personajes son dibujos a mano**
(cabeza, cara y ropa pintadas en `src/dibujoPersonaje.ts`, pegadas en el mundo 3D como recortes que miran
a cámara) sobre un mundo 3D pintado que parece hecho a mano (`src/dibujo.ts`: pincelada, línea de tinta,
fondo desenfocado, grano). La cámara **nunca se escribe a mano**: se coloca sola según los planos que
declara `PLANOS` en `src/mundo.tsx`.

**La plantilla es el punto de partida limpio**: la estructura completa del estilo (utilería de
mundo, personajes, cámara por planos, subtítulos, revisor) con un ejemplo mínimo que ya renderiza.
El short terminado que la demuestra («El logo de un pintor», Chupa Chups/Dalí, pasó el revisor)
está en `ejemplo/` dentro de esta skill: se lee como referencia, no se copia.

**La escena NO se escribe en código: se declara en `src/ficha.ts`.** El agente llena la ficha
(lugar del catálogo, actores con sus claves de tiempo, puntos de cámara, planos, destellos) y el
motor (`src/motor.tsx`) arma la escena con las piezas ya depuradas de `src/catalogo/`. Las medidas
de muebles, las luces y las poses vienen del catálogo ([`LUGARES.md`](LUGARES.md)): no se calculan por video. Un lugar o
una acción que no existe se crea UNA vez como pieza nueva del catálogo (medidas verificadas por el
revisor) y queda para todos los videos siguientes.

`<skill>` es esta carpeta y `<base>` es `video-base`, junto a ella. Los scripts de Python van con el
`python` del sistema (`-B -X utf8`); dentro del proyecto, `npm`.

Cuando te pidan un cambio en un video ya hecho, lee antes [`CONVERSAR.md`](../video-base/CONVERSAR.md).

## Las normas que no se rompen

1. **Nunca escribas coordenadas de cámara.** Solo el plano en `PLANOS`: sala, sujeto, tipo, ángulo,
   altura, movimiento y segundo.
2. **`npm run revisar` tiene que decir «✅ Todo bien» antes de renderizar.** Si avisa de algo se arregla
   y se vuelve a revisar; no se renderiza con avisos. Después se abre `revision/hoja.html` y se mira
   foto a foto: el revisor no ve si un plano es feo o aburrido.
3. **Sonido propio.** `npm run sonidos` deja la música (la escribe el kit, nota a nota, en `tools/melodias.py`) y los
   efectos del banco CC0 de `tools/banco`. No descargues canciones ni efectos y no fabriques efectos
   con código: los sintetizados suenan estridentes.
4. **Los personajes son solo los de la plantilla** (`ASPECTO` en `src/personaje.tsx`): nada de esferas, cápsulas ni piezas
   tuyas encima; todo se elige en su línea. No cambies `ADELANTE_ROPA` ni `ADELANTE_CABEZA`.
5. **Reparto mínimo**: solo los personajes que la historia nombra. Nadie se dibuja «de fondo» para
   llenar la escena — una habitación con seis durmientes cuando el guion habla de uno es un error,
   no un ambiente. Si la sala se ve vacía, se enriquece con objetos (muebles, luz, detalles), nunca
   con personajes extra.

## Lo que el usuario pidió y no se negocia

- **El idioma del video**: con la línea `Idioma: inglés (en)`, lee antes [`INGLES.md`](INGLES.md) (qué lo sigue, en
  [`IDIOMA.md`](../video-base/IDIOMA.md)). Sin ella, en español, como todo lo de aquí.
- **Historia real con giro**, verificada, y cada dato en `fuentes/investigacion.md` (paso 2). Si el usuario pide una inventada, o
  la cuenta como suya, `ficcion: true` en la ficha: no se piden fuentes, no lleva personas ni marcas reales, y
  `descripcion.md` dice que es ficción. La primera frase dice a alguien haciendo algo en menos de 15 palabras; pocas cifras;
  un cierre que se pueda citar. En el corto, el último plano puede repetir el primero (bucle).
- **Ritmo de short**: ~2,6–3 palabras por segundo → ~90–115 palabras para 32–44 s. `TT.FIN` en
  `src/mundo.tsx` = fin de la voz + 1,5 s: la última imagen se queda y la música cierra. `DUR` sale solo. Con otra `Duración:`, las palabras que pida a ese mismo ritmo
  ([`DURACION.md`](../video-base/DURACION.md)).
- **Con `Duración: 65 a 90 s`** (para monetizar, [`DURACION.md`](../video-base/DURACION.md)), la historia tiene más pasos,
  no más pausas: 200–230 palabras, 28–40 planos y tres lugares o más. En la ficha, `monetizar: true`: `plan.py` mide la duración
  con la voz y `final.py`, el MP4 terminado. Sin esa línea, lo de arriba. Sobre unos 80 s:
  - **0–5 s, el gancho**: alguien haciendo algo raro.
  - **5–20 s, quién y qué quiere**: el sitio, la época y lo que se juega.
  - **20–38 s, lo intenta**: el primer obstáculo, que se ve.
  - **38–55 s, se complica**: una consecuencia real que el corto no contaba, mejor en otro lugar.
  - **55–70 s, el giro**: el dato que no se cree.
  - **70–80 s, qué quedó de aquello** y el plano que repite el primero.
- **Un plano por frase o sustantivo**: cuando la voz dice «margarita», hay plano de la margarita, y entra con esa palabra
  (`t: cuando("margarita")`), ni antes ni después.
- **Ningún plano repite otro** (lugar, sujeto, tipo y ángulo). Se puede volver a un lugar: con otro tipo o desde otro ángulo.
  Lo comprueba `plan.py`, y que haya lugares y planos para lo que dura: 1 lugar hasta 25 s, 2 hasta 60 s, 3 desde ahí; un plano
  nuevo cada 3,2 s de media; ninguno de más de 5 s; dos seguidos nunca con el mismo tipo y ángulo.
- **El formato**: sin la línea `Formato:`, vertical, 1080×1920. Con `Formato: horizontal`, 1920×1080 para YouTube:
  `nuevo.py --formato horizontal` lo deja en la ficha. No es el vertical recortado: la figura va más cerca, a un tercio del
  cuadro y con aire hacia donde mira (`lado: "izq" | "centro" | "dcha"` en un plano, para mandarlo), y los subtítulos, en
  un renglón de hasta cinco palabras por encima de la barra del reproductor (en vertical, hasta tres, encima de los botones). Si piden los dos, son dos proyectos con la misma
  ficha: en cada uno se miran sus planos y se cambia el ángulo que no funcione en ese cuadro.
- **La voz**: la que elija el usuario (`Voz:` del mensaje, ver [`VOZ.md`](../video-base/VOZ.md)). Ninguna otra.
- **La música**: con `Música: ninguna`, el video va sin ella: `musica: false` en `src/ficha.ts`, y ni la vista previa, ni el
  render, ni las pistas del Editor la llevan (los efectos y la voz siguen). Con `Música: de fondo…`, o sin la línea, la
  melodía del kit que pida el tono (abajo). Si la piden o la quitan después, cambia ese campo y vuelve a correr los pasos 10 y 11. Un
  proyecto de antes, cuyo `Ficha` no tiene `musica`, no lo lee: copia de la plantilla ese campo y la línea de `musica.wav`
  de `src/Video.tsx`.
- **El tema**: con la línea `Serie:`, el que pida ([`SERIES.md`](../video-base/SERIES.md)), también con historia real y giro. Si la
  serie conserva su aspecto y su melodía, `aspectoFijo: true` en la ficha.
- **La portada** se genera con lo que diga `Imágenes:` ([`FLOW.md`](../video-base/FLOW.md)). Lo demás lo dibuja el kit.

## Pasos

1. **Proyecto**: `python -B <skill>/scripts/nuevo.py <carpeta> [--formato horizontal]` (`<carpeta>` = la ruta completa de la
   línea `Carpeta:`; sin ella, `stickman-<tema>` en el directorio actual). Deja `public/voz.wav` muda.
2. **Los hechos y el guion**. Primero `fuentes/investigacion.md`, un apartado por hecho (su forma, en la cabecera de
   `<base>/scripts/hechos.py`): `## H1 · <qué>` con su `- Dato:`, su `- Fuente: <medio, fecha> — <dirección>` y, si es una
   acusación o habla de una persona viva, su `- Estado:`. Luego `guion.md`: título con `# ` y la historia. **Las cifras van
   con cifras** («12 monedas», «en 1987»), nunca con palabras: escritas con palabras, nadie comprueba de dónde salen. Todo
   número, fecha y cita del guion está en un hecho; una acusación se dice diciendo quién acusa.
3. **Voz** (`VOZ.md`): si el mensaje trae `Voz: genérala tú…`, `generar_voz` del MCP `voz` con salida
   `<carpeta>/fuentes/voz/narracion.wav`; si es la del usuario, el audio llega a
   `<carpeta>/fuentes/voz/original.wav`.
4. **Tiempos de la voz** (dentro del proyecto):
   ```
   python -B -X utf8 scripts/alinear.py fuentes/voz/<el audio>.wav
   python -B -X utf8 scripts/acelerar.py public/voz.wav fuentes/voz/voz-lenta.json
   python -B -X utf8 <skill>/scripts/escribir_palabras.py
   ```
   `acelerar.py` solo si la voz queda lenta o con pausas largas (los subtítulos y `TT` se miden sobre
   la voz final; si no la corres, `escribir_palabras.py` igual funciona con `src/datos/voz.json` de
   `alinear.py`). `terminos.txt` (uno por renglón) ayuda al transcriptor con nombres propios.
   Con `Duración: 65 a 90 s`, `monetizar: true` en la ficha, y `python -I -B -X utf8 <base>/scripts/monetizar.py public/voz.wav` dice aquí si la voz da
   para eso, antes de montar nada.
5. **La ficha** (`src/ficha.ts`): la escena entera declarada, sin código 3D.
   - `aspecto`: con qué mano se dibuja, según el tema. Cambia la tinta, los colores, el papel y la letra de los subtítulos;
     el personaje sigue siendo el mismo dibujo.

     | `aspecto` | Cómo es | Para |
     |---|---|---|
     | `cuento` | pintura cálida y línea marrón | una anécdota, algo de época |
     | `tinta` | tinta china en grises, y solo el rojo con color | misterio, un crimen, un juicio |
     | `acuarela` | aguada clara que se deshace en el papel | algo tierno, un recuerdo, una pérdida |
     | `comic` | colores planos, puntos de imprenta y línea gorda | humor, acción, un enredo; y, si el tema no pide otro, este |
     | `cuaderno` | lápices de colores y bolígrafo sobre papel de cuadros | explicar cómo funciona algo, la escuela |
     | `grabado` | tinta rayada sobre papel viejo | historia antigua, un viaje, una leyenda |

   - `musica`: la melodía, según el tono: `intriga` (misterio), `aventura` (un viaje, una hazaña), `ternura` (una amistad, una
     pérdida), `travesura` (humor), `marimba` (alegre y neutra; es un bucle corto, mejor en un corto) o `false`, sin música.
   - `cuando("la caja")`: el segundo en que la voz dice esas palabras (`import { cuando } from "./cuando"`; la segunda vez,
     `cuando("la caja", 2)`). Va en el `t` de los planos, de las claves y de los efectos: así todo entra con su palabra.
   - `lugar`: un lugar del catálogo ([`LUGARES.md`](LUGARES.md): su luz, sus puntos y dónde se pone la gente). Si la
     historia pide un lugar que no existe, se crea `src/catalogo/<lugar>.tsx` UNA vez (suelo,
     paredes, muebles con `Caja`/`Pared`, ambiente en `LUGARES`, hueco en `SALAS` de `base.ts`),
     se verifica con `npm run revisar` y queda para siempre.
   - **Varios lugares**: `lugar` es el principal y `otros` los demás (`["casaVigilante","costa"]`).
     Cada lugar ocupa su sala de `SALAS`. Entre planos de salas distintas, la cámara gira de golpe en una y
     acaba el giro en la otra (el revisor no mira ese medio segundo). `actores`, `puntos` y
     `destellos` pueden declarar `lugar` (sin él, el principal); los planos eligen sala con su
     `sala` de siempre. La luz y el fondo siguen al lugar de la sala más cercana a la cámara.
   - `momentos`: `{ nombre: claveDeTT | segundos }` — instantes que el decorado anima solo (lo que
     desaparece, se llena, cambia). Los nombres los define cada pieza del catálogo (p. ej. el
     almacén: `saqueo`, `cristal`, `diosaSale`).
   - `actores`: `{ id, tipo, animal?, semilla?, lugar?, claves }`. Cada clave es un estado que se cumple
     EN `t`: `pose` (nombre del catálogo: humano `parado·camina·acostado·acostadoLado·
     acostadoFetal·sentado·agachado·deRodillas·firma·senala·manosArriba`; animal
     `parado·camina·acostado·sentado·echa`),
     `pos` (locales de sala, suelo y=0), `giro`, `cara`, `escala`, `cabeza`, y `mezcla` (segundos
     de fundido ANTES de `t`; 0 = corte). Lo que no se declara se hereda de la clave anterior.
     `camina` usa el ciclo de marcha solo; para acciones más finas se compone la pose a mano en
     el catálogo de movimientos del motor (`POSES_H` en `motor.tsx`; en un perro o un gato, `POSTURAS` en `animales.ts`: una pose nueva se
     añade ahí UNA vez y queda para todos los videos).
   - `objetos`: lo que se nombra y hay que ver, en las manos de alguien o en su sitio ([`LUGARES.md`](LUGARES.md)).
   - `rotulos`: los letreros del lugar con otro texto. Si llevan un número, una fecha o una cita, con su hecho:
     `{ pizarra: { texto: "12 alumnos", hecho: "H3" } }`.
   - `puntos`: los sujetos de cámara que no son actores (`{ p, tam?, mira?, lugar? }`); cada lugar ya trae los suyos.
   - `destellos`: `{ c, en, antes?, dur?, radio?, lugar? }` — `en` es una clave de `TT`.
   - `estilo.subtitulos`: `{ activa, resto, inactiva }` en hex — los colores de los subtítulos
     palabra a palabra (la palabra hablada, las demás activas y las que faltan). Sin declararlo
     quedan los del aspecto; si el usuario pide otro color, se declara aquí, no se toca `Video.tsx`.
     Opacos y a 4,5:1 o más contra el `borde` del aspecto: lo que aún no se dice también se lee.
   - `idioma`: solo en un short en inglés (`"en"`); sin él, español.
   - `TT` en `src/mundo.tsx`: un tiempo por momento clave de la voz (sale de `palabras.ts`).
   - Referencia completa de una ficha terminada: `src/ficha.ts` del proyecto
     «short-stickman-historia-real» (tres lugares, decorado animado con `momentos`); para una sola
     sala, «porque-gato-no-duerme-contigo».
6. **Personajes**: `<Stickman id="…" tipo="…" pose={vivo(pose, t)}>`; el `tipo` es una línea de
   `ASPECTO` (soldado, ingeniero, mujer, maestra, alumno, artesano, abuela, abuelo, nino, nina, doctora, empresaria, joven,
   obrero, campesino, policia, vendedor, rey… o una nueva). Dale a cada quien el de su oficio, y a dos que se vean juntos,
   ropa, pelo y piel distintos. `vivo()` da respiración y parpadeo. Manos con `manoD`/`manoI` a un
   punto: lo que toca, a su alcance — **el brazo mide 0,68 m desde el hombro**; de rodillas el objeto
   va a ~0,25 m delante con `inclina` 0,5–0,7 y las dos manos encima; apoyado en una mesa, el punto
   va encima del tablero (+0,06). Los dedos se cierran al ir a un punto;
   `dedosD`/`dedosI` los cambian: `sueltos`, `cerrados`, `senala`, `abiertos`. `npm run ficha` pinta a todos por los cuatro
   lados, las caras y las posturas en `out/ficha/`: míralas.
   **Perro y gato**: solo si la historia va de una mascota o la necesita para contarse. **Nunca de adorno**: si ni el guion ni
   el encargo lo nombran, no sale (`plan.py` lo avisa; si lo pide el encargo y no la voz, copia sus palabras en `pedido`).
   Van en `actores`, con `animal: true`:
   ```ts
   { id: "canelo", nombre: "Canelo", tipo: "perro", animal: true, pelaje: "manchas", collar: "#2f6f8f", claves: [
     { t: 0, pose: "sentado", pos: [0.6, 0, 0.4], giro: 0.5, mira: "nina" },
     { t: 3.2, mezcla: 1.8, pose: "camina", pos: [2.2, 0, 0.4], giro: 1.57, cola: "alta" } ] }
   ```
   - `pelaje`: perro `canela`, `manchas`, `manto`; gato `gris`, `atigrado`, `bicolor`. Otro video, otro pelaje. `collar`: su
     color o `false`.
   - `pose`: `parado`, `camina`, `sentado`, `acostado` (con `cara: "dormido"`, dormido) y `echa` (panza arriba).
   - `mira`: a quién mira (un actor, un objeto con `pos` o un punto): alza la cabeza y lo sigue. `cola`: `alta` o `baja`;
     `orejas`: `atentas`, `atras` o `sueltas`. Sin ellas van con la cara: contento, el perro menea la cola.
   - Anda con sus pasos y sus patas no patinan: en `mezcla` van los segundos del trayecto. Un perro anda a 0,8–1,2 m/s y un
     gato a 0,5–0,8; más deprisa, trotan. Que mire hacia donde va (`giro`).
   - Un perro llega a la rodilla de un adulto y un gato, a media pierna: en un plano `general` casi no se ven. La cámara se
     acerca sola a su tamaño; con alguien al lado, o con lo que mira, el plano lleva `con` (paso 7).
   - Pisa justo en `pos.y`: 0 en el suelo; en `dormitorio`, 0,19 en la camita (punto `camita`) y 0,56 en la cama. `npm run animales` deja en `out/animales/`
     sus láminas: los cuatro lados, el paso, los pelajes, las posturas y las caras.
   **Poses** (`src/personaje.tsx`, helpers listos): humanos `acostado()` (espaldas), `acostadoLado()`
   (+`rodar: ±π/2` para el otro costado), `acostadoFetal()`, `sentado()`, `agachado()`. Grados de libertad: `tumba`
   (pitch del cuerpo entero sobre la cadera: acostarse, nadar, plancha), `rodar` (giro sobre el eje
   largo: de lado), `inclina` (solo torso/pecho), `altura`
   (cadera o cuerpo forzado a una altura) y `cara: "dormido"`. Tumbado, la cabeza gira con el cuerpo:
   de lado muestra cara o nuca según el costado; en espaldas mira arriba. Recetas: patear = `tumba`
   ~-0,5 + `pierna` alta; nadar = `tumba` + `pos` sobre el agua + brazos alternos; de rodillas =
   `deRodillas()`; colgado/trepando se compone con `manoI/D` a puntos del muro. Ojo: con la cámara
   justo de lado (90°), la cabeza-cartón y el cuerpo-cartón se solapan y la cabeza «corta» el cuerpo:
   usa ángulos de tres cuartos como en los planos normales.
   **Sobre superficies elevadas** (cama, mesa, sofá, camita): los helpers de pose traen su `altura`
   calculada para el suelo (y≈0), así que `pos.y` debe ser la **altura de la superficie + la
   corrección del helper** — si pones `pos.y` como si fuera el suelo, el personaje queda enterrado
   dentro del mueble (se ven patas por debajo, «mueble transparente»). Y nunca dejes dos caras en el
   mismo plano (base de frazada = tapizado del colchón, base de cojín = suelo): es z-fighting y se ve
   como parpadeo; entierra la pieza 1 cm o sepárala. Y nunca una dimensión negativa en `boxGeometry`
   (p. ej. `z0 - z1` cuando `z0 < z1`): invierte las caras y la pieza parpadea igual — `Caja` ya pasa
   todo por `Math.abs`, pero calcula las medidas bien.
7. **Planos** (`planos` en `src/ficha.ts`), uno por frase o sustantivo:
   ```ts
   { t: 4.7, sala: "hangar", sujeto: "personaje", tipo: "primer", angulo: "dcha", mov: "acercar" },
   ```
   `sujeto` es el `id` de un actor de la ficha o una clave de `puntos`. `con: "gato"` mete en el cuadro a otro actor o un
   punto: la cámara se pone lo más cerca que puede con los dos enteros, pisando encima de los subtítulos.
   Su `angulo` se cuenta desde el público, no desde hacia dónde mira; en vertical, mejor uno detrás de otro (`izq`,
   `perfilIzq`) que lado a lado. Un `general` lleva a alguien: el sujeto es quien está ahí y el lugar va en `con` (`sujeto: "elena", con: "cafe"`). `sala` es la sala del
   catálogo donde transcurre. `hecho: "H3"`, si el plano cuenta ese hecho: obligatorio si es una acusación o habla de una
   persona viva.
   `tipo`: general · entero · medio · primer · detalle · dron. `angulo`: frente · izq · dcha ·
   perfilIzq · perfilDcha · espalda. `altura`: normal · bajo · alto. `mov`: acercar · alejar ·
   rodearIzq · rodearDcha · subir · bajar · quieto. La cara queda en el tercio de arriba y, en `entero` y `general`, los
   pies encima de los subtítulos (`src/cuadro.ts`). Entre salas la cámara da un latigazo que llega con la voz; dentro, se
   desliza si a quien se va ya se le ve, y si no, corta. En un plano de un segundo, o si la frase da un golpe,
   `entrada: "corte"`. El primer plano es el gancho: abre con la cara de quien cuenta la historia (`primer` o `medio`) y
   enseña el lugar después; si en el primer segundo ocupa menos de un tercio del alto, `plan.py` para. No pongas `entrada: "deslizar"` hacia alguien que no está en el cuadro: cruzaría el lugar vacío.
8. **Sonidos**: `npm run sonidos` (la música dura lo que la voz, lo lee sola de `voz.json`). La lista
   `efectos` de la ficha pone cada uno en su segundo, `[cuando("abre la lata"), "pop", 0.25]`: `whoosh` en barridos (como mucho
   uno cada 3 s), `pop` cuando aparece algo, `golpe` cuando cae, `logro` en el momento clave, `sub` en
   el giro. Efectos a ~0,2–0,3 de volumen, solo donde pasa algo. La música va a 0,16 bajo la voz, sube en las pausas
   largas y al final, y cierra con su acorde donde se calla la voz (`src/musica.ts`). Si cambian la voz o la melodía, se corre
   otra vez: el render para si `musica.wav` no es la que pide la ficha.
9. **Revisión**: `npm run comprobar` (types) y `npm run revisar` hasta el ✅. Antes de dibujar corre `scripts/plan.py`: planos
   repetidos, lugares y planos para lo que dura, aspecto, melodía, hechos, que el video no abra de lejos y que la cámara nunca pase por donde no hay nadie,
   menos aún al empezar una frase. Lo que falla para y dice qué cambiar; un `general` sin nadie, parecerse a otro video de la carpeta, planos que duran todos lo mismo y cifras con palabras solo se avisan, igual que un perro o un gato que nadie nombra. Arreglos ya vistos:
   - «la mano de X no llega» → acerca el objeto al personaje (o el `pos`), o `inclina` más; lo que se
     frota o escribe, la mano tiene que tocarlo.
   - «se mete en «mueble»» → separa su `pos` del mueble o sube la mano encima del tablero.
   - «la cámara está dentro de…» / «detrás de una pared» → otro `angulo`.
   - «tiene una pata en el aire» o «hundida» → su `pos.y` es la altura de lo que pisa.
   - «a X le tapa la cara» / «a «objeto» lo tapa…» → otro `angulo` o mueve lo que estorba.
   - «se sale del cuadro» / «demasiado pequeño» → otro `tipo` (más abierto o más cerrado).
   - «la imagen se quema» → `intensity` de la luz direccional/hemisférica a 2 como mucho y a >0,5 m;
     `pointLight` usa unidades físicas: lámpara de techo 8–16, de mesa/lamparita 5–12 (nunca >20);
     las bombillas `MeshBasicMaterial` con `multiplyScalar` >2 alimentan el bloom — mantenlas ≤1,8.
   - «la imagen sale casi negra» → falta luz en la sala o la cámara mira a una pared oscura.
   - Banda en los cambios de sala → deja ≥0,8 s entre planos de salas distintas.
   Luego abre `revision/hoja.html` y míralo foto a foto.
10. **Declaración para el Editor**: `python -B -X utf8 <skill>/scripts/declarar.py` — arma `src/edicion.json` (los
    planos como escenas, la voz, la música si la lleva y cada efecto) para que el Editor muestre el short por partes y se pueda
    retocar; el MP4 de `out/` sigue siendo la entrega. Va con la ficha y los sonidos cerrados, antes del render.
11. **Render**: `npm run render` → `out/video.mp4` (ya sale a −14 LUFS con el pico ≤ −1 dBTP: `tools/volumen.mjs` usa el `masterizar.mjs` de video-base). Solo con ✅.
    Corre `scripts/final.py`, el mismo del «Renderizar» del Editor: pasa otra vez `plan.py`, y con la edición a mano (`public/edicion.json`, V8) ya
    dentro, pasa `comprobar.mjs` y, si algo falla, deja el video de antes. Después `npm run parpadeo`: compara fotogramas consecutivos del MP4 y avisa de saltos
    repetidos (z-fighting, flashes). Los picos aislados son cortes de plano; varios seguidos en
    el mismo segundo hay que mirarlos en `revision/hoja.html` o extrayendo fotogramas.
12. **Portada** ([`PORTADA.md`](../video-base/PORTADA.md)): `portada.png`, 2–5 palabras de la promesa, protagonista grande,
    con lo que diga `Imágenes:`; si no hay cuenta con qué generarla, `portada_sin_ia.mjs`. En vertical es el primer cuadro del
    video; en horizontal es la miniatura, de 1280×720 (`--horizontal`), y va aparte.
    En horizontal, el título va en la mitad izquierda: con `--t`, un cuadro sin subtítulo y con el personaje a la derecha
    (suele servir el primero, `--t 0.1`), y con `--fuente`, la letra del aspecto.
13. **Con `Duración: 65 a 90 s`**, el render ya lo mide al final (`monetizar: true`); si la portada se puso después,
    `python -I -B -X utf8 <base>/scripts/monetizar.py out/video.mp4`. Con ✗ no se entrega: dice cuánto dura y qué cambiar.
14. **Míralo entero** antes de entregar: el gancho en el primer segundo, cada cosa en pantalla cuando se nombra, nada quieto
    más de 4 s sin motivo, nadie tapado por los subtítulos ni por los botones de la red, y un final que se queda.

## Dirección (cómo se ve bien)

- El gancho abre con alguien haciendo algo raro; el dato que no se cree se ve, no solo se cuenta.
- Cambia de sala cuando cambia de mundo: la sala nueva es el golpe de la historia.
- La cara actúa: `normal`, `sorpresa`, `guino`, `concentrado`, `feliz`, `triste`, `enojado`, `asustado`, `dormido`,
  `parpadeo` — cámbiala en los giros de la frase.
- Luces: la sala ya viene iluminada; solo enciende `pointLight` para objetos que dan luz, con
  `intensity` 5–12 y lejos de lo que iluminan. Nada de GTAO ni oclusión ambiental.
- Textos de carteles dentro del mundo (paredes, placas, calendarios), `tam` ≥ 110 para que la
  pincelada no se coma las letras.

## Errores ya vistos

- `No conozco el sujeto «X» en la sala «Y»` → falta ese `id` en `actores` o en `puntos` de la ficha.
- `El actor «X» no tiene claves` / pose que no se mueve → revisa `claves` en `ficha.ts`.
- `Lugar «X» sin registrar en LUGARES` → el lugar no está en el catálogo: créalo en
  `src/catalogo/` y regístralo en `motor.tsx`.
- Objeto que cae no sale en su plano detalle → su sujeto en `sujetos()` tiene que dar la misma
  posición que pinta `estadoX(t)` (usa la misma cuenta).
- Pantalla negra o WebGL → `npm run render` ya dibuja con ANGLE; si persiste, mira `Entorno`/luces.
- `✘ cuadros negros  0.00–…` → el lienzo 3D se dibuja vacío mientras cargan las fuentes: en `src/Video.tsx` tiene que
  ir `{ok ? (<ThreeCanvas …><Escena …/></ThreeCanvas>) : null}`, con el lienzo dentro del `ok`. Los shorts de antes del
  26 dic 2026 lo llevan al revés y `final.py` lo corrige al renderizar, sin tocar sus archivos; solo hay que cambiarlo
  a mano si ese bloque ya no era el de la plantilla. Su `npm run render` es el viejo: corre `scripts/final.py`.
- Imagen lavada o «pintada» en letras de cartel → sube `tam` o baja `pincel` en `ESTILO` de
  `src/dibujo.ts`.
- Brazo que parece atravesar el cuerpo → casi siempre es «la mano no llega»: arregla el objetivo,
  no las piezas del personaje.
- Personaje raro de espaldas o de perfil → `npm run ficha` y mira `out/ficha/`.

## Un proyecto de antes

Cada proyecto lleva su copia de la plantilla: uno de antes se abre, se edita y se renderiza con la suya, igual que siempre. No
lleva la marca de `nuevo.py`, así que `plan.py` no lo para; corrido a mano, solo avisa. Para usar en él un lugar, un aspecto o
una melodía nuevos, se crea otro con `nuevo.py` y se pasan su guion, su voz y su ficha. Lo único que se le toca es un nombre:
si trae `src/Animales.tsx`, que se confundía con `animales.ts`, `plan.py` y el render lo pasan a `Laminas.tsx` tal como está.

## Personaje propio

Una línea en `ASPECTO` de `src/personaje.tsx` (copia una y cámbiala): `ropa`/`prenda`
(camisa·camiseta·bata·vestido·jersey·chaqueta·sudadera), `manga: "corta"`, `pantalon`, `zapatos`, `piel` (uno de `PIEL`:
rosada·clara·dorada·trigo·canela·morena·oscura), `cabeza` (redonda·ovalada·cuadrada), `pelo` {color, forma:
corto·mono·melena·flequillo·coleta·rizado·punta·calvo}, `gorro` {color, forma: gorra·militar·boina·casco·sombrero·corona},
`gafas`, `barba`, `bigote`, `labios`, `edad: "mayor"`, `corbata`, `cuello`, `delantal`.
Complexión (ya vienen: `gordo`, `flaco`, `abuela`, `abuelo`, `nino`): `complexion: "gordo"` (torso ancho con panza) o `"flaco"` (torso fino: hombros, caderas
y el cuerpo que mide el revisor se ajustan solos).
Un pelaje nuevo para el perro o el gato es una entrada más de `PELAJES` (`src/animales.ts`): `npm run animales` lo enseña.
Después `npm run ficha` y mira sus láminas: de frente, a tres cuartos, de perfil y de espaldas.
Nunca copies el personaje de otro canal.

## En el Editor

El usuario abre el short en la pestaña Video del hilo. El MP4 de `out/` es un solo clip, y sus pistas salen de
`src/edicion.json`, que escribe `scripts/declarar.py` (paso 10).

**Se cambia en el Editor:**

- **La entrada de cada plano** (corte, desenfoque, destello o fundido), en el panel de la escena. Va a
  `public/edicion.json` (`escenas`, con el id `plano-<n>`) y la plantilla la dibuja (`entradaEn` de
  `plantilla/src/edicion.ts`).
- **Los subtítulos**: sus palabras y sus tiempos, y su estilo (tamaño, los tres colores del karaoke, fuente y
  corrimiento), en la pieza «Subtítulos». Van a `public/edicion.json` (`subtitulos`) y el render los vuelve a dibujar.
- **El audio**: la voz, la música y cada efecto son pistas aparte (`dec-voz`, `dec-musica`, `dec-sfx-<n>`), con su
  volumen, sus fundidos y dónde suenan.
- **Los letreros del decorado** (la tienda, la pizarra, la señal): una tarjeta por lugar, `rotulos-<lugar>`, con un campo por
  renglón. El mundo 3D los vuelve a pintar con lo nuevo, y ahí se puede acortar cuándo se ven.
- **La portada.**

«Exportar» vuelve a renderizar con `scripts/final.py` si cambió algo de `src/` o `public/`, y luego arma el MP4 con
las pistas.

**De solo lectura:** las figuras, el mundo pintado, la cámara de cada plano, el aspecto y los destellos: van
dentro del MP4. Cambiarlos es otra ficha y otro render. Con las
pistas ya guardadas, «Exportar» las mezcla tal cual, sin el master de −14 LUFS que le pone `tools/volumen.mjs`.

**Con el MCP `editor`.** Lo que cambias tú de esa lista va por el MCP `editor`, nunca a mano en `recortes.json`:
`timeline_leer` y luego `timeline_acciones` con `setVolume` (y su `ducking`), `setFade`, `move` o `delete` sobre el
`audioId` de la pista, o `setCover` con una imagen de la carpeta del proyecto. El MCP no tiene acción para la entrada
de un plano ni para los subtítulos: eso lo cambia el usuario en el Editor. No escribas `public/edicion.json` a mano: es
su edición.
