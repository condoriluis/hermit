import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { cabeEnSuCaja, leerCaja, piezasDeTexto, tamQueCabe } from '../skills/video-reddit/plantilla/src/edicion.ts'
import { pythonDelSistema } from './medios.ts'

/*
 * La Historia narrada por escenas (issue 658): cada parte entra en su palabra con su propia imagen, nada se queda más de
 * 4 s igual, `--revisa` rechaza un video de un solo fondo o con una publicación inventada, todo texto se edita en el
 * Editor y los videos de antes se siguen haciendo igual. Los proyectos salen de `historia-narrada.prueba.json`, con una
 * transcripción inventada a tres palabras por segundo: nada baja, ni habla, ni renderiza.
 */

const SKILL = join(import.meta.dirname, '..', 'skills', 'video-reddit')
const HACER = join(SKILL, 'scripts', 'hacer.py')

type Mensaje = { de: string; texto: string; palabra?: string }
type Escena = {
  palabra: string
  trato: string
  material?: Record<string, unknown>[]
  dibujo?: string
  rotulo?: string
  frase?: string
  con?: string
  cifra?: string
  arriba?: string
  pie?: string
  mensajes?: Mensaje[]
}
type Historia = {
  guion: string
  hilo?: string
  post?: Record<string, string>
  escenas: { formato: string; origen: string; tono: string; portada_titulo: string; escenas: Escena[] }
}
type Nombre = 'vertical' | 'horizontal'
const historias = (): Record<Nombre, Historia> =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'historia-narrada.prueba.json'), 'utf8'))

/** Una carpeta con esos archivos, que se borra al terminar. */
function enProyecto<T>(archivos: Record<string, string>, hacer: (proyecto: string) => T): T {
  const proyecto = mkdtempSync(join(tmpdir(), 'hermit-narrada-'))
  try {
    for (const [nombre, texto] of Object.entries(archivos)) {
      mkdirSync(dirname(join(proyecto, nombre)), { recursive: true })
      writeFileSync(join(proyecto, nombre), texto)
    }
    return hacer(proyecto)
  } finally {
    rmSync(proyecto, { recursive: true, force: true })
  }
}

function archivosDe(h: Historia): Record<string, string> {
  const material = h.escenas.escenas.flatMap((e) => e.material ?? []).map((m) => String(m.foto ?? m.clip))
  return {
    'guion.md': h.guion,
    'fuentes/historia.md': 'Una historia de prueba.\n',
    'escenas.json': JSON.stringify(h.escenas),
    ...(h.post ? { 'post.json': JSON.stringify(h.post) } : {}),
    ...(h.hilo ? { 'fuentes/tema/post.md': h.hilo } : {}),
    ...Object.fromEntries(material.filter((m) => m.startsWith('fuentes/')).map((m) => [m, '']))
  }
}

function python(...args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', ...args], { encoding: 'utf8' })
  return { bien: r.status === 0, dicho: `${r.stdout}${r.stderr}`.replaceAll('\r\n', '\n'), salida: r.stdout }
}

const revisar = (archivos: Record<string, string>, ...mas: string[]) =>
  enProyecto(archivos, (p) => python(HACER, '--en', p, '--revisa', ...mas))

/** La historia con un cambio, revisada: lo que dice cuando algo falla. */
function rechaza(nombre: Nombre, cambio: (h: Historia, archivos: Record<string, string>) => void): string {
  const h = historias()[nombre]
  cambio(h, {})
  const archivos = archivosDe(h)
  cambio(h, archivos)
  const r = revisar(archivos)
  assert.equal(r.bien, false, r.dicho)
  assert.doesNotMatch(r.dicho, /Traceback/)
  return r.dicho
}

