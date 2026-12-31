// El sonido de un clip al revés en la vista previa: qué segundo de la fuente se oye en cada uno de la salida (el mismo
// que se ve), con qué volumen, cómo lo empalma el reproductor en un `AudioContext` de mentira, y que la mezcla de sus
// bloques es la que da el grafo de audio de `unir.py`.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { rutaPython } from '../../server/medios.ts'
import { argsReves, MAX_BLOQUE } from '../../server/sonido-reves.ts'
import {
  type AjusteClip,
  ajusteBase,
  type ClipRecorte,
  calcularPosiciones,
  CORTE_SUTIL,
  gananciaAlFinal
} from '../../shared/recortes.ts'
import { separarAudioEnEdicion } from '../../shared/recortes-acciones.ts'
import { audiosSinLineasMudas, cuadroEn, programaDe, segundoDe, sonidoExtra } from './reproduccion-clips.ts'
import { BLOQUE, type BloqueReves, bloquesReves, ReproductorReves } from './sonido-reves.ts'

type Ajustes = Record<string, Partial<AjusteClip>>

const clip = (nombre: string, s: number, mas: Partial<ClipRecorte> = {}): ClipRecorte => ({
  ...ajusteBase(),
  nombre,
  ruta: `${nombre}.mp4`,
  duracion: s,
  hasta: s,
  ...mas
})

const montaje = (clips: ClipRecorte[], ajustes: Ajustes) => calcularPosiciones(clips, ajustes)

/** El segundo de la fuente que se oye en el segundo `t` de salida, o `null` si calla. */
function seOye(bloques: BloqueReves[], t: number): number | null {
  const b = bloques.find((x) => t >= x.en && t < x.en + x.d)
  return b ? b.hasta - (t - b.en) * b.velocidad : null
}

test('de un clip al revés se oye en cada segundo lo que se ve: con cortes, velocidad y recorte', () => {
  const clips = [clip('esc-01', 3), clip('esc-02', 30)]
  const casos: Partial<AjusteClip>[] = [
    {},
    { quita: [[4, 9]] },
    { velocidad: 2 },
    { velocidad: 0.5, hasta: 9 },
    {
      desde: 1.5,
      hasta: 21,
      quita: [
        [3, 4],
        [10, 12.5]
      ],
      velocidad: 1.5
    },
    // Partido en dos bloques: cada uno al revés en su sitio.
    { cortes: [{ t: 12, transicion: '' }] }
  ]
  for (const caso of casos) {
    const ajustes: Ajustes = { 'esc-02': { reversa: true, ...caso } }
    const pos = montaje(clips, ajustes)
    const bloques = bloquesReves(pos, ajustes)
    const p = programaDe(pos, ajustes, (c) => c.ruta)
    const salidas = p.map((_, i) => p.slice(0, i).reduce((s, x) => s + x.d, 0))
    const dice = JSON.stringify(caso)
    assert.equal(seOye(bloques, 1), null, `${dice}: el clip hacia delante no va por aquí`)
    for (let t = 3.01; t < pos.total - 0.1; t += 0.137) {
      const c = cuadroEn(p, salidas, t)
      assert.ok(c)
      const oye = seOye(bloques, t)
      const ve = segundoDe(p[c.i], c.local)
      assert.ok(oye !== null && Math.abs(oye - ve) < 0.05, `${dice}, segundo ${t.toFixed(2)}: ${oye} y no ${ve}`)
    }
    for (const b of bloques)
      assert.ok((b.hasta - b.desde) / b.velocidad <= MAX_BLOQUE && b.d > 0.4, `${dice}: un bloque de ${b.d} s`)
  }
})

test('con `audioOffset` el sonido se corre dentro de su bloque, y fuera del archivo hay silencio', () => {
  const ajustes: Ajustes = { 'esc-01': { reversa: true, audioOffset: 1 } }
  const pos = montaje([clip('esc-01', 4)], ajustes)
  const bloques = bloquesReves(pos, ajustes)
  // El video va de 4 a 0 y su sonido un segundo antes: de 3 a 0; el último segundo calla.
  assert.deepEqual(
    [0, 1, 2.5, 3.5].map((t) => seOye(bloques, t)),
    [3, 2, 0.5, null]
  )
})

