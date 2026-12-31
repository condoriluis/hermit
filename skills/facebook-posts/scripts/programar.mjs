// Programa una publicación de Facebook (texto, foto o enlace) en la nube de Hermit.
// Lee `<carpeta>/publicacion.json`, sube la imagen si el tipo es «foto» y deja la publicación en la cola con su hora.
// Uso: node programar.mjs --en <carpeta>
// Responde con JSON por stdout: { ok, ref, cuando, pagina } o { error }.
import { existsSync, readFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { guardar } from '../../video-base/scripts/disco.mjs'

const args = process.argv.slice(2)
const en = args[args.indexOf('--en') + 1]
const base = (process.env.HERMIT_URL ?? 'http://127.0.0.1:4848').replace(/\/+$/, '')
const salir = (datos, codigo = 0) => (console.log(JSON.stringify(datos)), process.exit(codigo))

if (!en) salir({ error: 'Falta --en <carpeta>' }, 1)

const archivo = join(en, 'publicacion.json')
if (!existsSync(archivo)) salir({ error: 'No hay publicacion.json en la carpeta: la skill lo escribe antes de programar.' }, 1)

let meta
try {
  meta = JSON.parse(readFileSync(archivo, 'utf8').replace(/^\uFEFF/, ''))
} catch (e) {
  salir({ error: `publicacion.json no es un JSON válido: ${e.message}` }, 1)
}

const { texto = '', link, pagina, tipo: tipoDicho } = meta
// La hora: ISO, milisegundos o «AAAA-MM-DD HH:mm'» local; sin ella, dentro de una hora.
let cuando = typeof meta.cuando === 'number' ? meta.cuando : Date.parse(String(meta.cuando ?? '').replace(' ', 'T'))
if (!Number.isFinite(cuando)) cuando = Date.now() + 3600000

// La imagen: la del json o `portada.png`, la que genera la skill.
const imagen = [meta.imagen, 'portada.png', 'imagen.png'].filter(Boolean).map((n) => join(en, n)).find(existsSync)
const tipo = tipoDicho ?? (imagen ? 'foto' : link ? 'enlace' : 'texto')
if (!['texto', 'foto', 'enlace'].includes(tipo)) salir({ error: `tipo desconocido: ${tipo}` }, 1)
if (!texto.trim() && tipo !== 'enlace') salir({ error: 'La publicación no tiene texto.' }, 1)
if (tipo === 'enlace' && !/^https?:\/\//.test(link ?? '')) salir({ error: 'El enlace tiene que empezar por http:// o https://.' }, 1)
if (tipo === 'foto' && !imagen) salir({ error: 'El tipo es «foto» pero no hay imagen en la carpeta (portada.png).' }, 1)
if (!pagina) salir({ error: 'Falta «pagina»: el id de la página de Facebook (sale en GET /api/redes).' }, 1)

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }
const pedir = async (ruta, init = {}) => {
  const res = await fetch(`${base}${ruta}`, init)
  const datos = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(datos.error ?? `Hermit respondió ${res.status}`)
  return datos
}

try {
  // La foto viaja primero: la publicación la referencia por su `ref`.
  let foto
  if (tipo === 'foto') {
    const sube = await pedir('/api/redes/facebook/fotos', {
      method: 'POST',
      headers: { 'content-type': MIME[extname(imagen).toLowerCase()] ?? 'image/png' },
      body: readFileSync(imagen)
    })
    foto = sube.ref
  }
  // Hermit crea la publicación en la nube y devuelve su `ref`: es el que sigue la galería.
  const { ref } = await pedir('/api/redes/facebook/posts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tipo, texto, link, foto, cuando: new Date(cuando).toISOString(), pagina })
  })
  if (!ref) throw new Error('Hermit no devolvió el «ref» de la publicación: no se guardó nada.')
  // La marca de la etapa Entrega y el `ref` en el json: la galería sigue su estado real en la nube.
  guardar(join(en, 'programada.json'), JSON.stringify({ ref, tipo, pagina, cuando: new Date(cuando).toISOString(), ...(meta.paginaNombre ? { paginaNombre: meta.paginaNombre } : {}) }, null, 2))
  guardar(archivo, JSON.stringify({ ...meta, ref, cuando: new Date(cuando).toISOString() }, null, 2))
  salir({ ok: true, ref, tipo, pagina, cuando: new Date(cuando).toISOString(), imagen: imagen ? basename(imagen) : undefined })
} catch (e) {
  salir({ error: e instanceof Error ? e.message : String(e) }, 1)
}
