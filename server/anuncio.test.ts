import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { conCapas } from '../skills/publicidad/plantilla/src/edicion.ts'
import { huellaDeCapa } from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'

/*
 * Los anuncios con `planos` (issue 727): cinco direcciones que no se parecen, lo que se afirma comparado con la investigación, la
 * oferta y la persona, lo que dura, la música compuesta para él, y los de antes, que siguen igual. Los cinco anuncios de
 * `pruebas-publicidad/` son inventados; no se genera voz ni imágenes con servicios ni se descarga nada.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILL = join(RAIZ, 'skills', 'publicidad')
const PRUEBAS = join(import.meta.dirname, 'pruebas-publicidad')
const CUALES = ['nevalta', 'surquito', 'rebaja', 'opinion', 'estreno'] as const
const DIRECCIONES = ['premium', 'tienda', 'app', 'testimonio', 'lanzamiento'] as const
/** El día en que se comprueban: antes de que acabe la oferta inventada. */
const HOY = '2027-01-10'

type Cual = (typeof CUALES)[number]
type Plano = Record<string, unknown> & { ve: string }
type Datos = Record<string, unknown> & { direccion: string; planos: Plano[] }
type Caso = {
  cual: Cual
  datos?: (d: Datos) => void
  marca?: (m: Record<string, unknown>) => void
  guion?: [string, string]
  hechos?: [string, string]
}
type Capa = {
  id: string
  f0: number
  f1: number
  z: number
  html: string
  style: string
  pieza: string
  editable?: boolean
  hueco?: string
}
type Edicion = {
  ancho: number
  alto: number
  duracion: number
  css: string
  js: string
  clips: Capa[]
  videos: Capa[]
  escenas: { nombre: string; f0: number; f1: number }[]
}

/** Un programa de Python con los módulos del estilo y de la base a mano; lo último que imprime es JSON. */
function python(programa: string, ...args: string[]) {
  const rutas = [
    PRUEBAS,
    join(SKILL, 'scripts'),
    join(SKILL, 'components'),
    join(RAIZ, 'skills', 'video-base', 'scripts')
  ]
  const cabeza = `import json, sys\nfrom pathlib import Path\nsys.path[:0] = ${JSON.stringify(rutas)}`
  const salida = execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', `${cabeza}\n${programa}`, ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 28
  })
  return JSON.parse(salida.trim().split(/\r?\n/).at(-1) ?? 'null')
}

const sin = ['numpy', 'PIL'].filter((m) => spawnSync(rutaPython(), ['-I', '-c', `import ${m}`]).status)
/** Lo que dibuja o suena; lo escrito se comprueba sin ellos. */
const conNumpy = { skip: sin.length > 0 && `sin Python con ${sin.join(' y ')}` }
const leer = (...ruta: string[]) => readFileSync(join(...ruta), 'utf8').replaceAll('\r\n', '\n')
let casa = ''

before(() => {
  casa = mkdtempSync(join(tmpdir(), 'hermit-anuncio-'))
  python(
    `import poner\nfor c in ${JSON.stringify(CUALES)}: poner.poner(c, Path(sys.argv[1]) / c, True)\nprint(1)`,
    casa
  )
})
after(() => rmSync(casa, { recursive: true, force: true }))

const cambiado = (texto: string, par?: [string, string]) => {
  if (!par) return texto
  assert.ok(texto.includes(par[0]), `ya no dice «${par[0]}»`)
  return texto.replace(par[0], par[1])
}