test('con voz generada se oye al revés la voz, sin sus líneas por regenerar; una copia suena con lo suyo', () => {
  const clips = [clip('esc-01', 6, { voz: 'revision/esc-01-voz.mp4' })]
  const ajustes: Ajustes = { 'esc-01': { reversa: true } }
  const lineas = [{ clip: 'esc-01', sinRegenerar: true, inicio: 1, fin: 2 }]
  const bloques = bloquesReves(montaje(clips, ajustes), ajustes, lineas)
  assert.ok(bloques.length && bloques.every((b) => b.src === 'revision/esc-01-voz.mp4'))
  assert.equal(seOye(bloques, 1), 5)
  assert.equal(seOye(bloques, 4.5), null, 'suena la línea sin regenerar')
  assert.equal(seOye(bloques, 5.5), 0.5)
})

test('no suena al revés un clip mudo, sin volumen, separado, congelado o que va hacia delante', () => {
  const clips = [clip('esc-01', 4)]
  for (const a of [
    { silencio: true },
    { volumen: 0 },
    { audioSeparado: true },
    { congelarEn: 1 },
    { reversa: false }
  ]) {
    const ajustes: Ajustes = { 'esc-01': { reversa: true, ...a } }
    assert.deepEqual(bloquesReves(montaje(clips, ajustes), ajustes), [], JSON.stringify(a))
  }
})

test('el volumen es el del export: el del clip, sus fundidos en el bloque entero y el cruce de sus uniones', () => {
  const clips = ['esc-01', 'esc-02', 'esc-03'].map((n) => clip(n, 4))
  const ajustes: Ajustes = {
    'esc-01': { transicion: 'fade', transicionDur: 0.5 },
    'esc-02': { reversa: true, volumen: 0.8, fadeIn: 1, quita: [[1, 2]] }
  }
  const pos = montaje(clips, ajustes)
  const [{ ganancia }] = bloquesReves(pos, ajustes)
  const r3 = (n: number) => Math.round(n * 1000) / 1000
  const en = (t: number) => Math.round(ganancia(pos.S[1] + t) * 1000) / 1000
  assert.equal(en(-1), 0)
  assert.equal(en(0.25), 0.1, 'el fundido de entrada por el cruce de la unión')
  assert.equal(en(0.5), 0.4)
  assert.equal(en(1.5), 0.8)
  // En la unión de dentro del bloque (el tramo quitado) no hay fundido; al final, el de 0,06 s y el cruce del corte.
  assert.equal(en(2.5), 0.8)
  assert.equal(en(3 - CORTE_SUTIL / 2), r3(0.8 * (CORTE_SUTIL / 2 / 0.06) * 0.5))
  assert.equal(en(3), 0)
})

/** El audio de `esc-01` separado como en el Editor, y el montaje que queda. */
function separado(clips: ClipRecorte[], ajustes: Ajustes, lineas: Parameters<typeof bloquesReves>[2] = []) {
  const completos = Object.fromEntries(Object.entries(ajustes).map(([n, a]) => [n, { ...ajusteBase(), ...a }]))
  const sep = separarAudioEnEdicion(clips, { ajustes: completos, audios: [] }, 'esc-01', (k) => `p-${k}`)
  const pos = montaje(clips, sep.ajustes)
  return {
    ...sep,
    pos,
    bloques: bloquesReves(pos, sep.ajustes, lineas, audiosSinLineasMudas(sep.audios, clips, lineas))
  }
}

test('separar el audio de un clip al revés no cambia lo que se oye en la vista previa', () => {
  const lineas = [{ clip: 'esc-01', sinRegenerar: true, inicio: 1.2, fin: 2 }]
  const casos: [string, Partial<AjusteClip>, Partial<ClipRecorte>?][] = [
    ['tal cual', { volumen: 0.6 }],
    ['cortes y velocidad', { velocidad: 2, quita: [[3, 4.2]], cortes: [{ t: 7, transicion: '' }] }],
    ['desfase', { audioOffset: 1.3, quita: [[5, 6]], velocidad: 0.5 }],
    ['voz generada', { velocidad: 1.5 }, { voz: 'revision/esc-01-voz.mp4' }]
  ]
  for (const [dice, a, mas] of casos) {
    const clips = [clip('esc-01', 14, mas), clip('esc-02', 3)]
    const ajustes: Ajustes = { 'esc-01': { reversa: true, ...a } }
    const pos = montaje(clips, ajustes)
    const antes = bloquesReves(pos, ajustes, lineas)
    const { bloques } = separado(clips, ajustes, lineas)
    assert.ok(bloques.length, dice)
    const vol = (bs: BloqueReves[], t: number) => bs.find((b) => t >= b.en && t < b.en + b.d)?.ganancia(t) ?? 0
    for (let t = 0.013; t < pos.total; t += 0.137) {
      const [x, y] = [seOye(antes, t), seOye(bloques, t)]
      const igual = x === null || y === null ? x === y : Math.abs(x - y) < 0.01
      assert.ok(igual, `${dice}, segundo ${t.toFixed(2)}: sonaba ${x} y separado ${y}`)
      // Lo del final del bloque es el fundido de 0,06 s que `unir.py` solo pone a los clips.
      if (x !== null && pos.eff.every((e, i) => Math.abs(pos.S[i] + e.d - t) > 0.07))
        assert.ok(Math.abs(vol(antes, t) - vol(bloques, t)) < 1e-9, `${dice}, volumen en ${t.toFixed(2)}`)
    }
  }
})

