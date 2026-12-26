# Las dos historias de prueba de «Historia narrada»

«El plato de más» (corta, vertical) y «La maleta que suena» (larga, horizontal) **son inventadas**: ni sus personajes, ni sus
lugares, ni lo que pasa existen. Se escribieron para probar el estilo y no se publican.

`poner.py <corta|larga> <proyecto>` deja en un proyecto recién creado su guion, sus hechos, sus escenas, un tono en lugar de
la voz y la transcripción de ese tono. No descarga ni genera nada con ningún servicio. Lo usan
`server/narrada-mundo.test.ts` y quien quiera mirar los renders:

    python skills/video-reddit/scripts/nuevo.py reddit-larga --horizontal --larga
    python server/pruebas-narrada/poner.py larga reddit-larga
    python skills/video-reddit/scripts/hacer.py --en <ruta completa de reddit-larga>

Las dos salen también en el otro formato, con `--formato vertical` o `--formato horizontal`.
