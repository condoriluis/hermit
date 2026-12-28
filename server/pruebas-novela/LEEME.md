# Las dos novelas de prueba

«El servidor heredado» (vertical) y «La panadería» (horizontal) **son inventadas**: sus tres partes existen para mirar cómo se
montan, cómo suenan debajo de la voz y cómo se juntan. No se publican.

`poner.py <carpeta>` dibuja sus clips con Pillow (figuras planas con un signo en la frente, no el aspecto de verdad), con un tono
en lugar de cada voz y la transcripción de ese tono. No descarga ni genera nada con ningún servicio. Desde la raíz del repo:

    python server/pruebas-novela/poner.py <carpeta>
    python server/pruebas-novela/montar.py <carpeta>

`montar.py` le pone a cada parte su música, las junta con `larga.py` y monta los dos videos largos con `unir.py`. Quedan en
`<carpeta>/devnovela/larga/out/devnovela-larga.mp4` y `<carpeta>/novela-clips/larga/out/novela-clips-larga.mp4`.

`musica.py <carpeta> [segundos] [semilla]` escribe los cuatro tonos de la música a su largo de verdad (90 s si no dices otro), con
sus medidas y sus espectrogramas en `espectrogramas.png`:

    python server/pruebas-novela/musica.py <carpeta>
