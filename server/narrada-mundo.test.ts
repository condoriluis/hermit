import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { cabeEnSuCaja, leerCaja, piezasDeTexto, tamQueCabe } from '../skills/video-reddit/plantilla/src/edicion.ts'
import { chromiumDelSistema } from './chromium.ts'
import { pythonDelSistema } from './medios.ts'

/*
 * La Historia narrada con su mundo (issue 722): los mismos personajes y lugares de principio a fin, una versión larga con
 * capítulos, aperturas y órdenes que no se repiten, la ficción dicha en pantalla y en la descripción, y un sonido hecho
 * para cada tono. Los proyectos de antes, sin `mundo`, dan la misma edición byte por byte. Los proyectos de prueba son los
 * de `pruebas-narrada/`; aquí nada baja, ni habla, ni renderiza.
 */

const SKILL = join(import.meta.dirname, '..', 'skills', 'video-reddit')
const PRUEBAS = join(import.meta.dirname, 'pruebas-narrada')
const HACER = join(SKILL, 'scripts', 'hacer.py')

// Los videos de antes medían sus letras con Pillow; sin ella las estiman, y su edición es otra.
const sinPillow = spawnSync(pythonDelSistema(), ['-I', '-c', 'import PIL']).status !== 0 && 'sin Python con Pillow'
const sinNumpy = spawnSync(pythonDelSistema(), ['-I', '-c', 'import numpy']).status !== 0 && 'sin Python con numpy'

type Quien = { es: string; donde?: string; junto?: string; hace?: string; en?: string }
type Escena = Record<string, unknown> & { palabra: string; trato: string; quien?: Quien[] }
type Datos = Record<string, unknown> & {
  formato: string
  tono: string
  origen: string
  mundo: { personajes: Record<string, Record<string, unknown>> }
  escenas: Escena[]
}
type Cual = 'corta' | 'larga'

const lee = (cual: Cual) => JSON.parse(readFileSync(join(PRUEBAS, cual, 'escenas.json'), 'utf8')) as Datos

function python(...args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })
  return { bien: r.status === 0, dicho: `${r.stdout}${r.stderr}`.replaceAll('\r\n', '\n'), salida: r.stdout }
}

