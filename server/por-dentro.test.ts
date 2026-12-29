import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { proyecta } from '../skills/por-dentro/plantilla/src/camara.ts'
import { ESCENARIOS } from '../skills/por-dentro/plantilla/src/escenarios.ts'
import type { V3 } from '../skills/por-dentro/plantilla/src/formas.ts'
import { barrido, juntas, MATERIALES } from '../skills/por-dentro/plantilla/src/materiales.ts'
import {
  conTodas,
  conVariante,
  esquinas,
  type Objeto,
  postura,
  todas
} from '../skills/por-dentro/plantilla/src/mecanismo.ts'
import {
  atraviesa,
  type Caja,
  type Clave,
  claveEn,
  delante,
  Guion,
  ido,
  madera,
  orilla,
  type P2,
  type Plan,
  type Rotulo,
  rotular
} from '../skills/por-dentro/plantilla/src/plan.ts'
import { deCajas, mapa } from '../skills/por-dentro/plantilla/src/vista.ts'
import {
  type Armado,
  armar,
  type Cual,
  CUADRO,
  type Formato,
  python,
  RAIZ,
  SKILL,
  video
} from './pruebas-por-dentro/proyecto.ts'

/*
 * El estilo «Por dentro» (issue 704): cada tratamiento hace lo suyo en los dos formatos, el mecanismo cumple su relación de
 * verdad y los rótulos ni se tapan ni tapan lo que nombran. Lo que la revisión rechaza está en `por-dentro-revision.test.ts`;
 * lo del Editor, en `por-dentro-capas.test.ts`. No se genera voz, ni se descarga nada, ni hace falta el navegador.
 */

const CUALES: Cual[] = ['candado', 'corazon']
const FORMATOS: Formato[] = ['vertical', 'horizontal']
const montados = new Map<string, Armado>()
function montado(cual: Cual, formato: Formato): Armado {
  const k = `${cual}-${formato}`
  const ya = montados.get(k)
  if (ya) return ya
  const v = video(cual)
  try {
    const a = armar(cual, v.dir, formato)
    montados.set(k, a)
    return a
  } finally {
    v.borrar()
  }
}
const guion = (a: Armado) => new Guion(conTodas(a.objeto), a.cajas, a.ed.dentro)
const objeto = (cual: string): Objeto =>
  JSON.parse(readFileSync(join(RAIZ, 'server', 'pruebas-por-dentro', cual, 'objeto.json'), 'utf8'))

test('por dentro: cada tratamiento hace lo suyo, en los dos formatos', () => {
  const vistos = new Set<string>()
  for (const cual of CUALES)
    for (const formato of FORMATOS) {
      const a = montado(cual, formato)
      const g = guion(a)
      for (const p of a.pasos.filter((x) => x.paso === 0)) {
        const fin = a.pasos.filter((x) => x.momento === p.momento)[0].f1 - 1
        const e = g.en(fin)
        const q = `${cual} ${formato}, momento ${p.momento + 1} (${p.tipo})`
        vistos.add(p.tipo)
        const visibles = Object.keys(a.objeto.piezas).filter((id) => (e.ve[id] ?? 1) > 0.5)
        if (p.tipo === 'abierto') assert.equal(e.abre, 1, q)
        else assert.equal(e.abre, 0, q)
        if (p.tipo === 'corte') assert.ok(e.corte.length || e.tajo, q)
        if (p.tipo === 'flujo')
          assert.ok(
            Object.values(e.caminos).some((x) => x === 1),
            q
          )
        if (p.tipo === 'cambio')
          assert.ok(e.objeto !== undefined && a.ed.dentro.variantes.some((x) => x.f0 === p.f0), q)
        // Lo conocido solo está cuando se compara.
        assert.equal(visibles.includes('escala'), p.tipo === 'escala', q)
        if (p.tipo === 'mecanismo') {
          const antes = g.en(p.f0)
          assert.notDeepEqual(antes.vars, g.en(fin).vars, `${q}: nada se mueve`)
        }
      }
    }
  assert.deepEqual([...vistos].sort(), [
    'abierto',
    'cambio',
    'capitulo',
    'corte',
    'detalle',
    'entero',
    'escala',
    'flujo',
    'mecanismo'
  ])
})

test('por dentro: el objeto cabe en su hueco cuando la cámara llega, en los dos formatos', () => {
  for (const cual of CUALES)
    for (const formato of FORMATOS) {
      const a = montado(cual, formato)
      const g = guion(a)
      const [w, h] = CUADRO[formato]
      const { planos } = a.ed.dentro
      assert.equal(planos[0].f0, 0)
      assert.equal(planos.at(-1)?.f1, a.ed.duracion)
      for (const [k, p] of planos.entries()) {
        if (k) assert.equal(p.f0, planos[k - 1].f1, `plano ${k}: queda un hueco`)
        if (p.ids.length || p.f1 - p.f0 < p.llega + 4) continue
        // Cuenta lo que ocupa desde que llega hasta que se va: en medio puede entrar una llave.
        const ps = [p.f0 + p.llega, p.f1 - 1].flatMap((f) => {
          const e = g.en(f)
          const van = Object.keys(e.posturas).filter((id) => (e.ve[id.split('#')[0]] ?? 1) > 0.5)
          return esquinas(e.objeto, a.cajas, e.posturas, e.abre, w > h, van, e.tajo?.id).map((x) =>
            proyecta(e.camara, x, w / h)
          )
        })
        const [x0, x1] = [Math.min(...ps.map((x) => x[0])), Math.max(...ps.map((x) => x[0]))]
        const [y0, y1] = [Math.min(...ps.map((x) => x[1])), Math.max(...ps.map((x) => x[1]))]
        const q = `${cual} ${formato}, plano ${k}`
        assert.ok(x0 > p.hueco.x - 0.08 && x1 < p.hueco.x + p.hueco.w + 0.08, `${q}: ${x0} a ${x1}`)
        assert.ok(y0 > p.hueco.y - 0.08 && y1 < p.hueco.y + p.hueco.h + 0.08, `${q}: ${y0} a ${y1}`)
        // Y lo llena: no se queda pequeño en medio de la nada.
        assert.ok(Math.max((x1 - x0) / p.hueco.w, (y1 - y0) / p.hueco.h) > 0.8, `${q}: se queda pequeño`)
      }
    }
})

