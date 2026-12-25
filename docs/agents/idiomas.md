# Idiomas: español latino e inglés

La app está en un solo idioma a la vez, `idioma()` de `shared/idioma.ts`: `es-419` o `en`. El servidor lo guarda en
`data/idioma.json` y avisa a todas las ventanas, que se vuelven a dibujar sin recargar. Se elige en la bienvenida y en
Opciones → Idioma, también en la app que se vende; el español alargado, solo en Hermit dev (`shared/idiomas-a-elegir.ts`).

La primera vez lo decide `arrancarIdioma` (`server/idioma.ts`): quien empieza, el de su computadora (cualquier español da
español; lo demás, inglés); quien ya usaba Hermit, español, para que una actualización no se lo cambie. «Ya la usaba» es que
haya cualquier cosa en `data/` o en `trabajo/`, o que no se puedan leer (`yaSeUsaba`). Se mira **antes de crear nada en
ellas**, porque abrirla una vez deja lo mismo que un primer arranque: lo que escriba en `data/` al abrir va después. En
duda (un `idioma.json` roto o de un idioma que no se elige), español.

La ventana y el servidor usan esa misma función. En la que se vende abre antes la ventana (`electron/main.ts`): decide,
guarda y le pasa lo decidido al servidor en `HERMIT_IDIOMA`, que solo cuenta si no hay `idioma.json` y que el servidor
quita de su entorno, para que no llegue a los agentes. Con `npm start` decide el servidor.

Ningún texto que lee la persona se escribe en el código: va en el diccionario de su área, en los dos idiomas. Los tipos
comprueban que no falte ni sobre ninguno (`npm run typecheck`) y una guardia, `scripts/textos.test.ts`, que no quede
ninguno escrito a mano.

## Traducir tu área

1. Borra su lista: `git rm scripts/textos-pendientes/<area>.txt`. Es tu test que falla.
2. `node --import tsx --test scripts/textos.test.ts` dice cada texto que queda, con su archivo y su línea.
3. Pásalos a las carpetas de tu área, que ya existen y ya están registradas:

| Quién lo dice                       | Dónde va                 | Cómo se lee                     |
| ----------------------------------- | ------------------------ | ------------------------------- |
| Una pantalla (`web/src/`)           | `web/src/textos/<area>/` | `useTextos('<area>')`           |
| El servidor (`server/`)             | `server/textos/<area>/`  | `falla(…)` o `textos('<area>')` |
| `shared/`, si lo usan los dos lados | `shared/textos/<area>/`  | `textos('<area>')` de `shared/` |
| Electron                            | `electron/textos.ts`     | `textos('electron')`            |

4. Terminas cuando la guardia, `typecheck` y los tests están en verde.

Las carpetas y las listas siguen los **Files** de cada issue. Dos listas no se vacían: `creador.txt` (las pantallas que solo
abre el creador) y `solo-agente.txt` (lo que solo lee el agente). `server/trabajo.ts`, `server/http.ts` y `web/src/api.ts`
ya están pasados.

Solo tocas las carpetas de tu área: los `index.ts` y el área `base` son de todos. En `base` está lo que se repite
(`cancelar`, `guardar`, `borrar`, `cargando`…): léelo, y lo que falte ponlo en tu área aunque otra tenga uno igual. Si la
tuya no usa una de sus carpetas, se queda vacía. Un archivo a medias puede seguir en la lista mientras trabajas; al final,
la lista no existe.

## Cómo se hace cada cosa

### Un texto

`es.ts` manda y `en.ts` lo copia, con el mismo orden. La clave dice qué es, no lo que dice. Arriba de cada grupo, en
`es.ts`, el archivo donde se usa.

```ts
// web/src/textos/espacio/es.ts
export const es = {
  titulo: 'Espacio en disco',
  liberar: (cuanto: string) => `Liberar ${cuanto}`
}
// web/src/textos/espacio/en.ts
export const en: Textos<typeof es> = {
  titulo: 'Disk space',
  liberar: (cuanto) => `Free up ${cuanto}`
}
// web/src/Espacio.tsx, dentro del componente
const t = useTextos('espacio')
<h2>{t.titulo}</h2>
<button>{t.liberar(gb(totalSeguro))}</button>
```

Fuera de un componente (un manejador, `api.ts`, el servidor), `textos('espacio').titulo`, leído al usarlo.

### Un plural

`plural(n, uno, varios)`, de `shared/textos/diccionarios.ts`, elige la palabra. La cifra la escribes tú, con su idioma.

```ts
videos: (n: number) => `${n.toLocaleString(idioma())} ${plural(n, 'video', 'videos')}` // es.ts
videos: (n) => `${n.toLocaleString(idioma())} ${plural(n, 'video', 'videos')}` // en.ts
```

Si cambia más de una palabra, la frase entera: `plural(n, 'Se borró 1 video.', 'Se borraron todos.')`.

### Un texto con negrita, un enlace o un nombre dentro