type Capa = { id: string; f0: number; f1: number; z: number; html: string; pieza: string; editable?: boolean }
type Edicion = {
  ancho: number
  alto: number
  duracion: number
  css: string
  clips: Capa[]
  videos: { id: string; f0: number; f1: number; src: string; desde: number; velocidad: number | null }[]
  js: string
  escenas: { nombre: string; f0: number; f1: number }[]
}
type Armada = { edicion: Edicion; t0: number[]; cambios: number[]; total: number; dichas: [number, string][] }

// Lo que `hacer.py` hace entre la transcripción y el render, sin voz ni medios.
const ARMAR = `
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1] + "/../video-base/scripts")
sys.path.insert(0, sys.argv[1] + "/components")
import escenas as E
from momentos import palabras_de, texto_guion, tiempos_de_escenas
from subtitulos import grupos_de_lineas, palabras_tiempo
p = Path(sys.argv[2])
datos = json.loads((p / "escenas.json").read_text(encoding="utf-8"))
ancho, alto = (1080, 1920) if datos["formato"] == "vertical" else (1920, 1080)
segmentos, t = [], float(sys.argv[3])
for frase in texto_guion(p).replace(". ", ".|").split("|"):
    n = len(frase.split())
    segmentos.append({"start": t, "end": t + n / 3, "text": frase})
    t += n / 3 + 0.2
dichas = []
for s in segmentos:
    ws = palabras_de(s["text"])
    dichas += [(s["start"] + (s["end"] - s["start"]) * i / len(ws), w) for i, w in enumerate(ws)]
lista = datos["escenas"]
escenas = E.con_tiempos(lista, tiempos_de_escenas(E.anclas(lista), segmentos, t), t)
estilo, medir = E.estilo_de_voz(datos["tono"], ancho, alto)
subs = grupos_de_lineas([(a, b, x.upper()) for a, b, x in palabras_tiempo(segmentos, 0.0)], estilo, medir, alto)
post = json.loads((p / "post.json").read_text(encoding="utf-8")) if (p / "post.json").exists() else None
(p / "src").mkdir()
E.armar(datos, escenas, [[p / (i.get("foto") or i["clip"]) for i in e.get("material") or []] for e in lista], p, ancho, alto, t,
        duracion=lambda _: 5.0, post=post, subs=subs)
print(json.dumps({"edicion": json.loads((p / "src" / "edicion.json").read_text(encoding="utf-8")), "t0": [e["t0"] for e in escenas],
                  "cambios": E.cambios(escenas), "total": t, "dichas": dichas}))
`
const armar = (h: Historia, silencio = 0.2): Armada =>
  enProyecto({ ...archivosDe(h), 'armar.py': ARMAR }, (p) => {
    const r = python(join(p, 'armar.py'), SKILL, p, String(silencio))
    assert.ok(r.bien, r.dicho)
    return JSON.parse(r.salida)
  })

const normal = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9 ]/g, '')
    .trim()

