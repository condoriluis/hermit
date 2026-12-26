# Los dos videos de prueba de «Stickman»

La maestra de Valle Alto (`maestra`, unos 80 s, para monetizar) y el cocinero de la sopa (`sopa`, unos 35 s) **no
existieron**: se inventaron para probar el estilo. Las fuentes de `maestra` son direcciones de ejemplo que nadie sirve, y
`sopa` va como ficción. No se publican.

`poner.py <maestra|sopa> <proyecto>` deja en un proyecto recién creado su guion, su ficha, sus hechos (o su descripción), un
tono en lugar de la voz y los tiempos de ese tono. No descarga ni genera nada con ningún servicio. Lo usan
`server/stickman-unicos.test.ts` y quien quiera mirar los videos, en los dos formatos (con `HERMIT_SKILLS` en la carpeta
`skills/` de este repo):

    python skills/video-stickman/scripts/nuevo.py <carpeta> --formato horizontal
    python server/pruebas-stickman/poner.py maestra <carpeta>
    cd <carpeta>
    npm run sonidos
    npm run revisar
    npm run render