test('por dentro: los subtítulos y la fuente se leen a 4,5 a 1 sobre lo más claro o lo más oscuro que pase por debajo', () => {
  const css = readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8')
  const rgb = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16))
  const luz = (c: number[]) =>
    [0.2126, 0.7152, 0.0722].reduce((s, k, i) => {
      const v = c[i] / 255
      return s + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    }, 0)
  const velo = (regla: string, claro: boolean) => {
    const de = css.split(`${regla} {`)[1].split('}')[0]
    const n = (k: string) => Number(new RegExp(`${k}: (\\d+)px`).exec(de)?.[1])
    const v = Number((claro ? /\.pd-abajo \{ --v: ([.\d]+)/ : /--v: ([.\d]+)/).exec(css)?.[1] ?? 0)
    const pasos = [
      ...de.matchAll(
        /(?:(transparent)|rgba\(var\(--h\), (?:([.\d]+)|(?:calc\()?var\(--v\)(?: \* ([.\d]+)\))?)\))(?: (\d+)%)?/g
      )
    ].map(([, nada, fijo, parte, en], i) => [
      en ? Number(en) / 100 : i ? 1 : 0,
      nada ? 0 : fijo ? Number(fijo) : v * Number(parte ?? 1)
    ])
    return (y: number) => {
      const t = (y - n('top')) / n('height')
      const a = pasos.findLast(([p]) => p <= t)
      const b = pasos.find(([p]) => p >= t)
      if (!a || !b) return 0
      return b[0] === a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0])
    }
  }
  // De dónde a dónde van el subtítulo y los dos renglones de la fuente.
  for (const [regla, desde, hasta] of [
    ['\n.pd-abajo', 1345, 1540],
    ['[data-formato="horizontal"] .pd-abajo', 895, 1020]
  ] as const) {
    // El brillo del metal; sobre papel, lo más hondo que se dibuja: la sangre en sombra.
    for (const [bloque, detras] of [
      ['.pd-marco', [255, 255, 255]],
      ['.pd-marco[data-aspecto="cristal"]', [255, 255, 255]],
      ['.pd-marco[data-aspecto="lamina"]', [194, 69, 63]],
      ['.pd-marco[data-claro]', [194, 69, 63]]
    ] as const) {
      const de = css.split(`${bloque} {`)[1].split('}')[0]
      const cuanto = velo(regla, detras[0] !== 255)
      const h = (/--h: ([\d, ]+)/.exec(de)?.[1] ?? '').split(',').map(Number)
      for (const nombre of ['letra', 'letra2', 'acento']) {
        const letra = luz(rgb(new RegExp(`--${nombre}: (#[0-9a-f]{6})`).exec(de)?.[1] ?? ''))
        for (let y: number = desde; y <= hasta; y += 5) {
          const k = cuanto(y)
          const fondo = luz(detras.map((v, i) => v * (1 - k) + h[i] * k))
          const hay = (Math.max(letra, fondo) + 0.05) / (Math.min(letra, fondo) + 0.05)
          assert.ok(hay >= 4.5, `${bloque}, ${nombre}, y ${y}: ${hay.toFixed(2)}`)
        }
      }
    }
  }
})

test('por dentro: abierto y en vertical, ninguna pieza queda bajo los subtítulos', () => {
  for (const cual of CUALES) {
    const a = montado(cual, 'vertical')
    const g = guion(a)
    const [w, h] = CUADRO.vertical
    let abiertos = 0
    for (const [k, p] of a.ed.dentro.planos.entries()) {
      for (let f = p.f0 + p.llega; f < p.f1; f += 5) {
        const e = g.en(f)
        if (p.ids.length || e.abre < 0.99) continue
        abiertos++
        const van = Object.keys(e.posturas).filter((id) => (e.ve[id.split('#')[0]] ?? 1) > 0.5)
        const ys = esquinas(e.objeto, a.cajas, e.posturas, e.abre, false, van, e.tajo?.id).map(
          (x) => proyecta(e.camara, x, w / h)[1] * h
        )
        // El subtítulo empieza en 1366: con sus letras altas y su sombra, 1356.
        assert.ok(
          Math.max(...ys) < 1356,
          `${cual}, plano ${k}, ${(f / 30).toFixed(1)} s: llega a ${Math.max(...ys).toFixed(0)}`
        )
      }
    }
    assert.ok(abiertos > 10, `${cual}: ningún plano abierto`)
  }
})

