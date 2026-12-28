# Comprobar y publicar Hermit

## Comprobación sin publicar

`Comprobar Hermit` (`.github/workflows/comprobar.yml`) se ejecuta al subir a `main` o a `desarrollo`, en sus PR y a mano
desde Actions; en un PR hacia `spec/...`, solo en Ubuntu. En Windows, Mac y Linux instala las dependencias y FFmpeg, corre
todas las pruebas de `npm test`, `npm run comprobar-skills` y `npm run compilar -- --sin-instalador`. Este último incluye
`npm run typecheck`, arma la interfaz y el servidor, comprueba sus paquetes, revisa que lo que se vende no lleve nada del
creador ni React en modo desarrollo y empaqueta Electron. También prueba el caso de secretos de Apple vacíos: Mac usa
firma ad hoc.

**En partes.** Las pruebas van repartidas entre varias máquinas con `npm run pruebas -- 1/2` (`scripts/pruebas.ts`): cada
archivo cae en una sola parte, los que más tardan van primero, y un test comprueba que entre todas llevan lo de `npm test`.
Lo demás va en la parte 1. Ubuntu, Windows y la Mac Intel van en dos partes; la otra Mac, en una. No son más porque la
cuenta solo tiene unas pocas Mac a la vez, y un trabajo que no consigue máquina en 15 minutos se cancela: cada
comprobación usa tres. Si una parte se queda atrás, se corrigen los segundos de `SEGUNDOS`; un archivo nuevo no hace
falta apuntarlo.

**Los checks obligatorios** son `comprobar (<sistema>)`, el último trabajo: miran las partes de su sistema y se ponen en
rojo si una falla, se cancela o se salta. Salen cuando acabaron todas, así que un fallo se ve antes en su parte (`Ubuntu,
parte 2 de 2`).

**Una Mac sin máquina** se vuelve a pedir sola, sin esperar a las demás: la Intel una vez y la otra dos. Solo si no llegó a
empezar: un trabajo que falló o se cortó a medias no se repite. Si se acaban los intentos, el check queda en rojo y se
repite a mano cuando acaba la ejecución (`rerun-failed-jobs`).

No cambia la versión, no arranca la app ni sube archivos al cobro. Comprueba compilación y empaquetado; los instaladores
y la firma con certificado de Apple se hacen en `venta`. Para repetirlo en esta computadora, con FFmpeg en el PATH
(las pruebas de YouTube generan videos y extraen fotogramas):

```powershell
npm ci --no-audit --no-fund
npm test
npm run compilar -- --sin-instalador
```

El instalador no trae el programa de Claude Code, Codex ni OpenCode (ADR 0009): `compilar` deja fuera los opcionales
de npm, que son justo esos programas, y la app los baja al elegir cada agente. Los demás paquetes van en las versiones
exactas de `package-lock.json`, también los que piden otros; si falta uno ahí, `compilar` para y lo dice. En `dist/`
no debe haber ninguna carpeta `claude-agent-sdk-<sistema>` ni `codex-<sistema>`. Para probar la descarga, abre la app
compilada en una cuenta sin `%APPDATA%\hermit\piezas\agentes` y elige cada agente.

Cada sistema se comprueba en el suyo. Antes de publicar, comprueba que los tres resultados de `Comprobar Hermit`
corresponden al commit de `main` que vas a subir y terminaron bien. Este workflow informa; no configura protección de
ramas ni bloquea por sí solo un push a `venta`.

## App instalada: este repo, rama venta

1. Actualiza `novedad.txt`: un renglón corto con lo que trae la versión, que se ve al pasar el cursor sobre «Actualizar».
2. Comprueba el diff completo entre `origin/venta` y `main`: se publicará todo lo que haya entrado a `main`. Guarda la
   lista de sus commits (`git log --no-merges --format="%s%n%b" origin/venta..main`): de ahí sale el anuncio del paso 5,
   y después del push ya no se puede sacar así.
3. Tras verificar la cuenta de GitHub indicada en `AGENTS.md`, `git push origin main:venta` inicia
   `.github/workflows/venta.yml`. Genera una versión común, compila los tres instaladores con `npm run compilar` y los
   sube al cobro con `npm run publicar`. No hace falta compilar localmente para publicar.
   Cada versión nueva es primero de quien apoya (`ANTICIPO`, 7 días, en `licencias/src/descargas.ts`): a los demás se les
   sigue dando la anterior, guardada en `anterior/` del bucket. `/version` pedido sin llave es la que se le da a todos
   (la anterior mientras dure el anticipo, con `nueva` diciendo cuál es la nueva); con la llave `PUBLICAR` es siempre la
   última. `/descargar` igual: sin las cabeceras `x-hermit-*` baja la de todos. Para que salga para todos de inmediato:
   `[para todos]` en el mensaje del commit de `venta`, la opción `para_todos` en «Run workflow», o el botón «Liberar para
   todos» de la comunidad (solo el creador, `GET/POST /comunidad/liberar`), que además la suelta en las apps abiertas en
   minutos sin recompilar.