/** Lo que dice la revisión de cada caso, todos en una corrida: los errores juntos en un texto, vacío si pasa. */
function revisar(casos: Caso[]): string[] {
  const pedido = casos.map((c) => {
    const datos = JSON.parse(leer(PRUEBAS, c.cual, 'publicidad.json')) as Datos
    const marca = JSON.parse(leer(PRUEBAS, c.cual, 'marca.json'))
    c.datos?.(datos)
    c.marca?.(marca)
    return {
      cual: c.cual,
      datos,
      marca,
      guion: cambiado(leer(PRUEBAS, c.cual, 'guion.md'), c.guion),
      hechos: cambiado(leer(PRUEBAS, c.cual, 'investigacion.md'), c.hechos)
    }
  })
  const archivo = join(casa, 'pedido.json')
  writeFileSync(archivo, JSON.stringify(pedido))
  return python(
    `
from datetime import date
from afirma import revisar
fuera = []
for c in json.loads(Path(sys.argv[2]).read_text("utf-8")):
    p = Path(sys.argv[1]) / c["cual"]
    guion, hechos = p / "guion.md", p / "fuentes" / "investigacion.md"
    antes = [f.read_bytes() for f in (guion, hechos)]
    guion.write_text(c["guion"], "utf-8"); hechos.write_text(c["hechos"], "utf-8")
    fuera.append("\\n".join(revisar(p, c["datos"], c["marca"], "vertical", date.fromisoformat("${HOY}"))["errores"]))
    for f, b in zip((guion, hechos), antes): f.write_bytes(b)
print(json.dumps(fuera))`,
    casa,
    archivo
  )
}

const plano = (d: Datos, ve: string) => {
  const p = d.planos.find((x) => x.ve === ve)
  assert.ok(p, `no hay un plano ${ve}`)
  return p
}
const quita = (d: Datos, ve: string) => {
  d.planos = d.planos.filter((p) => p.ve !== ve)
}

test('anuncio: los cinco de prueba, uno por dirección, pasan la revisión', () => {
  assert.deepEqual(revisar(CUALES.map((cual) => ({ cual }))), ['', '', '', '', ''])
  assert.deepEqual(
    CUALES.map((c) => JSON.parse(leer(PRUEBAS, c, 'publicidad.json')).direccion).sort(),
    [...DIRECCIONES].sort()
  )
})

/** Cada cosa que no puede salir, y lo que se dice de ella. */
function paran(casos: [Caso, RegExp][]) {
  const dice = revisar(casos.map(([c]) => c))
  casos.forEach(([, como], k) => {
    assert.match(dice[k], como)
  })
}

test('anuncio: un precio, un porcentaje, una fecha o un superlativo sin su hecho paran', () => {
  paran([
    [{ cual: 'surquito', datos: (d) => Object.assign(plano(d, 'precio'), { precio: '8 €', rebaja: '-56 %' }) }, /«8»/],
    [{ cual: 'surquito', datos: (d) => delete plano(d, 'precio').hecho }, /plano 7 \(precio\)/],
    [{ cual: 'surquito', datos: (d) => Object.assign(plano(d, 'cifra'), { cifra: '12 h' }) }, /«12»/],
    [
      {
        cual: 'surquito',
        datos: (d) => Object.assign(plano(d, 'cifra'), { fuente: 'estudio de una universidad, 2026' })
      },
      /la fuente «estudio/
    ],
    [
      { cual: 'surquito', datos: (d) => Object.assign(plano(d, 'precio'), { hasta: '2027-02-28' }) },
      /«28».*«feb»|«feb».*«28»/
    ],
    [
      { cual: 'nevalta', datos: (d) => Object.assign(d.planos[0], { titular: 'La número uno en frío' }) },
      /número uno.*ningún hecho dice que es el primero/
    ],
    [
      { cual: 'nevalta', datos: (d) => Object.assign(d.planos[0], { titular: 'La mejor botella' }) },
      /La mejor.*lo mejor/
    ],
    [{ cual: 'nevalta', guion: ['Frío que dura.', 'Frío garantizado.'] }, /guion\.md dice «garantizado»/],
    [{ cual: 'nevalta', marca: (m) => Object.assign(m, { cta: 'Pruébala gratis' }) }, /«gratis»/],
    [{ cual: 'nevalta', guion: ['24 horas fría', '48 horas fría'] }, /no dice «24 horas»/],
    [
      { cual: 'nevalta', datos: (d) => Object.assign(d, { portada: { titular: '99 % más fría' } }) },
      /la portada.*«99 %»/
    ]
  ])
  // Con el hecho que lo dice, sí.
  const dicho: Caso = {
    cual: 'nevalta',
    datos: (d) => Object.assign(d.planos[0], { titular: 'La número uno en frío' }),
    hechos: ['Con el agua', 'Es la número uno en ventas de su categoría en 2026. Con el agua']
  }
  assert.deepEqual(revisar([dicho]), [''])
})

