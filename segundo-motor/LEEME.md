# El segundo motor: evaluación (Spec 18)

HyperFrames al lado de Remotion, medidos con los mismos tres videos. **No es una función de Hermit**: solo existe en la
copia de desarrollo, ningún estilo lo usa y nada de la app lo importa. La decisión está en
[`docs/adr/0018-segundo-motor.md`](../docs/adr/0018-segundo-motor.md).

Para quitarlo: borra esta carpeta, la línea `medir-motores` de `package.json` y `scripts/segundo-motor.test.ts`.

## Medir

```
npm run medir-motores -- --instalar --vueltas 5
```

`--instalar` pone los paquetes aquí dentro (`npm ci --ignore-scripts`, entre 300 y 400 MB en disco) y, si no se da `CHROME`, baja
un Chrome sin ventana. Sin `--instalar` no baja nada: si faltan, lo dice y sale. Pide FFmpeg en el PATH. Las demás
opciones están en la cabecera de `medir.ts`. Con la computadora quieta: cualquier otra cosa ensucia los tiempos.

## Qué hay

| Archivo                                    | Qué es                                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `datos.mjs`                                | Los videos A, B y C como datos. Los dos motores dibujan de aquí                         |
| `remotion/`, `hyperframes/composicion.mjs` | Lo que dibuja esos datos en cada motor                                                  |
| `armar.mjs`                                | Copia el icono y las fuentes del repo y hace la voz y la música: tonos de FFmpeg        |
| `medir.ts`, `procesos.ts`                  | `npm run medir-motores`, y la memoria de todo el árbol de procesos en los tres sistemas |
| `motor.ts`                                 | El campo `motor` y la bandera `VENTA`                                                   |
| `hyperframes/previa.mjs`                   | La vista previa con los mensajes de `server/motor-pagina.jsx`, y su prueba              |
| `autoria/`                                 | Los cinco encargos y sus diez escenas; `ver.mjs` las dibuja                             |
| `medidas-linux*.json`                      | Los datos crudos del ADR: con el atajo de Linux y con pantallazos                       |

## Diseño: un motor por estilo

Nada de esto está conectado. Es lo que habría que hacer si se adopta.

- **El campo.** `motor: 'remotion' | 'hyperframes'` en la card del estilo (`Card`, `shared/tipos/cards.ts`), y `motor`
  en `src/edicion.json` del proyecto, para que un video ya hecho no cambie si la card cambia. Sin campo, Remotion.
  Siempre se lee con `motorDe()` (`motor.ts`), que en la app que se vende responde Remotion.
- **Un contrato, dos dibujantes.** Lo que un motor tiene que saber hacer son tres cosas:

  |                           | Remotion (hoy)                           | HyperFrames                                  |
  | ------------------------- | ---------------------------------------- | -------------------------------------------- |
  | `armar(carpeta)`          | esbuild del proyecto (`server/motor.ts`) | nada: el HTML ya es la página                |
  | `previa(carpeta)`         | `motor-pagina.jsx`                       | la composición con el puente de `previa.mjs` |
  | `render(carpeta, salida)` | `video-base/scripts/render.cjs`          | su CLI, después de su `check`                |

- **La vista previa.** El Monitor (`web/src/Monitor.tsx`) solo conoce mensajes (`ir`, `play`, `pausa`, `edicion`… y de
  vuelta `listo`, `tiempo`, `elegido`, `escenas`, `piezas`). `previa.mjs` los habla para `listo`, `ir`, `play`, `pausa`,
  `velocidad`, `tiempo`, `elegido` y `edicion`. Faltan `silencio`, `bucle`, `soltar`, `escenas`, `piezas`, `sondear` y
  `tecla`.
- **El Inspector y el Editor.** Editan por el contrato de las capas (`docs/agents/editor-declaracion.md`): cada `pieza`
  con su `id`. En HyperFrames, la capa es el elemento con ese `id`, y `edicion.json` se aplica encima antes de dibujar:
  el mismo código en la previa y en el render, o no saldría igual lo que se ve y lo que se exporta.
- **Después del motor, todo igual.** El render sale sin sonido; `public/sonido.wav`, `remate.py`, `unir.py`, la portada y
  `comprobar.mjs` no saben con qué se dibujó.
- **Lo que hay que atar siempre al llamarlo:** la telemetría, el aviso de versiones, la instalación sola y las skills,
  apagadas (el `entorno` de `medir.ts`); una versión exacta; y `check` antes de cada render, porque el render termina
  bien aunque el código de la escena falle.
