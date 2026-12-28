# `objeto.json`: el objeto, pieza por pieza

El modelo es un dato: cada pieza, su sólido, su material y cómo se mueve. Se calcula con sólidos cerrados, así que se puede
cortar por cualquier sitio y dentro hay lo que tiene que haber. Hay tres hechos en `server/pruebas-por-dentro/`: un candado,
un motor y un corazón. Ábrelos antes de empezar: casi todo lo que necesitas ya está resuelto en uno.

```json
{"nombre": "Candado", "medida": {"uno_mm": 10},
 "variables": {"giro": 0, "abre": 0},
 "piezas": {
  "tambor": {"nombre": "Tambor", "material": "acero-cepillado", "en": [0, -0.6, 0], "estalla": [0, 0, 3.2], "turno": 0.3,
             "solido": {"forma": "cilindro", "r": 0.6, "alto": 1.9, "bisel": 0.05, "eje": "y"},
             "mueve": [{"gira": "y", "con": "giro"}]}}}
```

`uno_mm` son los milímetros de una unidad: haz que el objeto mida de 3 a 5 unidades. `y` es arriba, `z` viene hacia ti.

## Construir

1. **Mide antes de modelar.** Busca un plano, una patente o una ficha con medidas, y apúntalo en `fuentes/investigacion.md`.
2. **Primero el mecanismo**, con sus piezas simples. Muévelo. Después la cáscara, y al final los detalles.
3. **Míralo** cada pocas piezas:

       python -I -B -X utf8 <skill>/scripts/cuadro.py objeto.json --salida $TEMP/x.png --estado entero,abierto --formato vertical,horizontal

   `--estado` son las vistas de `banco` en el objeto: `{"corte": {"az": 10, "el": 8, "corte": [{"n": [0, 0, 1], "d": 0}]}}`.
4. **Que parezca de verdad.** Lo que lo separa de un juguete: cantos con `bisel`, grosor real en las paredes, tornillos, ranuras,
   remaches, un grabado, el borde gastado, juntas, holguras. Un objeto liso y sin detalle no está terminado.

## Los sólidos (`solido`)

Nacen en su origen, con el eje en `z`; `eje` (`"x"`, `"y"`) los acuesta, `gira` (grados) y `en` los ponen.

| `forma` | Lleva |
|---|---|
| `prisma` | `contorno`, `huecos`, `alto`, `bisel` |
| `cilindro`, `esfera` | `r`, `r2`, `alto`, `bisel` |
| `torno` | `perfil` (`[[radio, altura], …]`), `radio` (redondea), `arco` |
| `tubo` | `por` (puntos), `r`, `r2`, `hueco`, `codo`, `cerrado`, `plano` |
| `muelle`, `rosca`, `tornillo` | `r`, `hilo`, `alto`, `vueltas`; `paso`; `cabeza`, `ranura` |
| `organo` | `volumenes` blandos que se funden: `por` (`[x, y, z, radio]`) o `en` y `radios`; con `quita`, un hueco. `fino`, `relieve` |
| `vasos` | `ramas` pegadas a la piel del órgano `sobre` |
| `valvula`, `cuerdas` | `tipo` (`entrada`, `salida`), `en`, `hacia`, `r`, `hojas`, `puntas` |
| `grupo` | Nada suyo: solo `mas` |

- `contorno` es `rect`, `circulo`, `puntos`, `engranaje` (`dientes`, `modulo`), `cadena`, `escape`, `leva` o `sector`.
- `mas` funde otros sólidos, `menos` los quita y `comun` deja lo que comparten. `copias` (`n` alrededor de `eje`, o cada `paso`) y `espejo` repiten.
- Los tipos exactos, con cada campo explicado, están en `plantilla/src/formas.ts` y `organo.ts`.

**Materiales**: los de `plantilla/src/materiales.ts` (`laton`, `acero`, `cromo`, `hierro`, `plastico`, `vidrio`, `madera`, `musculo`,
`arteria`, `hueso`…). `color` cambia el tono. Dos piezas que se tocan llevan materiales que se distingan.

## Cómo se mueve (`mueve`)

Cada pieza sigue a una de `variables` (un giro va en vueltas: 0.25 es un cuarto), o a otra pieza, por la relación que tiene:

- `{"gira": "y", "con": "giro"}`, `{"desliza": [0, 1, 0], "con": "abre"}`; `tabla` (`[[variable, valor], …]`) para un recorrido que no es parejo.
- `{"engrana": "rueda"}`: gira según los dientes de las dos. `{"piston": {"manivela": 1, "biela": 3.2}, "con": "giro"}` y `{"biela": …}`.
- `{"leva": {"alza": 0.3, "abre": 110, "punta": 0.2}, "hacia": [0, -1, 0], "con": "giro"}`: lo que empuja una leva.
- `{"apoya": {"sobre": "llave", "tope": 1}, "hacia": [1, 0, 0]}`: sigue el borde de otra pieza, como un perno sobre la llave.
- `padre` lleva la pieza con otra; `estira`, un muelle entre dos; `cadena`, los eslabones de una cadena; `morfa`, una válvula que se abre.

`deriva` son variables que salen de otras. `late`, un volumen que se encoge vivo.

## Lo que pide cada tratamiento

- **`abierto`**: `estalla` (hacia dónde y cuánto se aparta), `turno` (0 a 1, en qué orden) y `estalla_h` para horizontal, que tiene
  más ancho. Las piezas pequeñas van delante o al lado de la cáscara, nunca detrás.
- **`corte`**: un plano sirve casi siempre. Si lo de dentro no está en un plano, `cortes` con una `pantalla` que pase por los puntos
  que importan; `deja` son las piezas que no se cortan y `lleva`, las que se van con lo de delante. `corta: false` deja entera una pieza (un eje, un muelle, un perno).
- **`flujo`**: `caminos`: `por` (`[x, y, z, radio]`), `con` (su variable), `tabla` (por dónde va lo que entró hace tantas vueltas), `que`
  (`celula` o `gota`), `color`, `cuantas`. `en_corte` (`{"cuatro": [0, 0.5]}`) dice qué tramo se ve con ese corte: lo que corre no flota donde ya no hay tubo.
- **`cambio`**: `variantes`: `{"otra-llave": {"nombre": "…", "piezas": {"llave": {"solido": …}}}}`, lo que cambia de cada pieza, o `deriva`.
- **Los rótulos**: `nombre` de la pieza, y `puntos` para lo que no es una pieza: `{"linea": {"nombre": "Línea de corte", "de": "cuerpo", "en": [0.6, -1.5, 0], "r": 0.12}}`.
  Para enseñar un grosor, `cota` con sus dos bordes (`"cota": [[1, 0, 0], [1.5, 0, 0]]`): el rótulo lleva la medida dibujada de lado a
  lado. Si comparas dos, ponlas a la vez y busca el `az` que las ve igual de frente: de canto, la proporción miente.
- **`cascara: true`** en lo que envuelve a lo demás: es lo que se vuelve de vidrio.
- **`suena`**: `{"con": "giro", "en": 0.02, "golpe": "click_1", "volumen": 0.12}`, el sonido de cuando esa variable pasa por ahí. Los golpes son los de `sfx/` y los de `video-base/assets/sfx/`.