test('anuncio: el precio, el de antes, la rebaja y la fecha tienen que decir lo mismo', () => {
  paran([
    [
      { cual: 'rebaja', datos: (d) => Object.assign(plano(d, 'precio'), { rebaja: '-60 %' }) },
      /no va «-60 %»: son un 50 %/
    ],
    [
      { cual: 'rebaja', datos: (d) => Object.assign(plano(d, 'precio'), { antes: '15 €' }) },
      /`antes` \(15 €\) no es más que `precio`/
    ],
    [{ cual: 'rebaja', datos: (d) => Object.assign(plano(d, 'precio'), { antes: '38 $' }) }, /misma moneda/],
    [
      { cual: 'rebaja', datos: (d) => Object.assign(plano(d, 'precio'), { hasta: '2026-12-31' }) },
      /la oferta acabó el 31 de diciembre de 2026/
    ],
    [{ cual: 'rebaja', datos: (d) => Object.assign(plano(d, 'precio'), { hasta: 'enero' }) }, /`hasta` es una fecha/]
  ])
})

test('anuncio: un testimonio es de alguien, con sus palabras y su permiso', () => {
  paran([
    [
      { cual: 'opinion', datos: (d) => Object.assign(d.planos[0], { cita: 'Es la mejor compra de mi vida.' }) },
      /la `cita`, que es una cita/
    ],
    [
      {
        cual: 'opinion',
        datos: (d) => Object.assign(d.planos[0], { quien: { nombre: 'Laura Gil', que: 'jardinera' } })
      },
      /«Laura Gil»/
    ],
    [
      { cual: 'opinion', datos: (d) => Object.assign(d.planos[0], { quien: { nombre: '' } }) },
      /sin nombre no es un testimonio/
    ],
    [{ cual: 'opinion', datos: (d) => delete d.planos[0].permiso }, /falta `permiso`/],
    [{ cual: 'opinion', datos: (d) => delete d.planos[0].hecho }, /falta `hecho`/]
  ])
})