test('por dentro: nada se queda quieto, ni la cámara', () => {
  for (const cual of CUALES) {
    const a = montado(cual, 'vertical')
    const g = guion(a)
    for (let f = 0; f + 30 < a.ed.duracion; f += 45) {
      const [p, q] = [g.camara(f), g.camara(f + 30)]
      assert.ok(Math.hypot(...p.pos.map((x, e) => x - q.pos[e])) > 0.005, `${cual}, cuadro ${f}: la cámara no se mueve`)
    }
    // Y sin saltos, salvo en un corte seco.
    const cortes = new Set(a.ed.dentro.planos.filter((x) => x.corta).map((x) => x.f0))
    for (let f = 1; f < a.ed.duracion; f++) {
      if (cortes.has(f)) continue
      const [p, q] = [g.camara(f - 1), g.camara(f)]
      assert.ok(Math.hypot(...p.ade.map((x, e) => x - q.ade[e])) < 0.35, `${cual}, cuadro ${f}: la cámara salta`)
    }
  }
})

test('por dentro: de un corte a otro no se cierra el objeto delante de la cámara: se pasa a la toma ya abierta', () => {
  for (const formato of FORMATOS) {
    const a = montado('corazon', formato)
    const g = guion(a)
    const { cortes, planos } = a.ed.dentro
    const cambios = cortes.slice(1).filter((c, i) => cortes[i].f1 === c.f0)
    assert.ok(cambios.length >= 4, 'el corazón pasa de un corte a otro')
    for (const { f0, tajo } of cambios) {
      const q = `${formato}, cuadro ${f0}`
      assert.equal(planos.find((x) => x.f0 === f0)?.corta, true, `${q}: es un corte seco`)
      for (const f of [f0 - 1, f0, f0 + 5]) assert.equal(g.en(f).tajo?.sale, 1, `${q}: abierto en ${f}`)
      assert.equal(g.en(f0).tajo?.id, tajo, q)
    }
  }
})

test('por dentro: en la lámina, lo que aparece se descubre de abajo arriba con un borde, sin grano que la tinta vuelva negro', () => {
  const [min, max] = [-2, 3]
  assert.ok(barrido(min, max, 0) <= min, 'al empezar no se ve nada')
  assert.ok(barrido(min, max, 1) > max, 'al acabar se ve entera')
  let antes = Number.NEGATIVE_INFINITY
  for (let ve = 0; ve <= 1; ve += 0.1) {
    const y = barrido(min, max, ve)
    assert.ok(y > antes)
    antes = y
  }
})

test('por dentro: la mesa es una en cada toma: ni salta, ni crece, ni se acaba antes del borde del cuadro', () => {
  for (const cual of CUALES)
    for (const formato of FORMATOS) {
      const a = montado(cual, formato)
      const g = guion(a)
      const { planos, canales, ancho, alto } = a.ed.dentro
      const secos = new Set(planos.filter((x) => x.corta).map((x) => x.f0))
      let antes: ReturnType<Guion['en']> | undefined
      for (let f = 0; f < a.ed.duracion; f++) {
        const e = g.en(f)
        const q = `${cual} ${formato}, cuadro ${f}`
        const { mesa } = e
        if (antes && !secos.has(f)) {
          const { centro } = antes.mesa
          const mueve = [
            mesa.y - antes.mesa.y,
            mesa.radio - antes.mesa.radio,
            ...mesa.centro.map((x, i) => x - centro[i])
          ]
          const lejos = Math.max(...mueve.map(Math.abs))
          const abriendo = claveEn(canales.abre, f) !== claveEn(canales.abre, f - 1)
          assert.ok(lejos <= (abriendo ? 0.05 * mesa.radio : 1e-9), `${q}: la mesa salta ${lejos.toFixed(3)}`)
          assert.equal(mesa.veta, antes.mesa.veta, `${q}: los tablones cambian de tamaño`)
        }
        antes = e
        // Nada de lo que se ve la atraviesa.
        const van = Object.keys(e.posturas).filter((id) => (e.ve[id.split('#')[0]] ?? 1) > 0.01)
        const bajo = Math.min(...esquinas(e.objeto, a.cajas, e.posturas, e.abre, ancho > alto, van).map((p) => p[1]))
        assert.ok(mesa.y < bajo + 0.02, `${q}: algo queda debajo de la mesa`)
        for (const x of [-1, 1]) assert.ok(madera(e, x, -1, ancho / alto) > 0.5, `${q}: abajo se acaba la madera`)
      }
    }
})

test('por dentro: la mesa baja despacio cuando el objeto se abre, y no antes', () => {
  const a = montado('candado', 'vertical')
  const g = guion(a)
  const k = a.ed.dentro.canales.abre
  const i = k.findIndex((x, n) => n > 0 && x[1] > k[n - 1][1])
  const [de, hasta] = [k[i - 1][0], k[i][0]]
  const toma = Math.max(...a.ed.dentro.planos.filter((x) => x.corta && x.f0 <= de).map((x) => x.f0))
  assert.equal(g.en(de).mesa.y, g.en(toma).mesa.y)
  assert.ok(g.en(hasta).mesa.y < g.en(de).mesa.y - 0.2)
})