Una frase es una sola entrada, con marcas; `rico` (`web/src/idioma.tsx`) pone los elementos. Las marcas son las mismas en
los dos idiomas: lo comprueba la guardia.

```tsx
ayuda: 'Pulsa <b>Reintentar</b> o abre <enlace>tu cuenta</enlace>.' // es.ts
ayuda: 'Click <b>Retry</b> or open <enlace>your account</enlace>.' // en.ts

return <p>{rico(t.ayuda, { b: (x) => <b>{x}</b>, enlace: (x) => <a href={URL}>{x}</a> })}</p>
```

Lo que escribió la persona y necesita estilo va como marca vacía: `'Se borró <nombre/>.'` con
`{ nombre: () => <strong>{video.titulo}</strong> }`. Sin estilo, es un dato normal: `borrado: (nombre: string) => …`.

### Un error del servidor

```ts
// server/textos/espacio/es.ts
ocupado: 'Ya se está liberando espacio. Espera a que termine.',
noEsCarpeta: (ruta: string) => `${ruta} no es una carpeta.`
// server/espacio.ts y server/trabajo.ts
throw falla(409, 'espacio', 'ocupado')
throw falla(400, 'espacio', 'noEsCarpeta', nueva)
```

`falla` (`server/http.ts`) da un `ErrorHttp`: si la ruta no lo atrapa, sale con su estado y con
`{ error, clave: 'espacio.ocupado', datos }`. Una ruta que atrapa sus errores contesta `errorDe(e)`
(`shared/errores.ts`), que conserva la clave, y no `{ error: mensaje(e) }`. Un mensaje de zod va como función, porque el
esquema se crea al cargar: `z.enum(ids, { error: () => textos('espacio').grupoDesconocido })`.

El código nunca compara el texto de un error, que cambia de idioma: compara `e.clave === 'espacio.ocupado'` (`ErrorApi` en
la web). Si lo guardado o un servidor de antes solo trae el texto, se sigue reconociendo también por él.

### Un error, un paso o un aviso que se guarda

Lo guardado puede leerse en el otro idioma. Al lado del texto van su `clave` y sus `datos` (`Dicho`), y al enseñarlo:

```ts
const { texto, ...suyo } = dicho('redes', 'sinSesion', cuenta) // server/textos/index.ts
guardar({ ...post, error: texto, ...suyo }) // { error, clave, datos }
enIdioma(post.error, post) // al mandarlo o al dibujarlo: en el idioma de ahora
```

La forma es siempre la misma, y sus tres piezas se llaman así en todos lados:

| Qué                                   | Forma                                                      |
| ------------------------------------- | ---------------------------------------------------------- |
| Lo que contesta el servidor al fallar | `{ error: string, clave?: string, datos?: Dato[] }`        |
| Un error guardado                     | `error` y, a su lado en el mismo objeto, `clave` y `datos` |
| Otra frase guardada (`paso`, `texto`) | la frase en su campo y su `Dicho` en `<campo>Dicho`        |

Una clave publicada no cambia: el orden y el significado de sus `datos` se quedan, porque están en hilos ya guardados. Si
la frase necesita otra cosa, es una clave nueva y la de antes sigue en el diccionario. Una frase que se guarda no lleva
datos opcionales: un dato que puede faltar va como `''`. Con una clave que no conoce o con datos que no son los que pide,
`enIdioma` deja la frase guardada.

`enIdioma` es el del registro donde está la clave (casi siempre, el del servidor). Lo de antes, sin `clave`, sale como se
guardó. Los `datos` caben en JSON: textos, cifras, sí o no, y listas de textos. Las claves de los errores de un
turno están en `CLAVES_TURNO` (`shared/errores.ts`), y sus frases ya están escritas en `server/textos/chat/` y
`server/textos/agentes/`: quien lanza el error solo pone la clave.

### Etiquetas en una constante

Un texto leído al cargar el archivo se queda en el idioma de antes. La constante guarda el id, y el texto se lee al dibujar:

```tsx
const GRUPOS = { temporales: { seguro: true }, fuentes: { seguro: false } } // server/espacio.ts
textos('espacio').grupos[id].nombre // al contestar
```

Si esa constante es de `shared/` y la leen pantallas de otra issue, la propiedad se queda con su nombre, como un `get`
que lee el diccionario. Así nadie más cambia su archivo:

```ts
export const PLANTILLAS_SUB = [
  {
    id: 'karaoke',
    get nombre() {
      return textos('editor').plantillas.karaoke
    }
  }
]
// Una pareja [id, nombre]:
const pareja = (id: string, leer: () => string) =>
  Object.defineProperty([id, ''], 1, { get: leer, enumerable: true }) as [string, string]
```

Un `get` se congela, o cambia lo que no debe, si alguien lo lee antes de tiempo. Antes de poner uno, busca quién usa la
tabla y mira esto:

- **Leído al cargar:** un `.map`, `Object.entries` o `const { nombre } = …` fuera de una función guarda el texto de ese
  momento. Pasa hoy en `estilos` de `web/src/EstudioImagenes.tsx`: hay que armarlo al dibujar.
