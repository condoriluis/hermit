# Cómo se escriben las escenas

`escenas.json`, en la raíz del proyecto. El director (`components/director.py`) hace con él los planos, los movimientos, las capas
y los efectos, en los dos formatos. Nada se dibuja a mano.

```json
{
  "formato": "vertical",
  "titulo": "Yo contra una cucaracha",
  "portada_titulo": "Yo contra una cucaracha",
  "estructura": "escalada",
  "aspecto": { "papel": "kraft", "letra": "taller" },
  "elenco": { "yo": "maika", "rival": "cucaracha" },
  "escenas": [
    { "palabra": "Llevo tres", "lugar": "cocina", "accion": "persigue", "quien": "yo", "a": "rival", "que": "sarten",
      "golpe": "cucaracha", "letrero": "Guerra en mi cocina" },
    { "palabra": "Primero fui", "lugar": "cocina", "accion": "golpea", "quien": "yo", "a": "rival", "que": "escoba",
      "golpe": "escoba", "resultado": "esquiva", "marca": true }
  ]
}
```

- `palabra`: las primeras palabras del guion donde entra (con `vez` si se repiten).
- `golpe`: la palabra en la que cae lo que pasa: el escobazo, el sello, la explosión. Se dice dentro de la escena.
- `marca`: abre un intento, un asalto, una prueba o un paso. Lleva su etiqueta y el paso de una escena a otra de su estructura.
- `letrero`: hasta 26 letras. El arranque lleva uno. Después, solo donde suma un chiste; nunca lo mismo que dice la voz.
- `situacion`: abre la segunda situación, con telón.
- `punto`: `"yo"` o `"rival"`, quién gana ese asalto en un `duelo`.
- Arriba, opcionales: `idioma` (`"en"` pone en inglés las palabras fijas de pantalla), `corrige` (`{"lo que se oyó": "como se
  escribe"}`), `monetizar`, `aspecto_fijo`, `estructura_fija`.

Una escena dura de 1.2 a 6.5 s; el arranque, hasta 4.5. Los planos cambian solos dentro de cada una.

## Las acciones

| `accion` | Pide | Admite | Qué se ve |
|---|---|---|---|
| `entra` | `quien` | `que` | Llega corriendo, frena y se planta |
| `persigue` | `quien`, `a` | `que` | Uno corre tras otro y el lugar pasa detrás |
| `golpea` | `quien`, `a`, `que` | `resultado` | Alza la cosa y la baja |
| `lanza` | `quien`, `a`, `que` | `resultado` | La avienta y la cosa cruza el cuadro girando |
| `patea` | `quien`, `que` | `a`, `resultado` | Una patada, y la cosa sale volando |
| `dispara` | `quien`, `a`, `que` | `resultado` | Algo grande apunta y suelta su bala |
| `aplasta` | `quien`, `a`, `que` | `resultado` | La cosa cae del cielo encima del otro |
| `vuela` | `quien`, `que` | `a` | Sube a un `cohete` o rebota en un `trampolin`, y se va |
| `cae` | `quien` | `que` | Se estrella; con `paraguas` o `globo`, baja meciéndose |
| `habla` | `quien` | `que` | De la cintura para arriba, a cámara; una mano mete lo que nombra |
| `discute` | `quien`, `a` | `que` | Se gritan por turnos, con garabatos |
| `muestra` | `que` | `quien`, `foto` | Una mano enseña la cosa, o una `foto` con su licencia |
| `crece` | `quien`, `que` | `cuantos` | Caen de 4 a 26 iguales hasta taparlo |
| `cuenta` | `quien`, `valor` | `que` | Una cifra o una hora, en tarjetas que caen juntas con el golpe: que sea la palabra de la cifra. Con `"que": "cama"`, duerme hasta que cae |
| `arma` | `partes` | `quien` | De 2 a 5 cosas llegan en la mano y encajan, de abajo arriba |
| `sella` | `a`, `letrero` | `quien` | Un sello cae sobre el otro con su palabra |
| `celebra` | `quien` | `que`, `a` | Salta con los brazos arriba, entre confeti |

`resultado`, cómo le va al de enfrente: `esquiva`, `vuela`, `aplastado` o `igual` (ni se entera).

**Lo que pide cada estructura.** `escalada`: 3 marcas, y cada cosa que se usa contra el otro es más fuerte que la de antes (de la
`escoba` a la `sarten`, al `canon`, al `cohete`). `duelo`: `rival`, 2 marcas y 2 escenas con `punto`. `juicio`: 2 marcas y un
`sella`. `instructivo`: 3 marcas y un `arma`. Con dos situaciones, 2 marcas en cada una.

**El ritmo.** Dos seguidas no llevan la misma acción; un video de 7 escenas o más usa cinco distintas. Después de dos golpes,
una de reacción (`habla`, `discute`, `cuenta`).

## La biblioteca

- **Presentadores** (`elenco`, `quien`, `a`): `maika` (overol y lentes de taller), `baltasar` (chaleco y moño), `remedios` y `rulo`.
  También `mio`, los recortes del usuario. Una cosa puede actuar: la `cucaracha`, el `despertador`, la `paloma`, un `refri`.
- **Lugares**: `cocina`, `sala`, `recamara`, `calle`, `parque`, `cielo`, `oficina`, `tribunal`, `ring`, `taller`, `mesa`. Un lugar
  conserva su papel y sus muebles todo el video. Usa de 3 a 6.
- **Cosas** (`que`, `partes`): las de `assets/objetos/`. Si escribes una que no está, `--revisa` las lista todas. Una que falte se
  cambia en el guion por otra que sí haya, o se enseña con `muestra` y su `foto`.

Una `foto` es `fuentes/imagenes/x.jpg` (con su fila en `## Imágenes`) o una referencia de un banco (`commons:`, `pexels:`…), que se
anota sola en `FUENTES.md` con su licencia ([`MATERIAL.md`](../video-base/MATERIAL.md)).

## El aspecto

Se elige para el tema, y es más que un color: cambia la hoja, la imprenta, la cinta y los letreros.

| `papel` | Cómo es |
|---|---|
| `kraft` | Papel de estraza, a color, con tiras rojas rasgadas |
| `periodico` | Diario viejo, en gris con un solo rojo; los letreros, en cartel negro |
| `cartulina` | Colores de papelería, planos y alegres |
| `plano` | Azul de plano técnico y naranja, a dos tintas |
| `riso` | Rosa y morado, a dos tintas |

`letra`: `taller` (gruesa y ancha), `cartel` (alta y estrecha), `imprenta` (de diario, con subtítulos de máquina) o `manual`
(condensada, con subtítulos técnicos). Son dos familias por video y no hay más.