test('por dentro: tras un corte seco, lo que se ve ya está puesto', () => {
  for (const cual of CUALES) {
    const a = montado(cual, 'vertical')
    const g = guion(a)
    for (const { f0, corta } of a.ed.dentro.planos) {
      if (!corta || f0 + 12 >= a.ed.duracion) continue
      const [x, y] = [g.en(f0), g.en(f0 + 12)]
      for (const c of ['fantasma', 'caminos'] as const)
        for (const id of Object.keys(y[c]))
          assert.ok(Math.abs(x[c][id] - y[c][id]) < 1e-6, `${cual}, ${f0}: ${id} cambia tras el corte`)
      for (const id of Object.keys(a.objeto.piezas))
        assert.ok(
          Math.abs((x.ve[id] ?? 1) - (y.ve[id] ?? 1)) < 1e-6,
          `${cual}, ${f0}: ${id} aparece o se va tras el corte`
        )
    }
  }
})

test('por dentro: lo conocido aparece entero, con un solo borde: el chip no va sin su tarjeta', () => {
  const j = juntas({ escala: [-2, 3], 'escala-chip': [1, 1.5], aorta: [0, 4] })
  assert.deepEqual(j['escala-chip'], [-2, 3])
  assert.deepEqual(j.escala, [-2, 3])
  assert.deepEqual(j.aorta, [0, 4], 'cada pieza del objeto, con el suyo')
})

test('por dentro: ninguna pieza maciza de lo cortado cruza el papel cuando el resto se ve a través', () => {
  for (const formato of FORMATOS) {
    const a = montado('corazon', formato)
    const g = guion(a)
    let vistas = 0
    for (let f = 0; f < a.ed.duracion; f++) {
      const e = g.en(f)
      if (!e.tajo || e.tajo.sale > 0.995) continue
      const lleva = a.objeto.cortes?.[e.tajo.id].lleva ?? []
      // Lo que se va con lo de delante no viaja: se deshace en su sitio, y lejos ya no está.
      for (const id of lleva) {
        assert.equal(ido(e, id, 'entera'), 0, `${formato}, cuadro ${f}: ${id} viaja`)
        if (e.tajo.sale > 0.35) assert.ok(e.ve[id] < 0.01, `${formato}, cuadro ${f}: ${id} se ve con su mitad lejos`)
      }
      for (const [id, k] of Object.entries(e.fantasma)) {
        if (k < 0.01) continue
        vistas++
        assert.equal(ido(e, id, 'frente'), null, `${formato}, cuadro ${f}: la mitad de ${id} cruza el papel`)
      }
    }
    assert.ok(vistas > 0, 'el corazón pasa de un corte a verse a través')
    // Si algo se ve a través en una de las dos puntas del paso, no viaja la mitad de ninguna, tampoco la de las macizas.
    const { corte, ...canales } = a.ed.dentro.canales
    const ids = Object.keys(a.objeto.piezas)
    let macizas = 0
    for (const [i, [f1, v]] of corte.entries()) {
      const [f0, antes] = corte[i - 1] ?? [f1, v]
      const claras = [f0, f1].some((f) => ids.some((id) => claveEn(canales[`fantasma:${id}`] ?? [[0, 0]], f) > 0.01))
      if (v === antes || f1 <= f0 || !claras) continue
      for (let f = f0 + 1; f < f1; f++) {
        const e = g.en(f)
        for (const id of ids) {
          const viaja = ido(e, id, 'frente')
          assert.ok(!viaja, `${formato}, cuadro ${f}: la mitad de ${id} cruza el papel`)
          if (!e.tajo || viaja === null) continue
          macizas++
          // La de una maciza se borra en su sitio, poco a poco.
          const [ahora, luego] = [delante(e), delante(g.en(f + 1))]
          assert.ok(Math.abs(ahora - luego) < 0.15, `${formato}, cuadro ${f}: la mitad de ${id} aparece de golpe`)
        }
      }
    }
    assert.ok(macizas > 0, 'hay piezas macizas entre las que se ven a través')
  }
})

test('por dentro: con tu llave, las cinco parejas se separan justo en la línea de corte; con otra, no', () => {
  const o = conTodas(objeto('candado'))
  const borde = (x: Objeto, vars: Record<string, number>) => {
    const p = postura(x, todas(x, vars))
    return [1, 2, 3, 4, 5].map((k) => {
      const { perfil } = x.piezas[`perno-${k}`].solido as { perfil: [number, number][] }
      return p[`perno-${k}`][12] + Math.max(...perfil.map((q) => q[1]))
    })
  }
  const radio = (o.piezas.tambor.solido as { r: number }).r
  for (const x of borde(o, { fuera: 0 }))
    assert.ok(Math.abs(x - radio) < 0.02, `un perno acaba en ${x}, y el tambor en ${radio}`)
  const otra = borde(conVariante(o, 'otra-llave'), { fuera: 0 }).map((x) => x - radio)
  assert.ok(otra.some((x) => x > 0.05) && otra.some((x) => x < -0.05), `ni uno de más ni uno de menos: ${otra}`)
  // Sin llave, los contrapernos cruzan la línea: por eso no gira.
  for (const x of borde(o, { fuera: 1.3 })) assert.ok(x < radio - 0.05, `sin llave, un perno acaba en ${x}`)
})

