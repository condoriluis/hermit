// Deja la publicación de Facebook como BORRADOR en «Mis publicaciones» de Hermit: la escribe el agente
// (publicacion.json) y espera ahí hasta que alguien la programe eligiendo páginas — igual que un video
// espera en «Mis videos». La imagen se sube a la nube y queda en el borrador.
// Uso: node lista.mjs --en <carpeta>
// Responde con JSON por stdout: { ok, id, borrador } o { error }.
import { existsSync, readFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { guardar } from '../../video-base/scripts/disco.mjs'

const args = process.argv.slice(2)
const en = args[args.indexOf('--en') + 1]
const base = (process.env.HERMIT_URL ?? 'http://127.0.0.1:4848').replace(/\/+$/, '')
const salir = (datos, codigo = 0) => (console.log(JSON.stringify(datos)), process.exit(codigo))

if (!en) salir({ error: 'Falta --en <carpeta>' }, 1)

const archivo = join(en, 'publicacion.json')
if (!existsSync(archivo)) salir({ error: 'No hay publicacion.json en la carpeta: la skill lo escribe antes de dejarla lista.' }, 1)

let meta
try {
  meta = JSON.parse(readFileSync(archivo, 'utf8').replace(/^﻿/, ''))
} catch (e) {
  salir({ error: `publicacion.json no es un JSON válido: ${e.message}` }, 1)
}

const { texto = '', titulo = '', link, pagina: _pagina, tipo: tipoDicho } = meta
// La imagen: la del json o `portada.png`, la que genera la skill.
const imagen = [meta.imagen, 'portada.png', 'imagen.png'].filter(Boolean).map((n) => join(en, n)).find(existsSync)
const tipo = tipoDicho ?? (imagen ? 'foto' : link ? 'enlace' : 'texto')
if (!['texto', 'foto', 'enlace'].includes(tipo)) salir({ error: `tipo desconocido: ${tipo}` }, 1)
if (!texto.trim() && tipo !== 'enlace') salir({ error: 'La publicación no tiene texto.' }, 1)
if (tipo === 'enlace' && !/^https?:\/\//.test(link ?? '')) salir({ error: 'El enlace tiene que empezar por http:// o https://.' }, 1)
if (tipo === 'foto' && !imagen) salir({ error: 'El tipo es «foto» pero no hay imagen en la carpeta (portada.png).' }, 1)

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }
const pedir = async (ruta, init = {}) => {
  const res = await fetch(`${base}${ruta}`, init)
  const datos = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(datos.error ?? `Hermit respondió ${res.status}`)
  return datos
}

try {
  // La foto viaja primero: el borrador la referencia por su `ref`.
  let foto = null
  if (tipo === 'foto') {
    const sube = await pedir('/api/redes/facebook/fotos', {
      method: 'POST',
      headers: { 'content-type': MIME[extname(imagen).toLowerCase()] ?? 'image/png' },
      body: readFileSync(imagen)
    })
    foto = sube.ref
  }
  const { borrador } = await pedir('/api/redes/facebook/borradores', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      // El mismo hilo pisa su propio borrador: iterar la publicación no crea otra.
      hilo: basename(en),
      titulo: String(titulo || 'Publicación'),
      texto: texto.trim(),
      link: link?.trim() ? String(link).trim() : null,
      foto
    })
  })
  guardar(join(en, 'lista.json'), JSON.stringify({ ok: true, id: borrador.id, borrador: borrador.titulo }, null, 2))
  salir({ ok: true, id: borrador.id, borrador: borrador.titulo })
} catch (e) {
  salir({ error: e.message }, 1)
}
