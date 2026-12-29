/**
 * Un proyecto del explicativo con una de las historias de esta carpeta, hecho para leerlo y no para dibujarlo: la
 * plantilla de verdad, sin instalar sus paquetes. `three` es el de aquí al lado; los íconos de Phosphor, archivos vacíos.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { guardar } from '../disco.ts'
import { pythonDelSistema } from '../medios.ts'

export const REPO = join(import.meta.dirname, '..', '..')
export const SKILL = join(REPO, 'skills', 'video-explicativo')
const AQUI = import.meta.dirname

export type Datos = Record<string, unknown>
export type Capa = { id: string; f0: number; f1: number; pieza: string; editable?: boolean; html: string }
export type Linea = {
  duracion: number
  escenas: { nombre: string; f0: number; f1: number }[]
  sonidos: { f: number; s: string }[]
  efectos?: { f: number; s: string; volumen: number }[]
  clips: Capa[]
  estiloSubtitulos: { cajaColor: string }
}

export const python = (cwd: string, ...args: string[]) => {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, HERMIT_SKILLS: join(REPO, 'skills') }
  })
  // En Windows, Python imprime \r\n.
  return { ok: r.status === 0, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n') }
}

export const lee = (ruta: string): Datos => JSON.parse(readFileSync(ruta, 'utf8'))
export const escribe = (ruta: string, datos: unknown) => guardar(ruta, JSON.stringify(datos))

type Como = { formato?: 'vertical' | 'horizontal'; nuevo?: boolean; cambia?: (m: Datos) => void }

/** `carpeta/nombre` con los datos de `historia`, como lo dejaría `nuevo.py` (y sin su marca de los hechos, uno de antes). */
export function proyecto(carpeta: string, nombre: string, historia: string, como: Como = {}): string {
  const { formato = 'vertical', nuevo = historia !== 'antes', cambia } = como
  const dir = join(carpeta, nombre)
  cpSync(join(SKILL, 'plantilla', 'src'), join(dir, 'src'), { recursive: true })
  for (const d of ['node_modules', 'public/logos', 'out']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'remotion.config.ts'), '')
  writeFileSync(join(dir, '.listo'), '')
  escribe(join(dir, 'package.json'), { name: 'prueba', ...(nuevo ? { hermit: { hechos: true } } : {}) })
  escribe(join(dir, 'src', 'datos', 'formato.json'), { formato })
  for (const p of ['esbuild', 'react'])
    symlinkSync(join(REPO, 'node_modules', p), join(dir, 'node_modules', p), 'junction')
  mkdirSync(join(dir, 'node_modules', 'three'))
  cpSync(join(AQUI, 'three.cjs'), join(dir, 'node_modules', 'three', 'index.js'))
  const r = python(dir, join(AQUI, 'poner.py'), historia, dir, '--solo-texto')
  if (!r.ok) throw new Error(r.dice)
  if (cambia) {
    const m = lee(join(dir, 'momentos.json'))
    cambia(m)
    escribe(join(dir, 'momentos.json'), m)
  }
  return dir
}

// Lo de `hacer.py` entre la revisión y la línea de tiempo, sin las fotos (no se dibujan) ni la voz.
const PREPARA = `
import json, sys
sys.path.insert(0, sys.argv[1])
import hacer
m = json.load(open("momentos.json", encoding="utf-8"))
for mo in m["momentos"]:
    if (mo.get("tarjeta") or {}).get("tipo") == "imagen":
        mo["tarjeta"].update(w=760, h=633)
m["titular"] = (m.get("titular") or "").strip() or hacer.gancho()
if (hacer.marca().get("cierre") or {}).get("frase"):
    m["cierre"] = " ".join(hacer.marca()["cierre"]["frase"].split()[:3])
iconos = {c["icono"]: "" for c in m["cosas"].values() if c.get("icono")}
sin = {**m, "cosas": {k: {a: b for a, b in c.items() if a != "icono"} for k, c in m["cosas"].items()}}
hacer.traer(sin)
if "hermit" in json.load(open("package.json")):
    import reglas
    texto = hacer.texto_del_guion()
    reglas.a_lo_dicho(m, texto)
hacer.guardar_json(hacer.RAIZ / "src" / "datos" / "momentos.json", m)
`

/** La línea de tiempo del proyecto, leída del director con `escribir.mjs`. */
export function linea(dir: string): Linea {
  const p = python(dir, '-c', PREPARA, join(SKILL, 'scripts'))
  if (!p.ok) throw new Error(p.dice)
  const r = spawnSync(process.execPath, [join(SKILL, 'scripts', 'escribir.mjs')], { cwd: dir, encoding: 'utf8' })
  if (r.status) throw new Error(r.stderr)
  return JSON.parse(r.stdout)
}

