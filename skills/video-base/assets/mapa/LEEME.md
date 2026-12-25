# El mapa del mundo

`mundo.json.gz`: las costas y las fronteras a 1:50 000 000 de [Natural Earth](https://www.naturalearthdata.com), de dominio
público, por la conversión a TopoJSON de «world-atlas» 2.0.2 (licencia ISC, en `LICENCIA.txt`), redondeadas a 0,02 grados por
`convertir.mjs`. Las usan los estilos que dibujan un mapa.

```json
{
  "q": 50,
  "arcos": [[1564, -1120, -4, 3]],
  "paises": [{ "iso": "BO", "es": "Bolivia", "en": "Bolivia", "poligonos": [[[12, -8, 40]]] }]
}
```

- `arcos`: los trazos, que dos países vecinos comparten. Cada uno es `[x, y, dx, dy, dx, dy, …]` en enteros: el primer punto y
  cuánto se mueve cada uno de los siguientes. Dividido entre `q` son grados: x es la longitud (−180 a 180) e y la latitud.
- `poligonos`: cada polígono es una lista de anillos, el de afuera y después sus huecos; cada anillo, los índices de sus
  arcos en orden. Un índice negativo `i` es el arco `~i` (`-i - 1`) recorrido al revés. Cada arco empieza en el punto donde
  acaba el anterior.
- Un anillo que cruza los 180 grados salta de un lado al otro: quien lo dibuje lo cuenta seguido, o le sale una raya.
- `iso`: ISO 3166-1 de dos letras. Kosovo lleva `XK`, el de uso corriente. Es `null` en los cinco que la fuente dibuja aparte
  y no tienen código: Chipre del Norte, Somalilandia, el glaciar de Siachen y dos territorios de Australia.

**Las fronteras en disputa** son las que Natural Earth trae por defecto: las de quien controla el terreno (*de facto*), no
una opinión de Hermit. Son las de hoy: en una historia de otro siglo no se cuentan como las de entonces.
