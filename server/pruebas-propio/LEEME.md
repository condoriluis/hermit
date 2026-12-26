# Dos proyectos de prueba de «Video con tu material»

**Todo es inventado**: ni el valle de Arén, ni ese viaje, ni la lámpara Nuba existen, y no sale ninguna persona. Las fotos y los
clips se dibujan con `material.mjs` (trazado en el Chrome de la máquina), sin servicios ni descargas; el repo guarda las
escenas y los planes, nunca las imágenes ni los videos.

| Proyecto  | Tema     | Qué prueba                                                                                                      |
| --------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| `valle`   | viaje    | la historia de 65 a 90 s contada con títulos, el sonido del agua junto a la música, fotos y un clip con su giro |
| `lampara` | producto | un recap corto con 5 fotos y un clip                                                                            |

Desde la raíz del repo, con `M` una carpeta fuera de él:

```bash
node server/pruebas-propio/material.mjs $M/material            # el de verdad: media hora larga sin tarjeta gráfica
node server/pruebas-propio/material.mjs $M/material --prueba   # para mirar cuadros: unos minutos

python -B server/pruebas-propio/poner.py valle $M/valle --material $M/material                  # vertical
python -B server/pruebas-propio/poner.py valle $M/valle-h --material $M/material --horizontal
cd $M/valle && python -I -B -X utf8 <repo>/skills/video-propio/scripts/hacer.py                 # el video entero
```

Los cuadros sueltos de los cinco temas, el mismo momento en cada uno y en los dos formatos, sin renderizar:

```bash
bash server/pruebas-propio/cuadros.sh $M
```