- **Copiado:** `{ ...x }`, `structuredClone` y `JSON.stringify` guardan el texto, no el `get`. Dentro del dibujo da igual
  (`Editor.tsx`, con `ANIMACIONES_CLIP`); en un estado, un `useMemo` sin el idioma o una constante, no. Copiar solo la lista
  (`[...TABLA]`) no copia sus objetos.
- **Guardado o mandado:** al disco va el id. `server/flow/rutas-imagen.ts` escribe el `nombre` del estilo en un `.txt`:
  ese se queda con su palabra en español.
- **Comparado:** se compara el id. Las categorías de música (`shared/tipos-musica.ts`) son texto guardado: el id es esa
  palabra en español, y lo que se traduce es cómo se enseña.
- **Leído por el agente:** `textoEstudio` (`shared/contexto-estudio.ts`) le dice el `nombre` de `FASES`. Lo del agente no
  cambia: con un `get` ahí, esa línea necesita su propia palabra fija.

### Fechas y cifras

`n.toLocaleString(idioma())`, `new Intl.DateTimeFormat(idioma(), …)` dentro de la función, y lo de `shared/formato.ts`
(`hace`, `fechaCorta`, `meses`), que ya va en el idioma de ahora. Nunca `IDIOMA` ni `MESES_CORTOS`: están fijos en español
para las pantallas del creador, y la guardia no deja usarlos en otra.

### Lo que se queda en español

Una línea para el agente, un nombre propio o una palabra que se busca en la página de otro lleva la razón en el renglón de
encima. Para todo un objeto o una lista, encima de su `const`.

```tsx
// texto-fijo: lo lee el agente
throw new Error('Pásame la ruta del video.')
return (
  <p>
    {/* texto-fijo: nombre propio */}
    <strong>Figtree</strong>
  </p>
)
```

Las marcas, unidades y teclas de toda la app ya están en `NOMBRES`, en la guardia.

La guardia no ve un texto que pasa por una variable o por una función propia: búscalos tú, y mira la pantalla
en **Español alargado**. Ahí todo texto del diccionario termina en `~~~`; el que no, está escrito a mano.

## Reglas

1. **Primero el test que falla:** borra la lista de tu área. Terminas cuando la guardia está en verde.
2. **El español no cambia**, letra por letra, con sus espacios y comillas. Un error que veas se reporta, no se arregla aquí.
3. **El inglés es para una persona**, no palabra por palabra: ortografía de Estados Unidos, mayúscula solo al empezar
   (`Disk space`), botones cortos, comillas “ ” y apóstrofo ’.
4. Ningún texto se lee al cargar un archivo.
5. Frases enteras en el diccionario, nunca trozos unidos en el código. Plurales con `plural`; fechas y cifras, en el idioma
   de ahora.
6. No cambia lo que escribió o guardó la persona, ni los ids, las rutas o lo que lee el agente.
7. Cambiar el idioma con la pantalla abierta la actualiza sin perder nada de lo escrito: ningún `key` ni efecto que la vacíe
   depende del idioma. Lo que el servidor manda con texto se pide otra vez, con `useIdioma()` en las dependencias
   (`Espacio.tsx`).
8. El PR lleva capturas de sus pantallas a 600×400, 900×600 y 1280×800 en los dos idiomas, sin nada cortado, y en español
   alargado a 900×600.
9. Un archivo sin el formato de Biome se formatea antes, en su propio commit.
10. Pasan `npm run typecheck`, `npm test` y `npm run comprobar-skills`. Sin agentes de verdad ni llamadas de pago.

En un test, `ponerIdioma('en')` cambia el idioma y `afterEach(() => ponerIdioma('es-419'))` lo devuelve. Un test que
arranca el servidor entero fija el de la computadora con `HERMIT_IDIOMA_SISTEMA=es`.

## Glosario

| Español                  | Inglés                 |
| ------------------------ | ---------------------- |
| hilo                     | thread                 |
| card                     | card                   |
| estilo (de video)        | style                  |
| estudio                  | studio                 |
| etapa                    | stage                  |
| Editor                   | Editor                 |
| línea de tiempo          | timeline               |
| pista, capa              | track, layer           |
| retoque                  | retouch                |
| escena                   | scene                  |
| recorte                  | cut                    |
| portada                  | cover                  |
| miniatura                | thumbnail              |
| subtítulos               | captions               |
| guion                    | script                 |
| voz                      | voice                  |
| lote                     | batch                  |
| entrega                  | delivery               |
| exportar, renderizar     | export, render         |
| programar (un video)     | schedule               |
| redes                    | social media           |
| Opciones                 | Settings               |
| cuenta, llave            | account, key           |
| apoyo, apoyar            | support                |
| avisos                   | notifications          |
| papelera                 | trash                  |
| Reiniciar backend        | Restart backend        |
| pulsar                   | click                  |
| borrar, quitar, cancelar | delete, remove, cancel |
| Liberar (espacio)        | free up                |
| computadora              | computer               |

Los nombres de otros servicios se quedan como ellos los escriben.
