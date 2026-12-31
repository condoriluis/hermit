# Los dos casos de prueba de «Misterio y Crimen»

«Las llaves de Nora» (corto, vertical) y «El cuadro del Nocturno 17» (dos minutos y medio de uno largo, horizontal) **no
existieron**: se inventaron para probar el estilo. Ni las personas, ni los lugares, ni los medios son de verdad, y sus fuentes son
direcciones de ejemplo que nadie sirve. No se publican.

`poner.py <corta|larga> <proyecto>` deja en un proyecto recién creado su guion, sus hechos, su `expediente.json`, los dibujos que
hacen de fotos (con Pillow), un tono en lugar de la voz y la transcripción de ese tono. No descarga ni genera nada con ningún
servicio. Lo usan `server/expediente-crimen.test.ts` y quien quiera mirar los renders:

    python skills/video-crimen/scripts/nuevo.py <carpeta> --vertical
    python server/pruebas-crimen/poner.py corta <carpeta>
    python skills/video-crimen/scripts/hacer.py --en <carpeta> [--formato horizontal]
