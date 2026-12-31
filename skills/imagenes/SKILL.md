---
name: imagenes
description: Genera solo imágenes con IA a partir de lo que se le pida (una idea, una frase o una tanda de hasta 10 imágenes). Cada una queda en la galería «Mis imágenes» de Hermit, lista para verla o borrarla. No arma video ni escribe artículos.
---

# Imágenes

Esta skill genera **solo imágenes** con IA. Lo que se le pide (una idea, una frase o una lista de escenas) se convierte en
una o varias imágenes (**hasta 10 por tanda**), y cada una queda en la galería «Mis imágenes» de Hermit. No arma video,
no escribe artículos y no necesita voz: solo imágenes.

## Las líneas del mensaje

Lee [guias/imagen.md](../guias/imagen.md) antes de generar: qué significan `Imágenes:`, `Formato:`, `Idioma:` y `Carpeta:`,
cómo se pide y se mira una imagen, qué hacer si falla y cómo atender un cambio después. Aquí, además:

- **`Formato:`** sin la línea es 9:16.
- **El mismo set para varias redes** (TikTok en 9:16 y Facebook en 1:1): una tanda por formato, en subcarpeta (`fb/`,
  `tiktok/`) o con sufijo en el nombre.
- **`Idioma:`** también es el del `<nombre>` de cada imagen (`gato-neon.png`, `neon-cat.png`): en «Mis imágenes» el título es
  el del hilo y, si el hilo ya no está, el nombre del archivo.

## Cómo trabajas

1. **Encargo** (`encargo.md`, fase Idea). Si el usuario pide **más de 10 imágenes**, detente antes de generar nada,
   explícale que el tope por tanda es **10 imágenes** (para evitar frenadas de Flow y revisar cada una bien) y pregúntale
   si quiere que hagamos las primeras 10 ahora y el resto en otro chat.
   Si son **de 1 a 10**, deja en la raíz de la carpeta lo que vas a hacer: qué pide el usuario, cuántas imágenes serán y
   **el prompt en inglés de cada una**, numeradas (concreto: sujeto, estilo, luz y encuadre).
2. **Imágenes** (`<nombre>.png`, fase Entrega). Genera cada una como dice la guía y déjala en la raíz de la carpeta; el
   entregable es solo el `.png`.
   - **Marca de agua:** no se le pide al generador (renderiza mal las letras). Si el usuario pide su marca, se añade
     **después** de convertir, una sola vez, con `marca.py`: wordmark en mayúsculas, tipografía limpia, letras
     espaciadas, blanco al 62 %, sombra suave y abajo al centro. Los prompts no llevan «watermark».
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

## Cuántas

- **Máximo por tanda: 10 imágenes.** Nunca generes más de 10 imágenes en un mismo hilo.
- Una idea → una imagen. Una idea con variantes o serie → una por variante, cambiando el encuadre, la luz o el ángulo
  (no repitas).
- Si no dice cuántas, una.
