import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import type { Browser } from 'playwright-core'
import {
  DESLUMBRA,
  ocupa,
  proyecta,
  type Recuadro,
  rincones,
  solEn,
  tapaElSol,
  type V3
} from '../skills/datos-animados/plantilla/src/mundo/encuadre.ts'
import {
  type Estado,
  GIRA,
  MEDIDAS,
  Plan,
  TALLA,
  type Toma
} from '../skills/datos-animados/plantilla/src/mundo/plan.ts'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { chromiumDelSistema } from './chromium.ts'
import { edicionDePrueba, PROYECTOS, SKILL, type Suelto } from './datos-animados/proyecto.ts'
import { pythonDelSistema } from './medios.ts'
import { dibujar, type Estilo, empaquetar, type Formato, TAMANOS } from './pruebas-entrada.ts'

/*
 * El aspecto `mundo` de «Datos animados»: los datos contados con cosas en un lugar en 3D. Aquí corre el plan de verdad
 * (`plan.ts`, sin navegador ni three) y se mira lo que promete: que haya exactamente las cosas que dice la cifra, que nada de
 * lo que se lee se tape ni se salga en los dos formatos, y que `--revisa` diga cómo arreglar lo que no se puede contar.
 */

const LUGARES = ['mundo-ciudad', 'mundo-puerto', 'mundo-campo']
const FORMATOS = Object.keys(TAMANOS) as Formato[]
const ediciones = new Map<string, Suelto>()
const edicion = (n: string, f: Formato): Suelto => {
  const k = `${n} ${f}`
  if (!ediciones.has(k)) ediciones.set(k, edicionDePrueba(n, f))
  return ediciones.get(k)
}
const planDe = (ed: Suelto) => new Plan(ed.mundo, ed.ancho, ed.alto, ed.duracion)
const cadaCaso = (haz: (que: string, ed: Suelto, n: string) => void) => {
  for (const n of LUGARES) for (const f of FORMATOS) haz(`${n} ${f}`, edicion(n, f), n)
}