test('una pista al revés suena donde se lleve, con su volumen, sus fundidos y el final del video', () => {
  const clips = [clip('esc-01', 6), clip('esc-02', 4)]
  const { audios, pos, ajustes } = separado(clips, { 'esc-01': { reversa: true } })
  const pista = { ...audios[0], en: 6, volumen: 0.5, fadeIn: 1 }
  const [b, ...mas] = bloquesReves(pos, ajustes, [], [pista])
  assert.equal(mas.length, 1)
  assert.equal(seOye([b], 7), 5)
  for (const t of [6.25, 7, 8.8, 9.5, 9.99, 10.01]) {
    const extra = sonidoExtra(pista, t, { total: pos.total })
    assert.equal(b.ganancia(t), (extra?.ganancia ?? 0) * gananciaAlFinal(pista, t, pos.total), `segundo ${t}`)
    if (extra) assert.equal(extra.srcT, 6 - (t - 6))
  }
  assert.equal(b.ganancia(6.5), 0.25)
  // Muda o sin volumen no se pide; sin `reversa` va hacia delante, por el camino de siempre.
  for (const x of [{ silencio: true }, { volumen: 0 }, { reversa: undefined }])
    assert.deepEqual(bloquesReves(pos, ajustes, [], [{ ...pista, ...x }]), [], JSON.stringify(x))
  // Dos pistas iguales en el mismo sitio son dos sonidos.
  const dos = bloquesReves(pos, ajustes, [], [pista, { ...pista, id: 'otra' }])
  assert.equal(new Set(dos.map((x) => x.id)).size, dos.length)
})

test('una pista de voz al revés calla sus líneas sin regenerar en su sitio, y conserva enteros sus fundidos', () => {
  const clips = [clip('esc-01', 8, { voz: 'revision/esc-01-voz.mp4' })]
  // Suena del 8 al 0 a 2×: la línea 1–3 calla en 2,5–3,5, y la 7–7,5, dentro del fundido de entrada, en 0,25–0,5.
  const lineas = [
    { clip: 'esc-01', sinRegenerar: true, inicio: 1, fin: 3 },
    { clip: 'esc-01', sinRegenerar: true, inicio: 7, fin: 7.5 }
  ]
  const { audios, bloques } = separado(
    clips,
    { 'esc-01': { reversa: true, velocidad: 2, fadeIn: 1, fadeOut: 0.8 } },
    lineas
  )
  assert.equal(audios.length, 1)
  assert.deepEqual(
    bloques.map((b) => [b.desde, b.hasta, b.en]),
    [
      [7.5, 8, 0],
      [3, 7, 0.5],
      [0, 1, 3.5]
    ]
  )
  const volumen = (t: number) => {
    const b = bloques.find((x) => t >= x.en && t < x.en + x.d)
    return b ? Math.round(b.ganancia(t) * 1000) / 1000 : 0
  }
  assert.deepEqual([0.1, 0.3, 0.6, 1.5, 3, 3.6, 3.8].map(volumen), [0.1, 0, 0.6, 1, 0, 0.5, 0.25])
})

/* ---------- El reproductor ---------- */