/** Lo que dicen las reglas de un video nuevo (`reglas.todo`): `[errores, avisos]`. */
export function reglas(dir: string): [string[], string[]] {
  const pedido =
    'import json, sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); import hacer, reglas; ' +
    'print(json.dumps(reglas.todo(Path.cwd(), json.load(open("momentos.json", encoding="utf-8")), hacer.texto_del_guion())))'
  const r = python(dir, '-c', pedido, join(SKILL, 'scripts'))
  if (!r.ok) throw new Error(r.dice)
  return JSON.parse(r.dice)
}

// Los cuadros en que la cámara está metida en algo que se ve, siguiéndola por todo el video.
const DENTRO = `
  cierre: CANAL?.pero ?? DURACION,
  personaje: (() => {
    const tramos = POSES.map((p) => ({ desde: p.desde, pose: p.pose, ...(p.celular ? { objeto: {}, sube: ZONA.personaje.sube } : {}) }));
    const lado = ZONA.personaje.alto;
    const chueco = (s, max) => { const x = Math.sin(s * 12.9898 + 78.233) * 43758.5453; return ((x - Math.floor(x)) * 2 - 1) * max; };
    return Array.from({ length: DURACION }, (_, f) => {
      const s = sitioDelPersonaje(tramos, f, ASPECTO ? -12 : 0, undefined, chueco);
      // Donde acaba la foto (debajo hay un filo blanco de recorte), por el lado que el giro levanta.
      const abajo = s.top + s.baja + lado;
      const borde = abajo - 0.034 * lado * s.escala - 0.44 * lado * s.escala * Math.sin((Math.abs(s.giro) * Math.PI) / 180);
      return { alto: s.escala, arriba: abajo - lado * s.escala, sobra: borde - ALTO, rincon: esquinaEn(f), pose: tramos.findLast((t) => t.desde <= f).pose };
    });
  })(),
  tomas: TOMAS.map(({ n, en }) => ({ n, en })),
  alLado: PASOS.filter((p) => p.tarjeta && conTarjeta(p) && tarjetaEn(p).junto).flatMap((p) => {
    const t = TOMAS.find((x) => x.en >= p.desde - 8 && x.cosas.some((c) => c.n === "tarjeta" + p.i));
    const yo = t.cosas.find((c) => c.medio);
    const fuera = [];
    for (let f = t.en + t.dura; f < saleTarjeta(p); f += 5) {
      const cam = camaraDe(PLANOS, f);
      const otras = {};
      for (const [id, vs] of Object.entries(VISITAS))
        for (const v of vs) {
          if (id === yo.n || f < v.desde + 8 || f > (v.sale ?? v.hasta)) continue;
          if ((v.tapa ?? []).some(([a, b]) => f >= a - 6 && f <= b + 6)) continue;
          otras[id] = cajaDe(cam, { n: id, p: centroDe(id, v.p), medio: siluetaDe(GUION.cosas[id]) });
        }
      fuera.push({ paso: p.i, f, caja: sitioDe(p, cam).caja, cosa: cajaDe(cam, yo), otras, rincon: esquinaEn(f), seVa: !TOMAS.filter((x) => x.en <= f).at(-1).cosas.some((c) => c.n === "tarjeta" + p.i) });
    }
    return fuera;
  }),
  letreros: CAPAS.filter((c) => c.id.startsWith("capitulo-")).map(({ f0, f1 }) =>
    Array.from({ length: f1 - f0 }, (_, i) => seVeLetrero(f0 + i, f1))
  ),
  centros: TOMAS.map((t, k) => {
    const f = Math.min(t.en + (t.dura ?? 30), (TOMAS[k + 1]?.en ?? DURACION) - 1);
    const cam = camaraDe(PLANOS, f);
    const xs = t.cosas.map((c) => cajaDe(cam, c)).flatMap(([a, , b]) => [a, b]);
    return { n: t.n, f, x: (Math.min(...xs) + Math.max(...xs)) / 2, rincon: Math.min(esquinaEn(f), esquinaEn(f + 16)), texto: ZONA.texto.x + correTexto(f) };
  }),
  corridas: Array.from({ length: Math.floor((DURACION - 60) / 5) }, (_, i) => {
    const [desde, hasta] = [i * 5, i * 5 + 45];
    return { desde, corre: correTexto(desde, hasta), rincon: Math.min(...Array.from({ length: 40 }, (_, k) => esquinaEn(desde + 6 + k))) };
  }),
  arranque: Array.from({ length: 90 }, (_, f) => {
    const { pos, mira } = vistaEn(PLANOS, f);
    const d = [pos.x - mira.x, pos.y - mira.y, pos.z - mira.z];
    return { giro: (Math.atan2(d[0], d[2]) * 180) / Math.PI, lejos: Math.hypot(...d) };
  }),
  dentro: (() => {
    const fuera = [];
    for (let f = 0; f < DURACION; f += 5) {
      const { pos } = vistaEn(PLANOS, f);
      for (const [id, vs] of Object.entries(VISITAS))
        for (const v of vs) {
          if (!v.escena || f < v.desde + 8 || f > (v.sale ?? v.hasta)) continue;
          if ((v.tapa ?? []).some(([a, b]) => f >= a - 6 && f <= b + 6)) continue;
          const o = centroDe(id, v.p);
          if (Math.hypot(pos.x - o[0], pos.y - o[1], pos.z - o[2]) < radioDe(GUION.cosas[id])) fuera.push(f + ": " + id);
        }
    }
    // Una cosa se quita y vuelve en diez cuadros (Escena.tsx): con menos, no se podía dibujar.
    for (const [id, vs] of Object.entries(VISITAS))
      for (const v of vs) for (const [a, b] of v.tapa ?? []) if (b - a < 8) fuera.push(a + "-" + b + ": " + id + " se quita y vuelve de golpe");
    return fuera;
  })(),
  clips: textos,`