test('anuncio: cada dirección pide lo que la hace esa dirección, y lo que se ve cambia', () => {
  paran([
    [{ cual: 'nevalta', datos: (d) => quita(d, 'detalle') }, /premium.*dos `detalle`/],
    [{ cual: 'rebaja', datos: (d) => quita(d, 'precio') }, /tienda.*le falta su `precio`/],
    [{ cual: 'surquito', datos: (d) => quita(d, 'pantalla') }, /app.*le falta un `pantalla`/],
    [
      { cual: 'opinion', datos: (d) => Object.assign(d, { planos: d.planos.slice(1) }) },
      /testimonio.*le falta su `testimonio`/
    ],
    [{ cual: 'estreno', datos: (d) => quita(d, 'letras') }, /lanzamiento/],
    [
      { cual: 'nevalta', datos: (d) => Object.assign(d, { planos: [d.planos[1], ...d.planos.slice(2)] }) },
      /abre con `letras`/
    ],
    [{ cual: 'nevalta', datos: (d) => delete d.planos[0].titular }, /sin sonido no se sabe de qué va/],
    [{ cual: 'nevalta', datos: (d) => quita(d, 'cierre') }, /acaba en un `cierre`/],
    [{ cual: 'nevalta', datos: (d) => Object.assign(d, { planos: [d.planos[0], ...d.planos] }) }, /producto` otra vez/],
    [
      { cual: 'nevalta', datos: (d) => Object.assign(d, { direccion: 'cine' }) },
      /`direccion` es una de premium, tienda, app, testimonio, lanzamiento/
    ],
    [{ cual: 'nevalta', datos: (d) => Object.assign(d, { producto: {} }) }, /no hay qué enseñar/],
    [
      { cual: 'nevalta', datos: (d) => Object.assign(d.planos[0], { material: [] }) },
      /clave\(s\) que no van: material/
    ],
    [{ cual: 'nevalta', datos: (d) => Object.assign(d.planos[0], { aire: 'humo' }) }, /`aire` es "frio"/]
  ])
})

test('anuncio: dura lo que pidió el usuario, y si no pidió nada, lo de un anuncio', () => {
  const [bien, mal, sin, rara] = revisar([
    { cual: 'nevalta', datos: (d) => Object.assign(d, { dura: 25 }) },
    { cual: 'nevalta', datos: (d) => Object.assign(d, { dura: 15 }) },
    { cual: 'nevalta', datos: (d) => delete d.dura },
    { cual: 'nevalta', datos: (d) => Object.assign(d, { dura: [30, 20] }) }
  ])
  assert.equal(bien, '')
  assert.match(mal, /el anuncio va de 13 a 17 s/)
  assert.equal(sin, '')
  assert.match(rara, /`dura` son los segundos/)
  const voz = python(
    'from afirma import con_la_voz\nprint(json.dumps([con_la_voz([], t, (15, 20))[0] for t in (18, 40)]))'
  )
  assert.equal(voz[0].length, 0)
  assert.match(voz[1][0], /la voz dura 40 s y el anuncio va de 15 a 20/)
})

/* ---------- Lo que se dibuja ---------- */

/** Las ediciones pedidas, `[anuncio, formato, dirección?]`, sin dibujar los platós (son una foto: su ruta basta). */
function montar(pedidas: [Cual, 'vertical' | 'horizontal', string?][]): Edicion[] {
  python(
    `
import decorados
decorados.decorado = lambda proyecto, nombre, sitio, *a: f"assets/pub/{nombre}-{sitio % 3}.jpg"
decorados.vaho = lambda proyecto: "assets/pub/vaho.png"
import anuncio
for k, (cual, formato, direccion) in enumerate(json.loads(sys.argv[2])):
    p = Path(sys.argv[1]) / cual
    datos, marca = (json.loads((p / f).read_text("utf-8")) for f in ("publicidad.json", "marca.json"))
    datos["direccion"] = direccion or datos["direccion"]
    s = json.loads((p / "revision" / "transcripcion.json").read_text("utf-8"))
    archivos = [[Path(next(iter(i.values()))) for _, i in anuncio.fotos_de(datos, x)] for x in datos["planos"]]
    (p / "src").mkdir(exist_ok=True)
    (p / "src" / "material.ts").write_text("", "utf-8")  # sin ella, un proyecto no tiene huecos
    r, _ = anuncio.montar(datos, marca, archivos, p, formato, s[-1]["end"] + anuncio.COLA, s)
    anuncio.guardar(p, r, datos, None, f"src/e{k}.json")
print(1)`,
    casa,
    JSON.stringify(pedidas.map(([a, b, c]) => [a, b, c ?? null]))
  )
  return pedidas.map(([cual], k) => JSON.parse(leer(casa, cual, 'src', `e${k}.json`)))
}

const llano = (html: string) =>
  html
    .replace(/<br>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
const PIEZAS =
  'texto titular eslogan cta nombre sitio oferta marca tarjeta subtitulo material fondo logo adorno flash ghost glow velo vignette progreso subrayado puesto'.split(
    ' '
  )

test(
  'anuncio: en los dos formatos, cada plano llena su tramo, el texto entra en el cuadro y todo es una capa del Editor',
  conNumpy,
  () => {
    const pedidas = CUALES.flatMap((c) => [[c, 'vertical'] as const, [c, 'horizontal'] as const])
    const hechas = montar(pedidas.map(([c, f]) => [c, f]))
    hechas.forEach((e, k) => {
      const [cual, formato] = pedidas[k]
      const quien = `${cual} ${formato}`
      assert.deepEqual([e.ancho, e.alto], formato === 'vertical' ? [1080, 1920] : [1920, 1080], quien)
      const datos = JSON.parse(leer(PRUEBAS, cual, 'publicidad.json')) as Datos
      assert.equal(e.escenas.length, datos.planos.length, quien)
      for (const s of e.escenas)
        assert.ok(
          e.clips.some((c) => ['fondo', 'material'].includes(c.pieza) && c.f0 <= s.f0 && c.f1 > s.f0),
          `${quien}: «${s.nombre}» no tiene imagen al entrar`
        )
      // Hasta el último cuadro hay imagen y marca.
      assert.ok(
        e.clips.some((c) => c.pieza === 'logo' && c.f1 >= e.duracion),
        quien
      )
      for (const c of e.clips) {
        assert.ok(PIEZAS.includes(c.pieza), `${quien}: la pieza «${c.pieza}» no está declarada`)
        assert.ok(c.f1 > c.f0 && c.f1 <= e.duracion, `${quien}: ${c.id} va de ${c.f0} a ${c.f1}`)
        for (const [, caja] of c.html.matchAll(/data-caja="([^"]+)"/g))
          assert.ok(Number(caja.split(' ')[0]) <= (formato === 'vertical' ? 1000 : 1800), `${quien}: ${c.id} no cabe`)
      }
      // Ninguna línea de subtítulo se queda sobre el plano que sigue: su última palabra ya se dijo antes del corte.
      const todo = e.clips.map((c) => llano(c.html)).join(' · ')
      for (const p of datos.planos) {
        const t = String(p.titular ?? p.texto ?? '')
        assert.ok(todo.toLowerCase().includes(t.toLowerCase()), `${quien}: falta «${t}»`)
      }
      assert.match(todo, /inventad/, `${quien}: la prueba no dice que es inventada`)
      const familias = new Set([...e.css.matchAll(/@font-face\{font-family:"([^"]+)"/g)].map((m) => m[1]))
      assert.ok(familias.size <= 2, `${quien}: ${familias.size} letras`)
    })
  }
)

test(
  'anuncio: la misma historia en las cinco direcciones cambia de letra, de plató, de paso y de firma',
  conNumpy,
  () => {
    const hechas = montar(DIRECCIONES.map((d) => ['nevalta', 'vertical', d]))
    const letra = hechas.map((e) => /font-family:"Pub Titulo";src:url\("fonts\/([^"]+)"/.exec(e.css)?.[1])
    const plato = hechas.map((e) => /assets\/pub\/(\w+)-\d\.jpg/.exec(e.clips.map((c) => c.html).join(''))?.[1])
    const paso = hechas.map((e) =>
      ['--an-m', '"x":', '"scale":1.4', 'blur(8px)', '--an-p'].findIndex((x, k) =>
        k === 1 ? /filter:"blur\(16px\)"/.test(e.js) : e.js.includes(x.replaceAll('"', '')) || e.js.includes(x)
      )
    )
    assert.equal(new Set(letra).size, 5, String(letra))
    assert.deepEqual(plato, [...DIRECCIONES])
    assert.equal(new Set(paso).size, 5, String(paso))
    const cortes = hechas.map((e) => e.escenas.map((s) => s.f0).join(' '))
    assert.ok(new Set(cortes).size >= 3, 'los cortes caen en la música de cada dirección')
  }
)

test(
  'anuncio: el logo va entero, sin deformar y sin nada encima; lo que se dice entra con su palabra',
  conNumpy,
  () => {
    const [e] = montar([['surquito', 'vertical']])
    const logo = e.clips.find((c) => c.pieza === 'logo')
    assert.ok(logo)
    const [, ancho, alto] = /width:(\d+)px;height:(\d+)px"><\/div>/.exec(logo.html) ?? []
    const razon = python(
      'from PIL import Image\nwith Image.open(sys.argv[1]) as im: print(im.width / im.height)',
      join(casa, 'surquito', 'marca', 'logo-surquito.png')
    )
    assert.ok(Math.abs(Number(ancho) / Number(alto) - razon) < 0.03 * razon, `${ancho}×${alto} no es ${razon}`)
    const oferta = e.clips.find((c) => c.pieza === 'oferta')
    const precio = e.escenas[6]
    assert.ok(oferta && oferta.f0 > precio.f0, 'la rebaja no sale antes que su precio')
    const [cta, firma] = [e.clips.find((c) => c.pieza === 'cta'), e.escenas.at(-1)]
    assert.ok(cta && firma && cta.f0 > firma.f0)
  }
)

test(
  'anuncio: los subtítulos se leen en un teléfono: grandes, con contraste en toda la línea y sin apagarse al callar',
  conNumpy,
  () => {
    const { colores, medidas } = python(`import anuncio, aspecto, rodaje
marcas = [{"color": c} for c in ("#e2492a", "#103a30", "#ffd21f", "#1b2a22", "#2f6bff", "#ffffff")]
vale = {}
class R: V = True; proyecto = Path(".")
for d in aspecto.DIRECCIONES:
    for m in marcas:
        r = R(); r.nombre, r.marca, r.d, r.t = d, m, aspecto.DIRECCIONES[d], aspecto.tonos(d, m)
        css = anuncio._estilo(r)[-1]
        v = dict(x.split(":", 1) for x in css[css.index("{") + 1:-1].split(";--"))
        v = {k.replace("--", ""): x for k, x in v.items()}
        placa, sobre, k = v["an-placa"], v["an-sobre-placa"], float(v["an-tenue"])
        vale[f'{d} {m["color"]}'] = [k, aspecto.contraste(aspecto.mezcla(placa, sobre, k), placa), aspecto.contraste(v.get("an-dicho", sobre), placa)]
print(json.dumps({"colores": vale, "medidas": rodaje.SUBS}))`) as {
      colores: Record<string, number[]>
      medidas: Record<string, number[]>
    }
    assert.deepEqual(Object.keys(medidas).sort(), [...DIRECCIONES].sort())
    for (const [d, px] of Object.entries(medidas)) assert.ok(Math.min(...px) >= 56, `${d}: ${px} px`)
    for (const [cual, [tenue, resto, dicha]] of Object.entries(colores)) {
      assert.ok(tenue >= 0.8, `${cual}: al ${tenue * 100} %`)
      assert.ok(resto >= 4.5 && dicha >= 4.5, `${cual}: ${resto.toFixed(2)}:1 y ${dicha.toFixed(2)}:1`)
    }
    const hechas = montar(
      CUALES.flatMap((c) => [[c, 'vertical'] as const, [c, 'horizontal'] as const]).map((x) => [...x])
    )
    for (const e of hechas) {
      const V = e.ancho === 1080
      for (const c of e.clips.filter((x) => x.pieza === 'subtitulo')) {
        const abajo = Number(/top:(\d+)px/.exec(c.html)?.[1]) + Number(/font-size:(\d+)px/.exec(c.html)?.[1]) * 1.2 + 24
        assert.ok(abajo <= (V ? 1612 : e.alto - 40), `${c.id} baja a ${abajo}`)
        // Siempre hay una palabra encendida: la última no se apaga.
        const ids = [...c.html.matchAll(/class="w" id="([^"]+)"/g)].map((m) => m[1])
        const apaga = (i: string) => e.js.includes(`"#${i}",{className:"w"}`)
        assert.ok(ids.slice(0, -1).every(apaga) && !apaga(ids[ids.length - 1]), `${c.id}: se queda sin palabra`)
      }
      // La llamada y la dirección, por encima de los textos de la red.
      if (V)
        for (const pieza of ['cta', 'sitio'])
          for (const c of e.clips.filter((x) => x.pieza === pieza)) {
            const abajo =
              Number(/top:(\d+)px/.exec(c.html)?.[1]) +
              Number(/font-size:(\d+)px/.exec(c.html)?.[1]) * 1.2 +
              (pieza === 'cta' ? 48 : 24)
            assert.ok(abajo <= 1440, `${pieza} baja a ${abajo}`)
          }
    }
  }
)

test('anuncio: lo que cae entra por detrás del producto, y lo que aún no se dijo ya se puede leer', conNumpy, () => {
  const [e] = montar([['nevalta', 'vertical']])
  const abre = e.clips.filter((c) => c.f0 < e.escenas[1].f0)
  const caen = abre.filter((c) => c.html.includes('an-cae1'))
  const botella = abre.find((c) => c.pieza === 'material' && !caen.includes(c))
  assert.ok(caen.length >= 2 && botella)
  for (const c of caen) assert.ok(c.z < botella.z, 'el hielo pasa por delante de la botella')
  assert.ok(abre.some((c) => c.html.includes('vaho.png')))
  // Y la portada enseña esa misma foto: lo que promete el titular se ve también quieto.
  const tapa = python(
    `import anuncio
datos, marca = (json.loads((Path(sys.argv[1]) / f).read_text("utf-8")) for f in ("publicidad.json", "marca.json"))
print(json.dumps(anuncio.plano_de_portada(datos, marca)))`,
    join(casa, 'nevalta')
  ) as Plano
  assert.equal(tapa.foto, 'material/botella-abierta.png')
  const claro = python(
    `import aspecto
print(json.dumps([aspecto.contraste(aspecto.mezcla(f, l, aspecto.tenue(l, f)), f) for f, l in (("#103a30", "#ffffff"), ("#f4ead6", "#1b2a22"), ("#e2492a", "#ffffff"))]))`
  ) as number[]
  for (const c of claro.slice(0, 2)) assert.ok(c >= 4.5, `lo que aún no se dijo queda en ${c}:1`)
})

test('anuncio: el Editor cambia un titular y un subtítulo, y cada foto del producto se puede cambiar', conNumpy, () => {
  const [e] = montar([['nevalta', 'vertical']])
  const [titular, linea] = ['titular', 'subtitulo'].map((p) => e.clips.find((c) => c.pieza === p))
  assert.ok(titular && linea)
  const con = (c: Capa, texto: string) => ({ texto, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) })
  const { clips } = conCapas(
    e.clips as never,
    {
      capas: { [titular.id]: con(titular, 'Nieve de anteayer'), [linea.id]: con(linea, 'Trae escarcha dentro') }
    } as never,
    e.duracion
  ) as { clips: Capa[] }
  const html = (id: string) => clips.find((c) => c.id === id)?.html ?? ''
  assert.match(html(titular.id), /Nieve/)
  assert.match(html(linea.id), /escarcha/)
  assert.equal(clips.length, e.clips.length)
  for (const c of e.clips.filter((x) => x.pieza === 'material'))
    assert.ok(c.hueco && c.html.includes(`data-hueco="${c.hueco}"`), `${c.id} no se puede cambiar`)
})

/* ---------- El sonido ---------- */

test(
  'anuncio: la música dura lo que el anuncio, cae en la firma, acaba sola y no es la misma en dos anuncios',
  conNumpy,
  () => {
    const r = python(`
import numpy as np, tema, efectos
fuera = {}
for d in ${JSON.stringify(DIRECCIONES)}:
    a = tema.componer(d, 11.5, (100.0, 0.1), [2.5, 5.0], 7.3, 9.5, "Nevalta")
    b = tema.componer(d, 11.5, (100.0, 0.1), [2.5, 5.0], 7.3, 9.5, "Surquito")
    rms = lambda x: float(np.sqrt((x ** 2).mean()))
    fuera[d] = {"n": len(a), "pico": float(abs(a).max()), "fin": float(abs(a[-40:]).max()), "cola": rms(a[-48000:-24000]), "abre": rms(a[:24000]), "firma": rms(a[int(7.3 * 48000):int(9 * 48000)]),
                "otra": float(np.corrcoef(a[:, 0], b[:, 0])[0, 1]), "eco": max(float(np.corrcoef(a[:4 * 48000, 0], a[k * 4800:k * 4800 + 4 * 48000, 0])[0, 1]) for k in range(10, 70))}
print(json.dumps(fuera))`)
    for (const [d, x] of Object.entries(r) as [string, Record<string, number>][]) {
      assert.equal(x.n, 11.5 * 48000, d)
      assert.ok(x.pico <= 0.95 && x.fin < 0.001, `${d}: acaba en seco`)
      assert.ok(x.cola > 0.002, `${d}: el último acorde no se oye apagarse`)
      assert.ok(x.abre > 0.002, `${d}: empieza callada`)
      assert.ok(x.firma > x.abre, `${d}: la firma no suena más que el principio`)
      assert.ok(x.otra < 0.5, `${d}: dos anuncios con la misma música`)
      assert.ok(x.eco < 0.95, `${d}: es un trozo repetido`)
    }
  }
)

test('anuncio: los efectos no chasquean y el mismo no suena dos veces igual', conNumpy, () => {
  const r = python(
    `
import numpy as np, wave, efectos
van = efectos.en_orden([(1.0, "latigo", .4), (1.02, "pop", .2), (3.0, "latigo", .4), (5.0, "impact_1", .4)], Path(sys.argv[1]) / "efectos")
def bordes(f):
    with wave.open(str(f)) as w: x = np.frombuffer(w.readframes(w.getnframes()), "<i2")
    return int(max(abs(x[:2]).max(), abs(x[-2:]).max()))
print(json.dumps({"van": [[t, f.name] for t, f, _ in van], "bordes": [bordes(efectos.archivo(n, k, Path(sys.argv[1]) / "efectos")) for n in efectos.HECHOS for k in range(3)]}))`,
    casa
  )
  assert.deepEqual(r.van, [
    [1, 'latigo-1.wav'],
    [3, 'latigo-2.wav'],
    [5, 'impact_1.wav']
  ])
  assert.ok(Math.max(...r.bordes) < 40, String(r.bordes))
})

/* ---------- Los de antes y los nuevos ---------- */

function hacer(dir: string) {
  const r = spawnSync(
    rutaPython(),
    ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa'],
    { encoding: 'utf8' }
  )
  return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}` }
}

test('anuncio: uno de antes, con `escenas`, sigue su camino; uno creado ahora lleva `planos`', () => {
  const dir = join(casa, 'de-antes')
  mkdirSync(dir)
  writeFileSync(join(dir, 'guion.md'), 'Hola a todos. Esto es lo nuevo. Pídelo ya.')
  writeFileSync(join(dir, 'marca.json'), JSON.stringify({ nombre: 'Prueba', eslogan: 'Lo de siempre' }))
  const escenas = [
    { tipo: 'gancho', palabra: 'Hola', titular: 'El número 1, a 9 €' },
    { tipo: 'oferta', palabra: 'Esto es', oferta: '-30% HOY' },
    { tipo: 'cierre', palabra: 'Pídelo' }
  ]
  writeFileSync(join(dir, 'publicidad.json'), JSON.stringify({ escenas }))
  const antes = hacer(dir)
  assert.ok(antes.bien, antes.dice)
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'publicidad', hermit: { hechos: true } }))
  const ahora = hacer(dir)
  assert.ok(!ahora.bien)
  assert.match(ahora.dice, /lleva `direccion` y `planos`, no `escenas`/)
  assert.match(leer(SKILL, 'scripts', 'nuevo.py'), /hechos\.preparar\(destino\)/)
  assert.match(leer(SKILL, 'scripts', 'nuevo.py'), /anuncio\.css/)
})

test('anuncio: la guía nombra cada dirección, cada tratamiento y cada icono que hay, y no promete otros', () => {
  const guia = leer(SKILL, 'SKILL.md')
  const hay = python(
    'from afirma import SUYO\nfrom iconos import ICONOS\nfrom aspecto import DIRECCIONES\nprint(json.dumps([list(SUYO), list(ICONOS), list(DIRECCIONES)]))'
  ) as string[][]
  for (const x of hay.flat()) assert.ok(guia.includes(`\`${x}\``), `la guía no nombra \`${x}\``)
  assert.match(guia, /en cifras/)
  assert.doesNotMatch(guia, /viral|monetiza(?:ción|do) (?:asegurad|garantizad)/i)
})