type Doc = Record<string, unknown>
function revisa(nombre: string, cambia: (m: Suelto, d: Suelto) => void): { bien: boolean; dice: string } {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-mundo-'))
  const dir = join(casa, 'datos-prueba')
  try {
    cpSync(join(PROYECTOS, nombre), dir, { recursive: true })
    const leer = (n: string) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Doc
    const [m, d] = [leer('momentos.json'), leer('datos.json')]
    cambia(m, d)
    writeFileSync(join(dir, 'momentos.json'), JSON.stringify(m))
    writeFileSync(join(dir, 'datos.json'), JSON.stringify(d))
    const r = spawnSync(
      pythonDelSistema(),
      ['-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa'],
      { encoding: 'utf8' }
    )
    return { bien: r.status === 0, dice: r.stdout + r.stderr }
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}

test('hay en la escena exactamente las cosas que dicen los datos, y la cifra acaba en la suya', () => {
  cadaCaso((que, ed, n) => {
    const leer = (a: string) => JSON.parse(readFileSync(join(PROYECTOS, n, a), 'utf8'))
    const [{ tablas }, { momentos }] = [leer('datos.json'), leer('momentos.json')]
    const plan = planDe(ed)
    let contadas = 0
    for (const [k, toma] of (ed.mundo.tomas as Toma[]).entries()) {
      const mo = momentos[k]
      const e = plan.en(toma.f1 - 1)
      if (!mo.objeto) {
        assert.equal(e.cosas.length, 0, `${que}, momento ${k + 1}: nada que contar`)
        continue
      }
      const t = tablas[mo.tabla]
      for (const [i, id] of (
        (mo.fila ? [mo.fila] : (mo.filas ?? t.filas.map((f: Suelto) => f.id))) as string[]
      ).entries()) {
        const v = t.filas.find((f: Suelto) => f.id === id).valor
        const son = mo.de ? (v * mo.de) / 100 : v / (mo.cada ?? 1)
        const objeto = typeof mo.objeto === 'string' ? mo.objeto : mo.objeto[id]
        const suyas = e.cosas.filter((c) => c.bloque === i)
        assert.equal(suyas.filter((c) => c.contada).length, son, `${que}, momento ${k + 1}, ${id}`)
        assert.ok(suyas.every((c) => c.que === objeto))
        assert.equal(suyas.length, mo.de ?? son, `${que}, momento ${k + 1}: las que no cuentan van en gris`)
        contadas++
      }
      assert.ok(
        e.cosas.every((c) => c.anda === undefined && !c.v),
        `${que}, momento ${k + 1}: todas en su sitio`
      )
      if (!toma.cifra) continue
      assert.equal(e.dice, toma.cifra.texto)
      // Mientras llegan, la cifra dice las que hay: nunca más, nunca hacia atrás.
      let antes = 0
      for (let f = toma.f0; f < toma.f1; f += 5) {
        const { cosas, llegadas, dice } = plan.en(f)
        assert.equal(llegadas, cosas.filter((c) => c.contada).length)
        assert.ok(llegadas >= antes, `${que}: la cuenta retrocede en ${f}`)
        antes = llegadas
        // La cifra no cuenta: a medio camino diría un dato que no es.
        assert.equal(dice, toma.cifra.texto, `${que}: en ${f} dice ${dice}`)
      }
    }
    assert.ok(contadas >= 3, que)
  })
})

/** Lo que ocupa la cifra en el cuadro, letra por letra, con lo que se echa hacia atrás. */
function cajaDeCifra(e: Estado, aspecto: number): Recuadro | null {
  if (!e.letras.length) return null
  const ps = e.letras.flatMap((l): V3[] => {
    const w = ({ ...e.toma.cifra?.anchos, ...e.toma.anchos }[l.c] ?? 0.66) * l.k
    const h = 0.72 * l.k
    return [0, w].flatMap((x) =>
      [0, h].map((y): V3 => {
        const [Y, Z] = [y * Math.cos(l.rx), y * Math.sin(l.rx)]
        return [l.x + x * Math.cos(l.ry) + Z * Math.sin(l.ry), l.y + Y, l.z - x * Math.sin(l.ry) + Z * Math.cos(l.ry)]
      })
    )
  })
  return ocupa(e.cam, ps, aspecto)
}
type Caja = [number, number, number, number]
const cruzan = (a: Caja, b: Caja, aire = 0) =>
  a[0] < b[0] + b[2] + aire && b[0] < a[0] + a[2] + aire && a[1] < b[1] + b[3] + aire && b[1] < a[1] + a[3] + aire

test('lo que se lee no se sale, no se monta y no queda sobre el sol, en los dos formatos', () => {
  cadaCaso((que, ed) => {
    const plan = planDe(ed)
    const { ancho: W, alto: H } = ed
    const vertical = H > W
    const segura: Caja = vertical ? [80, 220, 840, 1220] : [96, 54, 1728, 972]
    const dentro = (c: Caja, de: Caja, aire = 1) =>
      c[0] >= de[0] - aire &&
      c[1] >= de[1] - aire &&
      c[0] + c[2] <= de[0] + de[2] + aire &&
      c[1] + c[3] <= de[1] + de[3] + aire
    for (const [k, toma] of (ed.mundo.tomas as Toma[]).entries()) {
      const donde = `${que}, momento ${k + 1}`
      const textos = toma.textos as Caja[]
      for (const [i, a] of textos.entries()) {
        assert.ok(dentro(a, segura), `${donde}: un texto fuera de lo que se ve: ${a}`)
        for (const b of textos.slice(i + 1)) assert.ok(!cruzan(a, b), `${donde}: se montan ${a} y ${b}`)
      }
      if (toma.velo) continue
      const zona = toma.zona as Caja
      if (toma.forma !== 'paisaje')
        for (const t of textos) assert.ok(!cruzan(zona, t), `${donde}: la escena pisa un texto: ${zona} y ${t}`)
      for (let f = toma.f0; f < toma.f1; f += 7) {
        const e = plan.en(f)
        const zona = (e.plano.zona ?? toma.zona) as Caja
        const [mx, my, mw, mh] = toma.marco as Caja
        const marco: Caja = [mx, Math.min(my, zona[1]), mw, my + mh - Math.min(my, zona[1])]
        const letras: Recuadro[] = ((e.plano.textos ?? textos) as Caja[]).map(([x, y, w, h]) => ({
          x0: x / W,
          y0: y / H,
          x1: (x + w) / W,
          y1: (y + h) / H
        }))
        const c = cajaDeCifra(e, W / H)
        // Al entrar sube desde el suelo: su sitio es el del final.
        if (c && (toma.f0 === 0 || f > toma.f0 + 24) && (e.plano.tipo !== 'calle' || f > e.plano.f0 + 24)) {
          const caja: Caja = [c.x0 * W, c.y0 * H, (c.x1 - c.x0) * W, (c.y1 - c.y0) * H]
          assert.ok(
            dentro(caja, zona, 4),
            `${donde}, cuadro ${f}: la cifra se sale: ${caja.map(Math.round)} de ${zona}`
          )
          assert.ok(
            caja[3] > (vertical ? 50 : 40),
            `${donde}, cuadro ${f}: la cifra es muy chica (${Math.round(caja[3])} px)`
          )
          letras.push(c)
        }
        if (toma.rotulo && e.plano.tipo !== 'calle') {
          const [w, h] = toma.rotulo
          const rs = plan.rotulosEn(f).map((r): Caja => [r.x - w / 2, r.y, w, h])
          assert.equal(rs.length, toma.bloques.length)
          for (const [i, r] of rs.entries()) {
            assert.ok(dentro(r, zona), `${donde}, cuadro ${f}: un rótulo fuera: ${r}`)
            for (const q of rs.slice(i + 1)) assert.ok(!cruzan(r, q), `${donde}, cuadro ${f}: dos rótulos montados`)
          }
        }
        if (e.plano.tipo !== 'cerca' && e.plano.tipo !== 'calle')
          for (const q of e.cosas.filter((q) => q.contada && q.anda === undefined && !q.v)) {
            const p = proyecta(e.cam, [q.x, q.y + MEDIDAS[q.que].h / 2, q.z], W / H)
            assert.ok(
              p.lejos > 0 && dentro([p.x * W, p.y * H, 0, 0], marco, 6),
              `${donde}, cuadro ${f}: algo que se cuenta no se ve entero`
            )
          }
        const sol = solEn(e.cam, e.sol[0], e.sol[1], W / H)
        assert.ok(
          !tapaElSol(
            sol,
            letras.map((r) => encoge(r, 0.004)),
            W / H
          ),
          `${donde}, cuadro ${f}: el sol detrás de lo que se lee`
        )
      }
    }
  })
  assert.ok(DESLUMBRA > 0.05)
})
/** Un pelo menos por lado: el sol se mide en cinco momentos de cada plano y entre ellos la cámara se mueve. */
const encoge = (r: Recuadro, d: number): Recuadro => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d })

