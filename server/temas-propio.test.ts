import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { huellaDeCapa } from '../shared/recortes.ts'
import { type CapaHtml, cambiosDeCapas } from '../skills/video-propio/plantilla/src/edicion.ts'
import { rutaPython } from './medios.ts'

/*
 * Los cinco temas de «Video con tu material» (issue 724): cómo compone cada uno, qué no deja pasar del plan, cómo prepara lo que
 * sale de un teléfono, y lo que deja para el Editor. Se corre el `hacer.py` de verdad con fotos y clips dibujados aquí por
 * FFmpeg. Sin render, sin Whisper, sin red y sin instalar nada.
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'video-propio')
const TEMAS = ['viaje', 'familia', 'evento', 'producto', 'deporte']

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const conNumpy = spawnSync(rutaPython(), ['-I', '-c', 'import numpy']).status === 0
const falta = !hayFfmpeg ? 'sin FFmpeg' : !conNumpy ? 'sin Python con numpy' : false
const sinPython = spawnSync(rutaPython(), ['-I', '-c', '']).status === 0 ? false : 'sin Python'

type Salida = { codigo: number; texto: string }
const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<Salida>((listo) =>
    execFile(prog, args, { cwd, maxBuffer: 64 << 20 }, (e, stdout, stderr) =>
      listo({ codigo: e ? Number(e.code) || 1 : 0, texto: `${stdout}${stderr}`.replaceAll('\r\n', '\n') })
    )
  )

/** Un programa de Python con los componentes del estilo a mano. Lo que imprime es JSON. */
async function python<T>(programa: string, ...args: string[]): Promise<T> {
  const cabeza =
    'import json, sys\nfrom pathlib import Path\nsys.path[:0] = [sys.argv[1], sys.argv[2]]\nsys.stdout.reconfigure(encoding="utf-8")\n'
  const donde = [join(SKILL, 'components'), join(SKILL, 'scripts')]
  const r = await correr(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', cabeza + programa, ...donde, ...args])
  assert.equal(r.codigo, 0, r.texto)
  return JSON.parse(r.texto)
}
async function ffmpeg(...args: string[]) {
  const r = await correr('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args])
  assert.equal(r.codigo, 0, r.texto)
}
const foto = (salida: string, tamano: string, color = '0x6a7f8c') =>
  ffmpeg('-f', 'lavfi', '-i', `color=c=${color}:s=${tamano}`, '-frames:v', '1', salida)

type Escena = Record<string, unknown>
type Montaje = {
  ancho: number
  alto: number
  duracion: number
  fps: number
  escenas: {
    id: string
    desde: number
    hasta: number
    planta: string
    plano: string
    entra: { tipo: string; n: number }
    piezas: { caja: number[]; src: string; nat: number[]; video?: boolean }[]
    bloque?: { caja: number[]; titulo?: { texto: string } }
  }[]
  capas: CapaHtml[]
  material: { id: string; hueco?: string }[]
  huecos: Record<string, { tipo: string }>
  sonido?: {
    musica?: { src: string }
    sfx?: { src: string; desde: number; hasta: number }[]
  }
}

/** Un proyecto como el que deja `nuevo.py`, sin sus `node_modules`. */
function proyecto(trabajo: string, nombre: string, formato = 'vertical') {
  const dir = join(trabajo, nombre)
  for (const d of ['src', 'public', 'fuentes', 'out', 'work']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'formato.txt'), `${formato}\n`)
  writeFileSync(join(dir, 'tema.pide'), '')
  writeFileSync(join(dir, 'remotion.config.ts'), '')
  for (const n of ['Montaje.tsx', 'Root.tsx', 'Tema.tsx', 'edicion.ts', 'material.ts'])
    copyFileSync(join(SKILL, 'plantilla', 'src', n), join(dir, 'src', n))
  return dir
}
const hacer = (dir: string, plan: unknown, ...op: string[]) => {
  writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan))
  return correr(rutaPython(), ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), ...op], dir)
}
const conTrabajo = async (f: (trabajo: string) => Promise<void>) => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-temas-propio-'))
  try {
    await f(trabajo)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
}
const deFoto = (n: string, mas: Escena = {}): Escena => ({
  tipo: 'foto',
  archivo: `fuentes/${n}`,
  foco: [0.5, 0.45],
  ...mas
})