for (const formato of ['vertical', 'horizontal'] as const) {
  test(`Historia narrada en ${formato}: cada escena entra en su palabra, en orden y con su propia imagen`, () => {
    const h = historias()[formato]
    assert.match(revisar(archivosDe(h)).dicho, /✓ revisión/)
    const { edicion, t0, dichas, total } = armar(h)
    assert.deepEqual([edicion.ancho, edicion.alto], formato === 'vertical' ? [1080, 1920] : [1920, 1080])
    assert.equal(edicion.escenas.length, h.escenas.escenas.length)
    for (const [k, e] of h.escenas.escenas.entries()) {
      assert.equal(edicion.escenas[k].f0, Math.round(t0[k] * 30), e.palabra)
      if (k) assert.ok(t0[k] > t0[k - 1])
      // En el segundo en que entra, la voz dice su primera palabra.
      const dice = dichas.filter(([t]) => t <= t0[k] + 1e-6).at(-1)?.[1]
      if (k) assert.equal(dice, normal(e.palabra).split(' ')[0])
    }
    // Cada momento del video tiene un fondo, y cada escena, el suyo: ninguno dura el video entero.
    const fondos = [
      ...edicion.clips.filter((c) => ['adorno', 'material'].includes(c.pieza)),
      ...edicion.videos.map((v) => ({ ...v, html: v.src }))
    ]
    for (let f = 0; f < Math.round(total * 30); f++)
      assert.ok(
        fondos.some((c) => c.f0 <= f && f < c.f1),
        `cuadro ${f} vacío`
      )
    for (const c of fondos) assert.ok((c.f1 - c.f0) / 30 < total / 2, c.html.slice(0, 80))
  })

  test(`Historia narrada en ${formato}: algo cambia a la vista cada 4 segundos como mucho`, () => {
    const { edicion, cambios, total } = armar(historias()[formato])
    const marcas = [...cambios, total]
    assert.equal(marcas[0], 0)
    for (let i = 1; i < marcas.length; i++)
      assert.ok(marcas[i] - marcas[i - 1] <= 4, `de ${marcas[i - 1]} a ${marcas[i]}`)
    // Y es verdad en la edición: en cada uno de esos segundos arranca una capa o una animación.
    const empiezan = new Set([
      ...[...edicion.clips, ...edicion.videos].map((c) => c.f0),
      ...[...edicion.js.matchAll(/,([\d.]+)\);$/gm)].map((m) => Math.round(Number(m[1]) * 30))
    ])
    for (const t of cambios) assert.ok(empiezan.has(Math.round(t * 30)), `nada empieza en ${t}`)
  })

  test(`Historia narrada en ${formato}: cada texto de escena, tarjeta y subtítulo se edita, y cabe en su caja`, () => {
    const h = historias()[formato]
    const { edicion } = armar(h)
    const editables = edicion.clips.filter((c) => c.editable)
    const textos = editables.flatMap((c) => piezasDeTexto(c.html))
    for (const e of h.escenas.escenas) {
      const suyos = [e.rotulo, e.frase, e.con, e.cifra, e.arriba, e.pie, ...(e.mensajes ?? []).map((m) => m.texto)]
      for (const t of suyos) if (t) assert.ok(textos.includes(t), `«${t}» no se edita`)
    }
    if (h.post) assert.ok(textos.includes(h.post.titulo))
    assert.ok(editables.filter((c) => c.pieza === 'subtitulo').length > 10)
    for (const c of edicion.clips)
      if (piezasDeTexto(c.html).length) assert.ok(c.editable, `${c.pieza}: ${c.html.slice(0, 90)}`)
    // Los subtítulos se parten midiendo con su letra de verdad (`grupos_de_lineas`): aquí, lo demás.
    for (const c of editables.filter((c) => c.pieza !== 'subtitulo'))
      for (const m of c.html.matchAll(/<(div|span)\b([^>]*data-caja="([^"]+)"[^>]*)>((?:(?!<\/?div).)*)/g)) {
        const caja = leerCaja(m[3])
        const tam = Number(/font-size:([\d.]+)px/.exec(m[2])?.[1] ?? caja?.tam)
        const texto = m[4].replace(/<[^>]+>/g, '')
        // La letra con que sale es la misma que volvería a medir la plantilla.
        assert.ok(caja && cabeEnSuCaja(texto, caja) && Math.abs(tamQueCabe(texto, caja) - tam) <= 1, m[0].slice(0, 200))
      }
    const sinCaja = editables.filter((c) => !c.html.includes('data-caja='))
    assert.deepEqual(sinCaja, [])
  })
}