test('lo que se cuenta se ve grande: la gente, de cuerpo entero; los grupos, parejos; la cifra sola, en su lugar', () => {
  let solas = 0
  cadaCaso((que, ed) => {
    const plan = planDe(ed)
    const [W, H] = [ed.ancho, ed.alto]
    for (const [k, toma] of (ed.mundo.tomas as Toma[]).entries()) {
      const donde = `${que}, momento ${k + 1}`
      for (const p of toma.planos.filter((p) => p.tipo !== 'cerca' && p.tipo !== 'calle')) {
        const f = Math.max(p.f0 + 12, (toma.cuenta?.[1] ?? toma.f0) + 20)
        if (f >= toma.f1) continue
        const e = plan.en(f)
        if (toma.con === 'parada') {
          const q = e.cosas[0]
          const [pie, cabeza] = [0, 1.8].map((y) => proyecta(e.cam, [q.x, q.y + y, q.z], W / H).y)
          assert.ok(
            pie - cabeza > (H > W ? 0.155 : 0.4),
            `${donde}: la gente mide ${(pie - cabeza).toFixed(2)} del alto`
          )
        }
        if (toma.forma !== 'cifra') continue
        const c = cajaDeCifra(e, W / H) as Recuadro
        assert.ok(c.x1 - c.x0 > (H > W ? 0.6 : 0.4), `${donde}: la cifra no llena su hueco`)
        if (ed.mundo.lugar === 'puerto') continue
        solas++
        assert.ok(
          e.tarima && e.letras.every((l) => l.y >= (e.tarima?.alto ?? 99)),
          `${donde}: la cifra va en su tarima`
        )
        assert.ok(e.cam.pos[1] < 10, `${donde}: se mira desde ${e.cam.pos[1].toFixed(0)} m: el lugar no se ve`)
      }
      if (toma.forma !== 'grupos' && toma.forma !== 'escala') continue
      const e = plan.en(toma.f1 - 1)
      const frentes = toma.bloques.map((_, i) =>
        Math.max(...e.cosas.filter((c) => c.bloque === i).map((c) => c.z + MEDIDAS[c.que].l / 2))
      )
      assert.ok(
        Math.max(...frentes) - Math.min(...frentes) < 1.5,
        `${donde}: los grupos no empiezan parejos: ${frentes}`
      )
    }
  })
  assert.ok(solas >= 8)
})

test('lo de cerca enfoca a alguien, aunque la primera fila no esté llena', () => {
  const corros = edicionDePrueba(
    'mundo-ciudad',
    'vertical',
    `doc["momentos"][4] = {"palabra": "Y mira quién", "forma": "multitud", "tabla": "lleva", "fila": "autos", "objeto": "persona", "por": 4, "titulo": "En mesas de cuatro"}`
  )
  const plan = planDe(corros)
  const toma = (corros.mundo.tomas as Toma[])[4]
  const plano = toma.planos[1]
  plano.tipo = 'cerca'
  for (const lado of [1, -1] as const) {
    plano.lado = lado
    const { cam, cosas } = plan.en(plano.f0 + 20)
    const lejos = Math.min(...cosas.map((c) => Math.hypot(c.x - cam.mira[0], c.z - cam.mira[2])))
    assert.ok(lejos < 0.8, `por el lado ${lado} mira a un hueco: lo más cerca queda a ${lejos.toFixed(1)} m`)
  }
})