/** Un `AudioContext` de mentira: guarda lo que se puso a sonar, en su reloj. */
class ContextoDePrueba {
  state = 'running'
  currentTime = 100
  destination = {}
  puestos: { cuando: number; desde: number; dura: number; para?: number; volumen: { gain: { value: number } } }[] = []
  async decodeAudioData() {
    const datos = new Float32Array(48000 * 5.2).fill(1)
    return { sampleRate: 48000, numberOfChannels: 1, getChannelData: () => datos }
  }
  createGain() {
    return { gain: { value: 1 }, connect: (x: unknown) => x, disconnect() {} }
  }
  createBufferSource() {
    let puesto: (typeof this.puestos)[number]
    let volumen = this.createGain()
    return {
      connect: (v: typeof volumen) => {
        volumen = v
        return v
      },
      start: (cuando: number, desde: number, dura: number) => {
        puesto = { cuando, desde, dura, volumen }
        this.puestos.push(puesto)
      },
      stop: () => {
        puesto.para = this.currentTime
      }
    }
  }
}

const suelta = () => new Promise((r) => setImmediate(r))

/** Un reproductor sobre un clip de `s` segundos al revés; `pedir` es lo que tarda o falla cada bloque. */
function escena(s: number, pedir: () => Promise<ArrayBuffer> = async () => new ArrayBuffer(8)) {
  const ajustes: Ajustes = { 'esc-01': { reversa: true } }
  const bloques = bloquesReves(montaje([clip('esc-01', s)], ajustes), ajustes)
  const falso = new ContextoDePrueba()
  const ctx = falso as unknown as AudioContext
  const pedidos: { id: string; corta: AbortSignal }[] = []
  const r = new ReproductorReves((b, corta) => {
    pedidos.push({ id: b.id, corta })
    return pedir()
  })
  const cero = falso.currentTime
  /** Reproduce de `a` a `b` en cuadros de 1/60 s, con el reloj del audio al mismo paso. */
  const sonar = async (a: number, b: number) => {
    for (let t = a; t < b; t += 1 / 60) {
      r.seguir(ctx, bloques, t)
      falso.currentTime += 1 / 60
      await suelta()
    }
  }
  return { bloques, falso, ctx, pedidos, r, cero, sonar }
}

test('60 s al revés suenan seguidos, sin huecos ni nada doble, y solo se guardan los bloques de cerca', async () => {
  const { bloques, falso, ctx, pedidos, r, sonar, cero } = escena(60)
  assert.equal(bloques.length, 60 / BLOQUE)
  r.preparar(ctx, bloques, 0)
  await suelta()
  await suelta()
  await sonar(0, 60)
  assert.equal(falso.puestos.length, bloques.length)
  falso.puestos.forEach((p, i) => {
    assert.ok(Math.abs(p.cuando - cero - bloques[i].en) < 1e-6, `el bloque ${i} empieza en ${p.cuando - cero}`)
    assert.equal(p.desde, 0)
    assert.ok(Math.abs(p.dura - BLOQUE) < 0.03)
  })
  assert.equal(pedidos.length, bloques.length, 'cada bloque se pide una vez')
  // Lo que ya pasó se soltó: queda el último.
  const guardados = (r as unknown as { cargas: Map<string, unknown> }).cargas
  assert.ok(guardados.size <= 2, `quedan ${guardados.size}`)
})

test('desde la mitad entra por donde va el cabezal; al parar calla, y al seguir suena una sola vez', async () => {
  const { falso, bloques, ctx, r, sonar } = escena(20)
  await sonar(7, 7.5)
  const [p] = falso.puestos
  // El segundo bloque (5–10), por su segundo 2 y lo que tardó en llegar.
  assert.ok(p.desde >= 2 && p.desde < 2.1, `entra por ${p.desde}`)
  assert.ok(Math.abs(p.cuando - 100 - (p.desde - 2)) < 1e-6, 'suena a su hora, no tarde')
  r.parar()
  assert.ok(falso.puestos.every((x) => x.para !== undefined))
  const antes = falso.puestos.length
  await sonar(12, 12.1)
  const nuevos = falso.puestos.slice(antes).filter((x) => x.para === undefined)
  assert.equal(nuevos.filter((x) => x.cuando <= falso.currentTime).length, 1)
  // Si la imagen se aparta, se vuelve a poner en su sitio, y lo de antes calla.
  r.seguir(ctx, bloques, 13)
  assert.ok(nuevos.every((x) => x.para !== undefined))
  // Un clip que ya no va al revés deja de sonar en ese cuadro.
  r.seguir(ctx, [], 13)
  assert.ok(falso.puestos.every((x) => x.para !== undefined))
})