test('temas: en los cinco y en los dos formatos, lo que se cuida nunca se corta ni queda bajo un título', {
  skip: sinPython
}, async () => {
  type Caso = { tema: string; vertical: boolean; planos: string[]; plantas: string[]; mal: string[] }
  const casos = await python<Caso[]>(`
from componer import Compositor, en_pantalla, tapa
FORMAS = [(1600, 1200), (1200, 1600), (1080, 1920), (1920, 1080), (1000, 1000), (2400, 800)]
CUIDA = [[.3, .2, .25, .3], [.55, .3, .2, .3], None, [.1, .4, .4, .2], [.4, .05, .2, .3], [.45, .3, .1, .4]]
def foto(i):
    w, h = FORMAS[i % 6]
    c = CUIDA[(i * 5 + 1) % 6]
    return {"src": f"{i}.jpg", "video": False, "ancho": w, "alto": h, "cuida": c, "foco": [c[0] + c[2] / 2, c[1] + c[3] / 2] if c else [.5, .45]}
fuera = []
for tema in ("viaje", "familia", "evento", "producto", "deporte"):
    for vertical in (True, False):
        W, H = (1080, 1920) if vertical else (1920, 1080)
        planos, plantas, mal = [], [], []
        for semilla in range(6):
            comp = Compositor(tema, vertical, f"s{semilla}", .5)
            for k, cuantas in enumerate((1, 1, 1, 2, 1, 1, 3, 1, 1, 4, 1, 1)):
                fotos = [foto(k * 3 + semilla + j) for j in range(cuantas)]
                titulo = "" if k % 5 == 4 else ("El día más largo del verano", "La casa", "Así llegó la ñandú")[k % 3]
                try:
                    c = comp.escena(fotos, 3.4, titulo, "", "apertura" if k == 0 else "medio")
                except ValueError:
                    continue  # lo dice, y el agente la cambia: no es un corte
                donde = f"{semilla}/{k}/{c['planta']}"
                planos.append(c["plano"]); plantas.append(c["planta"])
                b = c.get("bloque")
                if b:
                    x, y, w, h = b["caja"]
                    if x < 60 or x + w > W - 60 or y < (200 if vertical else 40) or y + h > (1460 if vertical else 1050):
                        mal.append(f"{donde}: el título sale de la zona segura {b['caja']}")
                for p in c["piezas"]:
                    f = fotos[p["foto"]]
                    for q in p["planos"]:
                        for v in (q["de"], q["a"]):
                            if v[0] < -.001 or v[1] < -.001 or v[0] + v[2] > 1.001 or v[1] + v[3] > 1.001:
                                mal.append(f"{donde}: enseña fuera de la foto {v}")
                            if not f["cuida"]:
                                continue
                            cx, cy, cw, ch = f["cuida"]
                            if q["tam"] == "general" and (cx < v[0] - .002 or cy < v[1] - .002 or cx + cw > v[0] + v[2] + .002 or cy + ch > v[1] + v[3] + .002):
                                mal.append(f"{donde}: corta lo que se cuida")
                            if b and b.get("sobre") and tapa(b["caja"], en_pantalla(f["cuida"], v, p["caja"])):
                                mal.append(f"{donde}: el título tapa lo que se cuida")
        fuera.append({"tema": tema, "vertical": vertical, "planos": planos, "plantas": plantas, "mal": mal})
print(json.dumps(fuera))
`)
  assert.equal(casos.length, 10)
  for (const c of casos) {
    const donde = `${c.tema} ${c.vertical ? 'vertical' : 'horizontal'}`
    assert.deepEqual(c.mal, [], donde)
    assert.ok(c.plantas.length >= 60, `${donde}: compone casi todo (${c.plantas.length} de 72)`)
    assert.ok(new Set(c.plantas).size >= 6, `${donde}: ${[...new Set(c.plantas)]}`)
  }
})

