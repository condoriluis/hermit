# Los dos videos de prueba de «Mapas animados»

La primera vuelta al mundo (`vuelta`: corta, vertical, aspecto `atlas`) y por qué Roma dejó de crecer (`roma`: larga,
horizontal, aspecto `noche`). Los hechos son de verdad, cada uno con su fuente en su `mapa.json`.

`poner.py <vuelta|roma> <proyecto>` deja en un proyecto recién creado sus tres archivos, la nave dibujada con Pillow, un tono
en lugar de la voz y la transcripción de ese tono. No descarga ni genera nada con ningún servicio. Lo usan
`server/mapas-animados*.test.ts` y quien quiera mirar los renders:

    python skills/mapas-animados/scripts/nuevo.py <carpeta> --vertical
    python server/pruebas-mapas-animados/poner.py vuelta <carpeta>
    python skills/mapas-animados/scripts/hacer.py --en <carpeta>