test('por dentro: en el motor, el árbol de levas da media vuelta por cada una del cigüeñal', () => {
  const o = objeto('motor')
  const [a, b] = Object.keys(o.variables)
  assert.ok(a && !b, 'una sola variable mueve el motor entero')
  const angulo = (m: number[]) => Math.atan2(m[1], m[0])
  const [p, q] = [postura(o, todas(o, { [a]: 0 })), postura(o, todas(o, { [a]: 0.2 }))]
  const giran = Object.keys(o.piezas).map((id) => (angulo(q[id]) - angulo(p[id])) / (2 * Math.PI))
  assert.ok(
    giran.some((x) => Math.abs(Math.abs(x) - 0.2) < 1e-6),
    'nada gira con el cigüeñal'
  )
  assert.ok(
    giran.some((x) => Math.abs(Math.abs(x) - 0.1) < 1e-6),
    'nada gira a la mitad'
  )
})

test('por dentro: en el corazón nunca están abiertas a la vez las puertas de entrada y las de salida', () => {
  const o = objeto('corazon')
  let [entra, sale] = [0, 0]
  for (let k = 0; k < 400; k++) {
    const v = todas(o, { latido: k / 200 })
    assert.ok(v.entradas < 0.05 || v.salidas < 0.05, `en ${k / 200}: ${v.entradas} y ${v.salidas}`)
    entra = Math.max(entra, v.entradas)
    sale = Math.max(sale, v.salidas)
  }
  assert.ok(entra > 0.9 && sale > 0.9)
  // Sin cuerdas, las de entrada no llegan a cerrar mientras el ventrículo aprieta.
  assert.ok(todas(conVariante(o, 'sin-cuerdas'), { latido: 0.3 }).entradas > 0.3)
})

test('por dentro: lo conocido va a su medida de verdad', () => {
  for (const cual of CUALES) {
    const a = montado(cual, 'horizontal')
    const { min, max } = a.cajas.escala
    const mm = (max[0] - min[0]) * (a.objeto.medida as { uno_mm: number }).uno_mm
    assert.ok(Math.abs(mm - (cual === 'candado' ? 25.75 : 85.6)) < 0.15, `${cual}: ${mm} mm`)
  }
})

// Un objeto de cajas: una cáscara con dos piezas dentro y otra al lado, para los rótulos y lo que se ve.
const CAJAS = {
  cascara: { min: [-1, -1, -1] as V3, max: [1, 1, 1] as V3 },
  dentro: { min: [-0.3, -0.3, -0.3] as V3, max: [0.3, 0.3, 0.3] as V3 },
  alta: { min: [-0.2, 0.5, -0.2] as V3, max: [0.2, 0.8, 0.2] as V3 },
  lado: { min: [1.4, -0.4, -0.4] as V3, max: [2.2, 0.4, 0.4] as V3 }
}
const DE_CAJAS = {
  nombre: 'Cajas',
  variables: { x: 0 },
  piezas: Object.fromEntries(
    Object.keys(CAJAS).map((id) => [
      id,
      { nombre: id, material: 'acero', solido: { forma: 'grupo' }, cascara: id === 'cascara' }
    ])
  )
} as unknown as Objeto
function escena(formato: Formato, canales: Record<string, Clave[]> = {}, corte = false) {
  const [ancho, alto] = CUADRO[formato]
  const plan: Plan = {
    ...{ ancho, alto, fps: 30, vars: { x: [[0, 0]] }, variantes: [] },
    canales: { ...canales, ...(corte ? { corte: [[0, 1]] as Clave[] } : {}) },
    cortes: corte ? [{ f0: 0, f1: 99, planos: [{ n: [0, 0, 1], d: 0 }] }] : [],
    planos: [
      {
        ...{ f0: 0, f1: 90, corta: true, llega: 0, ids: [], az: 10, el: 8, fov: 24, gira: 2, acerca: 0.01 },
        hueco: { x: 0.2, y: 0.2, w: 0.6, h: 0.45 }
      }
    ]
  }
  const g = new Guion(DE_CAJAS, CAJAS, plan)
  const ve = (f: number) => {
    const e = g.en(f)
    return { e, m: mapa(e, deCajas(CAJAS), ancho, alto) }
  }
  return { plan, ve, libre: [60, 60, ancho - 120, alto - 120] as Caja }
}
const rotulo = (pieza: string, mas: Partial<Rotulo> = {}): Rotulo => ({
  id: pieza,
  f0: 0,
  f1: 90,
  w: 260,
  h: 60,
  pieza,
  ...mas
})
const tocan = (a: Caja, b: Caja) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

test('por dentro: un rótulo ni toca a otro, ni a lo escrito, ni a la pieza que nombra, en ningún cuadro', () => {
  for (const formato of FORMATOS)
    for (const corte of [false, true]) {
      const { plan, ve, libre } = escena(formato, corte ? {} : { 'fantasma:cascara': [[0, 1]] }, corte)
      const ocupado: Caja = [80, 226, 500, 120]
      const tanda = ['dentro', 'alta', 'lado'].map((p) => rotulo(p))
      const r = rotular(ve, plan, tanda, libre, [ocupado])
      assert.deepEqual(r.mal, [], `${formato}, corte ${corte}`)
      const cajas = r.puestos.map((p): Caja => [p.x, p.y, 260, 60])
      for (const [i, a] of cajas.entries()) {
        assert.ok(!tocan(a, ocupado), 'encima de lo escrito')
        for (const b of cajas.slice(i + 1)) assert.ok(!tocan(a, b), 'uno encima de otro')
        for (const f of [0, 20, 45, 70, 89]) {
          const { m } = ve(f)
          m.quien.forEach((q, c) => {
            if (q < 0 || m.ids[q] !== r.puestos[i].id) return
            const celda: Caja = [(c % m.w) * 8, Math.floor(c / m.w) * 8, 8, 8]
            assert.ok(!tocan(a, celda), `cuadro ${f}: tapa «${r.puestos[i].id}»`)
          })
        }
      }
    }
})