test('temas: no se siguen tres escenas del mismo tamaño si hay con qué variar', { skip: sinPython }, async () => {
  const tandas = await python<string[][]>(`
from componer import Compositor
foto = lambda i: {"src": f"{i}.jpg", "video": False, "ancho": 1600 if i % 2 else 1200, "alto": 1200 if i % 2 else 1600, "cuida": None, "foco": [.5, .45]}
fuera = []
for tema in ("viaje", "familia", "evento", "producto", "deporte"):
    for vertical in (True, False):
        comp = Compositor(tema, vertical, "a")
        fuera.append([comp.escena([foto(i)], 3, f"Título {i}", "", "apertura" if not i else "medio")["plano"] for i in range(12)])
print(json.dumps(fuera))
`)
  for (const t of tandas) assert.ok(!t.some((p, i) => i > 1 && p === t[i - 1] && p === t[i - 2]), t.join(' '))
})

test('temas: cada uno abre con su propio encuadre de la misma foto, y los títulos se parten por el sentido', {
  skip: sinPython
}, async () => {
  const r = await python<{ abren: Record<string, string[]>; renglones: string[] }>(`
from componer import Compositor, escribe
import temas
barca = {"src": "b.jpg", "video": False, "ancho": 1200, "alto": 1600, "cuida": [.12, .51, .62, .13], "foco": [.43, .57]}
abren = {}
for vertical in (True, False):
    for tema in ("viaje", "familia", "evento", "producto", "deporte"):
        c = Compositor(tema, vertical, "a", .5).escena([barca], 4, "Ni una foto nuestra", "Tres días en el valle", "apertura", planos=["medio", "general"])
        abren.setdefault("v" if vertical else "h", []).append(json.dumps([p["caja"] + [p["forma"]] for p in c["piezas"]]))
renglones = [" / ".join(escribe(t, 840, 156, temas.LETRAS["deporte"]["titulo"], 3, 520)["renglones"]) for t in ("Y afuera, las estrellas", "El primer día, los pinos")]
print(json.dumps({"abren": abren, "renglones": renglones}))
`)
  for (const lado of ['v', 'h']) assert.equal(new Set(r.abren[lado]).size, 5, JSON.stringify(r.abren[lado]))
  assert.deepEqual(r.renglones, ['Y AFUERA, / LAS ESTRELLAS', 'EL PRIMER DÍA, / LOS PINOS'])
})

test('temas: una escena larga de varias fotos corta a más cerca, y nunca a casi lo mismo', {
  skip: sinPython
}, async () => {
  const cortes = await python<{ n: number; saltos: number[] }[]>(`
from componer import Compositor
foto = lambda i: {"src": f"{i}.jpg", "video": False, "ancho": 1600 if i % 2 else 1200, "alto": 1200 if i % 2 else 1600, "cuida": None, "foco": [.5, .45]}
fuera = []
for tema in ("viaje", "familia", "evento", "producto", "deporte"):
    for vertical in (True, False):
        for n in (2, 3, 4):
            c = Compositor(tema, vertical, "a", .5).escena([foto(i) for i in range(n)], 5.5, "Juntas")
            if not c.get("barrido"):
                fuera.append({"n": sum(len(p["planos"]) - 1 for p in c["piezas"]), "saltos": [p["planos"][0]["a"][2] / p["planos"][1]["de"][2] for p in c["piezas"] if len(p["planos"]) > 1]})
print(json.dumps(fuera))
`)
  assert.ok(cortes.length >= 24)
  for (const c of cortes) {
    assert.ok(c.n >= 1, JSON.stringify(c))
    for (const s of c.saltos) assert.ok(s >= 1.19, JSON.stringify(c))
  }
})