const RESORTE = `export const spring = ({ frame, fps, config: { damping: c = 10, stiffness: k = 100, mass: m = 1 } = {} }) => {
  if (frame <= 0) return 0;
  const [t, w] = [frame / fps, Math.sqrt(k / m)];
  const z = c / (2 * Math.sqrt(k * m));
  const d = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t));
};`

/** Una tarjeta al lado de su cosa, con la cámara ya puesta: dónde está cada una en la pantalla, qué más se ve y dónde está el personaje. */
type AlLado = {
  paso: number
  f: number
  caja: number[]
  cosa: number[]
  otras: Record<string, number[]>
  rincon: number
  seVa: boolean
}
export type Mirada = {
  alLado: AlLado[]
  dentro: string[]
  tomas: { n: string; en: number }[]
  cierre: number
  letreros: number[][]
  /** Con cada toma ya puesta: a qué altura del ancho queda lo que enseña, y a cuál los subtítulos. */
  centros: { n: string; f: number; x: number; rincon: number; texto: number }[]
  /** Una frase de segundo y medio en cada sitio: cuánto se corre, y lo menos que el personaje está en su esquina mientras dura. */
  corridas: { desde: number; corre: number; rincon: number }[]
  /** Los tres primeros segundos: hacia dónde mira la cámara a lo suyo (grados) y a qué distancia. */
  arranque: { giro: number; lejos: number }[]
  /** Cuadro a cuadro: su tamaño, dónde llega su cabeza y cuánto baja su borde del pie del cuadro (menos de 0, se le ve). */
  personaje: { alto: number; arriba: number; sobra: number; rincon: number; pose: string }[]
}
/** La cámara del director del proyecto: sus tomas, dónde se mete en una cosa que se ve («14250: torre»)
 * y cuánto se ve cada letrero, cuadro a cuadro. */
export function mirada(dir: string): Mirada {
  const guion = readFileSync(join(SKILL, 'scripts', 'escribir.mjs'), 'utf8')
  const con = guion
    .replace('  clips: textos,', () => DENTRO)
    // El resorte y las curvas de verdad: con los de mentira, el personaje no se movería.
    .replace('export const spring = () => 1;', () => RESORTE)
    .replace(
      'export const edicion',
      'import { CANAL, centroDe, conTarjeta, correTexto, esquinaEn, GUION, PASOS, PLANOS, POSES, radioDe, saleTarjeta, seVeLetrero, siluetaDe, sitioDe, tarjetaEn, TOMAS, VISITAS } from "./src/director/guion";\n' +
        'import { camaraDe, vistaEn } from "./src/mundo/camara";\nimport { cajaDe } from "./src/mundo/encuadra";\nimport { sitioDelPersonaje } from "./src/director/personaje";\nexport const edicion'
    )
  if (!con.includes('dentro:') || !con.includes('vistaEn'))
    // texto-fijo: solo sale en los tests
    throw new Error('escribir.mjs cambió: no se pudo mirar la cámara')
  const mio = join(dir, 'mira.mjs')
  writeFileSync(mio, con)
  const r = spawnSync(process.execPath, [mio], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.status) throw new Error(r.stderr)
  return JSON.parse(r.stdout)
}
