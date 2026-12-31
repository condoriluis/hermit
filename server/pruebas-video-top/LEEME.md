# Los dos tops de prueba de «Top curiosidades»

Los faros de la costa Ámbar (corta, vertical, cuenta regresiva) y los puentes de la ruta Nevada (casi tres minutos de una
larga, horizontal, por duelos) **no existen**: se inventaron para probar el estilo, y sus fuentes son direcciones de ejemplo
que nadie sirve. No se publican.

`poner.py <corta|larga> <proyecto>` deja en un proyecto recién creado su guion, sus hechos, su `top.json`, los dibujos que
hacen de fotos y un clip (con Pillow y FFmpeg), un tono en lugar de la voz y la transcripción de ese tono. No descarga ni
genera nada con ningún servicio. Lo usan `server/top-puestos.test.ts` y quien quiera mirar los renders:

    python skills/video-top/scripts/nuevo.py <carpeta> --vertical
    python server/pruebas-video-top/poner.py corta <carpeta>
    python skills/video-top/scripts/hacer.py --en <carpeta>

Para la larga: sin `--vertical`, y `larga` en lugar de `corta`.

Para mirar unos cuadros sin dibujar el video entero (medio minuto), `cuadros.py` arma la edición y deja esos segundos en una hoja:

    python -B -X utf8 server/pruebas-video-top/cuadros.py corta vertical 12,16.5,19.5 hoja.png
    python -B -X utf8 server/pruebas-video-top/cuadros.py larga horizontal 45,60 hoja.png plano cielo