test('temas: cada uno tiene su letra, sus marcos, su paso y su manera de juntar las fotos', {
  skip: sinPython
}, async () => {
  type Tema = { tema: string; letra: string; formas: string[]; pasos: string[]; plano: number; cajas: string }
  const t = await python<Tema[]>(`
import temas
from plantas import plantas
fuera = []
for t in temas.TEMAS:
    ps = plantas(t, True) + plantas(t, False)
    fuera.append({"tema": t, "letra": temas.LETRAS[t]["titulo"]["archivo"], "formas": sorted({c[5] for p in ps for c in p["cajas"]}), "pasos": [p[0] for p in temas.TRANSICIONES[t]],
                  "plano": temas.PASO[t]["plano"], "cajas": json.dumps([c for p in ps if len(p["cajas"]) > 1 for c in p["cajas"]])})
print(json.dumps(fuera))
`)
  assert.deepEqual(
    t.map((x) => x.tema),
    TEMAS
  )
  for (const de of ['letra', 'formas', 'pasos', 'plano', 'cajas'] as const)
    assert.equal(new Set(t.map((x) => JSON.stringify(x[de]))).size, 5, de)
  for (const x of t) {
    const letra = join(APP, 'skills', 'video-base', 'assets', 'fonts', x.letra)
    assert.ok(existsSync(letra), letra)
  }
})

test('temas: un número, un nombre o una afirmación que el usuario no contó no sale en pantalla', {
  skip: sinPython
}, async () => {
  const f = await python<Record<string, string[]>>(`
from contado import faltan
dicho = "Fuimos con Ana tres días al valle de Arén. El primer día llovió."
print(json.dumps({t: faltan(t, dicho) for t in ("Tres días en Arén", "Cinco días en Arén", "El valle de Lunares", "El mejor viaje", "La boda", "La mesa", "Con Ana", "12 de mayo", "El primer día")}))
`)
  for (const t of ['Tres días en Arén', 'La mesa', 'Con Ana', 'El primer día']) assert.deepEqual(f[t], [], t)
  for (const t of ['Cinco días en Arén', 'El valle de Lunares', 'El mejor viaje', 'La boda', '12 de mayo'])
    assert.notDeepEqual(f[t], [], t)
})

test(
  'temas: el sonido de un clip entra y sale sin golpe, a su nivel, y la música le hace sitio sin escalón',
  { skip: falta },
  () =>
    conTrabajo(async (trabajo) => {
      const clip = join(trabajo, 'risa.wav')
      await ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=330:duration=6', '-af', 'volume=-10dB', clip)
      await ffmpeg('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=3', join(trabajo, 'mudo.wav'))
      const s = await python<Record<string, number | null>>(
        `
import numpy as np
import sonidos
d = Path(sys.argv[3])
x = sonidos.del_clip(d / "risa.wav", 1, 4, False)
habla = sonidos.del_clip(d / "risa.wav", 1, 4, True)
db = lambda y: float(20 * np.log10(np.sqrt((y ** 2).mean()) + 1e-9))
SR = sonidos.SR
cama = sonidos.ceder(np.ones((10 * SR, 2)), [(3, 6, True)])
print(json.dumps({"orillas": float(max(abs(x[0]).max(), abs(x[-1]).max())), "salto": float(np.abs(np.diff(x[:2400, 0])).max()), "ambiente": db(x[SR:3 * SR]), "habla": db(habla[SR:3 * SR]),
  "bajo": float(20 * np.log10(cama[int(4.5 * SR), 0])), "antes": float(cama[SR, 0]), "despues": float(cama[9 * SR, 0]), "escalon": float(np.abs(np.diff(cama[:, 0])).max()),
  "mudo": None if sonidos.del_clip(d / "mudo.wav", 0, 3, False) is None else 1}))
`,
        trabajo
      )
      assert.ok(Number(s.orillas) < 0.001 && Number(s.salto) < 0.02, JSON.stringify(s))
      assert.ok(Math.abs(Number(s.ambiente) + 25) < 2 && Math.abs(Number(s.habla) + 17.5) < 3, JSON.stringify(s))
      assert.ok(Math.abs(Number(s.bajo) + 13) < 0.1 && s.antes === 1 && s.despues === 1, JSON.stringify(s))
      assert.ok(Number(s.escalon) < 0.001, JSON.stringify(s))
      assert.equal(s.mudo, null)
    })
)

