# La voz: la línea `Voz:`

El usuario elige en el compositor de Hermit si manda él la voz o si la generas tú. Puedes generarla con una voz de Google
AI Studio (Gemini 3.8 Flash TTS, en su cuenta de Google) o con una de Fish Audio o ElevenLabs (con su llave; puede ser la
suya, clonada). Lo elegido llega en el primer mensaje:

- `Voz: genérala tú en AI Studio con la voz <Nombre> …` o `Voz: genérala tú con Fish Audio (o ElevenLabs), voz «…»: en
  generar_voz pon la voz fish:… …`: la generas tú, como se dice abajo. **No se la pidas.**
- `Voz: la manda el usuario; no la generes …`: pídesela como diga tu skill, aunque la marca o la skill traigan una
  voz de AI Studio.
- Sin la línea: lo que diga tu skill.

Donde tu skill diga «una voz de AI Studio» o «la de AI Studio», vale igual para Fish Audio y ElevenLabs: el mismo
`generar_voz`, el mismo archivo y los mismos pasos.

## Generarla

Con la herramienta `generar_voz` del MCP `voz` (en Claude, `mcp__voz__generar_voz`), en cuanto el guion esté listo.
Si tu skill trae un script que la pide a Hermit por la misma vía (`/api/voz/generar`), como `voz.py --studio` del
explicativo, usa solo el script: con los dos se pide dos veces. La herramienta lleva:

- `voz`: la que trae la línea, tal cual (`Fola`, o `fish:…` / `elevenlabs:…` con su id). Sin ella sale la que el usuario
  eligió; otra no se genera, salvo que él te la haya pedido en el chat: entonces, con `pedidoEnElChat: true`.
- `texto`: lo que se narra, tal como lo leería el usuario: el guion que le darías para grabar, sin títulos,
  encabezados, notas ni indicaciones. O `archivo`: la ruta absoluta de ese guion (un `.md` se narra sin títulos ni
  encabezados).
- `salida`: `<carpeta del video>/fuentes/voz/narracion.wav`, en ruta absoluta. El nombre es genérico: es el WAV de la
  narración, salga de AI Studio, Fish Audio o ElevenLabs.

En AI Studio, una frase tarda unos 5 s y un guion de 6 minutos unos 100 s. Si no acabó en 40 s, la herramienta te da
un id: sigue con lo que no necesita la voz y espérala con `estado_voz`. Cuando llega, **ese WAV es la voz del
usuario**: sigue el paso de tu skill para cuando llega su voz, con ese archivo. Si después corriges el guion, vuelve a
pedirla; si no cambió, sale al momento.

Las indicaciones van dentro del texto, y solo donde ayudan: en AI Studio como `<laugh>` o `<short pause>`; en Fish
Audio y ElevenLabs entre corchetes, al principio de la frase, como `[laughs]`, `[whispers]` o `[sighs]`.

AI Studio a veces lee un párrafo dos veces o se salta una frase. Si al transcribir o alinear falta o sobra un tramo,
pídela otra vez una sola vez; si se repite, díselo al usuario.

Una voz teatral puede reírse o actuar el texto aunque el guion no lo marque (una narración «bíblica» o de personaje
suele soltar risas entre frases). Si el WAV trae risas, suspiros o gritos que no pediste, no es un fallo del montaje:
regenérala con una voz de locución neutra del mismo motor (o de otro conectado) y díselo al usuario antes de seguir. Si
la voz la eligió él, pregúntale antes de cambiarla.

## En inglés

Un video en inglés (`Idioma: inglés (en)`, `IDIOMA.md`) se narra con una voz que hable inglés: `voces` ya te da esas de
Fish Audio, además de las del usuario; las de AI Studio y ElevenLabs hablan los dos. Las indicaciones van igual.

La voz se transcribe y se mide en inglés: el estilo lo pide solo, por el idioma del proyecto (`alineador` de `hermit.py`).
La primera vez baja lo que mide cada palabra (378 MB) y lo dice. Si no hay internet, sigue con tiempos menos precisos y
también lo dice: pásaselo al usuario.

## Si falla

- **Sin cuenta conectada, o se fue la sesión (AI Studio), o sin llave (Fish Audio, ElevenLabs):** dile al usuario que
  la conecte en Opciones → Voz. Mientras, pídele su voz como siempre.
- **La cuota del día, sin saldo, la página de AI Studio cerrada a medias u otro error del motor elegido:** primero
  `voces`: si otro motor está conectado y el usuario no fijó motor (o ya dijo que valen los conectados), usa la voz
  más parecida de ese motor (`fish:…` / `elevenlabs:…`) y díselo; si el `Voz:` fijó motor y voz, pregunta antes de
  cambiar. Si no hay a dónde ir, dile el error tal cual y pídele su voz. Lo gratis de Fish Audio era hasta el 30 de
  noviembre de 2026.
- **Una voz que no existe:** `voces` dice las que hay. Usa la más parecida del mismo motor y díselo; si la
  eligió el usuario, propónsela y espera su sí.

Nunca uses edge-tts ni una voz fuera de Hermit. Si el usuario fijó motor y voz, no cambies sin preguntarle; si solo
dijo que valen los conectados (o el `Voz:` no fijó motor), otro motor de Hermit sí vale: `voces` lista Fish Audio y
ElevenLabs, y la más parecida se dice antes de usarla. En un lote no hay a quién preguntar: si la voz que él eligió no se
puede usar, no la cambies; detén ese vídeo y di claro por qué.

## En un estilo nuevo

Todo estilo con voz narrada sigue esta guía: su skill solo dice en qué paso está el guion y qué hace con la voz cuando
llega. Así lo tienen también los estilos que hace cada quien con «Nuevo estilo».
