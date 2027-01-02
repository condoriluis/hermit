# El aspecto `gigante`

Algo enorme, de cerca y con gente: por qué se mueve, qué lo sostiene y qué pasaría si fuera al revés. Cada gigante ya está
construido en 3D; tú pones los hechos, la voz y qué se ve en cada palabra. No hay `objeto.json` ni código que escribir.

Hay tres videos resueltos en `server/pruebas-por-dentro/gigantes/`, uno por gigante. Abre el tuyo antes de empezar.

| `gigante` | Para contar | Su regla mide |
|---|---|---|
| `puente` | Un puente colgante: el viento, el peso, las juntas, la torsión | de 3 a 12 m, lo que se va de lado |
| `ascensor` | Un ascensor: los cables, el contrapeso, el freno que muerde los rieles | de 0,008 a 0,03 m, el grueso de un cable |
| `edificio` | Un edificio en un terremoto: el esqueleto, los aisladores, la bola que frena el vaivén | de 0,2 a 1,5 m, lo que se corre |

Son diseños propios y no son ninguno de verdad: el video no dice «este es el puente tal», dice un hecho con su fuente.

## `momentos.json`

```json
{"formato": "vertical", "aspecto": "gigante", "gigante": "puente", "portada_titulo": "Se mueve y no se cae",
 "momentos": [
  {"palabra": "por qué este", "forma": "gancho", "letrero": ["Se mueve…", "y no se cae"]},
  {"palabra": "puede irse", "forma": "regla", "hecho": "lado", "letrero": ["8,4 metros", "de lado"]},
  {"palabra": "el truco", "forma": "carga", "hecho": "cuelga",
   "pasos": [{"palabra": "cuelga de", "vista": "tirante", "letrero": "Cuelga"}, {"palabra": "termina en", "vista": "roca"}]}]}
```

`palabra` es la del guion en que entra, en orden (`vez` si se repite). `color`, si quieres, es el del gigante: `"#2f7fb5"`.
Vale para los dos formatos: dura de 40 a 90 s, sin `escenario` ni `version`.

| `forma` | Qué cuenta | Pide |
|---|---|---|
| `gancho` | Lo que asusta, desde la gente. Siempre es el primero | `letrero` |
| `entero` | El gigante entero, para saber dónde estás | |
| `regla` | Cuánto se mueve de verdad, con una regla en metros. Una por video, al menos | `hecho` con `medida` |
| `carga` | El camino de la fuerza, por dentro | `hecho` |
| `corte` | Cortado, mientras trabaja | `hecho` |
| `analogia` | Lo mismo, con algo de todos los días | |
| `falla` | ¿Y si fuera al revés? | `hecho` |
| `detalle` | La pieza que lo resuelve, muy de cerca | `hecho` |
| `pregunta` | En calma, algo que contestar. Siempre es el último | |

En el momento o en un paso:

- `vista`: una de la tabla de abajo, aunque sea de otra forma. Ponla cuando la voz nombra algo; sin ella, se elige sola y nunca
  repite la que se acaba de ver. La tercera vez que sale una, el lente se cierra.
- `letrero`: de uno a tres renglones, colgados de cables. Dos palabras dicen más que seis. `nota` va debajo, pequeña.
- `hora` (de 0, mañana, a 3, noche) y `clima` (de 0, calma, a 1, tormenta) cambian la luz, el cielo, el viento y la lluvia. Cada
  vista ya trae los suyos: úsalos para separar dos partes.
- `acerca` (de 1 a 1,35) cierra el lente. Una vista que vuelve ya sale más cerca y desde otro lado: no hay que pedirlo.

Una vista que cambia con lo que se dice (`estados` en `gigantes.json`) lo hace en su palabra, y suena ahí: los `dientes` se cierran
al decir «calor» y se abren al decir «frío». Deja la frase entera en ese paso: los tres segundos de un encuadre se cuentan desde su
último cambio, y `--revisa` para el paso que corta antes de que se vea.

