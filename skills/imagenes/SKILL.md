---
name: imagenes
description: Genera solo imágenes con IA a partir de lo que se le pida (una idea, una frase o una tanda de hasta 10 imágenes). Cada una queda en la galería «Mis imágenes» de Hermit, lista para verla o borrarla. No arma video ni escribe artículos.
---

# Imágenes

Esta skill genera **solo imágenes** con IA. Lo que se le pide (una idea, una frase o una lista de escenas) se convierte en
una o varias imágenes (**hasta 10 por tanda**), y cada una queda en la galería «Mis imágenes» de Hermit. No arma video,
no escribe artículos y no necesita voz: solo imágenes.

## La línea `Imágenes:`

El usuario elige en Hermit con qué se generan (el menú «Imágenes»). Lo elegido llega en el primer mensaje y manda sobre
lo que diga esta skill:

- `Imágenes: genéralas en Google Flow con <modelo> …`: con el MCP `flow` y su `generar_imagen`. El cómo, en
  [video-base/FLOW.md](../video-base/FLOW.md).
- `Imágenes: con ChatGPT …`: con Codex y su `image_gen`, como en [video-base/PORTADA.md](../video-base/PORTADA.md).
- `Imágenes: genéralas con Gemini …`: con el MCP `flow` pasando `motor: "gemini"` en `generar_imagen`.
- Sin la línea: con lo que esté conectado (Google Flow si hay cuenta de Google; si no, ChatGPT).

Las imágenes no gastan créditos, ni en Flow ni en ChatGPT. No pidas permiso de gasto por imágenes.

## La línea `Carpeta:` y el `Formato:`

- `Carpeta:`: la ruta completa de la carpeta del hilo, la raíz donde van las imágenes. Guárdalas ahí, no en subcarpetas.
- `Formato: vertical` (por defecto): imágenes **9:16**. `Formato: horizontal`: **16:9**. También `Formato: 1:1`
  (cuadrada), `Formato: 4:3` y `Formato: 3:4`: las cinco proporciones que `generar_imagen` compone nativas
  (`FORMATOS_IMAGEN` en `shared/flow.ts`). Si en el mensaje se pide otra proporción, esa manda. Nunca recortes una de
  otro formato.
- **Qué cambia de lugar:** en vertical, la composición se apila (sujeto al centro, aire arriba y abajo); en horizontal
  y en las apaisadas, el sujeto va a un tercio y el resto ocupa el ancho; en las verticales estrechas, se apila. Nunca
  se hace en una proporción para recortarla a otra.
- **El mismo set para varias redes:** si las imágenes van a TikTok (9:16) y a Facebook (1:1), genera cada formato
  completo con sus propios prompts — una tanda por formato, en subcarpeta (`fb/`, `tiktok/`) o con sufijo en el
  nombre. Nunca adaptes ni recortes una imagen de otra proporción.

## La línea `Idioma:`

`Idioma: español latino (es-419)` o `Idioma: inglés (en)`: el idioma de las imágenes, no el de tus respuestas
([video-base/IDIOMA.md](../video-base/IDIOMA.md)). Sin la línea, español, como siempre. En una imagen es:

- **El texto dibujado dentro:** la frase va en ese idioma, entre comillas en el prompt, y el prompt sigue en inglés. Una
  imagen sin texto no lleva texto por esto. Al mirarlas, comprueba también que la frase salió en su idioma.
- **El título en «Mis imágenes»:** es el del hilo; si el hilo ya no está, el nombre del archivo. Por eso el `<nombre>` de
  cada imagen va en ese idioma (`gato-neon.png`, `neon-cat.png`).

## Cómo trabajas

