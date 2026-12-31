# Los videos de prueba de «Por dentro»

- `candado/`: corto vertical, aspecto `estudio`, escenario `taller`.
- `corazon/`: largo horizontal, aspecto `lamina`, escenario `vino`.
- `motor/`: solo su `objeto.json`, para probar una relación de giro.

`cajas.json` son las cajas de las piezas: los tests no tienen Manifold. Si cambias un `objeto.json`, dibuja un cuadro y
vuelve a sacarlas:

    python -B -X utf8 server/pruebas-por-dentro/cuadros.py candado vertical 2,15,45 hoja.png
    python -B -X utf8 server/pruebas-por-dentro/cajas.py candado

`cuadros.py` dibuja los segundos que le digas sin voz ni sonido, con los tiempos estimados del guion.