El sonido sale de cada vista: el viento, el motor, el temblor, el golpe. No hay que pedirlo.

## Las vistas

| `puente` | `ascensor` | `edificio` |
|---|---|---|
| `autos`, `cara`, `volante`: la gente | `caida`, `revienta`, `fondo`: la cabina sin cables | `oficina`, `calle`, `avenida`: desde dentro y desde fuera |
| `entero`, `calma`, `despedida` | `edificio`, `noche`, `llegada`, `duda`: ¿sube o va por la escalera? | `avenida`, `calma` |
| `regla`, `medida`: con autos en fila | `regla`: un cable y un dedo | `foso`: la junta; `zapatos`: la misma, medida a zapatos |
| `hueco`, `tirante`, `cable`, `torre`, `roca` | `contrapeso`, `polea`, `sogas`, `una`: un cable aguanta solo | `ondas`, `pisos` |
| `corte` | `cunas` | `aisladores` |
| `hamaca` | `puerta` | `patineta` |
| `palma`, `quiebra`, `torsion`, `caida` (las dos, de 1940) | `vacio`, `choque` | `grietas`, `derrumbe` |
| `armadura`, `junta`, `dientes` | `vigilante`, `cunas` | `capas`, `pendulo` |

Lo que dura cada una y cuáles exageran está en `components/gigantes.json`.

## La cifra es la de verdad

- El hecho de una `regla` lleva su medida en metros, y el gigante se mueve hasta ahí y ni un centímetro más:

  ```json
  {"id": "lado", "dato": "Está diseñado para moverse de lado hasta 8,4 metros", "fuente": "distrito", "medida": {"valor": 8.4, "unidad": "m"}}
  ```

- En las demás vistas el vaivén se ve más grande y más rápido que el de verdad. Por eso **ninguna cifra de una medida va en el
  letrero de otra forma**: `--revisa` lo para. Tampoco lo avisa el video: `FUENTES.md` lo dice solo, para la descripción.
- Cada cifra, año y nombre de la voz o de un letrero está en un `dato`, con su fuente. Busca dos fuentes por hecho y apunta en
  `fuentes/investigacion.md` cuál no pudiste abrir. `simplificado` es opcional.
- Sin marcas, ni accidentes con víctimas contados como espectáculo.

## Que enganche

- **Tres golpes que no faltan**: algo de todos los días que lo explica (`analogia`), lo que pasa si no cede o si falta la pieza
  (`falla`, con su derrumbe o su choque), y una revelación a la mitad: lo que nadie espera, con dos palabras en el letrero.
- **Una cifra que no se siente se compara** en la frase que sigue: «60 centímetros. Ahí caben dos zapatos en fila.»
- **Primer cuadro**: alguien asustado y un letrero que se entiende sin sonido. La pregunta se contesta al final, no antes.
- **Ningún encuadre pasa de 3 s**, así que una frase de más de ocho palabras lleva dos vistas. Parte la frase con un `paso` en la
  palabra que nombra lo siguiente.
- Ve de la persona a la máquina y vuelve: cara, gigante, regla, camino de la fuerza, algo de casa, la falla, el detalle, la cara.
  Seis formas distintas o más, y no siempre en ese orden: `--revisa` avisa si abre como el anterior.
- El guion, de 110 a 200 palabras, con frases que caben en un respiro. «Se quiebra», en la palabra en que se quiebra.
- Un letrero cada dos o tres vistas. Si taparía una cara o una cifra, `--revisa` lo dice: menos palabras, u otra `vista`.

## Otro gigante

Una presa, una grúa, un barco: va en `plantilla/src/gigante/<nombre>.ts`, con sus vistas, y en `components/gigantes.json`, con sus
formas. El mundo (gente, ciudad, luz, clima) es el de [`datos-animados`](../datos-animados/MUNDO.md): `plantilla.py` lo copia a
cada proyecto, y no hay otro. Después, `node <skill>/scripts/zonas.mjs <proyecto>` mide dónde quedan las caras y las cifras.