test('los planos: ninguno pasa de tres segundos, lo de cerca es breve y no cuenta, y dos videos no salen iguales', () => {
  cadaCaso((que, ed) => {
    for (const toma of ed.mundo.tomas as Toma[]) {
      const ps = toma.planos
      for (const [i, p] of ps.entries()) {
        const dura = (ps[i + 1]?.f0 ?? toma.f1) - p.f0
        assert.ok(dura <= 90, `${que}: un plano de ${dura} cuadros`)
        if (p.tipo !== 'cerca') continue
        assert.ok(dura <= 60 && i > 0 && i < ps.length - 1, `${que}: lo de cerca va en medio y dura poco`)
        assert.ok((toma.cuenta?.[1] ?? 0) < p.f0, `${que}: de cerca no se cuenta`)
      }
    }
  })
  const como = (titulo: string) => {
    const { mundo } = edicionDePrueba('mundo-ciudad', 'vertical', `doc["portada_titulo"] = "${titulo}"`)
    return JSON.stringify([mundo.color, mundo.tomas.map((t: Toma) => t.planos.map((p) => [p.tipo, p.lado]))])
  }
  assert.equal(new Set(['La fila de hoy', 'Todos a la vez', 'Un bus vale treinta'].map(como)).size, 3)
  assert.equal(como('La fila de hoy'), como('La fila de hoy'))
})

test('de camino entre lo que se cuenta, el letrero llena el ancho, se lee entero y nada se le pone delante', () => {
  let calles = 0
  cadaCaso((que, ed) => {
    const plan = planDe(ed)
    const [W, H] = [ed.ancho, ed.alto]
    for (const toma of ed.mundo.tomas as Toma[])
      for (const [i, p] of toma.planos.entries()) {
        if (p.tipo !== 'calle') continue
        calles++
        const fin = (toma.planos[i + 1]?.f0 ?? toma.f1) - 1
        const e = plan.en(fin)
        const q = e.letrero
        assert.ok(q && e.letras.length, `${que}, cuadro ${fin}: sin letrero`)
        const caja = ocupa(
          e.cam,
          [-1, 1].flatMap((a) => [-1, 1].map((b): V3 => [q.x + (a * q.w) / 2, q.y + (b * q.h) / 2, q.z])),
          W / H
        )
        const [x, , w] = toma.marco
        const y = Math.min(toma.marco[1], p.zona?.[1] ?? toma.marco[1])
        const h = toma.marco[1] + toma.marco[3] - y
        assert.ok(caja.x0 * W >= x - 8 && caja.x1 * W <= x + w + 8, `${que}, cuadro ${fin}: el letrero se sale de lado`)
        assert.ok(caja.y0 * H >= y - 8 && caja.y1 * H <= y + h + 8, `${que}, cuadro ${fin}: el letrero se sale`)
        assert.ok((caja.x1 - caja.x0) * W > w * 0.8, `${que}, cuadro ${fin}: el letrero no llena el ancho`)
        assert.ok(e.cam.pos[1] < 10, `${que}, cuadro ${fin}: no se va a la altura de quien pasa`)
        // Lo que hay entre la cámara y el letrero no lo alcanza a tapar.
        for (const c of e.cosas.filter((c) => c.z > q.z && c.z < e.cam.pos[2] - 1)) {
          const alto = proyecta(e.cam, [c.x, c.y + MEDIDAS[c.que].h, c.z], W / H)
          if (alto.x > caja.x0 && alto.x < caja.x1)
            assert.ok(alto.y > caja.y1 - 0.01, `${que}, cuadro ${fin}: «${c.que}» tapa el letrero`)
        }
      }
  })
  assert.ok(calles >= 10, `${calles} planos de calle`)
})

test('el letrero entra volteándose, sin pasar por encima de ningún texto', () => {
  let entradas = 0
  cadaCaso((que, ed) => {
    const plan = planDe(ed)
    const aspecto = ed.ancho / ed.alto
    for (const toma of ed.mundo.tomas as Toma[]) {
      if (toma.planos[0].tipo !== 'calle' || !toma.f0) continue
      entradas++
      for (let f = toma.f0; f < toma.f0 + 18; f++) {
        const { cam, letrero: q } = plan.en(f)
        assert.ok(q)
        const puntas = [-1, 1].flatMap((a) =>
          [-1, 1].map((b): V3 => {
            const k = (b * q.h) / 2
            return [q.x + (a * q.w) / 2, q.y + k * Math.cos(q.rx), q.z + k * Math.sin(q.rx)]
          })
        )
        const c = ocupa(cam, puntas, aspecto)
        for (const [x, y, w, h] of toma.textos as Caja[])
          assert.ok(
            c.x1 * ed.ancho < x || c.x0 * ed.ancho > x + w || c.y1 * ed.alto < y || c.y0 * ed.alto > y + h,
            `${que}, cuadro ${f}: el letrero pasa por encima de ${[x, y, w, h]}`
          )
      }
    }
  })
  assert.ok(entradas >= 2, `${entradas} letreros que entran`)
})

