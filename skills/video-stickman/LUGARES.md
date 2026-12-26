# Los lugares del catálogo

Se elige aquí antes de escribir la ficha. `lugar` y `otros` llevan el nombre de la primera columna; los planos, su
`sala` (la misma palabra, salvo `costa`, que es la sala `calle`). Los puntos ya vienen puestos: se usan como `sujeto` de un
plano, sin declararlos. Los letreros salen en el idioma de la ficha y se cambian con `rotulos` (`{ cafe: "BAR LUNA" }`;
`""` lo quita). El suelo es y = 0 y la pared del fondo queda en z ≈ −8,4; +x es la derecha de la cámara.

| Lugar | Cómo es y su luz | Puntos de cámara | Letreros |
|---|---|---|---|
| `avenida` | Calle de ciudad a media mañana, sol cálido | `calle` `cafe` `quiosco` `semaforo` `banco` `portal` | `cafe` `quiosco` |
| `juzgado` | Sala de madera oscura, luz de ventana alta | `sala` `estrado` `mazo` `emblema` `tribuna` `papeles` | `sala` |
| `hospital` | Habitación de día, clara y fría | `cuarto` `cama` `monitor` `gotero` `puerta` `flores` | `puerta` `cama` |
| `cocina` | Cocina de casa por la mañana | `cuarto` `mesa` `fogon` `ventana` `nevera` `pizarra` | `pizarra` |
| `escuela` | Aula con sol de lado | `aula` `pizarra` `pupitres` `globo` `reloj` `dibujos` | `pizarra` |
| `despacho` | Oficina de hoy en un piso alto, al atardecer | `oficina` `ventanal` `mesa` `pizarra` `pantallas` `cafe` | `pizarra` |
| `tienda` | Tienda de barrio, luz de techo | `tienda` `estantes` `mostrador` `caja` `fruta` `bebidas` | `oferta` `bebidas` `fruta` |
| `carretera` | Carretera entre pinos, de noche, con luna y faros | `carretera` `coche` `faros` `luna` `senal` `lejos` | `senal` |
| `casaVigilante` | Piso pequeño de noche: catre, tele, uniforme y cajas | `cuarto` `botin` `catre` `tele` `uniforme` `llaves` | `placa` |
| `dormitorio` | Dormitorio de noche | `cuarto` `ventana` `camita` | |
| `oficina` | Oficina antigua, de día | `cuarto` `cuadro` | |
| `barraca` | Barraca de madera, de noche | `cuarto` | |
| `almacen` | Almacén de un museo, de noche | `cuarto` | |
| `costa` | Carretera junto al mar, a pleno sol | `cuarto` `coche` | |

## Dónde se pone la gente

`[x, y, z]` y el `giro` en radianes: 0 mira a la cámara, 1,57 a la derecha, 3,14 al fondo.

- **avenida**: de pie en la acera, z de −8 a −3,4. Sentado en el banco, `[-5.2, 0, -5.05]`. La calzada va 12 cm más baja.
  `momentos.verde`: el semáforo se pone en verde.
- **juzgado**: el juez, de pie tras su banco, `[0, 0.45, -7.6]`. Las dos mesas están en `[-2.9, 0, -4]` y `[2.9, 0, -4]`
  (tablero a 0,8); quien se sienta, en z −4,75; de pie delante, en z −2,4. El testigo, `[4.6, 0.2, -6.55]`.
  `momentos.golpe`: el mazo golpea ahí.
- **hospital**: acostado en la cama, `[-1.6, 0.82, -6.5]` con `acostado`, y se mira con `altura: "alto"`. La visita, de pie
  en `[0.9, 0, -5.4]`.
- **cocina**: de pie ante la encimera, z −6,5 (fogón en x 1,4, fregadero en x −1,6; tablero a 1,0). Sentado a la mesa,
  `[-4.1, 0, -4.6]` con giro 1,57, o `[-1.1, 0, -4.6]` con giro −1,57 (tablero a 0,8).
- **escuela**: quien da clase, `[0.9, 0, -6.6]`. Los 12 pupitres (tablero a 0,72), en `PUPITRES` de
  `src/catalogo/aula.ts`, cada uno con su `asiento` (giro 3,14) y su `tablero`. Para llenar la clase, un actor por pupitre:
  `...PUPITRES.map((p, i) => ({ id: `nino${i}`, …, pos: p.asiento }))`. Si la voz dice cuántos son, que se cuenten.
- **despacho**: sentado a la mesa del jefe, `[-1.2, 0, -7.25]` (tablero a 0,82). De pie ante el ventanal, `[-3.6, 0, -6.8]`.
- **tienda**: quien atiende, `[2.4, 0, -6.35]`; quien compra, `[1.6, 0, -3.9]` (mostrador a 1,0). La caja se
  abre con la cosa `cajon` en `[3.4, 1.05, -5.2]`, giro 0,25; se ve con `altura: "alto"` y `angulo: "dcha"`.
- **carretera**: ante los faros, `[1.2, 0, -3.6]`. `momentos.faros`: se encienden ahí; sin él, están encendidos.
- **casaVigilante**: sentado en el catre, `[-2.4, 0.12, -6.75]`; de pie, `[0.3, 0, -5.4]`. `momentos.registro`: el cristal del
  botín brilla desde ahí.
- **almacen**: `momentos` `saqueo`, `cristal` y `diosaSale`.

## Las cosas (`objetos`)

Lo que la historia nombra y hay que ver. `cosa` es una de: `lata`, `lataMonedas`, `monedas` (12, para contarlas),
`cajon`, `saco`, `pan`, `panes` (una montaña, en su caja), `olla`,
`bolsa`, `papel`, `carta`, `llave`, `libro`, `taza`, `cuchara`. Con `pos` descansa ahí (sobre una mesa, la altura de su
tablero); con `lleva` va en las manos de ese actor. La cámara la mira por su `id`:

```ts
objetos: [
  { id: "lata", cosa: "lata", lleva: "elena", hasta: cuando("abre la lata") },
  { id: "monedas", cosa: "lataMonedas", pos: [-2.6, 0.8, -3.95], desde: cuando("abre la lata") },
],
```

Lo que dibujes se mira también en el aspecto `tinta`, que solo guarda el rojo: ha de reconocerse por su silueta y su línea.
Una cosa o un lugar que no existe se crea una vez, en `src/catalogo/` (`cosas.tsx`, o un archivo por lugar con sus datos en
`lugares.ts`, su línea en `LUGARES` de `motor.tsx` y su hueco en `SALAS` de `base.ts`), y se mira con `npm run revisar`.
