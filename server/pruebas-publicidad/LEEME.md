# Los anuncios de prueba

Cinco anuncios inventados, uno por dirección: `nevalta` (premium), `rebaja` (tienda), `surquito` (app), `opinion`
(testimonio) y `estreno` (lanzamiento). **La marca, el producto, los precios, los datos, las fuentes y las personas no
existen**, y cada video lo dice en su firma. Los productos y las pantallas los dibuja `productos.py`: aquí no hay imágenes.

Unos cuadros sueltos, en unos 20 segundos (la primera vez, unos minutos: dibuja las fotos del producto):

    python -B -X utf8 server/pruebas-publicidad/cuadros.py nevalta vertical 0.5,4,12

Un anuncio entero, con su música y una voz de prueba (un tono por palabra, para ver el ritmo; no es una voz):

    python -I -B -X utf8 skills/publicidad/scripts/nuevo.py <carpeta> --vertical
    python -B -X utf8 server/pruebas-publicidad/poner.py nevalta <carpeta>
    python -I -B -X utf8 skills/publicidad/scripts/hacer.py --en <carpeta> --formato vertical

En horizontal, sin `--vertical` y con `--formato horizontal`. Los comprueba `server/anuncio.test.ts`.
