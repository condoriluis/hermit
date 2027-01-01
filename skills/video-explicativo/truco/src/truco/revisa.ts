/** Lo que se sabe del video sin dibujarlo: si los pasos están bien escritos y, ya con sus segundos, si se entiende lo que se ve.
 *  Lo corre `scripts/truco.py` con Node (`truco.mjs`), en `--revisa` y antes del render. */
import { Arma, medidor } from './arma.ts'
import { COSAS } from './cosas.ts'
import { COMUNES, HORAS, Plan, PASOS, PLANTAS, proyecta, QUE, type Doc, type Paso } from './plan.ts'
import { sitios, zona } from './rotula.ts'

const LUGARES = ['huerto', 'cocina']
export const PAREDES = ['azulejo', 'blanca', 'terracota', 'verde', 'crema', 'azul']
export const MESAS = ['piedra', 'madera', 'oscura']
const CLIMAS = ['sol', 'nublado', 'lluvia']
const GUIAS = ['suelo', 'trepa', 'galeria', 'no']
const PUNTOS = ['nodulo', 'raiz', 'semilla', 'suelo', 'hoja', 'agua', 'pared', 'boca', 'tapa', 'tallos', 'hojas']
const DE_COSA = ['es', 'x', 'z', 'talla', 'color', 'giro', 'sobre', 'liquido', 'lleno', 'etapa', 'mustia']
/** Lo más que una misma toma aguanta quieta, en segundos. */
export const LARGO = 5.6
/** Un paso que lleva varias tomas por dentro aguanta un poco más. */
export const aguanta = (plan: Plan, i: number) => LARGO * (plan.tomas[i].medio.length > 1 ? 1.25 : 1)
const lista = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : x === undefined ? [] : [String(x)])

/** Las faltas de escritura: claves, nombres y lo que cada paso pide. No hace falta saber los segundos. */
export function escritura(doc: Doc): string[] {
  const e: string[] = []
  const todas = { ...COSAS, ...PLANTAS } as Record<string, { guarda?: unknown }>
  const { lugar, cosas } = doc
  if (!LUGARES.includes(lugar?.es)) e.push(`lugar: \`es\` es ${LUGARES.join(' o ')}`)
  if (lugar?.pared && !PAREDES.includes(lugar.pared)) e.push(`lugar: \`pared\` es ${PAREDES.join(', ')}`)
  if (lugar?.mesa && !MESAS.includes(lugar.mesa)) e.push(`lugar: \`mesa\` es ${MESAS.join(', ')}`)
  if (!Object.keys(cosas ?? {}).length) e.push('sin `cosas`: lo que sale en el video, cada una con su `es`')
  for (const [id, c] of Object.entries(cosas ?? {})) {
    if (!(c?.es in todas)) {
      const parecidas = Object.keys(todas).filter((k) => k.startsWith(String(c?.es ?? '').slice(0, 3)))
      e.push(
        `cosa «${id}»: no hay «${c?.es}». ${parecidas.length ? `¿Es ${parecidas.join(' o ')}?` : `Hay ${Object.keys(todas).join(', ')}`}`
      )
      continue
    }
    const sobran = Object.keys(c).filter((k) => !DE_COSA.includes(k))
    if (sobran.length) e.push(`cosa «${id}»: ${sobran.join(', ')} no va; lleva ${DE_COSA.join(', ')}`)
    const suyo =
      c.es in PLANTAS && lugar?.es === 'huerto'
        ? 'huerto'
        : ((COSAS[c.es] as { lugar?: string } | undefined)?.lugar ?? 'los dos')
    if (LUGARES.includes(suyo) && suyo !== lugar?.es)
      e.push(`cosa «${id}»: ${c.es} es cosa de ${suyo}, y este video pasa en ${lugar?.es}`)
    if (c.sobre && !(c.sobre in cosas)) e.push(`cosa «${id}»: \`sobre\` nombra «${c.sobre}», que no está en \`cosas\``)
  }
  doc.pasos.forEach((p, i) => {
    const q = `momento ${i + 1} (${p.paso})`
    const d = PASOS[p.paso]
    if (!d) return void e.push(`momento ${i + 1}: no hay paso «${p.paso}»; hay ${Object.keys(PASOS).join(', ')}`)
    if (d.lugar && d.lugar !== lugar?.es) e.push(`${q}: ese paso es de ${d.lugar}`)
    const crudo = p as unknown as Record<string, unknown>
    const faltan = d.pide.filter((k) => crudo[k] === undefined)
    if (faltan.length) e.push(`${q}: le falta ${faltan.join(', ')}`)
    const sobran = Object.keys(crudo).filter((k) => !['a', 'z', ...COMUNES, ...d.pide, ...d.lleva].includes(k))
    if (sobran.length)
      e.push(`${q}: ${sobran.join(', ')} no va aquí; lleva ${[...d.pide, ...d.lleva].join(', ') || 'solo lo común'}`)
    for (const k of ['cosa', 'cosas', 'con', 'en', 'junto', 'contra', 'frena'])
      for (const id of lista(crudo[k]))
        if (!(id in cosas)) e.push(`${q}: \`${k}\` nombra «${id}», que no está en \`cosas\``)
    for (const id of Object.keys(p.crecen ?? {}))
      if (!(id in cosas) || !(cosas[id].es in PLANTAS))
        e.push(`${q}: \`crecen\` nombra «${id}», que no es una planta de \`cosas\``)
    if (p.que && QUE[p.paso] && !QUE[p.paso].includes(p.que)) e.push(`${q}: \`que\` es ${QUE[p.paso].join(', ')}`)
    if (p.que === 'poros' && cosas[p.cosa ?? '']?.es !== 'olla_barro') e.push(`${q}: «poros» es de una olla_barro`)
    if (p.que === 'bacterias' && cosas[p.cosa ?? '']?.es !== 'frijol') e.push(`${q}: «bacterias» es de un frijol`)
    if (p.paso === 'crece' && !(cosas[p.cosa ?? '']?.es in PLANTAS)) e.push(`${q}: solo crece una planta`)
    if (p.hora && !(p.hora in HORAS)) e.push(`${q}: \`hora\` es ${Object.keys(HORAS).join(', ')}`)
    if (p.clima && !CLIMAS.includes(p.clima)) e.push(`${q}: \`clima\` es ${CLIMAS.join(', ')}`)
    if (p.guia && !GUIAS.includes(p.guia)) e.push(`${q}: \`guia\` es ${GUIAS.join(', ')}`)
    for (const r of p.rotulos ?? []) {
      if (!r?.texto || [...r.texto].length > 18)
        e.push(`${q}: un rótulo lleva \`texto\` de hasta 18 letras («${r?.texto ?? ''}»)`)
      if (r?.cosa && !(r.cosa in cosas))
        e.push(`${q}: el rótulo «${r.texto}» apunta a «${r.cosa}», que no está en \`cosas\``)
      if (r?.punto && !PUNTOS.includes(r.punto))
        e.push(`${q}: el rótulo «${r.texto}»: \`punto\` es ${PUNTOS.join(', ')}`)
    }
    if ((p.rotulos ?? []).length > 3) e.push(`${q}: más de 3 rótulos a la vez no se leen`)
  })
  const P = doc.pasos
  if (P.length && P[0].paso !== 'gancho') e.push('el primer momento es un `gancho`: algo golpea en el primer segundo')
  if (P.length && !['cierre', 'resultado'].includes(P[P.length - 1].paso))
    e.push('el último momento es un `cierre` (la pregunta o el «guárdalo»)')
  if (P.length && P[0].paso === 'gancho' && !P[0].cosa && !P[0].cosas?.length)
    e.push('el `gancho` no dice qué cae: `cosa` o `cosas`')
  return e
}