/** El JPEG con la marca de un teléfono: la imagen está acostada, y hay que girarla un cuarto a la derecha para verla. */
function conGiro(jpg: string) {
  const b = readFileSync(jpg)
  // biome-ignore format: los bytes, por campo: «Exif», TIFF, una entrada (0x0112, corto, 1, valor 6) y ninguna más.
  const exif = Buffer.from([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0])
  const cabeza = Buffer.from([0xff, 0xe1, 0, exif.length + 2])
  writeFileSync(jpg, Buffer.concat([b.subarray(0, 2), cabeza, exif, b.subarray(2)]))
}

test('temas: lo de un teléfono sale derecho, de medidas pares y en los colores del video', { skip: falta }, () =>
  conTrabajo(async (trabajo) => {
    const dir = proyecto(trabajo, 'giro')
    // Acostada: la mitad de arriba, roja. Con su giro, el rojo queda a la derecha.
    const dos = 'color=c=red:s=401x151,pad=401:301:0:0:blue'
    await ffmpeg('-f', 'lavfi', '-i', dos, '-frames:v', '1', join(dir, 'fuentes', 'tel.jpg'))
    conGiro(join(dir, 'fuentes', 'tel.jpg'))
    const crudo = join(trabajo, 'crudo.mp4')
    const hdr = 'colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc'
    await ffmpeg(
      ...['-f', 'lavfi', '-i', 'testsrc2=s=322x182:r=25:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'],
      ...['-x264-params', hdr, crudo]
    )
    await ffmpeg('-display_rotation', '-90', '-i', crudo, '-c', 'copy', join(dir, 'fuentes', 'tel.mp4'))
    const m = await python<{
      foto: number[]
      clip: number[]
      ficha: { ancho: number; alto: number; hdr: boolean }
      colores: string
      cuadros: string
      derecha: number[]
    }>(
      `
import os, subprocess
os.chdir(sys.argv[3])
import hacer, director
s, w, a = director.foto_lista(Path("fuentes/tel.jpg"), hacer)
c = director.clip_listo(Path("fuentes/tel.mp4"), 0.1, 45, hacer)
f = director._ficha(Path("public") / c)
sonda = lambda que: subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", f"stream={que}", "-of", "csv=p=0", f"public/{c}"], capture_output=True, text=True).stdout.strip()
px = subprocess.run(["ffmpeg", "-v", "error", "-i", f"public/{s}", "-vf", "crop=20:20:iw-40:ih/2,scale=1:1,format=rgb24", "-f", "rawvideo", "-"], capture_output=True).stdout
print(json.dumps({"foto": [w, a], "clip": [f["ancho"], f["alto"]], "ficha": director._ficha(Path("fuentes/tel.mp4")), "colores": sonda("color_transfer"), "cuadros": sonda("nb_read_frames"), "derecha": list(px[:3])}))
`,
      dir
    )
    assert.deepEqual(m.foto, [300, 400])
    assert.ok(m.derecha[0] > 150 && m.derecha[2] < 90, `lo de arriba quedó a la derecha: ${m.derecha}`)
    assert.deepEqual(m.ficha, { ancho: 182, alto: 322, hdr: true })
    assert.deepEqual(m.clip, [182, 322])
    assert.equal(m.colores, 'bt709')
    // 45 cuadros a 30 por segundo y los 15 que asoman a cada lado, aunque el clip empiece antes de tenerlos.
    assert.equal(m.cuadros, '75')
  })
)

const HISTORIA = (mas: Escena = {}) => ({
  tema: 'viaje',
  luz: 'tarde',
  version: 'historia',
  titulo: 'Ni una foto nuestra',
  escenas: Array.from({ length: 16 }, (_, i) =>
    deFoto(`${i % 6}.jpg`, {
      parte: i < 2 ? 'gancho' : i < 13 ? 'desarrollo' : 'cierre',
      ...(i % 4 === 3 ? {} : { titulo: ['El sendero de los pinos', 'La orilla quieta', 'Una barca sola'][i % 3] })
    })
  ),
  ...mas
})

