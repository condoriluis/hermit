# Las dos historias de prueba de «Historia real»

Radio Albor (corta, vertical) y Urquía (dos minutos de una larga, horizontal) **no existieron**: se inventaron para probar
el estilo, y sus fuentes son direcciones de ejemplo que nadie sirve. No se publican.

`poner.py <corta|larga> <proyecto>` deja en un proyecto recién creado su guion, sus hechos, sus momentos, los dibujos que
hacen de fotos (con Pillow), un tono en lugar de la voz y la transcripción de ese tono. No descarga ni genera nada con
ningún servicio. Lo usan `server/historia-real.test.ts` y quien quiera mirar los renders:

    python skills/historia-real/scripts/nuevo.py <carpeta> --vertical
    python server/pruebas-historia-real/poner.py corta <carpeta>
    python skills/historia-real/scripts/hacer.py --en <carpeta>
