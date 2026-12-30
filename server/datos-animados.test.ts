import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { escribe, type Grafico, linea, type Pais, posicion } from '../skills/datos-animados/plantilla/src/graficas.ts'
import { edicionDePrueba as edicion, PROYECTOS, SKILL, type Suelto } from './datos-animados/proyecto.ts'
import { pythonDelSistema } from './medios.ts'

/*
 * «Datos animados» antes de la voz y el render: `hacer.py --revisa` rechaza lo que no sería honesto (datos sin fuente,
 * unidades mezcladas, cifras que no están en los datos, áreas de negativos) y el director pone en pantalla solo lo que
 * hay, dentro de lo que las redes dejan ver y sin quedarse quieto. Los dos proyectos de `server/datos-animados/` llevan
 * datos inventados, y lo dicen.
 */

const py = (args: string[]) => spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], { encoding: 'utf8' })

type Doc = Record<string, unknown>
/** `--revisa` sobre una copia de un proyecto de prueba, con lo que `cambia` le haga a sus tres archivos. */
function revisa(
  nombre: string,
  cambia?: (a: { datos: Doc; momentos: Doc; guion: string }) => string | undefined,
  mas: string[] = []
) {
  // Dentro de su propia carpeta: `--revisa` mira los videos de al lado, y ahí no hay ninguno.
  const casa = mkdtempSync(join(tmpdir(), 'hermit-datos-'))
  const dir = join(casa, 'datos-prueba')
  try {
    cpSync(join(PROYECTOS, nombre), dir, { recursive: true })
    if (cambia) {
      const leer = (n: string) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Doc
      const a = {
        datos: leer('datos.json'),
        momentos: leer('momentos.json'),
        guion: readFileSync(join(dir, 'guion.md'), 'utf8')
      }
      const guion = cambia(a) ?? a.guion
      writeFileSync(join(dir, 'datos.json'), JSON.stringify(a.datos))
      writeFileSync(join(dir, 'momentos.json'), JSON.stringify(a.momentos))
      writeFileSync(join(dir, 'guion.md'), guion)
    }
    const r = py([join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa', ...mas])
    return { bien: r.status === 0, dice: (r.stdout + r.stderr).replace(/\r\n/g, '\n') }
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}
const tabla = (d: Doc, id: string) => (d.tablas as Suelto)[id]
const momento = (m: Doc, i: number) => (m.momentos as Suelto)[i]

test('los dos proyectos de prueba pasan en los dos formatos, y sus datos se dicen inventados', () => {
  for (const n of ['bicicletas', 'frutas']) {
    for (const f of ['vertical', 'horizontal']) {
      const r = revisa(n, undefined, ['--formato', f])
      assert.ok(r.bien, `${n} ${f}: ${r.dice}`)
    }
    const d = JSON.parse(readFileSync(join(PROYECTOS, n, 'datos.json'), 'utf8'))
    for (const t of Object.values(d.tablas) as Suelto[]) assert.equal(t.inventado, true)
  }
})

test('--revisa: los datos van con su fuente, en una sola unidad y como números', () => {
  const casos: [string, (t: Suelto) => void, RegExp][] = [
    ['sin fuente', (t) => delete t.fuente, /«viajes»: falta `fuente`.*Sin fuente no hay gráfica/],
    ['sin unidad', (t) => delete t.unidad, /falta `unidad`/],
    ['sin fecha', (t) => delete t.fecha, /falta `fecha`/],
    ['datos de verdad sin página', (t) => delete t.inventado, /falta `url`/],
    [
      'unidades mezcladas',
      (t) => (t.filas[2].unidad = 'kilómetros'),
      /«Cumbre»: está en «kilómetros».*No se mezclan unidades/
    ],
    ['un valor con comas', (t) => (t.filas[0].valores[1] = '1,200'), /«Altaluna» en 2002: "1,200" no es un número/],
    ['menos valores que periodos', (t) => t.filas[0].valores.pop(), /tiene 12 valores y los periodos son 13.*null/],
    ['una fila vacía', (t) => t.filas[0].valores.fill(null), /«Altaluna»: no tiene ningún dato/],
    ['dos filas con el mismo id', (t) => (t.filas[1].id = 'altaluna'), /el id «altaluna» ya está/],
    ['los años al revés', (t) => t.periodos.reverse(), /los años van en orden/]
  ]
  for (const [que, rompe, dice] of casos) {
    const r = revisa('bicicletas', ({ datos }) => void rompe(tabla(datos, 'viajes')))
    assert.equal(r.bien, false, que)
    assert.match(r.dice, dice, que)
    assert.match(r.dice, /✗ datos\.json/)
  }
  // Todo lo que falla sale junto, no de uno en uno.
  const r = revisa('bicicletas', ({ datos }) => {
    delete tabla(datos, 'viajes').fuente
    delete tabla(datos, 'gasto').unidad
  })
  assert.match(r.dice, /«viajes»: falta `fuente`[\s\S]*«gasto»: falta `unidad`/)
})

test('--revisa: una cifra del guion o de la pantalla que no está en los datos no pasa', () => {
  const guion = revisa('bicicletas', ({ guion }) => guion.replace('llega a 97 viajes', 'llega a 107 viajes'))
  assert.equal(guion.bien, false)
  assert.match(guion.dice, /el guion: «107» no está en los datos \(el más cercano es 97\)/)
  const palabras = revisa('frutas', ({ guion }) => guion.replace('31 comen', 'cuarenta y tres comen'))
  assert.match(palabras.dice, /«cuarenta y tres» no está en los datos/)
  const pantalla = revisa(
    'bicicletas',
    ({ momentos }) => void Object.assign(momento(momentos, 3), { titulo: 'Cumbre llega a 99 viajes' })
  )
  assert.match(pantalla.dice, /momento 4, `titulo`: «99» no está en los datos/)
  const evento = revisa(
    'bicicletas',
    ({ momentos }) => void Object.assign(momento(momentos, 4).eventos[0], { texto: 'Abren 577 rutas' })
  )
  assert.match(evento.dice, /evento: «577»/)
  // Con palabras, redondeada o «casi», la misma cifra pasa.
  for (const dice of ['noventa y siete viajes', '97.0 viajes', 'casi 98 viajes']) {
    const r = revisa('bicicletas', ({ guion }) => guion.replace('97 viajes', dice))
    assert.ok(r.bien, `${dice}: ${r.dice}`)
  }
})

test('para monetizar: --revisa avisa del guion corto y, con la voz, para contando el respiro del final', {
  skip: !!spawnSync('ffmpeg', ['-version']).error
}, () => {
  const con = (valor: unknown, voz?: number) => {
    const casa = mkdtempSync(join(tmpdir(), 'hermit-datos-'))
    const dir = join(casa, 'datos-prueba')
    try {
      cpSync(join(PROYECTOS, 'bicicletas'), dir, { recursive: true })
      const m = JSON.parse(readFileSync(join(dir, 'momentos.json'), 'utf8'))
      writeFileSync(join(dir, 'momentos.json'), JSON.stringify({ ...m, monetizar: valor }))
      if (voz) {
        mkdirSync(join(dir, 'fuentes', 'voz'), { recursive: true })
        const tono = ['-f', 'lavfi', '-i', `sine=frequency=220:sample_rate=8000:duration=${voz}`]
        spawnSync('ffmpeg', ['-v', 'error', ...tono, join(dir, 'fuentes', 'voz', 'voz.wav')])
      }
      const r = py([join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa'])
      return { bien: r.status === 0, dice: r.stdout + r.stderr }
    } finally {
      rmSync(casa, { recursive: true, force: true })
    }
  }
  const corto = con(true)
  assert.ok(corto.bien, corto.dice)
  assert.match(corto.dice, /Aviso: el guion narra \d+ palabras/)
  assert.doesNotMatch(con(false).dice, /Aviso/)
  assert.match(con('sí').dice, /`monetizar` es true/)
  // Al video le quedan 0.8 s tras la voz: 64.5 s de voz dan para 65, y 89.5 se pasan de 90.
  assert.ok(con(true, 64.5).bien)
  assert.match(con(true, 60).dice, /dura 60\.83 s y para monetizar va de 65 a 90 s: faltan/)
  assert.match(con(true, 89.5).dice, /sobran/)
})

test('`corrige` arregla lo que la transcripción oyó mal sin tocar el archivo de la transcripción', () => {
  // `hacer()` de verdad hasta escribir la edición; la voz, el sonido y el render, de mentira.
  const programa = `
import json, sys, tempfile
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import hacer as h
fuente = Path(sys.argv[2])
raiz = Path(tempfile.mkdtemp())
for f in fuente.iterdir():
    (raiz / f.name).write_bytes(f.read_bytes())
(raiz / "src").mkdir()
(raiz / "src" / "Datos.tsx").write_text("datos.pie", encoding="utf-8")
voz = raiz / "voz.wav"
voz.write_bytes(b"voz")
doc, tramos, paises, formato = h.comprobar(raiz, "vertical")
doc["corrige"] = {"kumbre": "Cumbre"}
palabras = h.texto_guion(raiz).replace("Cumbre", "kumbre").split()
oido = [{"start": i * 4.0, "end": i * 4.0 + 3.9, "text": " ".join(palabras[i * 10 : i * 10 + 10])} for i in range(-(-len(palabras) // 10))]
h.buscar_voz = lambda r: voz
h.duracion = lambda v: oido[-1]["end"]
h.segmentos_de = lambda *a: oido
h.audio = lambda *a: voz
h.pistas = lambda *a: {}
class Escrita(Exception): pass
def escribir(archivo, edicion):
    raise Escrita(json.dumps(edicion, ensure_ascii=False))
h.declaracion.escribir = escribir
try:
    h.hacer(raiz, doc, tramos, paises, *h.FORMATOS[formato], "")
except Escrita as e:
    print("EDICION" + json.dumps({"edicion": str(e), "oido": " ".join(s["text"] for s in oido)}))
finally:
    import shutil
    shutil.rmtree(raiz, ignore_errors=True)
`
  const r = py(['-c', programa, join(SKILL, 'scripts'), join(PROYECTOS, 'bicicletas')])
  assert.equal(r.status, 0, r.stderr)
  const { edicion, oido } = JSON.parse(r.stdout.split('EDICION')[1])
  const dicho = JSON.parse(edicion)
    .clips.filter((c: Suelto) => c.pieza === 'subtitulo')
    .map((c: Suelto) => c.html)
    .join(' ')
  assert.match(oido, /kumbre/)
  assert.match(dicho, /Cumbre/)
  assert.doesNotMatch(dicho, /kumbre/)

  for (const corrige of [['kumbre'], { kumbre: 3 }, { ' ': 'Cumbre' }]) {
    const mal = revisa('bicicletas', ({ momentos }) => {
      momentos.corrige = corrige
      return undefined
    })
    assert.ok(!mal.bien && /`corrige` es/.test(mal.dice), mal.dice)
  }
  const bien = revisa('bicicletas', ({ momentos }) => {
    momentos.corrige = { kumbre: 'Cumbre' }
    return undefined
  })
  assert.ok(bien.bien, bien.dice)
})

test('--revisa: una cifra calculada se declara, y se hace la cuenta', () => {
  const con = (cuenta: object) =>
    revisa('bicicletas', ({ momentos, guion }) => {
      momentos.cuentas = [cuenta]
      return guion.replace('Es la cifra más alta', 'Son 4.4 veces los de 2000. Es la cifra más alta')
    })
  assert.ok(con({ cifra: 4.4, cuenta: 'viajes.cumbre.2024 / viajes.cumbre.2000' }).bien)
  assert.match(con({ cifra: 4.4, cuenta: 'viajes.cumbre.2000 / viajes.cumbre.2024' }).dice, /da 0\.226804/)
  assert.match(con({ cifra: 4.4, cuenta: 'viajes.nadie.2000' }).dice, /no tiene la fila «nadie»/)
  assert.match(con({ cifra: 4.4, cuenta: '__import__("os").getpid()' }).dice, /no sé hacer la cuenta/)
  assert.match(con({ cifra: 4.4, cuenta: 'viajes.faro.2010 * 1' }).dice, /no tiene dato/)
})

test('--revisa: cada forma dice por qué no va con sus datos', () => {
  const casos: [string, string, (d: Doc, m: Doc) => void, RegExp][] = [
    [
      'frutas',
      'partes que no suman',
      (d) => (tabla(d, 'comida').total = 140),
      /suman 100 y el total de la tabla es 140/
    ],
    [
      'frutas',
      'una parte negativa',
      (d) => (tabla(d, 'comida').filas[0].valor = -3),
      /una parte de un total no puede tenerlos/
    ],
    [
      'bicicletas',
      'un área negativa',
      (d) => (tabla(d, 'gasto').filas[0].valor = -3),
      /un área no puede tenerlos: usa ranking o linea/
    ],
    ['bicicletas', 'demasiadas líneas', (_, m) => delete momento(m, 4).resalta, /más de tres líneas/],
    [
      'bicicletas',
      'una línea sin tiempo',
      (_, m) => Object.assign(momento(m, 4), { tabla: 'gasto', eventos: [], resalta: ['faro'] }),
      /una línea necesita `periodos`/
    ],
    ['bicicletas', 'un campo de otra forma', (_, m) => (momento(m, 3).rondas = []), /`rondas` no es de la forma cifra/],
    [
      'bicicletas',
      'un título que no cabe',
      (_, m) =>
        (momento(m, 3).titulo =
          'Cumbre llega a donde ninguna otra ciudad de la región había llegado en toda la historia de esta tabla'),
      /`titulo` no cabe/
    ],
    [
      'bicicletas',
      'el tiempo hacia atrás',
      (_, m) => Object.assign(momento(m, 1), { hasta: '2010' }) && Object.assign(momento(m, 2), { hasta: '2004' }),
      /`hasta` va hacia adelante/
    ],
    ['bicicletas', 'una fila que no existe', (_, m) => (momento(m, 1).resalta = ['nadie']), /no tiene la fila «nadie»/],
    [
      'frutas',
      'un país que no existe',
      (d) => Object.assign(tabla(d, 'kilos').filas[0], { id: 'XX' }),
      /código de dos letras del país.*XX/
    ],
    [
      'frutas',
      'un territorio sin código',
      (d) => Object.assign(tabla(d, 'kilos').filas[0], { id: 'null' }),
      /código de dos letras del país.*null/
    ],
    [
      'bicicletas',
      'una unidad que no cabe a un tamaño legible',
      (d) =>
        (tabla(d, 'viajes').unidad = 'viajes completos de ida y vuelta al año por cada habitante mayor de quince años'),
      /no cabe lo que se mide .*acorta `titulo` o `unidad`/
    ],
    [
      'bicicletas',
      'demasiados eventos en vertical',
      (_, m) =>
        (momento(m, 4).eventos = ['2004', '2008', '2012', '2016'].map((periodo) => ({
          periodo,
          texto: `Pasó en ${periodo}`
        }))),
      /en vertical la línea lleva hasta 3 eventos/
    ],
    [
      'frutas',
      'demasiadas rondas en vertical',
      (_, m) => {
        const duelo = (m.momentos as Suelto[]).find((x: Suelto) => x.forma === 'duelo')
        duelo.rondas = [...duelo.rondas, ...duelo.rondas].slice(0, 5)
      },
      /en vertical el duelo lleva hasta 4 rondas/
    ],
    [
      'bicicletas',
      'una carrera demasiado rápida para leerla',
      (_, m) => (momento(m, 3).palabra = 'Altaluna pierde'),
      /la carrera pasa 12 periodos en unos 3 s y no da tiempo a leerla/
    ],
    [
      'frutas',
      'una palabra que no se dice',
      (_, m) => (momento(m, 1).palabra = 'El kiwi ganó'),
      /el guion no dice «El kiwi ganó»/
    ]
  ]
  for (const [n, que, rompe, dice] of casos) {
    const r = revisa(n, ({ datos, momentos }) => void rompe(datos, momentos))
    assert.equal(r.bien, false, que)
    assert.match(r.dice, dice, que)
  }
})

const px = (html: string, que: string) => Number(new RegExp(`${que}:(\\d+)px`).exec(html)?.[1] ?? Number.NaN)

for (const formato of ['vertical', 'horizontal'])
  for (const nombre of ['bicicletas', 'frutas'])
    test(`${nombre} ${formato}: solo lo que está en los datos, dentro de lo que se ve, y nada quieto`, () => {
      const ed = edicion(nombre, formato)
      const vertical = formato === 'vertical'
      const caja = vertical ? { x0: 80, x1: 920, y0: 220, y1: 1440 } : { x0: 96, x1: 1824, y0: 54, y1: 1026 }
      const tablas = Object.values(
        JSON.parse(readFileSync(join(PROYECTOS, nombre, 'datos.json'), 'utf8')).tablas
      ) as Suelto[]
      const valores = new Set(tablas.flatMap((t) => t.filas.flatMap((f: Suelto) => f.valores ?? [f.valor])))
      const nombres = new Set(tablas.flatMap((t) => t.filas.map((f: Suelto) => f.nombre)))
      for (const g of ed.graficos as Grafico[]) {
        // Las que se leen en columna llevan todas los mismos decimales; las demás, un valor entero va entero (97, no 97.0).
        const juntas = ['ranking', 'mapa', 'partes'].includes(g.forma)
        for (const f of g.filas)
          for (const [i, v] of f.valores.entries()) {
            const vecinas = juntas ? g.filas.map((x) => x.valores[i]) : [v]
            const dec = vecinas.every((x) => x === null || Number.isInteger(x)) ? 0 : g.formato.dec
            assert.ok(valores.has(v), `${g.forma}: ${v} no está en datos.json`)
            if (v !== null && g.forma !== 'duelo')
              assert.equal(f.textos[i], escribe(v, { ...g.formato, dec }), 'Python y la plantilla escriben igual')
          }
        const { x, y, w, h } = g.zona
        assert.ok(
          x >= caja.x0 && x + w <= caja.x1 && y >= caja.y0 && y + h <= caja.y1,
          `${g.forma} se sale: ${JSON.stringify(g.zona)}`
        )
        // Ningún encuadre pasa de diez segundos sin que algo cambie: una clave, o datos que corren.
        const claves = 'claves' in g ? g.claves.map((c) => c.f) : [g.f0]
        const pasa = 'desliza' in g && g.desliza ? g.desliza : []
        // En una carrera, cada periodo al que se llega es un cambio.
        const llegadas = Array.from({ length: g.f1 - g.f0 }, (_, i) => g.f0 + i).filter(
          (f) => Math.floor(posicion(g.marcas, f)) !== Math.floor(posicion(g.marcas, f - 1))
        )
        const cambios = [...claves, ...pasa, ...g.marcas.slice(1).map((m) => m.f), ...llegadas, g.f1]
          .filter((f) => f <= g.f1)
          .sort((a, b) => a - b)
        // Mientras la lista pasa todo se mueve: ese tramo no cuenta como quieto.
        for (let i = 1; i < cambios.length; i++)
          if (cambios[i - 1] !== pasa[0])
            assert.ok(cambios[i] - cambios[i - 1] <= 300, `${g.forma}: ${cambios[i - 1]}–${cambios[i]} quieto`)
        // A sus nombres los lleva una capa que el Editor puede cambiar, con el mismo tramo.
        const capa = ed.clips.find((c: Suelto) => c.id === g.rotulos)
        if (g.forma !== 'silueta')
          assert.deepEqual([capa.pieza, capa.editable, capa.f0, capa.f1], ['tarjeta', true, g.f0, g.f1])
        for (const m of (capa?.html ?? '').matchAll(/data-k="(?:fila|lado):[^"]+">([^<]+)</g))
          if (g.forma !== 'duelo') assert.ok(nombres.has(m[1]), m[1])
      }
      for (const c of ed.clips) {
        assert.equal(c.editable, true, `${c.id} ${c.pieza}`)
        assert.ok(c.f1 > c.f0 && c.f1 <= ed.duracion)
        if (c.cls.includes('da-rotulos')) continue
        assert.match(c.html, /data-caja="/)
        for (const div of c.html.split('<div').slice(1)) {
          const [x, w, tam, y, piso] = ['left', 'width', 'font-size', 'top', 'bottom'].map((k) => px(div, k))
          const renglones = Number(/data-caja="[\d.]+ [\d.]+ [\d.]+ (\d)"/.exec(div)?.[1])
          assert.ok(x >= caja.x0 && x + w <= caja.x1, `«${div.slice(-40)}» va de ${x} a ${x + w}`)
          const [arriba, abajo] = Number.isNaN(y)
            ? [ed.alto - piso - renglones * tam * 1.1, ed.alto - piso]
            : [y, y + (c.pieza === 'subtitulo' ? 1.2 : 1) * tam]
          assert.ok(arriba >= caja.y0 - 2 && abajo <= caja.y1, `«${div.slice(-40)}» va de ${arriba} a ${abajo}`)
          assert.ok(tam >= (vertical ? 36 : 28), `letra de ${tam}: ${div.slice(-40)}`)
        }
      }
      // La fuente está a la vista en cada gráfica, y dice que los datos son inventados.
      for (const g of ed.graficos as Grafico[]) {
        const fuente = ed.clips.find((c: Suelto) => c.html.includes('da-fuente') && c.f0 <= g.f0 && c.f1 >= g.f1)
        assert.match(fuente?.html ?? '', /Datos inventados, solo de muestra\. Fuente: Muestra de Hermit \(2024\)/)
      }
      // Ninguna frase deja su última palabra sola si la línea de antes le puede dar otra.
      const dice = ed.clips
        .filter((c: Suelto) => c.pieza === 'subtitulo')
        .map((c: Suelto) => c.html.replace(/<[^>]+>/g, '').split(' ') as string[])
      const solas = dice.filter((c: string[], i: number) => c.length === 1 && dice[i - 1]?.length > 3)
      assert.ok(solas.length <= 1, `palabras solas: ${solas}`)
      // Cada pieza usa varias formas, y cada cambio de gráfica suena.
      assert.ok(new Set(ed.graficos.map((g: Grafico) => g.forma)).size >= 4)
      assert.ok(ed.golpes.length >= ed.graficos.length)
      for (const [, s] of ed.golpes) assert.ok(existsSync(join(SKILL, 'sfx', `${s}.wav`)), s)
    })

test('el mapa: los países caen en su sitio, sin rayas de lado a lado, y los que no tienen código no se emparejan', () => {
  const r = py([
    '-c',
    `
import json, sys
sys.path.insert(0, ${JSON.stringify(join(SKILL, 'components'))})
import mapa
print(json.dumps([mapa.paises(), mapa.plano(0, 0), mapa.plano(0, 60)]))
`
  ])
  assert.equal(r.status, 0, r.stderr)
  const [paises, ecuador, norte] = JSON.parse(r.stdout) as [Record<string, Pais>, number[], number[]]
  assert.ok(Object.keys(paises).length > 230)
  assert.equal(paises.AQ, undefined)
  for (const id of ['MX', 'BR', 'FR', 'NO', 'XK', 'SG', 'FJ', 'RU']) assert.ok(paises[id], id)
  const sinCodigo = Object.keys(paises).filter((k) => !/^[A-Z]{2}$/.test(k))
  assert.equal(sinCodigo.length, 5)
  for (const k of sinCodigo) assert.match(k, /^_/, 'una clave que ninguna fila puede llevar')
  // Quién queda a la izquierda y arriba de quién.
  const c = (id: string) => paises[id].c
  assert.ok(c('US')[0] < c('BR')[0] && c('BR')[0] < c('FR')[0] && c('FR')[0] < c('IN')[0] && c('IN')[0] < c('JP')[0])
  assert.ok(c('NO')[1] < c('ES')[1] && c('ES')[1] < c('BR')[1] && c('BR')[1] < c('NZ')[1] && ecuador[1] > norte[1])
  assert.ok(c('EC')[1] - ecuador[1] < 20 && c('EC')[1] > ecuador[1] - 5, 'Ecuador, en el ecuador')
  // Ningún contorno salta de un lado al otro, ni Rusia ni Fiyi, que cruzan los 180 grados.
  const area = (d: string) =>
    d
      .split('M')
      .filter(Boolean)
      .reduce((s, anillo) => {
        const ps = anillo
          .replace('Z', '')
          .split('L')
          .map((p) => p.split(',').map(Number))
        let a = 0
        for (const [i, [x, y]] of ps.entries()) {
          const [u, v] = ps[(i + 1) % ps.length]
          assert.ok(Math.abs(u - x) < 220, `un salto de ${x} a ${u}`)
          a += x * v - u * y
        }
        return s + Math.abs(a) / 2
      }, 0)
  for (const p of Object.values(paises)) if (p.d) area(p.d)
  // Las áreas guardan la proporción de verdad (en millones de km²): Groenlandia no sale como África.
  const km = area(paises.BR.d ?? '') / 8.5
  for (const [id, real] of [
    ['GL', 2.17],
    ['AU', 7.69],
    ['RU', 17.1],
    ['CD', 2.34]
  ] as const)
    assert.ok(Math.abs(area(paises[id].d ?? '') / km / real - 1) < 0.06, `${id}: ${area(paises[id].d ?? '') / km}`)
})

test('el mismo protagonista lleva el mismo color en todo el video', () => {
  const ed = edicion('bicicletas', 'vertical')
  const de = new Map<string, Set<number>>()
  for (const g of ed.graficos as Grafico[])
    for (const f of g.filas) if (f.color >= 0) de.set(f.id, (de.get(f.id) ?? new Set()).add(f.color))
  for (const [id, cs] of de) assert.equal(cs.size, 1, `${id}: ${[...cs]}`)
  assert.ok(de.size >= 3)
})

test('un tramo largo se acerca y se aleja solo, y la línea siempre tiene su punta a la vista', () => {
  const ed = edicion('bicicletas', 'vertical')
  const g = ed.graficos.find((x: Grafico) => x.forma === 'linea')
  assert.ok(g.claves.length >= 3, 'dos momentos y al menos un encuadre de más')
  for (let f = g.f0 + 40; f < g.f1; f += 6) {
    const r = linea(g, f, ed.letra, () => 'x')
    assert.ok(r.rotulos.length >= 2, `sin línea a la vista en el cuadro ${f} (va por ${posicion(g.marcas, f)})`)
  }
})

test('la misma historia sale igual, byte a byte, en dos corridas de Python', () => {
  const antes = process.env.PYTHONHASHSEED
  try {
    const corridas = ['1', '2', '3'].map((semilla) => {
      process.env.PYTHONHASHSEED = semilla
      return JSON.stringify(edicion('frutas', 'vertical'))
    })
    assert.equal(new Set(corridas).size, 1, 'el orden cambia de una corrida a otra')
  } finally {
    if (antes === undefined) delete process.env.PYTHONHASHSEED
    else process.env.PYTHONHASHSEED = antes
  }
})

test('el dinero nunca se escribe con un decimal, y el mapa se abre sobre los países con dato', () => {
  const ed = edicion('frutas', 'vertical')
  const de = (forma: string) => ed.graficos.find((g: Grafico) => g.forma === forma)
  assert.deepEqual(de('duelo').filas[0].textos, ['$42.50', '$28.00'])
  assert.deepEqual(de('duelo').filas[1].textos, ['1,800', '460'])
  const como = (tabla: object) => {
    const r = py([
      '-c',
      `
import json, sys
sys.path.insert(0, sys.argv[1])
import tablas as T
t = {**json.loads(sys.argv[2])}
for v in (12.5, 12):
    print(T.escribe(v, T.limpio(v, {"antes": "", "despues": "", **t, "decimales": T.decimales_de(t, [12.5, 12])})))
`,
      join(SKILL, 'components'),
      JSON.stringify(tabla)
    ])
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.trim().split(/\r?\n/)
  }
  assert.deepEqual(como({ unidad: 'pesos por kilo' }), ['12.50', '12'])
  assert.deepEqual(como({ unidad: 'por kilo', antes: '€' }), ['€12.50', '€12'])
  assert.deepEqual(como({ unidad: 'peso en kilos' }), ['12.5', '12'])
  assert.deepEqual(como({ unidad: 'millones de dólares' }), ['12.5', '12'])
  // El primer encuadre: todos los países con dato, y poco más.
  const [x0, y0, x1, y1] = de('mapa').claves[0].caja
  const con = de('mapa')
    .filas.filter((f: Suelto) => f.valores[0] !== null)
    .map((f: Suelto) => ed.paises[f.id].b)
  const [a0, b0, a1, b1] = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...con.map((b: number[]) => b[k])))
  assert.ok(x0 <= a0 && y0 <= b0 && x1 >= a1 && y1 >= b1, 'caben todos')
  assert.ok((x1 - x0) * (y1 - y0) < 1.6 * (a1 - a0) * (b1 - b0), 'sin medio mundo alrededor')
})

test('la pantalla nunca se queda vacía: el gancho está en el primer cuadro, cada forma ya se ve en el suyo y el final no se apaga', () => {
  for (const [nombre, formato] of [
    ['bicicletas', 'horizontal'],
    ['frutas', 'vertical']
  ]) {
    const ed = edicion(nombre, formato)
    const enCuadro = (f: number) => ed.clips.filter((c: Suelto) => c.f0 <= f && f < c.f1 && c.pieza !== 'subtitulo')
    const abre = enCuadro(0)
    assert.ok(abre.some((c: Suelto) => /da-tarjeta-1|da-titulo/.test(c.html)))
    for (const c of abre) assert.doesNotMatch(c.html, /data-entra|data-cuenta/, 'lo que abre ya está puesto')
    for (const e of ed.escenas) {
      const entran = enCuadro(e.f0).filter((c: Suelto) => /da-titulo|da-tarjeta-1/.test(c.html))
      assert.ok(entran.length, `«${e.nombre}» empieza sin su texto`)
      for (const c of entran)
        assert.doesNotMatch(c.html.split('</div>')[0], /data-entra="\w+ [1-9]/, 'entra sin esperar')
    }
    assert.ok(enCuadro(ed.duracion - 1).some((c: Suelto) => /da-titulo|da-tarjeta-1/.test(c.html)))
    // Solo se apaga lo que se va sin que nada ocupe su sitio: una nota a mitad de una gráfica.
    for (const c of ed.clips) if (/data-sale/.test(c.html)) assert.match(c.html, /da-nota/)
  }
})

test('en inglés, las palabras que pone el estilo salen en inglés', () => {
  const cambia = 'doc["idioma"] = "en"; doc["cuentas"] = [{"cifra": n, "cuenta": str(n)} for n in (19, 31, 9)]'
  const html = edicion('frutas', 'horizontal', cambia)
    .clips.map((c: Suelto) => c.html)
    .join('\n')
  assert.match(html, /Made-up data, for sample only\. Source: Muestra/)
  assert.doesNotMatch(html, /Fuente:|inventados/)
})

test('un año que falta en medio de una serie regular se ve que falta', () => {
  const r = py([
    '-c',
    `
import json, sys
sys.path.insert(0, ${JSON.stringify(join(SKILL, 'components'))})
import tablas as t, cifras as c
f = lambda s, i="es-419": [[n["valor"], n["dicho"]] for n in c.numeros_de(s, i)]
print(json.dumps([t.con_huecos(["2000", "2001", "2003", "2004"]), t.con_huecos(["1800", "1850", "1900", "2000", "2010", "2020"]),
  t.con_huecos(["Ene", "Feb", "Mar"]), f("tres punto cuatro millones y ochenta y tres por ciento en dos mil veinte"),
  f("In nineteen ninety-four, two hundred and five thousand; $1.5 million", "en"), f("doscientos cincuenta y seis mil trescientos")]))
`
  ])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), [
    ['2000', '2001', '2002', '2003', '2004'],
    ['1800', '1850', '1900', '2000', '2010', '2020'],
    ['Ene', 'Feb', 'Mar'],
    [
      [3400000, 'tres punto cuatro millones'],
      [83, 'ochenta y tres'],
      [2020, 'dos mil veinte']
    ],
    [
      [1994, 'nineteen ninety four'],
      [205000, 'two hundred and five thousand'],
      [1500000, '$1.5 million']
    ],
    [[256300, 'doscientos cincuenta y seis mil trescientos']]
  ])
})