/** Las capas de encima de una escena, con el cuadro en que su fondo termina de tapar a la anterior. */
function encimas(edicion: Edicion) {
  const entradas = new Map(
    [
      ...edicion.js.matchAll(
        /fromTo\("#([\w-]+)",\{(?:clipPath|opacity)[^}]*\},\{[^}]*duration:([\d.]+),ease:"power2\.inOut"[^}]*\},([\d.]+)\)/g
      )
    ].map((m) => [m[1], Math.round((Number(m[2]) + Number(m[3])) * 30)])
  )
  return edicion.clips
    .filter((c) => c.z >= 10 && c.z < 1500 && !entradas.has(c.id))
    .map((c) => {
      const k = Math.floor((c.z - 10) / 20)
      const fondo = [...edicion.clips, ...edicion.videos].find(
        (f) => entradas.has(f.id) && f.f0 === edicion.escenas[k].f0
      )
      return { ...c, k, tapado: fondo ? (entradas.get(fondo.id) as number) : edicion.escenas[k].f0 }
    })
}

test('Historia narrada: nada de una escena se ve antes de que su fondo tape a la anterior, en ningún tono', () => {
  for (const formato of ['vertical', 'horizontal'] as const)
    for (const tono of ['noche', 'hogar', 'frio', 'papel', 'calle']) {
      const h = historias()[formato]
      h.escenas.tono = tono
      const { edicion } = armar(h)
      const sueltas = encimas(edicion)
      assert.ok(sueltas.filter((c) => c.tapado > edicion.escenas[c.k].f0).length >= 5, `${formato} ${tono}`)
      for (const c of sueltas)
        assert.ok(c.f0 >= c.tapado, `${formato} ${tono}: ${c.f0} < ${c.tapado} ${c.html.slice(0, 90)}`)
    }
})

test('Historia narrada: mientras entra una escena, debajo sigue la anterior y no un hueco', () => {
  // Con varios silencios al empezar: el corte cae en distinta parte del cuadro y el redondeo no abre un hueco.
  for (const [formato, silencio] of [0.2, 0.21, 0.22, 0.25].flatMap(
    (s) =>
      [
        ['vertical', s],
        ['horizontal', s]
      ] as const
  )) {
    const { edicion } = armar(historias()[formato], silencio)
    const fondos = [
      ...edicion.clips.filter((c) => ['adorno', 'material'].includes(c.pieza)),
      ...edicion.videos.map((v) => ({ ...v, html: v.src }))
    ]
    for (const [k, e] of edicion.escenas.entries())
      if (k)
        assert.ok(
          fondos.some((c) => c.f0 < e.f0 && c.f1 >= e.f0 + 9),
          `${formato}: nada bajo la entrada de la escena ${k + 1}`
        )
  }
})