function enCarpeta<T>(hacer: (carpeta: string) => T): T {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-mundo-'))
  try {
    return hacer(carpeta)
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
}

/** Una de las historias de prueba en `carpeta/nombre`, con un cambio. */
function poner(carpeta: string, cual: Cual, cambio: (d: Datos) => void = () => {}, nombre: string = cual): string {
  const p = join(carpeta, nombre)
  cpSync(join(PRUEBAS, cual), p, { recursive: true })
  const d = lee(cual)
  cambio(d)
  writeFileSync(join(p, 'escenas.json'), JSON.stringify(d))
  return p
}

function rechaza(cual: Cual, cambio: (d: Datos) => void): string {
  return enCarpeta((c) => {
    const r = python(HACER, '--en', poner(c, cual, cambio), '--revisa')
    assert.equal(r.bien, false, r.dicho)
    assert.doesNotMatch(r.dicho, /Traceback/)
    return r.dicho
  })
}

type Capa = { id: string; f0: number; f1: number; z: number; html: string; pieza: string; editable?: boolean }
type Edicion = { duracion: number; ancho: number; css: string; clips: Capa[]; js: string; mundo?: boolean }
type Armada = {
  edicion: Edicion
  escenas: { trato: string; t0: number; t1: number; palabra: string }[]
  total: number
  cambios: number[]
  tomas: {
    t: number
    t1: number
    como: string
    plano: string
    x: number
    y: number
    z: number
    foco: number[]
    tramo: number
    gente: [boolean, number, number][]
  }[]
  eventos: [number, string, number][]
}

// Lo que `hacer.py` hace entre la transcripción y el render, con los tiempos estimados del guion.
const ARMAR = `
import json, sys
from pathlib import Path
skill, p, formato = sys.argv[1:4]
for d in ("/../video-base/scripts", "/components", "/scripts"):
    sys.path.insert(0, skill + d)
import hacer_relato as H, relato as R, sonidos
from momentos import texto_guion
from subtitulos import grupos_de_lineas
p = Path(p)
datos = json.loads((p / "escenas.json").read_text(encoding="utf-8"))
ancho, alto = H.FORMATOS[formato]
texto = texto_guion(p)
plan, malos = H.estimado(datos, texto, ancho, alto)
assert not malos, malos
estilo, medir = R.estilo_de_voz(datos["tono"], ancho, alto)
subs = grupos_de_lineas([(k / H.VOZ, (k + 1) / H.VOZ, w) for k, w in enumerate(texto.split())], estilo, medir, alto)
(p / "src").mkdir(exist_ok=True)
R.armar(plan, [[] for _ in plan.escenas], p, subs=subs, audio=None)
def gente(t, c):
    todos = [(q["es"], R.sitio_de(t.en, q, c["hay"])[0]) for q in c["hay"]]
    ven = [todos[k][0] for k in range(min(2, len(todos)))] if c.get("ve") == "todos" else [c.get("ve")]
    medio = 60 if c["plano"] == "rostro" else 100  # de cerca basta la cara
    return [(n in ven, x - medio, x + medio) for n, x in todos]
print(json.dumps({"edicion": json.loads((p / "src" / "edicion.json").read_text(encoding="utf-8")), "total": plan.total, "cambios": plan.cambios(),
    "escenas": [{k: e[k] for k in ("trato", "t0", "t1", "palabra")} for e in plan.escenas],
    "tomas": [{**{k: c[k] for k in ("t", "t1", "como", "plano", "x", "y", "z", "foco")}, "tramo": i, "gente": gente(t, c)} for i, t in enumerate(plan.tramos) for c in t.tomas], "eventos": sonidos.eventos(plan)}))
`
function armar(cual: Cual, formato = lee(cual).formato, cambio: (d: Datos) => void = () => {}): Armada {
  return enCarpeta((c) => {
    const p = poner(c, cual, cambio)
    writeFileSync(join(c, 'armar.py'), ARMAR)
    const r = python(join(c, 'armar.py'), SKILL, p, formato)
    assert.ok(r.bien, r.dicho)
    return JSON.parse(r.salida)
  })
}
const armadas = new Map<string, Armada>()
/** Las cuatro armadas sin cambios: cada historia en cada formato, una sola vez. */
function de(cual: Cual, formato: string): Armada {
  const clave = `${cual} ${formato}`
  if (!armadas.has(clave)) armadas.set(clave, armar(cual, formato))
  return armadas.get(clave) as Armada
}
const TODAS = (['corta', 'larga'] as const).flatMap((c) => ['vertical', 'horizontal'].map((f) => [c, f] as const))

test('en el primer cuadro de cada escenario la cámara y la gente ya están en su sitio', () => {
  for (const [cual, formato] of TODAS) {
    const { edicion } = de(cual, formato)
    const planos = [...edicion.js.matchAll(/tl\.(?:fromTo|set)\("#(m\d+)(?:p\d+|g\d+-pos)",.*?,([\d.]+)\);/g)]
    const primero = new Map<string, number>()
    for (const [, m, t] of planos) primero.set(m, Math.min(primero.get(m) ?? 1e9, Number(t)))
    assert.ok(primero.size > 5)
    for (const c of edicion.clips) {
      const m = /id="(m\d+)"/.exec(c.html)?.[1]
      const t = m && primero.get(m)
      if (t !== undefined && t !== '')
        assert.ok(t <= c.f0 / 30, `${cual} ${formato}: ${m} entra en ${c.f0 / 30} y se coloca en ${t}`)
    }
  }
})

test('ningún sonido se lleva a otro por el nombre al copiarse al proyecto', { skip: sinNumpy }, () => {
  enCarpeta((c) => {
    writeFileSync(
      join(c, 'suena.py'),
      ARMAR.replace(
        /subs = [\s\S]*/,
        "cues, _ = sonidos.de(plan, Path(sys.argv[2]) / 'kit', False)\nprint(json.dumps(sorted({Path(a).stem for _, a, _ in cues})))"
      )
    )
    const r = python(join(c, 'suena.py'), SKILL, poner(c, 'larga'), 'horizontal')
    assert.ok(r.bien, r.dicho)
    const nombres = JSON.parse(r.salida) as string[]
    assert.ok(nombres.length > 60)
    // `a_public` borra las copias viejas con `<nombre>-*.wav`.
    assert.deepEqual(
      nombres.filter((n) => nombres.some((m) => n !== m && n.startsWith(`${m}-`))),
      []
    )
  })
})

for (const [cual, formato] of TODAS) {
  test(`historia ${cual} en ${formato}: pasa la revisión y algo cambia a la vista cada pocos segundos`, () => {
    enCarpeta((c) => {
      const r = python(HACER, '--en', poner(c, cual), '--revisa', '--formato', formato)
      assert.ok(r.bien, r.dicho)
      assert.match(readFileSync(join(c, cual, 'descripcion.txt'), 'utf8'), /Historia de ficción/)
      assert.equal(existsSync(join(c, cual, 'capitulos.txt')), cual === 'larga')
    })
    const { cambios, total } = de(cual, formato)
    const marcas = [...cambios.filter((t) => t < total), total]
    const quietos = marcas.slice(1).map((t, k) => t - marcas[k])
    assert.ok(Math.max(...quietos) <= 6.5, `lo más quieto dura ${Math.max(...quietos).toFixed(1)} s`)
  })

  test(`historia ${cual} en ${formato}: todo texto se edita y cabe en su caja`, () => {
    const { edicion } = de(cual, formato)
    assert.equal(edicion.mundo, true)
    let vistos = 0
    for (const capa of edicion.clips) {
      if (!piezasDeTexto(capa.html).length) continue
      assert.equal(capa.editable, true, `${capa.pieza}: ${capa.html.slice(0, 90)}`)
      if (capa.pieza === 'subtitulo') continue // se parten midiendo con su letra de verdad (`grupos_de_lineas`)
      for (const m of capa.html.matchAll(/<(div|p|span)\b([^>]*data-caja="([^"]+)"[^>]*)>((?:(?!<\/?(?:div|p)).)*)/g)) {
        const caja = leerCaja(m[3])
        const tam = Number(/font-size:([\d.]+)px/.exec(m[2])?.[1])
        const texto = m[4].replace(/<[^>]+>/g, '')
        vistos++
        // La letra con que sale es la misma que volvería a medir la plantilla al editarlo.
        assert.ok(caja && cabeEnSuCaja(texto, caja) && Math.abs(tamQueCabe(texto, caja) - tam) <= 1, m[0].slice(0, 200))
      }
    }
    assert.ok(vistos >= 7, `solo ${vistos} textos con su caja`)
  })

  test(`historia ${cual} en ${formato}: la cámara no sale del escenario ni salta entre dos encuadres casi iguales`, () => {
    const { tomas } = de(cual, formato)
    const [w, h] = formato === 'vertical' ? [1080, 1920] : [1920, 1080]
    for (const t of tomas) {
      const [fx, fy] = t.foco
      assert.ok(t.x - fx / t.z >= -151 && t.x + (w - fx) / t.z <= 2951, `en ${t.t.toFixed(1)} s se sale por un lado`)
      assert.ok(
        t.y - fy / t.z >= -221 && t.y + (h - fy) / t.z <= 2731,
        `en ${t.t.toFixed(1)} s se sale por arriba o por abajo`
      )
      // De quien la cámara mira, y de los dos que salen juntos, nadie queda partido por el borde.
      for (const [ve, x0, x1] of t.gente) {
        const [a, b] = [t.x - fx / t.z, t.x + (w - fx) / t.z]
        if (ve) assert.ok(x0 >= a - 45 && x1 <= b + 45, `en ${t.t.toFixed(1)} s alguien queda cortado por el borde`)
      }
    }
    tomas.forEach((t, k) => {
      const a = tomas[k - 1]
      if (!a || a.tramo !== t.tramo || t.como !== 'corte') return
      const cambia = Math.max(t.z / a.z, a.z / t.z) >= 1.3 || Math.hypot(t.x - a.x, t.y - a.y) * t.z >= 420
      assert.ok(cambia, `en ${t.t.toFixed(1)} s hay un corte entre dos encuadres iguales`)
    })
  })
}

test('una historia de ficción lo dice en el primer cuadro y en el último, y una del usuario no', () => {
  for (const [cual, formato] of TODAS) {
    const { edicion } = de(cual, formato)
    const dice = edicion.clips.filter((c) => c.html.includes('Historia de ficción'))
    assert.ok(dice.some((c) => c.f0 === 0))
    assert.ok(dice.some((c) => c.f1 === edicion.duracion && c.f1 - c.f0 >= 60))
  }
  const suya = armar('corta', 'vertical', (d) => {
    d.origen = 'usuario'
  })
  assert.ok(!suya.edicion.clips.some((c) => c.html.includes('ficción')))
})

test('la larga no es la corta estirada: capítulos, giros, lugares y tratamientos', () => {
  const d = lee('larga')
  const { escenas, total } = de('larga', 'horizontal')
  assert.ok(total >= 480 && total <= 720, `${total} s`)
  const cuenta = (t: string) => escenas.filter((e) => e.trato === t)
  assert.ok(cuenta('capitulo').length >= 4)
  assert.ok(cuenta('giro').length >= 2 && (cuenta('giro').at(-1)?.t0 ?? 0) > total * 0.6)
  assert.ok(new Set(d.escenas.map((e) => e.en).filter(Boolean)).size >= 7)
  enCarpeta((c) => {
    const p = poner(c, 'larga')
    assert.ok(python(HACER, '--en', p, '--revisa').bien)
    const lineas = readFileSync(join(p, 'capitulos.txt'), 'utf8').trim().split('\n')
    assert.match(lineas[0], /^0:00 /)
    assert.equal(lineas.length, cuenta('capitulo').length + 1)
    assert.ok(readFileSync(join(p, 'descripcion.txt'), 'utf8').includes(lineas.join('\n')))
  })
})

test('la larga se rechaza si es la corta estirada: sin capítulos, sin giros al final o siempre en el mismo sitio', () => {
  assert.match(
    rechaza('corta', (d) => {
      d.version = 'larga'
    }),
    /203 palabras|palabras son unos .* la versión larga/
  )
  assert.match(
    rechaza('larga', (d) => {
      for (const e of d.escenas) {
        if (e.trato !== 'capitulo') continue
        e.trato = 'lugar'
        delete e.titulo
      }
    }),
    /va por capítulos/
  )
  assert.match(
    rechaza('larga', (d) => {
      for (const e of d.escenas) if (e.en) e.en = 'deposito'
      for (const e of d.escenas) for (const q of e.quien ?? []) if (q.en) q.en = 'deposito'
      for (const e of d.escenas) {
        for (const clave of ['mira', 'planos', 'tren', 'puerta', 'luces', 'hora']) delete e[clave]
        for (const q of e.quien ?? []) {
          delete q.donde
          delete q.hace
        }
      }
    }),
    /pasa en 1 sitio/
  )
})

test('nunca van dos pantallas para leer seguidas', () => {
  const dicho = rechaza('corta', (d) => {
    const k = d.escenas.findIndex((e) => e.trato === 'cifra')
    Object.assign(d.escenas[k + 1], { trato: 'giro', frase: 'Otra frase' })
  })
  assert.match(dicho, /dos pantallas para leer/)
})

test('lo que no existe se dice con las opciones que hay, todo de una vez y sin un error de Python', () => {
  const dicho = rechaza('corta', (d) => {
    d.escenas[0].en = 'castillo'
    d.escenas[2].quien = [{ es: 'Nadie', donde: 'centro' }]
    d.escenas[7].quien = [{ es: 'Elena niña', donde: 'tejado' }]
    d.escenas[8].cifra = 'las once'
    d.mundo.personajes.Abuela.pelo = 'azul'
  })
  assert.match(dicho, /«castillo» no existe: hay salon/)
  assert.match(dicho, /«Nadie» no está en `mundo\.personajes`/)
  assert.match(dicho, /no hay un sitio «tejado»: hay /)
  assert.match(dicho, /el reloj lleva una hora/)
  assert.match(dicho, /`pelo` es corto, largo/)
  for (const roto of [
    '{',
    '[]',
    '{"mundo": 3, "escenas": [3]}',
    '{"mundo": {}, "escenas": {}}',
    '{"mundo": {"personajes": {"A": 1}}, "escenas": [{"trato": []}]}'
  ])
    enCarpeta((c) => {
      const p = poner(c, 'corta')
      mkdirSync(join(p, 'src'))
      writeFileSync(join(p, 'src', 'edicion.json'), '{"mundo": true}')
      writeFileSync(join(p, 'escenas.json'), roto)
      const r = python(HACER, '--en', p, '--revisa')
      assert.equal(r.bien, false)
      assert.doesNotMatch(r.dicho, /Traceback/, roto)
    })
})

test('avisa si el de al lado abre igual, repite el orden o el tono, y se calla si es a propósito', () => {
  enCarpeta((c) => {
    const vecino = poner(c, 'corta', undefined, 'uno')
    const mio = poner(c, 'corta', undefined, 'dos')
    for (const p of [vecino, mio]) writeFileSync(join(p, 'package.json'), '{"name":"video-reddit"}')
    const igual = python(HACER, '--en', mio, '--revisa')
    assert.ok(igual.bien, igual.dicho)
    assert.match(igual.dicho, /aspecto: «uno» ya lleva tono hogar con abre accion/)
    assert.match(igual.dicho, /orden: los tratamientos van casi en el mismo orden que en «uno»/)
    assert.match(igual.dicho, /el guion empieza con las mismas palabras que «uno»/)
    assert.match(igual.dicho, /uno ya usa el tono «hogar»/)

    const d = lee('corta')
    writeFileSync(join(mio, 'escenas.json'), JSON.stringify({ ...d, aspecto_fijo: true }))
    const fijo = python(HACER, '--en', mio, '--revisa')
    assert.doesNotMatch(fijo.dicho, /aspecto:|ya usa el tono/)

    const otro = poner(c, 'larga', undefined, 'tres')
    writeFileSync(join(otro, 'package.json'), '{"name":"video-reddit"}')
    assert.doesNotMatch(python(HACER, '--en', otro, '--revisa').dicho, /Aviso|Ojo/)
  })
})

test('la gente mira y parpadea, y cada postura trae su cara', () => {
  const { edicion } = de('corta', 'vertical')
  const ojos = new Set(
    [
      ...edicion.clips
        .map((c) => c.html)
        .join('')
        .matchAll(/id="(\w+)-parpa"/g)
    ].map((m) => m[1])
  )
  assert.ok(ojos.size >= 8, `${ojos.size} personajes con ojos`)
  const parpadeos = [...edicion.js.matchAll(/tl\.to\("#(\w+)-parpa",\{scaleY:\.08.*?,([\d.]+)\);/g)]
  assert.ok(parpadeos.length > 15)
  assert.ok(new Set(parpadeos.map((m) => m[2])).size > parpadeos.length * 0.8, 'parpadean a la vez')
  // Quien llora no mira como quien saluda.
  assert.ok(
    new Set([...edicion.js.matchAll(/-ceja",\{y:([-\d.]+),rotation:([-\d.]+)/g)].map((m) => `${m[1]} ${m[2]}`)).size >=
      4
  )
})

test('las caras se ven de cerca en los momentos que pesan, y con la cara que pide la historia', () => {
  for (const [cual, van] of [
    ['corta', 2],
    ['larga', 3]
  ] as const)
    for (const formato of ['vertical', 'horizontal']) {
      const caras = de(cual, formato).tomas.filter((t) => t.plano === 'rostro')
      assert.ok(caras.length >= van, `${cual} ${formato}: ${caras.length} caras de cerca`)
      assert.ok(caras.every((t) => t.z >= (formato === 'vertical' ? 3 : 2.5)))
    }
  const dicho = rechaza('corta', (d) => {
    for (const e of d.escenas)
      for (const p of [e, ...((e.planos as Record<string, unknown>[]) ?? [])])
        if (p.plano === 'rostro') p.plano = 'cerca'
  })
  assert.match(dicho, /caras de cerca/)
  assert.match(
    rechaza('corta', (d) => Object.assign(d.escenas[0].quien?.[0] ?? {}, { cara: 'rara' })),
    /`cara` es sereno, alegria/
  )
})

test('en vertical el suelo no se queda con el cuadro: los pies pisan bajo, y algo cercano tapa el borde', () => {
  for (const cual of ['corta', 'larga'] as const) {
    const { tomas, edicion } = de(cual, 'vertical')
    for (const t of tomas.filter((x) => x.gente.some(([ve]) => ve) && x.plano !== 'rostro'))
      assert.ok(t.foco[1] + (1530 - t.y) * t.z >= 1190, `${cual}, en ${t.t.toFixed(1)} s pisan muy arriba`)
    const escenarios = edicion.clips.filter((c) => /class="nr-mundo/.test(c.html) && !/clip-path:polygon/.test(c.html))
    assert.ok(escenarios.length && escenarios.every((c) => c.html.includes('class="nr-borde"')))
  }
  assert.ok(!de('corta', 'horizontal').edicion.clips.some((c) => c.html.includes('class="nr-borde"')))
})

test('la portada se dibuja con quien sale en su escena, en las dos historias', () => {
  for (const cual of ['corta', 'larga'] as const)
    enCarpeta((c) => {
      const p = poner(c, cual)
      writeFileSync(
        join(c, 'portada.py'),
        `
import json, sys
from pathlib import Path
for d in ("/../video-base/scripts", "/components", "/scripts"):
    sys.path.insert(0, sys.argv[1] + d)
import hacer_relato as H, portada_relato
from momentos import texto_guion
p = Path(sys.argv[2])
plan, _ = H.estimado(json.loads((p / "escenas.json").read_text(encoding="utf-8")), texto_guion(p), 1080, 1920)
print(portada_relato.pagina(plan, p))
abre, k = plan.escenas[0].get("dibujo"), portada_relato.elegir(plan)
print("CON LO QUE ABRE" if not abre or abre in (plan.escenas[k].get("sobre") or ()) else "SIN LO QUE ABRE")
`
      )
      const r = python(join(c, 'portada.py'), SKILL, p)
      assert.ok(r.bien, r.dicho)
      assert.match(r.dicho, /-boca\{transform:/)
      assert.match(r.dicho, /CON LO QUE ABRE/)
    })
})

test('la hora la da un reloj de la pared, no uno que flota sobre el fondo borroso', () => {
  const { edicion, escenas, tomas } = de('corta', 'vertical')
  const e = escenas.find((x) => x.trato === 'cifra')
  assert.ok(e)
  assert.ok(tomas.some((t) => t.plano === 'reloj' && Math.abs(t.t - e.t0) < 0.05))
  assert.match(edicion.clips.map((c) => c.html).join(''), /class="nr-mundo[^>]*>[\s\S]*-minuto"/)
  assert.doesNotMatch(edicion.clips.map((c) => c.html).join(''), /class="nr-reloj"/)
})

test('en el giro se abre algo y la luz entra por donde llega quien lo cambia', () => {
  const { edicion } = de('corta', 'vertical')
  assert.ok(edicion.clips.some((c) => c.html.includes('class="nr-entra derecha"')))
  assert.match(edicion.js, /clipPath:"polygon\(100% 0%,100% 0%/)
})

test('al volver a un sitio, el encuadre no es el de la otra vez', () => {
  const { tomas } = de('larga', 'vertical')
  const generales = tomas.filter((t) => t.plano === 'medio' || t.plano === 'cerca')
  const vistos = generales.map((t) => [t.x, t.y, t.z].map((n) => n.toFixed(1)).join(' '))
  assert.ok(new Set(vistos).size >= vistos.length * 0.8, `${new Set(vistos).size} de ${vistos.length}`)
})

test('cada tono suena a lo suyo, y cada historia tiene su música', { skip: sinNumpy }, () => {
  enCarpeta((c) => {
    writeFileSync(
      join(c, 'suena.py'),
      `
import hashlib, json, sys
sys.path.insert(0, sys.argv[1] + "/components")
import numpy as np, sonidos as S
sha = lambda x: hashlib.sha1(np.round(x, 6).tobytes()).hexdigest()
kit = {t: [sha(S.KIT[t](q, np.random.default_rng(3))) for q in S.SUBRAYA] for t in S.KIT}
m = lambda t, s: S.musica(t, s, 24.0, 20.0, [(10.0, 13.0)], [5.0])
y = m("noche", 1)
r = lambda a, b: float(np.sqrt(np.mean(y[int(a * S.R_MUSICA):int(b * S.R_MUSICA)] ** 2)))
print(json.dumps({"kit": kit, "musica": [sha(m(t, 1)) for t in S.KIT] + [sha(m("noche", 2))], "antes": r(7, 9), "giro": r(9.9, 10.5), "fin": float(np.abs(y[-20:]).max())}))
`
    )
    const r = python(join(c, 'suena.py'), SKILL)
    assert.ok(r.bien, r.dicho)
    const s = JSON.parse(r.salida)
    const kits = Object.values(s.kit as Record<string, string[]>)
    assert.equal(new Set(kits.flat()).size, kits.flat().length, 'dos tonos comparten un sonido')
    assert.equal(new Set(s.musica).size, 6)
    assert.ok(s.giro < s.antes * 0.05, 'la música calla antes del giro')
    assert.ok(s.fin < 0.01, 'y acaba sin cortarse')
  })
})

test('suena lo que pasa: los pasos de quien anda, la puerta que se abre, el giro en su segundo', () => {
  const { eventos, escenas } = de('larga', 'horizontal')
  const nombres = new Set(eventos.map((e) => e[1]))
  for (const n of ['pasos_baldosa', 'puerta', 'interruptor', 'tren', 'telefono', 'giro', 'capitulo', 'mensaje'])
    assert.ok(nombres.has(n), n)
  for (const e of escenas.filter((x) => x.trato === 'giro'))
    assert.ok(eventos.some(([t, n]) => n === 'giro' && Math.abs(t - e.t0) < 0.01))
  assert.ok(nombres.size >= 14, `solo ${nombres.size} sonidos distintos`)
})

test('hay lugares y objetos de sobra, en los cinco tonos y a las cuatro luces, y la guía nombra los que hay', () => {
  enCarpeta((c) => {
    writeFileSync(
      join(c, 'todo.py'),
      `
import json, sys, xml.dom.minidom as X
sys.path.insert(0, sys.argv[1] + "/components")
import cosas, dibujos, gente, paleta, sitios
XMLNS = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">%s</svg>'
for t in paleta.BASES:
    for l in paleta.LUCES:
        for s in sitios.SITIOS:
            x = sitios.sitio(s, "a", t, l, 3)
            X.parseString((XMLNS % (x.defs + "".join(d for *_, d in x.planos))).encode())
    for o in cosas.COSAS:
        X.parseString((XMLNS % cosas.cosa(o, "a", paleta.de(t, "dia"))[0]).encode())
print(json.dumps({"sitios": list(sitios.SITIOS), "cosas": list(cosas.COSAS), "antes": [*dibujos.LUGARES, *dibujos.OBJETOS], "poses": len(gente.POSES)}))
`
    )
    const r = python(join(c, 'todo.py'), SKILL)
    assert.ok(r.bien, r.dicho)
    const hay = JSON.parse(r.salida)
    const nuevos = [...hay.sitios, ...hay.cosas].filter((x: string) => !hay.antes.includes(x))
    assert.ok(nuevos.length >= 6, nuevos.join(', '))
    const guia = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
    for (const x of [...hay.sitios, ...hay.cosas]) assert.ok(guia.includes(`\`${x}\``), `la guía no nombra ${x}`)
  })
})

test('la guía no nombra otros productos ni canales', () => {
  const guia = readFileSync(join(SKILL, 'SKILL.md'), 'utf8').replaceAll('[`FLOW.md`](../video-base/FLOW.md)', '')
  assert.doesNotMatch(guia, /tiktok|reels|shorts|youtube|mixkit|\bflow\b/i)
  assert.doesNotMatch(guia, /Reddit|hilo de (?!internet)[A-Z]/)
})

test('un proyecto nuevo nace con su mundo, y sin él se le pide', () => {
  enCarpeta((c) => {
    const r = spawnSync(
      pythonDelSistema(),
      [
        '-I',
        '-B',
        '-X',
        'utf8',
        '-c',
        'import sys; sys.path.insert(0, sys.argv[1]); import nuevo; from pathlib import Path; nuevo.modulos = lambda d: None; nuevo.crear(Path(sys.argv[2]), False, True)',
        join(SKILL, 'scripts'),
        join(c, 'n')
      ],
      { encoding: 'utf8' }
    )
    assert.equal(r.status, 0, r.stderr)
    const d = JSON.parse(readFileSync(join(c, 'n', 'escenas.json'), 'utf8'))
    assert.deepEqual([d.formato, d.version, d.mundo], ['horizontal', 'larga', { personajes: {} }])
    assert.equal(JSON.parse(readFileSync(join(c, 'n', 'src', 'edicion.json'), 'utf8')).mundo, true)
    delete d.mundo
    writeFileSync(join(c, 'n', 'escenas.json'), JSON.stringify(d))
    const sin = python(HACER, '--en', join(c, 'n'), '--revisa')
    assert.equal(sin.bien, false)
    assert.match(sin.dicho, /`mundo` es/)
  })
})

/*
 * Los proyectos de antes: la edición de `components/escenas.py` para las dos historias de `historia-narrada.prueba.json` en
 * los cinco tonos, medida con el código anterior a esta issue. Si una de estas cambia, un video ya hecho saldría distinto al
 * hacerlo otra vez. La issue 774 las volvió a medir: solo cambian sus subtítulos, que ahora llevan sus signos.
 */
const DE_ANTES: Record<string, string> = {
  'vertical noche': '879d9c02b4346c6e555d09dd7abcd4878ba3faca',
  'vertical hogar': '050f41959a8baf9fbd55db037073393513af4141',
  'vertical frio': 'b52f789bc4462af5aa32ca001abe4806047af4db',
  'vertical papel': '782386d9281be6967e6a22cdabc8fdd5559f8ea8',
  'vertical calle': '213e26a6227f7e3859fbe604bedd5272e7fdd557',
  'horizontal noche': '5074dc61b60d6b08ab8f01905974c594fc43ec03',
  'horizontal hogar': '2fc530ad7d89ebf49783be476c971fbb2cb10eac',
  'horizontal frio': '9131c0b858ca1d5000585ebee7285a69ae662623',
  'horizontal papel': 'c98f222751ca7344470e294e53d957a79b595d03',
  'horizontal calle': '90cafac816b51154f26ea4789b274d5d3e5d832f'
}

test('un proyecto de antes, sin `mundo`, da la misma edición byte por byte', { skip: sinPillow }, () => {
  const armarAntes = /const ARMAR = `([\s\S]*?)`\n/.exec(
    readFileSync(join(import.meta.dirname, 'historia-narrada.test.ts'), 'utf8')
  )?.[1]
  assert.ok(armarAntes)
  const historias = JSON.parse(readFileSync(join(import.meta.dirname, 'historia-narrada.prueba.json'), 'utf8'))
  for (const [clave, sha] of Object.entries(DE_ANTES))
    enCarpeta((p) => {
      const [formato, tono] = clave.split(' ')
      const h = historias[formato]
      mkdirSync(join(p, 'fuentes', 'material'), { recursive: true })
      for (const f of ['salon.png', 'cartas.png', 'calle.mp4']) writeFileSync(join(p, 'fuentes', 'material', f), '')
      writeFileSync(join(p, 'guion.md'), h.guion)
      writeFileSync(join(p, 'escenas.json'), JSON.stringify({ ...h.escenas, tono }))
      if (h.post) writeFileSync(join(p, 'post.json'), JSON.stringify(h.post))
      writeFileSync(join(p, 'armar.py'), armarAntes)
      const r = python(join(p, 'armar.py'), SKILL, p, '0.2')
      assert.ok(r.bien, r.dicho)
      // Windows escribe el JSON con sus propios saltos en algún paso: lo que se compara es el contenido.
      const texto = readFileSync(join(p, 'src', 'edicion.json'), 'utf8').replaceAll('\r\n', '\n')
      assert.equal(createHash('sha1').update(texto).digest('hex'), sha, clave)
    })
})

test('un lugar al que se vuelve mucho cambia de lado, de luz y de sitio desde donde se mira', () => {
  for (const formato of ['vertical', 'horizontal']) {
    const { edicion } = de('larga', formato)
    const html = edicion.clips.map((c) => c.html)
    const deposito = html.filter((h) => /class="nr-visita|class="nr-mundo/.test(h))
    assert.ok(deposito.some((h) => /nr-mundo[^"]* vuelta"/.test(h)) && deposito.some((h) => !/ vuelta"/.test(h)))
    for (const v of [1, 2, 3])
      assert.ok(
        html.some((h) => h.includes(`nr-visita v${v}`)),
        `${formato}: luz ${v}`
      )
    // Las rayas de la persiana caen en la pared, detrás de la gente: encima de todo le cruzaban la cara.
    const rayada = html.filter((h) => h.includes('nr-visita v3'))
    for (const h of rayada) {
      assert.match(h, /class="nr-plano nr-persiana" id="m\d+persiana"/)
      const gente = h.search(/id="m\d+g0/)
      if (gente >= 0) assert.ok(h.indexOf('nr-persiana') < gente, 'la persiana va delante de la gente')
    }
    assert.ok(rayada.some((h) => /id="m\d+g0/.test(h)))
    // Desde detrás de algo y por encima de un hombro; lo que tapa se quita en el corte, no a la vista.
    assert.ok(html.some((h) => h.includes('class="nr-ante"')) && html.some((h) => h.includes('class="nr-ante hombro"')))
  }
})

test('ninguna luz de las que van encima de todo tiene rayas', () => {
  const css = readFileSync(join(SKILL, 'assets', 'mundo.css'), 'utf8')
  assert.doesNotMatch(css, /\.nr-visita[^{]*\{[^}]*repeating-linear-gradient/)
})

const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)

test('los subtítulos se leen sobre una pared blanca, alrededor de cada letra, en los cinco tonos y con la letra de cada uno', {
  skip: !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
}, async () => {
  const css = readFileSync(join(SKILL, 'assets', 'mundo.css'), 'utf8')
  // La sombra y la letra de cada tono, las mismas que pone el estilo: con la del sistema la prueba cambiaría de una máquina a otra.
  const r = spawnSync(
    pythonDelSistema(),
    [
      ...['-B', '-X', 'utf8', '-c'],
      'import sys, json; sys.path[:0] = sys.argv[1:]; import paleta, relato as R\nprint(json.dumps([[t, paleta.de(t, "dia")["sombra"], R.GRUESA.get(R.VOZ[t][1], R.VOZ[t][1])] for t in paleta.BASES]))',
      ...[join(SKILL, 'components'), join(SKILL, '..', 'video-base', 'scripts')]
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  const tonos = JSON.parse(r.stdout) as [string, string, string][]
  assert.equal(tonos.length, 5)
  const navegador = await chromium.launch({ executablePath: CHROME })
  try {
    const pagina = await navegador.newPage({ viewport: { width: 1080, height: 400 } })
    const foto = async (sombra: string, letra: string, mas = '') => {
      const datos = readFileSync(join(SKILL, '..', 'video-base', 'assets', 'fonts', letra)).toString('base64')
      await pagina.setContent(`<style>${css}
        @font-face { font-family: voz; font-weight: 700; src: url(data:font/ttf;base64,${datos}) }
        :root { --nr-sombra: ${sombra}; --hn-letra-voz: voz }
        body { margin: 0; height: 400px; background: #fff } ${mas}</style>
        <div class="nr-voz" style="z-index:0;top:150px;font-size:92px"><span class="w">tampoco</span> <span class="w">lo</span> <span class="w">sé, ya</span></div>`)
      await pagina.evaluate(() => document.fonts.load('700 20px voz').then(() => document.fonts.ready))
      return (await pagina.screenshot()).toString('base64')
    }
    for (const [tono, sombra, letra] of tonos) {
      const solas =
        'body{background:#000!important}.nr-voz{text-shadow:none!important;-webkit-text-stroke:0!important}.nr-voz::before{display:none}'
      // De 6 a 9 px de cada letra, ya fuera de su borde negro: lo más claro que queda pegado a ella.
      const contraste = await pagina.evaluate(
        async ([letras, vista]: string[]) => {
          // Sin funciones con nombre: a la página no llega la ayuda con que `tsx` se lo pone.
          const [letra, final] = await Promise.all(
            [letras, vista].map(async (png) => {
              const foto = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
              const c = new OffscreenCanvas(foto.width, foto.height).getContext(
                '2d'
              ) as OffscreenCanvasRenderingContext2D
              c.drawImage(foto, 0, 0)
              return c.getImageData(0, 0, foto.width, foto.height)
            })
          )
          const { data: L, width: w, height: h } = letra
          const V = final.data
          const cerca = new Float32Array(w * h).fill(99)
          for (let y = 9; y < h - 9; y++)
            for (let x = 9; x < w - 9; x++) {
              if (L[(y * w + x) * 4] < 128) continue
              for (let dy = -9; dy <= 9; dy++)
                for (let dx = -9; dx <= 9; dx++) {
                  const i = (y + dy) * w + x + dx
                  cerca[i] = Math.min(cerca[i], Math.hypot(dx, dy))
                }
            }
          let peor = 99
          for (let i = 0; i < w * h; i++) {
            if (cerca[i] < 6 || cerca[i] > 9) continue
            const [r, g, b] = [...V.slice(i * 4, i * 4 + 3)].map((x) =>
              x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4
            )
            peor = Math.min(peor, 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05))
          }
          return peor
        },
        [await foto(sombra, letra, solas), await foto(sombra, letra)]
      )
      assert.ok(contraste >= 4.5, `${tono}, con ${letra}: ${contraste.toFixed(2)}`)
    }
  } finally {
    await navegador.close()
  }
})

test('`desde` pide a alguien que esté en escena y que mire a otro', () => {
  const con = (desde: string) => (d: Datos) => {
    const e = d.escenas.find((x) => x.palabra === 'Pero no fui')
    assert.ok(e)
    Object.assign(e, { desde })
  }
  assert.match(rechaza('larga', con('Irene')), /`desde` es detras/)
  assert.match(rechaza('larga', con('Julián')), /se mira a otro/)
})

test('dos giros en el mismo capítulo no pasan', () => {
  assert.match(
    rechaza('larga', (d) => {
      const e = d.escenas.find((x) => x.palabra === 'Encendí la')
      assert.ok(e)
      Object.assign(e, { trato: 'giro', frase: 'No se asustó', planos: undefined })
    }),
    /dos giros en el mismo capítulo/
  )
})

test('quien llega en tren baja por la puerta del vagón, ya abierta', () => {
  const { edicion } = de('larga', 'horizontal')
  const abre = /-hojaa",\{x:0\},\{x:-92[^}]*\},([\d.]+)\)/.exec(edicion.js)
  assert.ok(abre)
  const baja = de('larga', 'horizontal').escenas.find((e) => e.palabra === 'Bajó una')
  assert.ok(baja && Number(abre[1]) + 0.7 <= baja.t0 + 0.3, `abre en ${abre[1]}`)
})

test('por la ventana se ve donde pasa la historia, y lo que no existe se dice', () => {
  const { edicion } = de('larga', 'horizontal')
  assert.ok(edicion.clips.some((c) => /id="m\d+-mar0"/.test(c.html) && /id="m\d+-barco"/.test(c.html)))
  assert.match(
    rechaza('larga', (d) => Object.assign(d.mundo, { vistas: { cafe: 'luna' } })),
    /mundo\.vistas/
  )
})

test('quien se va tras un corte cruza el cuadro: se le ve irse', () => {
  for (const formato of ['vertical', 'horizontal']) {
    const { edicion, escenas } = de('corta', formato)
    const e = escenas.find((x) => x.palabra === 'Y se fue')
    assert.ok(e)
    const anda = [
      ...edicion.js.matchAll(/tl\.fromTo\("#m\d+g\d+-pos",\{x:([-\d.]+)[^}]*\},\{x:([-\d.]+)[^}]*\},([\d.]+)\)/g)
    ]
      .map((m) => m.slice(1).map(Number))
      .find((m) => Math.abs((m[2] ?? 0) - e.t0) < 0.6)
    assert.ok(anda && Math.abs((anda[1] ?? 0) - (anda[0] ?? 0)) > 600, `${formato}: ${anda}`)
  }
})