test(
  'temas: la historia dura de 65 a 90 segundos, lleva sus tres partes y no se cuenta sin lo que contó el usuario',
  { skip: falta },
  () =>
    conTrabajo(async (trabajo) => {
      const dir = proyecto(trabajo, 'historia')
      await Promise.all(
        Array.from({ length: 6 }, (_, i) => foto(join(dir, 'fuentes', `${i}.jpg`), i % 2 ? '160x120' : '120x160'))
      )

      const nadie = await hacer(dir, HISTORIA(), '--revisa')
      assert.notEqual(nadie.codigo, 0)
      assert.match(nadie.texto, /falta lo que contó el usuario en fuentes\/contado\.md/)

      writeFileSync(
        join(dir, 'fuentes', 'contado.md'),
        'Fuimos al valle por el sendero de los pinos y nos sentamos en la orilla quieta. Había una barca sola. No tenemos ni una foto nuestra.'
      )
      const bien = await hacer(dir, HISTORIA(), '--revisa')
      assert.equal(bien.codigo, 0, bien.texto)
      const dura = Number(/16 escenas|17 escenas, ([\d.]+) s/.exec(bien.texto)?.[1])
      assert.ok(dura >= 65 && dura <= 90, bien.texto)

      const inventa = await hacer(dir, HISTORIA({ subtitulo: 'Cinco días con Marta' }), '--revisa')
      assert.match(inventa.texto, /el subtítulo del video.*(cinco|Marta)/i)

      const partes = HISTORIA()
      for (const e of partes.escenas) if (e.parte === 'cierre') e.parte = 'desarrollo'
      assert.match((await hacer(dir, partes, '--revisa')).texto, /un gancho, un desarrollo y un cierre/)

      const corta = HISTORIA()
      corta.escenas = [corta.escenas[0], ...corta.escenas.slice(12, 16)]
      const poca = await hacer(dir, corta, '--revisa')
      assert.notEqual(poca.codigo, 0)
      assert.match(poca.texto, /La historia/)
    })
)