/** «De cada 10, tantos»: el mismo grupo cuenta a otros, y el letrero cambia con la voz. */
const CAMBIA = `doc["momentos"][4] = {"palabra": "Y mira quién", "forma": "multitud", "tabla": "viajes", "fila": "bus", "objeto": "auto", "de": 10, "titulo": "De cada diez"}; doc["momentos"].insert(5, {"palabra": "en su auto", "fila": "auto"})`

test('al cambiar de fila cuentan otras, las mismas cosas siguen ahí y el letrero dice la nueva', () => {
  for (const f of FORMATOS) {
    const ed = edicionDePrueba('mundo-ciudad', f, CAMBIA)
    const plan = planDe(ed)
    const toma = (ed.mundo.tomas as Toma[])[4]
    const [cambio] = toma.cambios ?? []
    assert.ok(cambio && cambio.f > toma.f0 && cambio.f < toma.f1)
    const antes = plan.en(cambio.f - 1)
    const luego = plan.en(toma.f1 - 1)
    assert.deepEqual([antes.llegadas, antes.dice], [3, '3 de 10'])
    assert.deepEqual([luego.llegadas, luego.dice], [5, '5 de 10'])
    assert.equal(luego.cosas.length, 10)
    assert.ok(
      ed.golpes.some(([t]: [number]) => Math.abs(t - (cambio.f + 4) / 30) < 0.01),
      'el letrero suena al voltearse'
    )
    assert.deepEqual(
      toma.letreros?.map((l) => [l.grande, l.chico]),
      [
        ['30%', 'EN BUS'],
        ['50%', 'EN AUTO']
      ]
    )
  }
})

test('en una comparación «de tantas», cada grupo tiene las mismas y se encienden las suyas', () => {
  const ed = edicionDePrueba(
    'mundo-ciudad',
    'vertical',
    `doc["momentos"][4] = {"palabra": "Y mira quién", "forma": "grupos", "tabla": "viajes", "filas": ["bus", "auto"], "objeto": "casa", "de": 10, "titulo": "De cada diez"}; doc["momentos"].insert(5, {"palabra": "en su auto", "enfoca": ["auto"]})`
  )
  const toma = (ed.mundo.tomas as Toma[])[4]
  const e = planDe(ed).en(toma.f1 - 1)
  assert.deepEqual(
    [0, 1].map((b) => e.cosas.filter((c) => c.bloque === b && c.contada).length),
    [3, 5]
  )
  assert.equal(e.cosas.length, 20)
  // Cuando la voz habla de uno, se camina entre los suyos.
  assert.ok(toma.planos.some((p) => p.tipo === 'calle' && p.grupo === 1))
})