test('por dentro: el hilo cuelga de un punto que se ve, y sigue a su pieza al girar', () => {
  const { plan, ve, libre } = escena('vertical', {}, true)
  const r = rotular(ve, plan, [rotulo('dentro'), rotulo('lado')], libre, [])
  assert.deepEqual(r.mal, [])
  for (const p of r.puestos)
    for (const f of [0, 45, 89]) {
      const { e, m } = ve(f)
      const [x, y] = proyecta(e.camara, p.ancla, plan.ancho / plan.alto)
      const cerca = [-1, 0, 1].flatMap((j) =>
        [-1, 0, 1].map((l) => m.quien[(Math.floor(y * m.h) + j) * m.w + Math.floor(x * m.w) + l])
      )
      assert.ok(
        cerca.some((q) => m.ids[q] === p.id),
        `cuadro ${f}: el hilo de «${p.id}» señala otra cosa`
      )
    }
})

test('por dentro: un nombre no cae sobre otra pieza, y su hilo ni cruza otro nombre, ni otro hilo, ni otra pieza', () => {
  for (const formato of FORMATOS) {
    // Las piezas separadas: aquí un hilo que cruza otra pieza parece que la señala.
    const { plan, ve, libre } = escena(formato, { abre: [[0, 1]], 've:cascara': [[0, 0]] })
    const r = rotular(
      ve,
      plan,
      ['dentro', 'alta', 'lado'].map((p) => rotulo(p)),
      libre,
      []
    )
    assert.deepEqual(r.mal, [], formato)
    const { e, m } = ve(45)
    const van = r.puestos.map((p) => {
      const caja: Caja = [p.x, p.y, 260, 60]
      const [x, y] = proyecta(e.camara, p.ancla, plan.ancho / plan.alto)
      const b: P2 = [x * plan.ancho, y * plan.alto]
      return { id: p.id, caja, b, a: orilla(caja, b) }
    })
    for (const u of van) {
      let ajenas = 0
      m.quien.forEach((q, c) => {
        if (q < 0 || m.ids[q] === u.id) return
        const celda: Caja = [(c % m.w) * 8, Math.floor(c / m.w) * 8, 8, 8]
        assert.ok(!tocan(u.caja, celda), `${formato}: «${u.id}» cae sobre «${m.ids[q]}»`)
        if (atraviesa(u.a, u.b, celda)) ajenas++
      })
      assert.ok(ajenas < 16, `${formato}: el hilo de «${u.id}» cruza otra pieza`)
      for (const o of van)
        if (o !== u) assert.ok(!atraviesa(u.a, u.b, o.caja), `${formato}: el hilo de «${u.id}» cruza «${o.id}»`)
    }
  }
})

test('por dentro: los nombres de dos sitios de una misma pieza no se confunden', () => {
  const { plan, ve, libre } = escena('horizontal', { 've:dentro': [[0, 0]], 've:alta': [[0, 0]] })
  const sitios: Record<string, V3> = { izquierda: [-0.6, 0, 1], derecha: [0.6, 0, 1] }
  const tanda = Object.entries(sitios).map(([id, p]) => rotulo('cascara', { id, punto: [...p, 0.3] }))
  const r = rotular(ve, plan, tanda, libre, [])
  assert.deepEqual(r.mal, [])
  const { e } = ve(45)
  const en = (p: V3): P2 => {
    const [x, y] = proyecta(e.camara, p, plan.ancho / plan.alto)
    return [x * plan.ancho, y * plan.alto]
  }
  for (const p of r.puestos) {
    const otro = en(sitios[p.id === 'izquierda' ? 'derecha' : 'izquierda'])
    const suyo = en(p.ancla)
    const caja: Caja = [p.x, p.y, 260, 60]
    assert.ok(!atraviesa(orilla(caja, suyo), suyo, [otro[0] - 20, otro[1] - 20, 40, 40]), `el hilo de «${p.id}»`)
    assert.ok(Math.hypot(...orilla(caja, otro).map((v, k) => v - otro[k])) > 40, `«${p.id}» cae en el otro sitio`)
  }
})

