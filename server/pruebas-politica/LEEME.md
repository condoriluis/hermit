# Los dos análisis de prueba de «Política sin filtro»

Puerto Lirio (corto, vertical) y Santa Olaya (dos minutos y medio de uno largo, horizontal) **no existen**: se inventaron
para probar el estilo, también el mapa, y sus fuentes son direcciones de ejemplo que nadie sirve. No se publican.

`poner.py <corta|larga> <proyecto>` deja en un proyecto recién creado su guion, sus hechos, su montaje, los dibujos que
hacen de fotos (con Pillow), un tono en lugar de la voz y la transcripción de ese tono. No descarga ni genera nada con
ningún servicio. Lo usan `server/politica.test.ts` y quien quiera mirar los videos:

    python skills/video-politica/scripts/nuevo.py <carpeta> --vertical
    python server/pruebas-politica/poner.py corta <carpeta>
    python skills/video-politica/scripts/hacer.py --en <carpeta>

Con `--formato horizontal` (o `vertical`) sale el mismo análisis compuesto para el otro formato, y `--aspecto pleno/tiza`
en `poner.py` lo viste de otra manera.

Para mirar unos cuadros sin dibujar el video entero, en el segundo que se quiera o uno por escena:

    python server/pruebas-politica/cuadros.py corta vertical escenas
    python server/pruebas-politica/cuadros.py corta horizontal 0.3,2.2,5,32.5,38,45.5,59,68 hoja.png gaceta/imprenta
