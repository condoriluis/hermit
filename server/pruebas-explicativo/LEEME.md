# Las historias de prueba del explicativo

El faro que se apagaba solo (`corta`, para vertical y horizontal) y el reloj de la torre (`larga`, casi diez minutos y ocho
capítulos) **no existieron**: se inventaron para probar el estilo, y sus fuentes son direcciones de ejemplo que nadie sirve.
No se publican. `antes` es un proyecto de los que ya había, sin `aspecto` ni hechos, y `antes/linea.json` es la línea de
tiempo que daba antes de los aspectos: tiene que seguir dando la misma.

`poner.py <corta|larga|antes> <proyecto>` deja en un proyecto recién creado su guion, sus hechos, sus momentos, los modelos
3D (nuestros, en código: `modelos/`), los dibujos que hacen de fotos (con Pillow), un tono en lugar de la voz y la
transcripción de ese tono. No descarga ni genera nada con ningún servicio. Los modelos llevan `.txt` porque en el repo no
están los tipos de three. Lo usan los tests (`proyecto.ts`, que no dibuja nada) y quien quiera mirar los renders:

    python skills/video-explicativo/scripts/nuevo.py <carpeta> --formato vertical
    python server/pruebas-explicativo/poner.py corta <carpeta>
    cd <carpeta> && python <repo>/skills/video-explicativo/scripts/hacer.py