const nombre = (p: Paso, i: number) => `momento ${i + 1} (${p.paso}, ${p.a.toFixed(1)} s)`
/** Lo que se ve, con los segundos ya puestos: lo que para y lo que solo se avisa. */
export function vista(doc: Doc): { fallos: string[]; avisos: string[]; plan: Plan } {
  const plan = new Plan(doc, medidor())
  const fallos: string[] = []
  const avisos: string[] = []
  const { ancho: w, alto: h } = doc
  const asp = w / h
  if (!plan.golpes.some((g) => g.t <= 0.8 && g.f >= 0.5))
    fallos.push('nada golpea en el primer segundo: el `gancho` tira sus cosas al suelo, a la mesa o al agua')
  doc.pasos.forEach((p, i) => {
    const D = p.z - p.a
    const ho = doc.holgura ?? 0
    const min = PASOS[p.paso].minimo * (1 - ho)
    if (D < min)
      fallos.push(
        `${nombre(p, i)} dura ${D.toFixed(1)} s y no se alcanza a ver: necesita ${min} s (más palabras o otro paso)`
      )
    if (D > aguanta(plan, i) * (1 + ho) + (i === doc.pasos.length - 1 ? 1.5 : 0))
      fallos.push(
        `${nombre(p, i)} dura ${D.toFixed(1)} s sin que cambie nada: pártelo en dos pasos (tope ${aguanta(plan, i)} s)`
      )
    const a = doc.pasos[i - 1]
    if (a && a.paso === p.paso && a.cosa === p.cosa && a.que === p.que && p.paso !== 'crece')
      fallos.push(`${nombre(p, i)} repite el paso de antes: cambia qué se ve`)
  })
  // Los rótulos: que apunten a algo que ya está, dentro del cuadro y sin tapar.
  const puestos = sitios(plan)
  const [zx, zy, zX, zY] = zona(plan)
  for (const r of plan.rotulos) {
    const p = doc.pasos[r.paso]
    const q = `${nombre(p, r.paso)}, el rótulo «${r.texto}»`
    const de = (p.rotulos ?? []).find((x) => x.texto === r.texto)
    const s = plan.ser(de?.cosa ?? p.cosa ?? p.en)
    const t = (r.a + r.z) / 2
    if (!s || s.desde > r.a + 0.5 || s.ve.en(t) > 0.5 || (s.planta && !s.semilla && s.g.en(t) < 0.03)) {
      fallos.push(`${q} apunta a algo que todavía no está: ponlo en un paso de después`)
      continue
    }
    if (de?.punto === 'agua' && s.lleno.en(t) < 0.05) fallos.push(`${q} apunta al agua de «${s.id}», que está sin nada`)
    for (const k of [r.a + 0.3, r.z - 0.1]) {
      const [x, y] = proyecta(plan.camara(k), asp, r.punto(k))
      if (x * w < zx || x * w > zX || y * h < zy || y * h > zY) {
        fallos.push(`${q} apunta fuera de lo que se ve: cambia su \`punto\` o la \`camara\` del paso`)
        break
      }
    }
    const choca = puestos.get(r.id)?.choca
    if (choca) fallos.push(`${q} cae encima de ${choca}: quita uno o dale otro \`desde\``)
  }
  // Lo que pasa por detrás de los subtítulos, y que lo que se enseña no se salga.
  const A = new Arma(plan)
  const B = plan.banda
  const [nx, ny] = [30, 10]
  let tapados = 0
  let de = 0
  for (let t = 0.6; t < doc.dura - 1.3; t += 0.75) {
    A.arma(
      t,
      [...plan.seres.values()].filter((s) => !s.fijo).map((s) => s.id)
    )
    const c = plan.camara(t)
    const ve = new Uint8Array(nx * ny)
    for (const m of [A.M, A.T])
      for (let i = 0; i < m.nv; i += 2) {
        const [x, y] = proyecta(c, asp, [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]])
        const X = Math.floor(((x - B[0]) / (B[2] - B[0])) * nx)
        const Y = Math.floor(((y - B[1]) / (B[3] - B[1])) * ny)
        if (X >= 0 && X < nx && Y >= 0 && Y < ny) ve[Y * nx + X] = 1
      }
    const k = ve.reduce((a, b) => a + b, 0) / ve.length
    if (k > 0.6) {
      if (!tapados) de = t
      tapados++
    } else {
      if (tapados > 1) cruza(de, t)
      tapados = 0
    }
  }
  if (tapados > 1) cruza(de, doc.dura - 1.3)
  function cruza(a: number, z: number) {
    const i = doc.pasos.findIndex((p) => a < p.z)
    fallos.push(
      `${nombre(doc.pasos[i], i)}: de ${a.toFixed(1)} a ${z.toFixed(1)} s lo que se enseña llena la franja de los subtítulos: aleja la \`camara\` (\`zoom\` menor)`
    )
  }
  doc.pasos.forEach((p, i) => {
    const t = Math.min(p.z - 0.1, doc.dura - 1.4)
    const s = plan.ser(p.cosa ?? p.en)
    // un paso de varias tomas termina de cerca a propósito: ahí la cosa entera no cabe
    if (!s || t < p.a || s.desde > t || p.paso === 'adentro' || p.paso === 'corte' || plan.tomas[i].medio.length > 1)
      return
    const q = plan.donde(s, t)
    const alto = s.planta ? PLANTAS[s.c.es].alto * s.g.en(t) * 0.4 : (COSAS[s.c.es]?.alto ?? 1) * s.k * 0.5
    const [x, y] = proyecta(plan.camara(t), asp, [q[0], q[1] + alto, q[2]])
    if (x < 0.02 || x > 0.98 || y < 0.02 || y > 0.98) avisos.push(`${nombre(p, i)}: «${s.id}» queda fuera del cuadro`)
  })
  return { fallos, avisos, plan }
}
/** Lo que `truco.py` necesita para armar el video: cuándo entra cada rótulo, qué suena y qué falla. */
export function resumen(doc: Doc, mira = true) {
  const mal = escritura(doc)
  if (mal.length) return { fallos: mal, avisos: [], rotulos: [], suena: [], hondos: [] }
  const { fallos, avisos, plan } = mira ? vista(doc) : { fallos: [], avisos: [], plan: new Plan(doc, medidor()) }
  return {
    fallos,
    avisos,
    rotulos: plan.rotulos.map(({ id, paso, texto, a, z }) => ({ id, paso, texto, a, z })),
    suena: plan.cues,
    hondos: plan.llano ? [] : doc.pasos.filter((p) => p.paso === 'adentro' || p.paso === 'corte').map((p) => [p.a, p.z])
  }
}