test('Historia narrada: el primer cuadro ya trae su imagen, sea lo que sea lo que abre', () => {
  for (const formato of ['vertical', 'horizontal'] as const)
    for (const e of historias()[formato].escenas.escenas) {
      if (e.trato === 'giro') continue
      const h = historias()[formato]
      delete h.post
      h.escenas.origen = 'ficcion'
      h.escenas.escenas[0] = { ...e, palabra: h.escenas.escenas[0].palabra }
      h.escenas.escenas[0].mensajes = e.mensajes?.map(({ de, texto }) => ({ de, texto }))
      const { edicion } = armar(h)
      const primera = edicion.clips.filter((c) => c.z >= 10 && c.z < 30)
      assert.ok(primera.length + edicion.videos.length > 0)
      for (const c of primera.filter((c) => c.pieza !== 'velo' && c.f0 < 9)) assert.equal(c.f0, 0, c.html.slice(0, 90))
      // Ni aparece de la nada: ninguna de sus piezas arranca invisible.
      for (const m of edicion.js.matchAll(/fromTo\("#([\w-]+)[^"]*",\{[^}]*opacity:0[^}]*\}.*,([\d.]+)\);$/gm))
        if (Number(m[2]) < 0.1) assert.ok(!primera.some((c) => c.html.includes(`"${m[1]}"`)), `${e.trato}: ${m[0]}`)
    }
})

test('Historia narrada: el chat crece con sus mensajes, y mientras llega la respuesta se está escribiendo', () => {
  const { edicion } = armar(historias().vertical)
  const chat = edicion.clips.find((c) => c.html.includes('hn-chat-lista'))
  assert.ok(chat)
  const globos = [...chat.html.matchAll(/<div class="hn-b [^>]*>/g)].map((m) => m[0])
  // Ninguno ocupa sitio hasta que llega.
  for (const g of globos) {
    assert.match(g, /display:none/)
    const id = /id="([^"]+)"/.exec(g)?.[1]
    assert.match(edicion.js, new RegExp(`tl\\.set\\("#${id}",\\{display:"(block|flex)"\\}`))
  }
  assert.ok(globos.some((g) => g.includes('hn-escribe')))
})

/** El contraste de dos colores `#rrggbb` (WCAG). */
function contraste(a: string, b: string): number {
  const luz = (c: string) => {
    const [r, g, z] = [1, 3, 5]
      .map((i) => Number.parseInt(c.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * z
  }
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('Historia narrada: los rótulos y la portada se leen sobre cualquier imagen, en los cinco tonos', () => {
  for (const tono of ['noche', 'hogar', 'frio', 'papel', 'calle']) {
    const h = historias().vertical
    h.escenas.tono = tono
    const { css } = armar(h).edicion
    const valor = (v: string): string => {
      const nombre = /^var\((--[\w-]+)\)$/.exec(v)?.[1]
      if (nombre) return valor(new RegExp(`${nombre}:([^;}]+)`).exec(css)?.[1] ?? '')
      return v === '#fff' ? '#ffffff' : v
    }
    // El color y la base de un selector, con lo último que se escribió sobre él.
    const de = (selectores: string[], que: string) =>
      valor(
        [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
          .filter((m) => m[1].split(',').some((s) => selectores.includes(s.trim())))
          .map((m) => new RegExp(`(?:^|[\\s;])${que}: ([^;]+);`).exec(m[2])?.[1])
          .filter((x) => x)
          .at(-1) ?? ''
      )
    const grupos = [
      [`.hn-rotulo.t-${tono} > div`],
      ['.hn-titular span', `.hn-titular.t-${tono} span:not(.fuerte)`],
      ['.hn-titular span.fuerte']
    ]
    for (const g of grupos) {
      const [letra, base] = [de(g, 'color'), de(g, 'background')]
      // Una base entera (`#rrggbb`), no un velo: lo de detrás no cambia el contraste.
      assert.match(base, /^#[0-9a-f]{6}$/i, `${tono} ${g.at(-1)}: ${base}`)
      assert.ok(contraste(letra, base) >= 4, `${tono} ${g.at(-1)}: ${letra} sobre ${base}, ${contraste(letra, base)}`)
    }
  }
})

test('Historia narrada: la portada sale del gancho o del giro, con el título en su sitio y no de letra chica', () => {
  const codigo = `
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1] + "/components")
import portada as P
h = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
v = h["vertical"]["escenas"]["escenas"]
sin_gancho = [{"trato": "mensaje"}, {"trato": "lugar", "dibujo": "calle"}, {"trato": "giro"}, {"trato": "persona", "dibujo": "mesa"}]
fuera = {"elige": [P.elegir(v), P.elegir(sin_gancho), P.elegir([*sin_gancho[:2], {"trato": "giro", "material": [{"foto": "x"}]}])], "titulos": []}
for f in P.TITULO:
    for tono in ("noche", "hogar", "frio", "papel", "calle"):
        for t in ("Cancelé su boda", "El vecino del cuarto", "Nadie me creyó nunca más"):
            fuera["titulos"].append([f, tono, t, *P.renglones(t, tono, f)])
datos = h["vertical"]["escenas"]
fuera["pagina"] = P.pagina(datos, 0, None, "vertical", Path(sys.argv[1]) / "../video-base/assets/fonts")
print(json.dumps(fuera))
`
  const r = enProyecto({ 'portada.py': codigo }, (p) =>
    python(join(p, 'portada.py'), SKILL, join(import.meta.dirname, 'historia-narrada.prueba.json'))
  )
  assert.ok(r.bien, r.dicho)
  const { elige, titulos, pagina } = JSON.parse(r.salida)
  // El gancho; sin imagen en él, lo que se ve tras el giro; y el giro mismo si trae su foto.
  assert.deepEqual(elige, [0, 3, 2])
  for (const [f, tono, t, lineas, letra] of titulos as [string, string, string, string[], number][]) {
    assert.equal(lineas.join(' '), t)
    assert.ok(letra >= (f === 'vertical' ? 70 : 55), `${f} ${tono} «${t}»: ${letra} px`)
  }
  assert.match(pagina, /hn-titular t-hogar" style="left:120px;top:310px/)
})

test('Historia narrada: con `monetizar`, un guion corto avisa y un valor raro no pasa', () => {
  const h = historias().vertical
  Object.assign(h.escenas, { monetizar: true })
  const aviso = revisar(archivosDe(h))
  assert.ok(aviso.bien, aviso.dicho)
  assert.match(aviso.dicho, /Aviso: el guion narra \d+ palabras; para durar de 65 a 90 s/)
  Object.assign(h.escenas, { monetizar: 'sí' })
  assert.match(revisar(archivosDe(h)).dicho, /`monetizar` es true/)
})

test('Historia narrada: `--revisa` rechaza un solo fondo y dice lo que falta', () => {
  // El proyecto que antes pasaba: una voz sobre un clip en bucle y una publicación inventada.
  const antes = revisar({
    'guion.md': 'Descubrí el secreto de mi jefe y nadie me creyó.\n',
    'post.json': JSON.stringify({ titulo: 'Descubrí el secreto de mi jefe', votos: '14.2k' }),
    'material.json': '{"fondo": "mixkit:9024"}',
    'fuentes/voz/voz.wav': ''
  })
  assert.equal(antes.bien, false)
  assert.match(antes.dicho, /"trato": "giro", "frase": "La firma era la mía"/)
  assert.match(antes.dicho, /falta escenas\.json.*un solo fondo.*su propia escena/i)
  // Todas las escenas sobre lo mismo.
  const uno = rechaza('vertical', (h) => {
    h.escenas.escenas = h.escenas.escenas.map((e) => ({ palabra: e.palabra, trato: 'lugar', dibujo: 'mesa' }))
  })
  assert.match(uno, /un solo fondo: cada parte lleva su propia escena/)
  assert.match(uno, /falta el giro/)
  // Con más de uno, pero casi todo el tiempo el mismo.
  const casi = rechaza('vertical', (h) => {
    for (const e of h.escenas.escenas) {
      if (!['lugar', 'persona', 'objeto'].includes(e.trato)) continue
      delete e.dibujo
      delete (e as { personas?: unknown }).personas
      delete (e as { pose?: unknown }).pose
      e.material = [
        { foto: 'mismo.png', origen: 'usuario' },
        { foto: 'mismo.png', origen: 'usuario', foco: [0.2, 0.2] }
      ]
    }
  })
  assert.match(casi, /mismo\.png/)
  // La misma foto detrás de cada chat, cifra y giro también es un solo fondo.
  const detras = rechaza('vertical', (h) => {
    for (const k of [0, 2, 4, 6, 8]) {
      const e = h.escenas.escenas[k]
      delete e.dibujo
      delete (e as { personas?: unknown }).personas
      delete (e as { pose?: unknown }).pose
      e.material = [{ foto: 'fuentes/material/salon.png', origen: 'usuario' }]
    }
    h.escenas.escenas[7] = { palabra: 'Llamé al salón', trato: 'lugar', dibujo: 'calle' }
  })
  assert.match(detras, /salon\.png» se ve .* es casi un solo fondo/)
})

test('Historia narrada: `--revisa` dice todo lo que falla de una vez', () => {
  const dicho = rechaza('vertical', (h) => {
    h.escenas.tono = 'viral'
    h.escenas.portada_titulo = 'Boda'
    h.escenas.escenas[1].palabra = 'algo que no se dice'
    h.escenas.escenas[2].dibujo = 'espada'
    h.escenas.escenas[4].mensajes = [{ de: 'julia', texto: 'Hola' }]
    h.escenas.escenas[5].frase = 'La otorrinolaringologíaotorrinolaringología'
  })
  for (const que of [
    /`tono`/,
    /portada_titulo/,
    /escena 2 .*no dice «algo que no se dice»/,
    /escena 3 .*dibujo/,
    /mensaje 1: `de`/,
    /`frase` no cabe/
  ])
    assert.match(dicho, que)
  assert.match(
    rechaza('vertical', (h) => h.escenas.escenas.splice(1, 4)),
    /lo mismo en pantalla unos \d+ s; el tope es 8/
  )
  assert.match(
    rechaza('vertical', (h) => {
      h.escenas.escenas[7].material = [{ foto: 'fuentes/material/salon.png' }]
    }),
    /dice su `origen`/
  )
})

test('Historia narrada: la tarjeta del hilo solo sale con un hilo real y completo, y nunca leído tal cual', () => {
  const real = historias().horizontal
  assert.ok(
    armar(real).edicion.clips.some((c) => c.html.includes('reddit-card') && c.html.includes('u/cuenta_de_prueba'))
  )
  // Sin hilo no hay tarjeta: abre su escena más fuerte.
  assert.ok(!armar(historias().vertical).edicion.clips.some((c) => c.html.includes('reddit-card')))
  assert.match(
    rechaza('vertical', (h) => {
      h.post = real.post
    }),
    /publicación inventada no se enseña como real/
  )
  const incompleto = rechaza('horizontal', (h) => {
    h.post = { ...real.post, votos: '', enlace: '' }
  })
  assert.match(incompleto, /falta votos, enlace.*nada se inventa/)
  assert.match(
    rechaza('horizontal', (h) => {
      h.hilo = h.guion
    }),
    /lee el hilo tal cual/
  )
})

test('Historia narrada: un video de antes, con un solo fondo, sale igual que siempre', () => {
  const codigo = `
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1] + "/components")
import director
p = Path(sys.argv[2])
for ancho, alto in ((1080, 1920), (1920, 1080)):
    director.armar({"titulo": "Mi jefe", "subreddit": "r/Prueba", "autor": "u/ana", "tiempo": "hace 4 h", "votos": "12", "comentarios": "3"},
                   "fondo.mp4", 4.0, p, ancho, alto, 10.0, subs=[[(0.2, 0.6, "UNA"), (0.6, 1.0, "PRUEBA")], [(4.0, 4.6, "SIGUE")]], t_tarjeta=3.0)
    sys.stdout.write((p / "src" / "edicion.json").read_text(encoding="utf-8"))
`
  const { salida, bien, dicho } = enProyecto({ 'antes.py': codigo, 'src/x': '' }, (p) =>
    python(join(p, 'antes.py'), SKILL, p)
  )
  assert.ok(bien, dicho)
  assert.equal(
    createHash('sha1').update(salida.replaceAll('\r\n', '\n')).digest('hex'),
    '0b6c717832a7058d46fc8923a2387dce473497a0'
  )
  // Y `hacer.py` lo reconoce por su edición: se vuelve a montar por el camino de antes, sin pedirle escenas.
  const viejo = {
    'guion.md': 'Una prueba que sigue.\n',
    'post.json': '{"titulo": "Mi jefe"}',
    'material.json': '{"fondo": "mixkit:9024"}',
    'fuentes/voz/voz.wav': '',
    'src/edicion.json': JSON.stringify({ videos: [{ id: 'v1', f0: 0, f1: 90, src: 'fondo.mp4', pieza: 'fondo' }] })
  }
  const r = revisar(viejo)
  assert.ok(r.bien, r.dicho)
})