test('por dentro: si el único sitio libre engaña, el nombre no se pone', () => {
  const { plan, ve } = escena('horizontal', { abre: [[0, 1]], 've:cascara': [[0, 0]] })
  const { e, m } = ve(45)
  const en = (q: V3): P2 => {
    const [x, y] = proyecta(e.camara, q, plan.ancho / plan.alto)
    return [x * plan.ancho, y * plan.alto]
  }
  // Lo que ocupa «lado» en el cuadro.
  const suyas = [...m.quien].flatMap((q, c) =>
    q >= 0 && m.ids[q] === 'lado' ? [[(c % m.w) * 8, Math.floor(c / m.w) * 8]] : []
  )
  const [x0, x1] = [Math.min(...suyas.map((c) => c[0])), Math.max(...suyas.map((c) => c[0])) + 8]
  const [y0, y1] = [Math.min(...suyas.map((c) => c[1])), Math.max(...suyas.map((c) => c[1])) + 8]
  const chico = { w: 90, h: 40 }
  const pon = (r: Rotulo[], libre: Caja) => rotular(ve, plan, r, libre, []).mal
  // Encima de otra pieza.
  assert.deepEqual(pon([rotulo('dentro', chico)], [x0, y0, x1 - x0, y1 - y0]), ['dentro|sin sitio'])
  // Al otro lado de ella: el hilo la cruzaría.
  const medio = (y0 + y1) / 2
  assert.deepEqual(pon([rotulo('dentro', chico)], [x1 + 40, medio - 25, 200, 60]), ['dentro|sin sitio'])
  // Y sin nadie en medio, ahí mismo cabe el de «lado».
  assert.deepEqual(pon([rotulo('lado', chico)], [x1 + 40, medio - 25, 200, 60]), [])

  // Lejos de lo suyo y pegado a otra: parecería el nombre de esa.
  assert.deepEqual(pon([rotulo('dentro', chico)], [x0 - 40, y1 + 24, 120, 60]), ['dentro|sin sitio'])

  // Dos sitios de una misma pieza: el hilo de uno no pasa por el otro.
  const caras = escena('horizontal', { 've:dentro': [[0, 0]], 've:alta': [[0, 0]], 've:lado': [[0, 0]] })
  const sitio = (id: string, x: number) => rotulo('cascara', { ...chico, id, punto: [x, 0, 1, 0.25] })
  const derecha = en([1, 0, 1])
  const ahi: Caja = [derecha[0] + 80, derecha[1] - 50, 400, 100]
  assert.deepEqual(rotular(caras.ve, caras.plan, [sitio('lejos', -0.6)], ahi, []).mal, [])
  assert.deepEqual(rotular(caras.ve, caras.plan, [sitio('lejos', -0.6), sitio('cerca', 0.5)], ahi, []).mal, [
    'lejos|sin sitio'
  ])
})

test('por dentro: las dos paredes del corazón se comparan a su medida, y en pantalla se ve la misma proporción', () => {
  const o = objeto('corazon') as unknown as { puntos: Record<string, { cota: [V3, V3] }>; medida: { uno_mm: number } }
  const mide = ([p, q]: [V3, V3]) => Math.hypot(...p.map((v, k) => v - q[k]))
  const [d, i] = [o.puntos['pared-d'].cota, o.puntos['pared-i'].cota]
  assert.ok(mide(i) / mide(d) > 2.7 && mide(i) / mide(d) < 3.3, `${mide(i) / mide(d)}`)
  for (const formato of FORMATOS) {
    const a = montado('corazon', formato)
    const cotas = a.ed.clips.filter((c) => c.html.includes('data-cota'))
    assert.equal(cotas.length, 2, 'cada pared lleva su cota')
    const f = Math.max(...cotas.map((c) => c.f0)) + 20
    assert.ok(
      cotas.every((c) => c.f0 <= f && c.f1 > f),
      'se ven a la vez'
    )
    const { camara } = guion(a).en(f)
    const [w, h] = CUADRO[formato]
    const largo = ([p, q]: [V3, V3]) => {
      const [u, v] = [p, q].map((x) => proyecta(camara, x, w / h))
      return Math.hypot((u[0] - v[0]) * w, (u[1] - v[1]) * h)
    }
    assert.ok(largo(i) / largo(d) > 2.3 && largo(i) / largo(d) < 3.7, `${formato}: ${largo(i) / largo(d)}`)
  }
})

test('por dentro: de lo que está encerrado o fuera no se pone rótulo: se dice', () => {
  const cerrado = escena('vertical')
  assert.deepEqual(rotular(cerrado.ve, cerrado.plan, [rotulo('dentro')], cerrado.libre, []).mal, ['dentro|no se ve'])
  const sinSitio = escena('vertical', { 'fantasma:cascara': [[0, 1]] })
  assert.deepEqual(rotular(sinSitio.ve, sinSitio.plan, [rotulo('dentro', { w: 1000 })], [60, 700, 960, 200], []).mal, [
    'dentro|sin sitio'
  ])
  // Con el corte se ve lo de dentro, y la tapa de la cáscara no cuenta como lo de dentro.
  const { m } = escena('vertical', {}, true).ve(40)
  const van = new Set([...m.quien].filter((q) => q >= 0).map((q) => m.ids[q]))
  assert.ok(van.has('cascara') && van.has('dentro') && van.has('alta'))
})

test('por dentro: los textos no se pisan ni se salen de lo que las redes dejan ver', () => {
  const dato = (html: string, k: string) => Number(new RegExp(`${k}:(-?[\\d.]+)px`).exec(html)?.[1] ?? Number.NaN)
  for (const cual of CUALES)
    for (const formato of FORMATOS) {
      const { ed } = montado(cual, formato)
      const texto = ed.clips.filter((c) => c.pieza !== 'adorno')
      assert.ok(texto.length > 20)
      for (const c of texto) {
        const [x, y, tam] = [dato(c.html, 'left'), dato(c.html, 'top'), dato(c.html, 'font-size')]
        const q = `${cual} ${formato}, ${c.id}: ${c.html.slice(0, 90)}`
        assert.ok(
          tam >= (c.html.includes('pd-fuente') ? (formato === 'vertical' ? 34 : 30) : 36),
          `${q}: letra de ${tam}`
        )
        assert.ok(x >= 60 && y >= 50, q)
        if (formato === 'vertical') assert.ok(y + tam < 1500 && y > 200, q)
        else assert.ok(y + tam < 1050, q)
      }
      // Un título se va antes de que lo repita el subtítulo, y dos no están a la vez.
      const titulos = texto.filter((c) => /pd-(titulo|idea)/.test(c.html))
      for (const [i, a] of titulos.entries())
        for (const b of titulos.slice(i + 1)) assert.ok(a.f1 <= b.f0 || b.f1 <= a.f0)
      const subs = texto.filter((c) => c.pieza === 'subtitulo').sort((a, b) => a.f0 - b.f0)
      for (const [i, s] of subs.slice(1).entries())
        assert.ok(subs[i].f1 <= s.f0 + 1, `los subtítulos ${i} y ${i + 1} se pisan`)
    }
})

