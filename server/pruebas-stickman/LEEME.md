# Los tres videos de prueba de «Stickman»

La maestra de Valle Alto (`maestra`, unos 80 s, para monetizar), el cocinero de la sopa (`sopa`, unos 35 s) y el perro que
miraba la ventana (`mascotas`, unos 27 s, con un perro y un gato) **no existieron**: se inventaron para probar el estilo.
Las fuentes de `maestra` son direcciones de ejemplo que nadie sirve; `sopa` y `mascotas` van como ficción. No se publican.

`poner.py <maestra|sopa|mascotas> <proyecto>` deja en un proyecto recién creado su guion, su ficha, sus hechos (o su descripción), un
tono en lugar de la voz y los tiempos de ese tono. No descarga ni genera nada con ningún servicio. Lo usan
`server/stickman-unicos.test.ts` y quien quiera mirar los videos, en los dos formatos (con `HERMIT_SKILLS` en la carpeta
`skills/` de este repo):

    python skills/video-stickman/scripts/nuevo.py <carpeta> --formato horizontal
    python server/pruebas-stickman/poner.py maestra <carpeta>
    cd <carpeta>
    npm run sonidos
    npm run revisar
    npm run render

## Las láminas del perro y el gato

En un proyecto recién creado con `nuevo.py`, `laminas.mjs` saca las 16 láminas en los aspectos que se le pidan, a
`<carpeta>/out/laminas/`:

    node server/pruebas-stickman/laminas.mjs <carpeta> cuento,tinta,acuarela 0-7

0 a 3, los dos por los cuatro lados junto a un adulto y un niño; 4 a 7, cuatro momentos del paso; 8, los pelajes; 9, la
silueta en negro; 10 y 11, las posturas; 12 y 13, las caras; 14 y 15, la cabeza de cerca. Hace falta Node, Python y el
`npm ci` de la plantilla (lo hace `nuevo.py`). Sin tarjeta de video, o sin el navegador de Remotion:
`NAVEGADOR=<ejecutable de Chrome> GL=swangle` delante de la orden.

## Las láminas de la gente

Lo mismo con `Personajes` al final:

    node server/pruebas-stickman/laminas.mjs <carpeta> cuento,tinta,acuarela,comic 0-18 Personajes

0 a 15, el reparto de siete en siete por los cuatro lados; 16 y 17, las diez caras; 18, las posturas y las manos. En los
perfiles se mira que la nariz, la oreja y el pelo salgan pegados a la cabeza, sin huecos.
