# HyperFrames como segundo motor de render

Fecha: 2026-12-25

Estado: **Propuesta**. Se acepta o se rechaza cuando esté medida la computadora del dueño (al final está el comando).

## Contexto

Todos los estilos de video se dibujan con Remotion. HyperFrames hace lo mismo desde HTML y es de código abierto. La Spec 18
(#39) pide saber, con medidas, si vale la pena tenerlo al lado, sin quitar Remotion ni tocar lo que ya existe. El prototipo
vive en `segundo-motor/`, solo en la rama `spec/18-segundo-motor` (PR #544, en borrador). Versiones: HyperFrames 0.10.69
y Remotion 4.0.540.

### Lo que podía descartarlo

Leído el 24 de diciembre de 2026, en el commit `8008eb6` de su repo y en sus paquetes de npm. Nada lo descarta.

- **Licencia.** HyperFrames es [Apache-2.0](https://github.com/heygen-com/hyperframes/blob/main/LICENSE): se puede vender y
  distribuir. Lo que trae es MIT, ISC, BSD o Apache, menos libvips (LGPL-3.0, por `sharp`, opcional), mediabunny (MPL-2.0) y
  GSAP, que va dentro de su CLI con una [licencia propia, gratuita pero no abierta](https://github.com/heygen-com/hyperframes/blob/main/CREDITS.md).
  El texto de la de GSAP no se leyó. Remotion es [gratis para personas y empresas de hasta tres empleados](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md),
  y de pago para las más grandes (leída en su paquete de npm).
- **Sistemas.** Su documentación dice Windows, macOS y Linux. Aquí solo se probó Linux.
- **Lo que hace solo.** Baja un Chrome sin ventana y las fuentes de Google que se nombren, busca versiones nuevas y puede
  instalarlas, y manda telemetría. Todo se apaga con variables (el `entorno` de `medir.ts`), y al apagarlo el prototipo no
  sale de la máquina.
- **Actividad.** Primera versión en npm el 23 de marzo de 2026; desde entonces, 756 versiones, todas 0.x, y más de mil commits
  al mes. Está muy vivo, y por eso cambia mucho.

## Lo medido

Linux sin tarjeta gráfica, Intel Xeon a 2,10 GHz × 4, 16 GB. Los mismos datos, el mismo Chrome, CRF 18, dos a la vez, turnos
alternados: una vez en frío y veinte en caliente por video y motor. A es sencillo (30 s), B tiene mucho movimiento (30 s) y
C es un corto con voz, música y subtítulos palabra por palabra (60 s). La voz y la música son tonos.

| Video | Motor       | Frío    | Caliente: mediana (mín.–máx.) | ms/cuadro | RAM     | RAM sin repetir | MB   | SSIM   | PSNR | Fallos  | Imágenes distintas |
| ----- | ----------- | ------- | ----------------------------- | --------- | ------- | --------------- | ---- | ------ | ---- | ------- | ------------------ |
| A     | Remotion    | 68,6 s  | 48,7 s (45,5–65,0)            | 54,1      | 1,72 GB | 1,27 GB         | 3,5  | 0,9968 | 48,2 | 0 de 21 | 1                  |
| A     | HyperFrames | 36,6 s  | 33,1 s (30,0–38,5)            | 36,8      | 1,74 GB | 0,98 GB         | 7,4  | 0,9975 | 51,5 | 0 de 21 | 1                  |
| B     | Remotion    | 308,2 s | 240,5 s (217,0–299,7)         | 267,3     | 1,62 GB | 1,16 GB         | 21,7 | 0,9928 | 46,3 | 0 de 21 | 1                  |
| B     | HyperFrames | 107,0 s | 98,9 s (85,3–115,4)           | 109,9     | 2,37 GB | 1,41 GB         | 15,6 | 0,9951 | 49,0 | 0 de 21 | 1                  |
| C     | Remotion    | 114,2 s | 100,8 s (92,2–111,5)          | 56,0      | 1,81 GB | 1,36 GB         | 7,0  | 0,9968 | 48,5 | 0 de 21 | 1                  |
| C     | HyperFrames | 76,9 s  | 70,0 s (62,3–77,6)            | 38,9      | 2,00 GB | 1,21 GB         | 12,2 | 0,9977 | 52,4 | 0 de 21 | 1                  |

La RAM es el pico de todos los procesos juntos; «sin repetir» cuenta una vez lo que comparten. SSIM y PSNR son de cada motor
contra su propia referencia casi sin pérdida. No hay VMAF: este FFmpeg no lo trae. El sonido de C también salió siempre igual.

**Ruido.** Los tiempos varían entre un 5 y un 9 % (desviación), con picos de hasta un tercio. Comparando cada vuelta con su
pareja, Remotion tardó 1,48 veces lo de HyperFrames en A (1,35–1,87), 2,41 en B (2,21–2,70) y 1,42 en C (1,33–1,62): la
diferencia es mayor que el ruido. El frío es una sola medida.

**Sin el atajo de Linux.** En Linux, HyperFrames le pide cada cuadro a Chrome de un modo propio (BeginFrame), que en Windows
viene apagado y en macOS no existe. Ahí usa otro atajo si hay tarjeta gráfica, y si no, o si una escena no lo aguanta,
pantallazos. Forzando pantallazos aquí, tres vueltas:

| Video | Remotion | HyperFrames | Cuántas veces más rápido | Imágenes distintas de HyperFrames |
| ----- | -------- | ----------- | ------------------------ | --------------------------------- |
| A     | 48,2 s   | 42,0 s      | 1,07 (1,05–1,37)         | 1                                 |
| B     | 234,1 s  | 170,1 s     | 1,37 (1,26–1,42)         | 4 de 4 renders                    |
| C     | 98,7 s   | 91,0 s      | 1,11 (1,06–1,11)         | 1                                 |

Buena parte de la ventaja se va, y B deja de salir idéntico: entre dos renders cambian 586 de 900 cuadros, aunque muy poco
(SSIM 0,998; el peor cuadro, 0,996). El atajo con tarjeta gráfica no se pudo medir aquí, y es lo que más importa saber de la
computadora del dueño.

**Calidad a la vista.** Un cuadro de cada video, lado a lado: los bordes de las letras, las sombras y los degradados se ven
iguales. En A, el fondo oscuro de HyperFrames tira un poco más a azul. Las dos referencias se parecen 0,9989, 0,9940 y 0,9967
(SSIM). Con el mismo CRF los archivos no pesan lo mismo, porque HyperFrames le pide otras cosas a x264: la pequeña ventaja en
SSIM no es del dibujo.

**Tamaño.** HyperFrames ocupa 110 MB instalado (34 MB comprimido) y Remotion 175 MB (55 MB), sin Chrome, que los dos
necesitan. Si se adopta, los 110 MB se suman: Remotion se queda.

**Vista previa.** El puente de prueba habla los mensajes del Monitor: lista en unos 360 ms, un cambio se ve en 28–30 ms, sin
recargar, y se elige una capa tocándola. No se probó dentro del Editor, y le faltan siete mensajes
(`segundo-motor/LEEME.md`).

**Lo que escribe un agente.** Cinco encargos, una sola muestra, escritos por el mismo agente que hizo la evaluación: Remotion
necesitó un arreglo y HyperFrames ninguno (dos avisos de estilo de su revisor). No alcanza para decir cuál se le da mejor.

**Cómo falla.** Si el código de una escena se rompe, Remotion termina con error. HyperFrames termina bien y entrega el video
sin esas capas: hay que correr antes su `check`, que sí lo detecta.

## Decisión

**Ahora no.** Remotion sigue siendo el único motor. En Linux, HyperFrames es de 1,4 a 2,4 veces más rápido y falla igual de
poco, aunque en B pide más memoria. Pero Hermit se vende también para Windows y Mac, y sin su atajo de Linux esa ventaja baja a
entre 1,1 y 1,4. No se justifica todavía mantener dos motores, dos vistas previas y dos formas de escribir cada estilo.

Se reconsidera, solo para estilos nuevos con mucho movimiento, si en la computadora del dueño se cumplen las tres cosas:

1. B tarda al menos la mitad que con Remotion, y C no tarda más.
2. Ningún render falla.
3. Si las imágenes no salen idénticas, la diferencia no se ve.

Las tres son un criterio propuesto, no una medida. No hay motivo para migrar los estilos que ya existen.

Para medir, con la computadora quieta y FFmpeg en el PATH, en una copia del repo con esa rama:

```
npm run medir-motores -- --instalar --vueltas 5
```

Baja los paquetes y un Chrome dentro de `segundo-motor/` y de la caché de HyperFrames, y al final imprime esta misma tabla.
En la máquina de esta prueba, cada vuelta tomó unos diez minutos.

## Consecuencias

- Nada cambia en Hermit, y `segundo-motor/` no entra en `desarrollo`: unas 8.000 líneas que nadie usa. Los datos crudos
  están en esa rama, en `medidas-linux.json` y `medidas-linux-pantallazo.json`.
- Adoptarlo costaría, en una spec aparte: el campo `motor` en la card y en `edicion.json`; los siete mensajes que faltan de la
  vista previa; el Inspector y `edicion.json` sobre HTML; su render en la exportación, con `check` antes; una plantilla y
  una guía para los agentes; 110 MB más; probarlo en los tres sistemas; y fijar una versión exacta y revisarla al subirla.
- Antes de distribuirlo habría que leer la licencia de GSAP o sacarlo del paquete.

## Sin comprobar

Windows, macOS, cualquier máquina con tarjeta gráfica, VMAF, la licencia de GSAP, la vista previa dentro del Editor y un
instalador compilado de verdad (sí que ni el servidor, ni la web, ni `compilar.mjs` nombran la carpeta:
`scripts/segundo-motor.test.ts`). La red de la prueba no dejaba abrir las páginas web de los dos motores, así que lo
citado sale
de sus repos y paquetes.