test('temas: con 5 fotos hay video, con 60 se dice cuáles quedaron fuera, y sin tema se pide', { skip: falta }, () =>
  conTrabajo(async (trabajo) => {
    const dir = proyecto(trabajo, 'muchas')
    await foto(join(dir, 'fuentes', 'f0.jpg'), '160x120')
    for (let i = 1; i < 60; i++) copyFileSync(join(dir, 'fuentes', 'f0.jpg'), join(dir, 'fuentes', `f${i}.jpg`))
    const con = (n: number, mas: Escena = {}) => ({
      tema: 'familia',
      luz: 'dia',
      escenas: Array.from({ length: n }, (_, i) => deFoto(`f${i}.jpg`)),
      ...mas
    })
    const cinco = await hacer(dir, con(5), '--revisa')
    assert.equal(cinco.codigo, 0, cinco.texto)
    assert.match(cinco.texto, /55 archivo\(s\) de fuentes\/ se quedan fuera/)
    const plan = readFileSync(join(dir, 'plan.md'), 'utf8')
    assert.match(plan, /## Se quedaron fuera/)
    assert.equal(plan.match(/^- `f\d+\.jpg`$/gm)?.length, 55)
    // Sin título, la apertura y el cierre llevan palabras neutras: no afirman nada.
    assert.match(plan, /1\. \*\*[^*\d]+\*\*/)

    const { tema: _, luz: __, ...sin } = con(5)
    const pide = await hacer(dir, sin, '--revisa')
    assert.notEqual(pide.codigo, 0)
    assert.match(pide.texto, /falta `tema` \(viaje, familia, evento, producto, deporte\)/)

    const ciego = con(5)
    delete ciego.escenas[2].foco
    assert.match((await hacer(dir, ciego, '--revisa')).texto, /escena 3: falta `foco`/)

    // El video de al lado con el mismo tema y la misma luz: se avisa.
    const otro = proyecto(trabajo, 'otro')
    copyFileSync(join(dir, 'fuentes', 'f0.jpg'), join(otro, 'fuentes', 'f0.jpg'))
    const igual = await hacer(
      otro,
      { ...con(1), escenas: Array.from({ length: 5 }, () => deFoto('f0.jpg')) },
      '--revisa'
    )
    assert.equal(igual.codigo, 0, igual.texto)
    assert.match(igual.texto, /Aviso:.*muchas/)
  })
)

test(
  'temas: lo armado deja cada texto, cada foto y cada sonido editables, y sus archivos existen',
  { skip: falta },
  () =>
    conTrabajo(async (trabajo) => {
      const dir = proyecto(trabajo, 'armado')
      await Promise.all([
        foto(join(dir, 'fuentes', 'a.jpg'), '160x120'),
        foto(join(dir, 'fuentes', 'b.jpg'), '120x160', '0x8c6a5a'),
        ffmpeg(
          ...['-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=30:d=4', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=4'],
          ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'fuentes', 'c.mp4')]
        )
      ])
      const plan = {
        tema: 'deporte',
        luz: 'tarde',
        titulo: 'La cancha vacía',
        escenas: [
          deFoto('a.jpg'),
          { tipo: 'video', archivo: 'fuentes/c.mp4', desde: 0.5, hasta: 3, sonido: true, titulo: 'Se oye' },
          {
            tipo: 'collage',
            titulo: 'Juntas',
            fotos: [
              { ...deFoto('a.jpg'), tipo: undefined, pie: 'Una' },
              { ...deFoto('b.jpg'), tipo: undefined }
            ]
          },
          deFoto('b.jpg', { titulo: 'Otra vez, ¿sí?' })
        ]
      }
      const r = await hacer(dir, plan, '--arma')
      assert.equal(r.codigo, 0, r.texto)
      const m: Montaje = JSON.parse(readFileSync(join(dir, 'src', 'montaje.json'), 'utf8'))
      assert.ok(!existsSync(join(dir, 'out', 'final.mp4')), '--arma no dibuja')

      // Los cortes son seguidos y el clip no pasa de su tramo.
      for (const [i, e] of m.escenas.entries()) assert.equal(e.desde, i ? m.escenas[i - 1].hasta : 0)
      assert.equal(m.escenas.at(-1)?.hasta, m.duracion)
      assert.ok(m.escenas[1].hasta - m.escenas[1].desde <= 75)

      for (const p of m.escenas.flatMap((e) => e.piezas)) assert.ok(existsSync(join(dir, 'public', p.src)), p.src)
      const pistas = [m.sonido?.musica?.src, ...(m.sonido?.sfx ?? []).map((s) => s.src)]
      assert.ok(pistas.length >= 3, 'música, el sonido del clip y algún efecto')
      for (const s of pistas) assert.ok(s && existsSync(join(dir, 'public', s)), `${s}`)
      assert.ok(pistas.some((s) => s?.includes('clip-')))

      const textos = m.capas.map((c) => c.id)
      for (const id of ['e1-titulo', 'e2-titulo', 'e3-titulo', 'e4-titulo', 'cierre-titulo'])
        assert.ok(textos.includes(id), `${id}: ${textos}`)
      assert.ok(textos.some((t) => /^e3-pie-/.test(t)))
      // El Editor cambia un título, y la plantilla recibe el suyo.
      const capa = m.capas.find((c) => c.id === 'e4-titulo') as CapaHtml
      const cambios = cambiosDeCapas(
        m.capas,
        {
          capas: {
            'e4-titulo': { textos: ['Hasta mañana'], huella: huellaDeCapa(capa.pieza, capa.html, capa.f0, capa.f1) }
          }
        },
        m.duracion
      )
      assert.match(
        JSON.stringify([...Object.values(cambios), ...(cambios instanceof Map ? cambios.values() : [])]),
        /Hasta mañana/
      )

      // La misma foto en dos cajas de una escena es un solo hueco; y todo lo que se ve tiene el suyo.
      assert.ok(
        m.material.every((f) => f.hueco && m.huecos[f.hueco]),
        JSON.stringify(m.material)
      )
      const decl = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
      assert.deepEqual(
        new Set(decl.sonido.sfx.map((s: { src: string }) => s.src)),
        new Set((m.sonido?.sfx ?? []).map((s) => s.src))
      )

      // Otra corrida igual da lo mismo: el video no cambia solo.
      const antes = readFileSync(join(dir, 'src', 'montaje.json'), 'utf8')
      assert.equal((await hacer(dir, plan, '--arma')).codigo, 0)
      assert.equal(readFileSync(join(dir, 'src', 'montaje.json'), 'utf8'), antes)
    })
)