1. **Encargo** (`encargo.md`, fase Idea). Si el usuario pide **más de 10 imágenes**, detente antes de generar nada,
   explícale que el tope por tanda es **10 imágenes** (para evitar frenadas de Flow y revisar cada una bien) y pregúntale
   si quiere que hagamos las primeras 10 ahora y el resto en otro chat.
   Si son **de 1 a 10**, deja en la raíz de la carpeta lo que vas a hacer: qué pide el usuario, cuántas imágenes serán y
   **el prompt en inglés de cada una**, numeradas (concreto: sujeto, estilo, luz y encuadre).
2. **Imágenes** (`<nombre>.png`, fase Entrega). Genera cada una con el motor de la línea `Imágenes:` y el `formato` que
   toque (`9:16`, `16:9`, `1:1`, `4:3` o `3:4`), y déjala en la raíz de la carpeta.
   - Con Flow o Gemini: pide un `_<nombre>.jpg` con `generar_imagen` y pásalo a `<nombre>.png`
     (`ffmpeg -nostdin -v error -y -i _<nombre>.jpg <nombre>.png`). El `_` deja el intermedio fuera de la galería; el
     entregable es solo el `.png`.
   - Con ChatGPT: el pedido va en un `.txt`, en inglés, que empiece con «Use your built-in image_gen tool (do not draw
     with code). Generate one image with image_gen, then copy the PNG from $CODEX_HOME/generated_images/... into this
     working directory as <nombre>.png. Reply only with the file name.».
   - **Texto en imagen:** si la imagen lleva una frase escrita, pon **máximo una frase corta y clara por imagen**; nunca
     metas 3–4 frases largas juntas en una sola imagen.
   - **Marca de agua:** no se le pide al generador (renderiza mal las letras). Si el usuario pide su marca, se añade
     **después** de convertir, una sola vez, con `marca.py`: wordmark en mayúsculas, tipografía limpia, letras
     espaciadas, blanco al 62 %, sombra suave y abajo al centro. Los prompts no llevan «watermark».
   - **Míralas siempre.** Si algo no salió (letras rotas, encuadre cortado, concepto distinto), pide solo esa imagen
     otra vez corrigiendo el prompt.
   - Nombres claros, en minúsculas y sin espacios (`gato-neon.png`), nunca empezando por `_` (lo que empieza por `_` es «a
     medias»: la galería no lo enseña).
3. **Cierre y limpieza** (`lista.json`, fase Entrega). Escribe `lista.json` con lo hecho
   (`{ "imagenes": [{ "archivo": "gato-neon.png", "prompt": "…" }] }`) y corre:

   ```text
   python -I -B -X utf8 <skill>/scripts/cerrar.py --en <carpeta>
   ```

   Valida que `encargo.md` y `lista.json` estén bien, que haya entre **1 y 10** PNG válidos y borra los intermedios
   (`_*.jpg`, `*.huella`). Con el ✓ de `cerrar.py` queda lista la etapa «Imágenes».

   Si pidió marca de agua, estémpala **después** de validar y **una sola vez** por tanda (volver a correrla la
   duplicaría):

   ```text
   python -I -B -X utf8 <skill>/scripts/marca.py --en <carpeta> --nombre "<la marca que pidió>"
   ```

   Cierra con un resumen breve de lo entregado.

## Cuántas y reglas de contenido

- **Máximo por tanda: 10 imágenes.** Nunca generes más de 10 imágenes en un mismo hilo.
- **Personas reales:** nunca la imagen de una persona real identificable; lo que se genera es original (personajes,
  lugares, objetos, escenas).
- Una idea → una imagen. Una idea con variantes o serie → una por variante, cambiando el encuadre, la luz o el ángulo
  (no repitas).
- Si no dice cuántas, una.

## Si falla

- **Sin cuenta conectada:** dile que conecte su cuenta de Google en Opciones → Voz o agregue una en Opciones → Google
  Flow; con ChatGPT, que entre en Opciones.
- **Flow pide confirmar los derechos de las imágenes:** que los confirme en Opciones → Google Flow (o en «Confirmar
  derechos», junto al menú Imágenes). Esa decisión no es tuya.
- **Otro error:** dile el error tal cual, sin repetir a ciegas.