test('--revisa: lo que no se puede contar con honestidad dice cómo arreglarlo', () => {
  const casos: [string, string, (m: Suelto, d: Suelto) => void, RegExp][] = [
    ['sin lugar', 'mundo-ciudad', (m) => delete m.lugar, /pasa en un `lugar`: puerto, ciudad, campo/],
    ['una hora que no hay', 'mundo-ciudad', (m) => (m.hora = 'alba'), /`hora` es dia, tarde, ocaso, noche/],
    ['un color que se pierde', 'mundo-campo', (m) => (m.color = 'lima'), /se confunde con el fondo de campo/],
    [
      'demasiadas cosas',
      'mundo-ciudad',
      (m) => delete m.momentos[1].cada,
      /serían 120,000 «auto» y caben hasta 300: pon `"cada": 1000`/
    ],
    [
      'cosas partidas',
      'mundo-ciudad',
      (m) => (m.momentos[1].cada = 50000),
      /120,000 no se puede contar con cosas enteras de 50,000: pon `"cada": 1000`/
    ],
    [
      'una lancha en la calle',
      'mundo-ciudad',
      (m) => (m.momentos[1].objeto = 'lancha'),
      /lancha no va en ciudad: va en puerto/
    ],
    [
      'una cosa que no hay',
      'mundo-ciudad',
      (m) => (m.momentos[1].objeto = 'vaca'),
      /`objeto` dice con qué se cuenta: persona, auto/
    ],
    [
      'parte que no sale entera',
      'mundo-ciudad',
      (_, d) => (d.tablas.viajes.filas[0].valor = 36),
      /36 no son cosas enteras de 10: pon `"de": 20`/
    ],
    [
      'la misma cosa a escala',
      'mundo-ciudad',
      (m) => (m.momentos[5].objeto = { bus: 'auto', autos: 'auto' }),
      /con cosas distintas a su tamaño de verdad/
    ],
    [
      'grupos en el muelle',
      'mundo-puerto',
      (m) => (m.momentos[4].objeto = 'persona'),
      /la gente va en el muelle y solo en `multitud`/
    ],
    [
      'más de cinco en una lancha',
      'mundo-puerto',
      (m) => (m.momentos[2].por = 9),
      /`por` es cuántas van juntas: de 2 a 5/
    ],
    [
      'una cifra larguísima',
      'mundo-campo',
      (_, d) => (d.tablas.ahorro.filas[0].valor = 12500000000),
      /es larga para la escena: hasta 12 letras/
    ],
    [
      'una forma del mundo en otro aspecto',
      'mundo-ciudad',
      (m) => (m.aspecto = 'noche'),
      /forma «multitud»: es del aspecto mundo/
    ],
    [
      'una tarima que no va ahí',
      'mundo-ciudad',
      (m) => (m.momentos[6].con = 'cosecha'),
      /`con` es gasolinera, estacion, mercado, dinero, hogar/
    ],
    [
      'una tarima en la bahía',
      'mundo-puerto',
      (m) => (m.momentos[5].con = 'dinero'),
      /flota en la bahía: no lleva `con`/
    ],
    [
      'una fila nueva sin «de»',
      'mundo-ciudad',
      (m) => m.momentos.splice(2, 1, { palabra: 'Compara los tres', fila: 'sur' }),
      /cambiar de `fila` sin otra `forma` va en una multitud con `de`/
    ],
    [
      'un letrero que no se lee de un golpe',
      'mundo-ciudad',
      (m) => (m.momentos[1].letrero = 'Todos los autos del norte'),
      /`letrero` se lee en medio segundo: hasta 12 letras/
    ],
    [
      'palabras en color que no están',
      'mundo-ciudad',
      (m) => (m.momentos[7].destaca = 'otra cosa'),
      /`destaca` son las palabras del `texto`/
    ],
    ['un lugar en otro aspecto', 'frutas', (m) => (m.lugar = 'campo'), /`lugar` es del aspecto mundo/]
  ]
  for (const [que, proyecto, rompe, dice] of casos) {
    const r = revisa(proyecto, rompe)
    assert.equal(r.bien, false, que)
    assert.match(r.dice, dice, que)
  }
})

test('la escala se lee en pantalla, con «≈» si no sale justa', () => {
  const linea = (cambia: string, n = 'mundo-ciudad') =>
    edicionDePrueba(n, 'vertical', cambia)
      .clips.filter((c: Suelto) => c.html.includes('da-escala'))
      .map((c: Suelto) => c.html.replace(/<[^>]+>/g, ''))
  assert.deepEqual(linea(''), ['Cada auto = 1,000', 'Cada auto = 1,000'])
  const pesos = `doc["momentos"][6] = {**doc["momentos"][6], "forma": "multitud", "objeto": "billete", "cada": 200}; doc["momentos"][6].pop("con")`
  assert.ok(linea(pesos).includes('Cada billete = $200'))
  const casi = linea(pesos.replace('200', '90'))
  assert.ok(casi.includes('Cada billete ≈ $90'), casi.join(' | '))
  assert.deepEqual(linea('', 'mundo-puerto'), ['5 personas en cada lancha'])
  assert.ok(linea('doc["idioma"] = "en"; doc.pop("cuentas", 0)', 'mundo-puerto').includes('5 people in each boat'))
})