test('un bloque que tarda o falla no detiene nada: calla, y se pide otra vez al volver a reproducir', async () => {
  const lento = escena(4, () => new Promise(() => {}))
  await lento.sonar(0, 1)
  assert.equal(lento.falso.puestos.length, 0)
  assert.equal(lento.pedidos.length, 1)
  lento.r.soltar()
  assert.ok(lento.pedidos[0].corta.aborted, 'al irse, la petición se corta')

  const roto = escena(4, () => Promise.reject(new Error('500')))
  await roto.sonar(0, 1)
  assert.equal(roto.pedidos.length, 1, 'sonando no insiste a cada cuadro')
  roto.r.parar()
  await roto.sonar(1, 1.1)
  assert.equal(roto.pedidos.length, 2)
})

test('al recorrer se corta lo que ya no hace falta, y con el audio suspendido no se pone nada que suene tarde', async () => {
  const { falso, bloques, ctx, pedidos, r, sonar } = escena(60, () => new Promise(() => {}))
  r.preparar(ctx, bloques, 0)
  r.preparar(ctx, bloques, 41)
  assert.ok(pedidos[0].corta.aborted)
  assert.ok(pedidos.slice(1).every((p) => !p.corta.aborted))
  falso.state = 'suspended'
  await sonar(41, 41.2)
  assert.equal(falso.puestos.length, 0)
})

/* ---------- Contra el export ---------- */

const python = rutaPython()
const hay = (programa: string, arg: string) => spawnSync(programa, [arg]).status === 0
const sinProgramas = !hay(python, '--version') || !hay('ffmpeg', '-version')

/** Dos fuentes que no se repiten (un barrido con golpes) y la mezcla de cada montaje con el grafo de audio de `unir.py`. */
const MEZCLA_DEL_EXPORT = `
import json, subprocess, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import unir
d = Path(sys.argv[2])
for i, f in enumerate((200, 320)):
    onda = f"0.4*sin(2*PI*({f}*t+40*t*t))*(0.2+0.8*mod(floor(t*3)\\\\,2))"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "nullsrc=s=32x32:r=30:d=14",
                    "-f", "lavfi", "-i", f"aevalsrc={onda}|{onda}:s=48000:d=14",
                    "-c:v", "mpeg4", "-c:a", "aac", "-b:a", "192k", str(d / f"esc-0{i + 1}.mp4")], check=True)
for n, c in enumerate(json.load(sys.stdin)):
    m = unir.unir([d / x for x in c["clips"]], [[tuple(s) for s in p] for p in c["partes"]],
                  [(t, dur, {}) for t, dur in c["bordes"]] if c["bordes"] else None, 32, 32,
                  audios=c["audios"], piezas_meta=c["meta"], limpiar_audio=False)
    entradas, grafo, salida = m.audio
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *entradas, "-filter_complex", grafo, "-map", salida,
                    "-ac", "2", "-ar", "48000", "-f", "s16le", str(d / f"mezcla{n}.pcm")], check=True)
`

const enS16 = (b: Buffer) => new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)))

/** La mezcla de la vista previa: cada bloque, como lo da el servidor, empalmado, con su volumen y en su sitio. */
async function mezclaPrevia(bloques: BloqueReves[], total: number, carpeta: string): Promise<Float32Array> {
  const mezcla = new Float32Array(Math.round(total * 48000) + 48000)
  for (const b of bloques) {
    const pedido = { desde: b.desde, hasta: b.hasta, velocidad: b.velocidad }
    const { stdout } = spawnSync('ffmpeg', argsReves(join(carpeta, b.src), pedido), { maxBuffer: 1 << 26 })
    const wav = enS16(stdout.subarray(stdout.indexOf('data') + 8))
    const izquierda = Float32Array.from({ length: wav.length / 2 }, (_, i) => wav[i * 2])
    // El empalme lo hace el reproductor sobre el sonido decodificado.

    const falso = new ContextoDePrueba()
    const ctx = Object.assign(falso, {
      decodeAudioData: async () => ({ sampleRate: 48000, numberOfChannels: 1, getChannelData: () => izquierda })
    }) as unknown as AudioContext
    const r = new ReproductorReves(async () => new ArrayBuffer(0))
    r.preparar(ctx, [b], b.en)
    await suelta()
    r.seguir(ctx, [b], b.en)
    const [nodo] = falso.puestos
    assert.ok(nodo, `el bloque de ${b.en} s no suena`)
    const n = Math.min(izquierda.length, Math.round(nodo.dura * 48000))
    const en = Math.round(b.en * 48000)
    for (let i = 0; i < n; i++) mezcla[en + i] += izquierda[i] * b.ganancia(b.en + i / 48000)
  }
  return mezcla
}