test('por dentro: cada frase del guion se subtitula entera, o nada si es la que ya dice el título', () => {
  const palabras = (x: string) => x.replace(/<[^>]*>/g, '').match(/[\p{L}\p{N}]+/gu) ?? []
  for (const cual of CUALES) {
    const guion = readFileSync(join(RAIZ, 'server', 'pruebas-por-dentro', cual, 'guion.md'), 'utf8')
    const dicho = guion.replace(/^#.*$/gm, '').trim()
    const frases = dicho.split(/(?<=[.?!])\s+/)
    for (const formato of FORMATOS) {
      const subs = montado(cual, formato).ed.clips.filter((c) => c.pieza === 'subtitulo')
      const van = subs.sort((a, b) => a.f0 - b.f0).flatMap((c) => palabras(c.html))
      const calladas: string[] = []
      for (const frase of frases) {
        const suyas = palabras(frase)
        if (van.slice(0, suyas.length).join(' ') === suyas.join(' ')) van.splice(0, suyas.length)
        else calladas.push(frase)
      }
      // Solo falta la pregunta con que abre, que está escrita en el título; y no queda ningún trozo suelto de otra.
      assert.deepEqual(calladas, [frases[0]], `${cual} ${formato}`)
      assert.deepEqual(van, [], `${cual} ${formato}: quedan trozos de una frase cortada`)
    }
  }
})

test('por dentro: ante la duda, la frase se subtitula', () => {
  const calla = (frase: string, titulo: string, hasta = 300) =>
    python(
      'import director\nprint(json.dumps(director.repite(sys.argv[1].split(), 10, 90, [(0, int(sys.argv[3]), sys.argv[2])])))',
      frase,
      titulo,
      String(hasta)
    )
  const pregunta = '¿Cómo sabe un candado que es tu llave?'
  assert.equal(calla(pregunta, '¿Cómo sabe que es tu llave?'), true)
  assert.equal(calla(pregunta, '¿Cómo sabe que es tu llave?', 80), false, 'el título se va antes de que acabe')
  assert.equal(calla('El corazón mide más o menos lo que un puño que late.', 'Un puño que late'), false)
  assert.equal(calla('Tu llave es la que sabe cómo.', '¿Cómo sabe que es tu llave?'), false, 'otro orden')
  assert.equal(calla('La sangre no vuelve atrás.', 'La sangre vuelve atrás'), false, 'dice lo contrario')
})

test('por dentro: los efectos suenan cuando pasa lo suyo: los dos ruidos, en cada latido', () => {
  const { golpes } = montado('corazon', 'horizontal')
  const de = (n: string) => golpes.filter((g) => g[1] === n)
  assert.ok(de('latido_1').length > 60 && Math.abs(de('latido_1').length - de('latido_2').length) < 8)
  const candado = montado('candado', 'vertical').golpes.map((g) => g[1])
  assert.ok(candado.includes('click_1') && candado.includes('corte_1') && candado.includes('moneda_1'))
})

test('por dentro: el Python y la plantilla hablan de lo mismo: escenarios, materiales y aspectos', () => {
  const [escenarios, aspectos] = python(
    'import letras, montaje\nprint(json.dumps([list(montaje.ESCENARIOS), list(letras.ASPECTOS)]))'
  ) as string[][]
  assert.deepEqual(escenarios, Object.keys(ESCENARIOS))
  const css = readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8')
  for (const a of aspectos.slice(1)) assert.ok(css.includes(`[data-aspecto="${a}"]`), a)
  for (const cual of [...CUALES, 'motor'])
    for (const [id, p] of Object.entries(objeto(cual).piezas))
      assert.ok(p.material in MATERIALES, `${cual}, ${id}: ${p.material}`)
  // Los dos videos de prueba no se parecen ni en el aspecto ni en el escenario.
  const [a, b] = CUALES.map((c) => montado(c, 'vertical').ed)
  assert.ok(a.aspecto !== b.aspecto && a.escenario !== b.escenario)
})

test('por dentro: la card es solo del creador, va en los dos idiomas y tiene su portada y su voz', () => {
  const cards = JSON.parse(readFileSync(join(RAIZ, 'cards.json'), 'utf8'))
  const c = (Array.isArray(cards) ? cards : cards.cards).find((x: { id: string }) => x.id === 'por-dentro')
  assert.ok(c.soloCreador && c.voz.propia && c.en.voz.propia && c.en.title && c.en.description)
  assert.equal(c.lote.prefijo, 'dentro-')
  assert.deepEqual(Object.keys(c.en.etapas).sort(), c.etapas.map((e: { nombre: string }) => e.nombre).sort())
  assert.match(readFileSync(join(RAIZ, 'web', 'src', 'Iconos.tsx'), 'utf8'), new RegExp(`\\n  ${c.icon}: \\[`))
})