4. Comprueba los cuatro jobs y la versión que ofrece el cobro: `/version`, `/version?so=mac`, `/version?so=mac-arm64`
   y `/version?so=linux` en `https://hermit-licencias.myhermit.workers.dev`. Pedido sin llave, `/version` es la que se
   le da a todos. Qué arreglo le llegó a un cliente se mira ahí y en `git log origin/venta`, no en las fechas de los
   commits. Verifica también los metadatos
   de `/actualizaciones/latest.yml`, `latest-mac.yml`, `latest-arm64-mac.yml` y `latest-linux.yml`, y los enlaces de
   descarga de cada sistema.
   Para esperar el flujo, `gh run watch <id> --exit-status` de fondo.
5. Cuando los cuatro salieron bien, cuéntalo en Anuncios de la comunidad, sin preguntar: escribe el anuncio como lo
   escribe luchodev ([anuncios.md](anuncios.md)) y publícalo con `node scripts/anuncio.mjs <archivo>`.

El bucket guarda la última versión y la `anterior/` de cada sistema; la poda de cada publicación conserva dos
instaladores por tipo (`INSTALADORES`). Si crece demasiado o quedan versiones saltadas, `npm run podar -- --probar`
muestra lo que borraría `POST /podar` y `npm run podar` lo borra (con la llave `PUBLICAR`).

La llave `PUBLICAR` del workflow autoriza la subida. Los secretos de Apple, la firma ad hoc y el comportamiento sin firma
están en [ADR 0006](../adr/0006-mac-y-linux.md); la firma del instalador de Windows y sus secretos
(`WIN_CSC_LINK` y `WIN_CSC_KEY_PASSWORD`), en [ADR 0017](../adr/0017-firma-de-windows.md). La comprobación de empaquetado
no demuestra que la app abra y funcione en una máquina real: una prueba de arranque debe usar datos y carpeta de usuario
aparte, porque Hermit enlaza las skills.

## Cobro y comunidad: licencias/

El Worker `hermit-licencias` sirve el apoyo (las suscripciones), las cuentas gratis, la comunidad, los instaladores y las
actualizaciones.
Su configuración está en `licencias/wrangler.jsonc`. Desde la raíz de este repo:

```powershell
npm run licencias -- d1 migrations apply hermit-licencias --remote
npm run licencias -- deploy
```

Aplica las migraciones cuando el cambio incluya alguna, antes de desplegar código que necesite esas columnas.
Comprueba la ruta afectada en `https://hermit-licencias.myhermit.workers.dev`. Este despliegue es independiente de
`main` y `venta`; subir la app no actualiza el Worker. Los nombres de sus secretos están en la cabecera de su configuración.

Las visitas de myhermit.vercel.app y sus descargas las cuenta el mismo Worker (`licencias/src/estadisticas.ts`, tabla
`visitas`): la landing avisa con `POST /mide` y `/descargar` anota cada binario servido. El marcador del panel es
`/panel#llave=…` con la llave `PUBLICAR`: el fragmento no llega al servidor, y la página guarda la llave en la sesión
del navegador y la borra de la barra (también se puede escribir en su campo). Los datos, `/estadisticas/datos`, piden
la llave en `Authorization: Bearer`; sin ella, con otra o con `?llave=`, 401.

## Publicaciones de Instagram: nube/

El Worker `hermit-redes`, con R2 y su cron, se configura en `nube/wrangler.jsonc`. Desde la raíz:

```powershell
npm run nube -- deploy
```

Comprueba el despliegue de `hermit-redes` en Cloudflare y sus registros si cambiaste el cron. «Reiniciar backend»
solo afecta al servidor local. `scripts/nube.mjs` usa una sesión de Cloudflare propia de Hermit; si falta,
`npm run nube -- login` o `npm run licencias -- login` la abre. La cuenta de Cloudflare no va en el repo: es la variable
`HERMIT_CLOUDFLARE_CUENTA` (su id) de quien despliega.

## Página de venta: landing/

`myhermit.vercel.app` es `landing/` de **este** repo: un proyecto Next.js (App Router) con TypeScript y Tailwind, sin
paso propio en Actions. Lo despliega Vercel desde este repo, con el **Root Directory** fijado en `landing`; no hay
`vercel.json` ni workflow, así que basta con que `landing/` entre a la rama que sigue Vercel para que reconstruya la
página.

Para probarla en local, desde `landing/`: `npm ci` y `npm run dev` (copia `.env.example` a `.env.local` si quieres
apuntar a otro Worker o cambiar el QR). Los instaladores no viven aquí: los sirve el cobro (`licencias/`, ruta
`/descargar`) y `landing/lib/descargas.ts` arma los enlaces.

Comprueba el despliegue de Vercel y la página publicada en `https://myhermit.vercel.app`, incluidos los enlaces de descarga
y pago que hayas cambiado. Cambiar `landing/` en este repo la actualiza; desplegar `licencias/` o publicar una versión de
la app no la tocan.