test('una tarjeta puede llevar una sola cosa enorme, entera y bajo su texto, y cada escena su hora', () => {
  for (const f of FORMATOS) {
    const ed = edicionDePrueba(
      'mundo-ciudad',
      f,
      `doc["momentos"][7] |= {"objeto": "auto", "destaca": "adelante", "hora": "noche"}; doc["momentos"][0]["hora"] = "dia"`
    )
    const plan = planDe(ed)
    const tomas = ed.mundo.tomas as Toma[]
    const toma = tomas[7]
    assert.equal(plan.en(toma.f0 + 5).hora, 3)
    assert.equal(plan.en(5).hora, 0)
    assert.equal(plan.en(toma.f0 + 5).cosas.length, 0, 'no es algo que se cuente')
    assert.ok(ed.clips.some((c: Suelto) => c.html.includes('>adelante</span>') && c.html.includes('class="da-clave"')))
    for (let g = toma.f0; g < toma.f1; g += 9) {
      const { cam } = plan.en(g)
      const k = TALLA('auto')
      const { w, h, l } = MEDIDAS.auto
      const c = ocupa(cam, rincones([0, 0, 0], w * k, h * k, l * k, GIRA), ed.ancho / ed.alto)
      const [x, y, zw, zh] = toma.zona
      assert.ok(c.x0 * ed.ancho >= x - 4 && c.x1 * ed.ancho <= x + zw + 4, `${f}, cuadro ${g}: se sale de lado`)
      assert.ok(c.y0 * ed.alto >= y - 4 && c.y1 * ed.alto <= y + zh + 4, `${f}, cuadro ${g}: se monta en el texto`)
    }
  }
})

test('una cosa que vale un millón lo dice en singular', () => {
  const r = spawnSync(
    pythonDelSistema(),
    [
      '-B',
      '-X',
      'utf8',
      '-c',
      `import sys; sys.path.insert(0, sys.argv[1]); import escenario as M
for u in ("millones de personas", "miles de millones de dólares", "miles de autos"):
    t = {"unidad": u, "antes": "", "despues": "", "decimales": 0}
    print(M.dice_escala({"bloques": [{"objeto": "auto", "n": 3}], "tabla": t, "objetos": ["auto"], "cada": 1, "justa": True}, "es-419"))`,
      join(SKILL, 'components')
    ],
    { encoding: 'utf8' }
  )
  assert.deepEqual(r.stdout.trim().split(/\r?\n/), [
    'Cada auto = 1 millón de personas',
    'Cada auto = mil millones de dólares',
    'Cada auto = mil autos'
  ])
})

test('los demás aspectos siguen como estaban: con su pie, sus cambios y sin nada de la escena', () => {
  for (const n of ['bicicletas', 'frutas']) {
    const ed = edicionDePrueba(n, 'vertical')
    assert.ok(!('mundo' in ed) && !('mundo' in ed.portada))
    assert.ok(ed.pie > 0 && ed.cortes.length > 2)
  }
})

test('un título que llena su renglón en «vivo» cabe aunque la letra abra sus parejas', () => {
  const titulos = (aspecto: string): string[] =>
    edicionDePrueba('bicicletas', 'horizontal', `doc["aspecto"] = "${aspecto}"`).clips.flatMap((c: Suelto) =>
      c.html.includes('da-titulo') ? [c.html] : []
    )
  const ancho = (l: string[], t: string) => Number(/width:(\d+)px/.exec(l.find((h) => h.includes(t)) ?? '')?.[1])
  // «hizo enorme» mide 499 px letra por letra y 502 como lo dibuja el navegador: en 500 bajaba «enorme» a otro renglón.
  assert.equal(ancho(titulos('vivo'), 'se hizo enorme'), 504)
  assert.equal(ancho(titulos('noche'), 'se hizo enorme'), 500)
})

/** Lo que cada sistema lee del alto de una letra en su archivo: Windows, `usWin…`; los demás, `hhea`. En em. */
function altos(ttf: Buffer) {
  const tabla = (que: string) => {
    for (let i = 12; i < 12 + 16 * ttf.readUInt16BE(4); i += 16)
      if (ttf.toString('latin1', i, i + 4) === que) return ttf.readUInt32BE(i + 8)
    throw new Error(`sin ${que}`)
  }
  const em = ttf.readUInt16BE(tabla('head') + 18)
  const [hhea, os2] = [tabla('hhea'), tabla('OS/2')]
  return {
    windows: { sube: ttf.readUInt16BE(os2 + 74) / em, baja: ttf.readUInt16BE(os2 + 76) / em },
    resto: { sube: ttf.readInt16BE(hhea + 4) / em, baja: -ttf.readInt16BE(hhea + 6) / em }
  }
}