/** Cuánto se apartan, en dB por debajo del export (más es mejor). */
function parecido(ref: ArrayLike<number>, da: ArrayLike<number>, n: number): number {
  let [error, fuerza] = [0, 0]
  for (let i = 0; i < n; i++) {
    error += (ref[i] - da[i]) ** 2
    fuerza += ref[i] ** 2
  }
  return 10 * Math.log10(fuerza / Math.max(error, 1e-9))
}

/** El nivel de cada 20 ms: con otra velocidad, `atempo` no da las mismas muestras según por dónde empieza. */
const niveles = (x: ArrayLike<number>, n: number) =>
  Array.from({ length: Math.floor(n / 960) }, (_, k) => {
    let s = 0
    for (let i = k * 960; i < (k + 1) * 960; i++) s += x[i] ** 2
    return Math.sqrt(s / 960)
  })

test('los clips al revés suenan como los mezcla `unir.py`: cortes, velocidad, volumen, fundidos, desfase y uniones', {
  skip: sinProgramas
}, async () => {
  const clips = [clip('esc-01', 14), clip('esc-02', 14)]
  const casos: Ajustes[] = [
    {},
    {
      'esc-01': {
        desde: 0.5,
        quita: [
          [3, 4.2],
          [8, 9]
        ],
        volumen: 0.6,
        fadeIn: 1,
        fadeOut: 0.8
      }
    },
    { 'esc-01': { audioOffset: 1.3 }, 'esc-02': { audioOffset: -0.7, volumen: 1.5 } },
    { 'esc-01': { transicion: 'fade', transicionDur: 0.8, hasta: 12.4 }, 'esc-02': { quita: [[5, 6]] } },
    { 'esc-01': { velocidad: 2, quita: [[3, 4]] }, 'esc-02': { velocidad: 0.5, hasta: 6 } }
  ]
  const armados = casos.map((caso) => {
    const ajustes: Ajustes = Object.fromEntries(
      clips.map((c) => [c.nombre, { hasta: 14, ...caso[c.nombre], reversa: true }])
    )
    return { ajustes, pos: montaje(clips, ajustes) }
  })
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-reves-'))
  try {
    const scripts = join(import.meta.dirname, '..', '..', 'skills', 'video-base', 'scripts')
    const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', MEZCLA_DEL_EXPORT, scripts, carpeta], {
      encoding: 'utf8',
      input: JSON.stringify(
        armados.map(({ ajustes, pos }) => ({
          clips: pos.eff.map((e) => e.c.ruta),
          partes: pos.eff.map((e) => e.segs),
          bordes: pos.trans.some((t) => t > 0) ? pos.trans.slice(0, -1).map((t) => ['fade', t]) : null,
          audios: pos.eff.map((e) => {
            const { volumen = 1, fadeIn = 0, fadeOut = 0, audioOffset = 0 } = ajustes[e.c.nombre]
            return { volumen, fadeIn, fadeOut, audioOffset }
          }),
          meta: pos.eff.map((e) => ({ reversa: e.reversa, velocidad: e.vel }))
        }))
      )
    })
    assert.equal(r.status, 0, r.stderr)
    for (const [n, { ajustes, pos }] of armados.entries()) {
      const mp4 = enS16(readFileSync(join(carpeta, `mezcla${n}.pcm`)))
      const ref = Float32Array.from({ length: mp4.length / 2 }, (_, i) => mp4[i * 2])
      const da = await mezclaPrevia(bloquesReves(pos, ajustes), pos.total, carpeta)
      const largo = Math.min(ref.length, Math.round(pos.total * 48000))
      const dice = JSON.stringify(casos[n])
      assert.ok(Math.abs(ref.length / 48000 - pos.total) < 0.06, `${dice}: el export dura ${ref.length / 48000} s`)
      const igual = parecido(ref, da, largo)
      const nivel = parecido(niveles(ref, largo), niveles(da, largo), Math.floor(largo / 960))
      if (process.env.VER) console.log(dice, `${igual.toFixed(1)} dB`, `nivel ${nivel.toFixed(1)} dB`)
      if (pos.eff.every((e) => e.vel === 1)) assert.ok(igual > 30, `${dice}: a ${igual.toFixed(1)} dB del export`)
      assert.ok(nivel > 18, `${dice}: su nivel, a ${nivel.toFixed(1)} dB del export`)
    }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})
