# Los proyectos de prueba de cada estilo de video

Para mirar cómo sale un estilo sin gastar nada: cada uno tiene en `server/` uno o dos proyectos **inventados** (ni sus
hechos, ni su gente, ni sus fuentes existen) que se dibujan en la computadora, con un tono en lugar de la voz. No se publican.

## Lo que hace falta

- Node 22, FFmpeg y Python con NumPy y Pillow. El documental, además, OpenCV y soundfile, y Chrome o Edge.
- `<carpeta>` va siempre fuera del repo: ningún render de prueba se guarda en él.
- Los comandos van desde la raíz del repo. En Mac y Linux, `python3` en lugar de `python`.
- Nada llama a un servicio. La primera vez de cada estilo se instalan los paquetes de su plantilla y Remotion baja su Chrome de
  `remotion.media`; si la red no deja, falla ahí con ese nombre en el error.

## El video entero

Casi todos van igual: se crea el proyecto como lo haría el agente, `poner.py` le pone lo inventado y `hacer.py` hace el video.

```bash
python skills/<estilo>/scripts/nuevo.py <carpeta> --vertical
python server/<pruebas>/poner.py <cual> <carpeta>
python skills/<estilo>/scripts/hacer.py --en <carpeta>
```

En horizontal, `nuevo.py` va sin `--vertical`. El mismo proyecto sale en el otro formato con `--formato` en `hacer.py`.

| Card                                   | `<pruebas>`             | `<cual>`                                                |
| -------------------------------------- | ----------------------- | ------------------------------------------------------- |
| Misterio y Crimen (`video-crimen`)     | `pruebas-crimen`        | `corta` (vertical), `larga` (horizontal)                |
| Política sin filtro (`video-politica`) | `pruebas-politica`      | `corta` (vertical), `larga` (horizontal)                |
| Historia real (`historia-real`)        | `pruebas-historia-real` | `corta` (vertical), `larga` (horizontal)                |
| Top curiosidades (`video-top`)         | `pruebas-video-top`     | `corta` (vertical), `larga` (horizontal)                |
| Historia narrada (`video-reddit`)      | `pruebas-narrada`       | `corta` (vertical), `larga` (horizontal, con `--larga`) |
| Publicidad (`publicidad`)              | `pruebas-publicidad`    | `nevalta`, `rebaja`, `surquito`, `opinion` o `estreno`  |

Los demás tienen lo suyo:

- **Reel de comedia** (`reel-collage`): `server/collage/cucaracha` y `server/collage/despertador`.

  ```bash
  python skills/reel-collage/scripts/nuevo.py <carpeta> --formato vertical
  cp -r server/collage/cucaracha/. <carpeta>
  python -B server/collage/voz_de_prueba.py <carpeta>
  python skills/reel-collage/scripts/hacer.py --en <carpeta>
  ```

- **Datos animados** (`datos-animados`): `server/datos-animados/frutas` y `server/datos-animados/bicicletas`, con la misma voz
  de prueba.

  ```bash
  python skills/datos-animados/scripts/nuevo.py <carpeta> --vertical
  cp -r server/datos-animados/frutas/. <carpeta>
  python -B server/collage/voz_de_prueba.py <carpeta>
  python skills/datos-animados/scripts/hacer.py --en <carpeta>
  ```

- **Documental** (`video-documental`): `torre` y `lago`. Sus imágenes de archivo tardan de 10 a 20 minutos sin tarjeta de
  video, una vez por proyecto.

  ```bash
  python server/pruebas-documental/poner.py <carpeta> lago --formato vertical
  python server/pruebas-documental/poner.py <carpeta>/lago-vertical --hacer
  ```

- **Clips** (`video-clips`): `entrevista` y `panaderia`.

  ```bash
  python server/pruebas-clips/poner.py <carpeta> entrevista
  python server/pruebas-clips/poner.py <carpeta>/entrevista --hacer
  ```

- **Video con tu material** (`video-propio`): `valle` y `lampara`, con las fotos y los clips que dibuja `material.mjs`. Ver
  `server/pruebas-propio/LEEME.md`.
- **Stickman** (`video-stickman`): `maestra`, `sopa` y `mascotas`. Ver `server/pruebas-stickman/LEEME.md`.
- **Novela** (`novela-clips`, y las cards `frutinovela` y `devnovela`): dos novelas de tres partes. Prueban el montaje, la
  música y cómo se juntan las partes, no el aspecto: los clips de verdad los genera un servicio, y aquí son figuras planas.

  ```bash
  python server/pruebas-novela/poner.py <carpeta>
  python server/pruebas-novela/montar.py <carpeta>
  ```

- **El Diff** (`video-el-diff`) y **Explicativo** (`video-explicativo`) no tienen proyecto de prueba: se miran en uno hecho con
  su skill.

## Unos cuadros, sin el video entero

Tardan alrededor de medio minuto, menos la primera vez. Los segundos van con comas.

```bash
python server/pruebas-politica/cuadros.py corta vertical 3.9,15,38.4 hoja.png        # o `escenas`: uno por escena
python server/pruebas-video-top/cuadros.py corta vertical 1.5,13.2 hoja.png
python server/pruebas-publicidad/cuadros.py nevalta vertical 1.5,9.5 hoja.png
node server/pruebas-crimen/cuadros.cjs <carpeta> vertical 1.5,14 <salida>            # sobre un proyecto ya puesto
python skills/reel-collage/scripts/cuadro.py <carpeta> --t 2.2,8 --salida cuadro.png  # sobre un proyecto ya puesto
python server/pruebas-documental/poner.py <carpeta>/lago-vertical --cuadros 1.5,12 hoja.png
python server/pruebas-clips/poner.py <carpeta> --cuadros
bash server/pruebas-propio/cuadros.sh <carpeta>
```

## Al tocar un estilo

- Si su aspecto no debía cambiar, saca el mismo cuadro antes y después: los dos PNG tienen que ser iguales byte a byte.
- Abre también con el código nuevo un proyecto hecho con el de antes: `hacer.py` le pone al día la plantilla.
- La imagen de su card (`web/public/estilos/<card>.webp`, 896×1200) es un cuadro de su proyecto de prueba, sin el
  subtítulo. La card tapa con su título el 30 % de abajo: lo que importa va por encima. Las de Stickman y Explicativo
  se compusieron para la card con las piezas del estilo: en sus videos, lo suyo queda bajo el título.