test('el fondo de un renglón no llega a las letras del de arriba, en ningún sistema', () => {
  // En Windows, Archivo Black mide 1.35 em: el fondo del segundo renglón cortaba «¿Qué» y «llega» (#847).
  const css = readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8')
  const cara = css.match(/@font-face \{ font-family: "Datos Archivo Black";[^}]*\}/)?.[0] ?? ''
  const dicho = (que: string) => Number(cara.match(new RegExp(`${que}-override: ([\\d.]+)%`))?.[1] ?? Number.NaN) / 100
  const renglon = Number(css.match(/\.da-portada \{ color: var\(--tinta\); line-height: ([\d.]+)/)?.[1])
  const ttf = readFileSync(join(SKILL, '..', 'video-base', 'assets', 'fonts', 'ArchivoBlack-Regular.ttf'))
  // Lo que bajan «g», «j» o «ç» de su renglón; lo que sube «É».
  const [BAJA, SUBE] = [0.211, 0.885]
  for (const clase of ['da-r', 'da-clave']) {
    const regla = css.match(new RegExp(`\\.${clase} \\{[^}]*padding: ([\\d.]+)em [\\d.]+em ([\\d.]+)em`))
    const [arriba, abajo] = [Number(regla?.[1]), Number(regla?.[2])]
    for (const [sistema, lee] of Object.entries(altos(ttf))) {
      const sube = dicho('ascent') || lee.sube
      const baja = dicho('descent') || lee.baja
      assert.ok(renglon - sube - arriba > BAJA, `${sistema}: el fondo de .${clase} corta lo que baja del de arriba`)
      assert.ok(sube + arriba > SUBE, `${sistema}: el fondo de .${clase} cubre sus tildes`)
      assert.ok(sube + baja + arriba + abajo >= renglon, `${sistema}: entre dos fondos de .${clase} no queda raya`)
    }
  }
  // Donde ya se veía bien, se ve igual.
  const { resto } = altos(ttf)
  assert.deepEqual([dicho('ascent'), dicho('descent')], [resto.sube, resto.baja])
})

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (r) => r && existsSync(r)
)
/** three solo está donde ya se hizo un video: en una copia recién bajada, el dibujo se salta y lo demás no. */
const MODULOS = join(SKILL, 'plantilla', 'node_modules')
const TRES = existsSync(join(MODULOS, 'three'))
let navegador: Browser | undefined
before(async () => {
  if (CHROME && TRES)
    navegador = await chromium.launch({
      executablePath: CHROME,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    })
})
after(() => navegador?.close())

test('un cuadro de verdad: la escena se pinta y ningún texto se monta en otro', {
  skip: (!CHROME && 'sin Chromium') || (!TRES && 'sin three en la plantilla (se instala con el primer video)')
}, async () => {
  const ed = structuredClone(edicion('mundo-ciudad', 'vertical'))
  const e: Estilo = {
    ...{ archivo: 'datos-animados/plantilla/src/Datos.tsx', nombre: 'Datos', datos: () => ed, modulos: MODULOS }
  }
  const js = await empaquetar(e, 'vertical')
  const page = await (navegador as Browser).newPage()
  page.setDefaultTimeout(ESPERA * 4)
  await page.addInitScript('globalThis.__name = (f) => f')
  const publicos = Object.fromEntries(
    ['ArchivoBlack-Regular', 'Inter-SemiBold'].map((n) => {
      const ttf = readFileSync(join(SKILL, '..', 'video-base', 'assets', 'fonts', `${n}.ttf`)).toString('base64')
      return [`assets/datos/fonts/${n}.ttf`, `data:font/ttf;base64,${ttf}`]
    })
  )
  try {
    // Una cuenta con su escala, y una gráfica sobre el lugar borroso con un título que llena sus dos renglones.
    for (const k of [1, 3]) {
      await dibujar(page, js, e, 'vertical', { cuadro: ed.mundo.tomas[k].f0 + 50, publicos })
      const { colores, cajas } = await page.evaluate(() => {
        const c = document.querySelector('canvas') as HTMLCanvasElement
        const o = new OffscreenCanvas(36, 64).getContext('2d') as OffscreenCanvasRenderingContext2D
        o.drawImage(c, 0, 0, 36, 64)
        const { data } = o.getImageData(0, 0, 36, 64)
        const vistos = new Set<number>()
        for (let i = 0; i < data.length; i += 4)
          vistos.add((data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4))
        const textos = [
          ...document.querySelectorAll<HTMLElement>('.da-titulo, .da-unidad, .da-escala, .da-fuente, .da-karaoke')
        ].filter((x) => x.offsetParent)
        const caja = (x: HTMLElement): [number, number, number, number] => {
          const r = x.getBoundingClientRect()
          return [r.x, r.y, r.width, r.height]
        }
        return { colores: vistos.size, cajas: textos.map((x) => ({ que: x.className, caja: caja(x) })) }
      })
      assert.ok(colores > 40, `la escena tiene ${colores} colores: no se pintó`)
      assert.ok(cajas.length >= 3)
      const escala = cajas.find((c) => c.que.includes('da-escala'))
      assert.ok(k !== 1 || (escala && escala.caja[3] < 60), `la escala va en un renglón: ${escala?.caja}`)
      for (const [i, a] of cajas.entries())
        for (const b of cajas.slice(i + 1)) assert.ok(!cruzan(a.caja, b.caja), `momento ${k + 1}: ${a.que} y ${b.que}`)
    }
  } finally {
    await page.close()
  }
})
