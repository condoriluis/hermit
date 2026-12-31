import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

/*
 * De quién es cada imagen de El Diff y cuánto puede salir lo de otros (issue 714): `scripts/origen.py`, que corre
 * `hacer.py --revisa`. Los episodios son inventados y se comprueban con los scripts de verdad, sin red, sin voz, sin
 * render y sin tocar la plantilla.
 */

const DIFF = join(import.meta.dirname, '..', 'skills', 'video-el-diff')
const sinPillow = spawnSync(pythonDelSistema(), ['-I', '-c', 'import PIL']).status !== 0 && 'sin Python con Pillow'
const SCRIPTS = join(DIFF, 'scripts')
const PYTHON = pythonDelSistema()
const raiz = mkdtempSync(join(tmpdir(), 'hermit-el-diff-material-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

type Momento = Record<string, unknown> & { palabra: string }
type Momentos = Record<string, unknown> & { momentos: Momento[] }

const BLOG = 'https://nubeclara.example/blog/lanzamiento'
const ESTADO = 'https://estado.nubeclara.example/incidentes/7'
const VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk'
const CITA_NUNCA = 'Nube Clara es la primera plataforma que no se cae nunca, ni un minuto en 10 años'
const CITA_CAIDA = 'El servicio estuvo fuera 7 horas y afectó a 41,200 clientes'
const CITA_CAUSA = 'La causa fue un certificado vencido que nadie renovó'

/** Un minuto largo de noticia (unas 220 palabras), con su frase del logo, su despedida y su invitación. */
const GUION = `# La nube que no se caía

El martes, Nube Clara presentó en su blog una plataforma que no se cae nunca. Ni un minuto en diez años, promete su
directora general. La plataforma aguantó casi un día entero, que ya es más que mi última dieta.

Es 14 de enero de 2027, y estás viendo El Noticiero.

## La caída

El miércoles, su propia página de estado contó otra historia. El servicio pasó siete horas fuera y dejó a 41 mil
clientes mirando una pantalla blanca. La empresa lo llamó una pausa programada, aunque nadie recuerda quién la programó.
La disculpa llegó por correo, a un servidor que también estaba caído, así que nadie la leyó a tiempo.

## La causa

Básicamente, cada visita llega a una puerta que pide un certificado. Si el certificado está vigente, la puerta abre y la
visita pasa al servidor. Si el certificado venció, la puerta se queda cerrada con todo el mundo afuera. Y ese papel venció
el martes por la noche, según el informe, porque nadie lo renovó.

Prometieron diez años sin caídas y duraron veinte horas, contra una libreta de papel que lleva dos siglos sin
actualizarse. Para ser justos, la plataforma ya funciona, y el certificado nuevo vence dentro de un año exacto, un martes.

Esto fue El Noticiero. Cuéntame qué se te cayó hoy.
`

/** Los momentos del episodio entero, sin una película ni un meme: sello, tachado, diagrama que cambia, duelo y tarjetas. */
const SIN_PELICULA = (): Momentos => ({
  gancho: 'NUNCA SE CAE / DURÓ UN DÍA',
  portada_titulo: 'La nube que nunca cae',
  fuentes: {
    blog: { url: BLOG, pie: 'blog de Nube Clara · 12 ene 2027' },
    estado: { url: ESTADO, pie: 'estado.nubeclara.example · 13 ene 2027' }
  },
  momentos: [
    { palabra: 'El martes', fuente: 'blog', cita: CITA_NUNCA, rotulo: 'MAR 12 ENE' },
    { palabra: 'no se cae', ovalo: 'no se cae nunca' },
    { palabra: 'promete su directora', rotulo: { texto: 'PROMESA', tacha: 'GARANTÍA' } },
    { palabra: 'aguantó casi', titular: '20 HORAS', color: 'rojo' },
    { palabra: 'última dieta', rotulo: 'RÉCORD PERSONAL' },
    { palabra: 'El miércoles', fuente: 'estado', cita: CITA_CAIDA, rotulo: 'MIÉ 13 ENE' },
    { palabra: 'siete horas', ovalo: '7 horas' },
    { palabra: '41 mil', rotulo: '41,200' },
    { palabra: 'pantalla blanca', rotulo: { texto: 'APAGÓN', tacha: 'PAUSA PROGRAMADA' } },
    { palabra: 'nadie recuerda', sello: 'NADIE' },
    { palabra: 'La disculpa', titular: 'NO SE PUDO\nENTREGAR', color: 'sol' },
    { palabra: 'también estaba caído', rotulo: 'REINTENTANDO' },
    {
      palabra: 'Básicamente',
      diagrama: {
        titulo: 'Cómo se cae una nube',
        nodos: [
          { id: 'visita', texto: 'Tu visita', en: 'visita' },
          { id: 'puerta', texto: 'La puerta', en: 'puerta' },
          { id: 'servidor', texto: 'El servidor', en: 'servidor' }
        ],
        flechas: [
          { de: 'visita', a: 'puerta', en: 'certificado' },
          { de: 'puerta', a: 'servidor', en: 'pasa' }
        ],
        cambios: [{ id: 'puerta', en: 'venció', color: 'rojo', texto: 'La puerta\n(cerrada)' }]
      }
    },
    { palabra: 'ese papel', fuente: 'estado', cita: CITA_CAUSA },
    { palabra: 'el informe', sello: 'VENCIDO' },
    {
      palabra: 'Prometieron diez',
      v: {
        tipo: 'duelo',
        izq: {
          img: 'emoji/globo_asia.png',
          nombre: 'Nube Clara',
          color: '#4c8dff',
          filas: [{ etiqueta: 'Sin caerse', valor: '20 horas' }]
        },
        der: {
          img: 'emoji/pergamino.png',
          nombre: 'Una libreta',
          color: '#35d07f',
          filas: [{ etiqueta: 'Sin caerse', valor: '200 años' }]
        }
      }
    },
    { palabra: 'libreta de papel', rotulo: 'SIN CONTRASEÑA' },
    { palabra: 'Para ser justos', fuente: 'blog', cita: CITA_NUNCA },
    { palabra: 'certificado nuevo', rotulo: '14 ENE 2028' }
  ]
})

const MARCA = {
  nombre: 'El Noticiero',
  sello: 'EL NOTICIERO',
  despedida: 'Esto fue El Noticiero.',
  invitacion: 'Cuéntame qué se te cayó hoy.'
}

const TEXTOS: Record<string, string> = {
  [BLOG]: `Título: Presentamos Nube Clara\n\n---\nPresentamos Nube Clara\n${CITA_NUNCA}. Lo garantiza nuestra directora general.\n`,
  [ESTADO]: `Título: Incidente 7\n\n---\nIncidente 7 de Nube Clara\n${CITA_CAIDA}.\n${CITA_CAUSA}.\n`
}
const DATOS = [
  { dato: 'Nube Clara promete 10 años sin caerse', cita: CITA_NUNCA, url: BLOG },
  { dato: 'Nube Clara estuvo fuera 7 horas y afectó a 41,200 clientes', cita: CITA_CAIDA, url: ESTADO }
]

const poner = (archivo: string, datos: unknown) => {
  mkdirSync(dirname(archivo), { recursive: true })
  writeFileSync(archivo, typeof datos === 'string' ? datos : JSON.stringify(datos))
}

let hechos = 0
interface Con {
  /** Sin la marca de `nuevo.py`: un episodio hecho antes de estos límites. */
  viejo?: boolean
  guion?: string
  textos?: Record<string, string>
  datos?: { dato: string; cita?: string }[]
  fichas?: unknown[]
  tema?: Record<string, unknown>
  metraje?: Record<string, unknown>
}

/** Un episodio en su carpeta de noticiero, con lo leído, sus fichas y la lista de memes ya guardada (nada sale a la red). */
function episodio(m: Momentos, con: Con = {}) {
  const dir = join(raiz, `noticiero-${hechos++}`, 'episodio')
  const textos = con.textos ?? TEXTOS
  poner(join(dir, 'src', 'Video.tsx'), '')
  poner(join(dir, 'src', 'formato.json'), { formato: 'vertical', ...(!con.viejo && { material: 1 }) })
  poner(join(dir, 'src', 'marca.json'), MARCA)
  poner(join(dir, 'guion.md'), con.guion ?? GUION)
  poner(join(dir, 'momentos.json'), m)
  poner(
    join(dir, 'fuentes', 'textos', 'indice.json'),
    Object.fromEntries(Object.keys(textos).map((u, i) => [u, { archivo: `t${i}.md` }]))
  )
  for (const [i, t] of Object.values(textos).entries()) poner(join(dir, 'fuentes', 'textos', `t${i}.md`), t)
  const datos = con.datos ?? DATOS
  poner(
    join(dir, 'fuentes', 'datos.json'),
    datos.map(({ dato }) => ({ dato }))
  )
  poner(join(dir, 'fuentes', 'fichas', 'citas.json'), con.fichas ?? datos.map((d) => ({ ...d, pedido: d.dato })))
  poner(join(dir, '..', 'memes', 'indice.json'), [{ nombre: 'This Is Fine', url: 'https://memes.example/fine.jpg' }])
  if (con.tema) poner(join(dir, 'fuentes', 'tema', 'video.info.json'), con.tema)
  if (con.metraje) poner(join(dir, '..', 'metraje', 'indice.json'), con.metraje)
  return dir
}

const python = (dir: string, args: string[]) => {
  const r = spawnSync(PYTHON, ['-B', '-X', 'utf8', ...args], { cwd: dir, encoding: 'utf8' })
  return { codigo: r.status, dice: `${r.stdout}${r.stderr}`.replaceAll('\r\n', '\n') }
}
const revisa = (dir: string) => python(dir, [join(SCRIPTS, 'hacer.py'), '--revisa'])
/** Un trozo de Python con los scripts de la skill a mano; lo que imprime, como JSON. */
const corre = (dir: string, codigo: string) => {
  const r = python(dir, ['-c', `import json, sys\nsys.path.insert(0, ${JSON.stringify(SCRIPTS)})\n${codigo}`])
  assert.equal(r.codigo, 0, r.dice)
  return JSON.parse(r.dice.trim().split('\n').at(-1) ?? '')
}

/** El episodio con otra cosa en el momento de esa palabra. */
function cambiado(palabra: string, nuevo: Record<string, unknown>, resto: Record<string, unknown> = {}): Momentos {
  const m = { ...SIN_PELICULA(), ...resto }
  const k = m.momentos.findIndex((mo) => mo.palabra === palabra)
  assert.ok(k >= 0, palabra)
  m.momentos[k] = { palabra, ...nuevo }
  return m
}
const BOBS = {
  url: 'https://www.youtube.com/watch?v=zzzzzzzzzzz',
  desde: 41,
  hasta: 45,
  que: 'dos consultores entrevistan'
}
/** «nadie recuerda quién la programó»: cinco palabras, menos de 2 s, y el momento que sigue trae otra base. */
const conAjeno = (nuevo: Record<string, unknown>, resto: Record<string, unknown> = {}) =>
  cambiado('nadie recuerda', nuevo, resto)

test('un episodio entero cumple el chiste por minuto sin una película ni un meme', () => {
  const m = SIN_PELICULA()
  assert.ok(!m.momentos.some((mo) => mo.clip || mo.meme || mo.imagen))
  const r = revisa(episodio(m))
  assert.equal(r.codigo, 0, r.dice)
  assert.match(r.dice, /✓ momentos\.json bien/)
  assert.doesNotMatch(r.dice, /aviso: .*(ajeno|licencia|no se pudieron leer)/)
})

test('el duelo, las tarjetas y el diagrama que cambia cuentan como chiste, sin sellos ni tachados', () => {
  const m = SIN_PELICULA()
  for (const mo of m.momentos) {
    if (mo.sello) {
      delete mo.sello
      mo.rotulo = 'SIN COMENTARIOS'
    }
    const r = mo.rotulo as { tacha?: string } | undefined
    if (r?.tacha) delete r.tacha
  }
  const bien = revisa(episodio(m))
  assert.equal(bien.codigo, 0, bien.dice)
  // Sin ellos, el piso de un chiste por minuto sigue ahí, y dice de dónde sacarlo.
  const soso = structuredClone(m)
  for (const mo of soso.momentos) {
    if (mo.v) {
      delete mo.v
      mo.titular = '20 HORAS'
    }
    if (mo.diagrama) delete (mo.diagrama as { cambios?: unknown }).cambios
  }
  const mal = revisa(episodio(soso))
  assert.equal(mal.codigo, 1)
  assert.match(mal.dice, /0 chistes visuales .*`sello`.*`tacha`.*`diagrama`.*duelo.*tarjetas/)
})

test('un duelo o una tarjeta sin su imagen no pasa: la plantilla no sabe dibujarlo', () => {
  const m = SIN_PELICULA()
  const duelo = m.momentos.find((mo) => mo.v)?.v as { der: { img?: string } }
  delete duelo.der.img
  const mal = revisa(episodio(m))
  assert.equal(mal.codigo, 1)
  assert.match(mal.dice, /momento 16 .*«der» del duelo no trae `img`.*emoji\/x\.png/)
  const suelta = cambiado('Prometieron diez', { v: { tipo: 'tarjetas', items: [{ texto: 'SIN FOTO' }] } })
  assert.match(revisa(episodio(suelta)).dice, /momento 16 .*la tarjeta 1 no trae `img`/)
})

test('las tres clases se distinguen en clips, memes e imágenes, y lo que no dice su origen es ajeno', () => {
  const dir = episodio(SIN_PELICULA(), {
    tema: { channel: 'Canal del Tema', title: 'La caída', webpage_url: VIDEO }
  })
  const casos: [string, Record<string, unknown>][] = [
    ['ajeno', { url: BOBS.url }],
    ['ajeno', { url: BOBS.url, origen: 'ajeno' }],
    ['ajeno', { url: BOBS.url, origen: 'humor' }],
    ['ajeno', { url: BOBS.url, origen: 'noticia', autor: 'Un cine' }],
    ['ajeno', { url: BOBS.url, origen: 'noticia', autor: 'Un cine', fuente: 'no-hay' }],
    ['noticia', { url: BOBS.url, origen: 'noticia', autor: 'Nube Clara', fuente: 'blog' }],
    ['noticia', { url: `${ESTADO}?utm=1`, origen: 'noticia' }],
    ['noticia', { url: 'https://youtu.be/abcdefghijk', origen: 'noticia', autor: 'Canal del Tema' }],
    ['licencia', { url: 'mixkit:4421' }],
    // En Commons y en archive.org vale la licencia leída en la ficha, no la que diga momentos.json.
    ['licencia', { url: 'commons:File:Oficina.webm' }],
    ['ajeno', { url: 'commons:File:Sin leer.webm', licencia: 'CC BY-SA 4.0, Ana' }],
    ['ajeno', { url: 'archive:sin-leer', origen: 'licencia', licencia: 'dominio público' }],
    ['ajeno', { url: 'archive:no-comercial' }],
    ['licencia', { url: 'archive:prelinger' }],
    ['licencia', { url: BOBS.url, origen: 'licencia', licencia: 'CC BY 4.0', autor: 'Ana' }],
    ['ajeno', { url: BOBS.url, origen: 'licencia', licencia: 'CC BY 4.0' }],
    ['ajeno', { url: BOBS.url, origen: 'licencia', licencia: 'CC BY-NC-ND 4.0', autor: 'Ana' }],
    ['ajeno', { url: BOBS.url, origen: 'licencia', licencia: 'Licencia estándar de YouTube', autor: 'Ana' }],
    ['ajeno', { url: BOBS.url, origen: 'licencia', autor: 'Ana' }],
    ['licencia', { archivo: 'web/mi-app.png', origen: 'licencia', licencia: 'propia' }]
  ]
  poner(join(dir, 'fuentes', 'material', 'origen.json'), {
    bancos: {
      'commons:File:Oficina.webm': { licencia: 'CC BY-SA 4.0, Ana' },
      'archive:no-comercial': { licencia: 'https://creativecommons.org/licenses/by-nc/4.0/' },
      'archive:prelinger': { licencia: 'dominio público' }
    }
  })
  const clases = corre(
    dir,
    `import director, origen
from pathlib import Path
m, _, _ = director.cargar()
print(json.dumps([origen.clase_de(d, m, Path.cwd())[0] for d in json.loads(${JSON.stringify(JSON.stringify(casos.map(([, d]) => d)))})]))`
  )
  assert.deepEqual(
    clases,
    casos.map(([c]) => c)
  )
  // Por dónde entra cada cosa en un momento: también en una escena escrita a mano y en lo que se pega encima.
  const entradas: [Record<string, unknown>, string[]][] = [
    [{ clip: 'tema@12' }, ['noticia']],
    [{ clip: 'bobs' }, ['ajeno']],
    [{ meme: 'This Is Fine' }, ['ajeno']],
    [{ imagen: 'oficina' }, ['licencia']],
    [{ imagen: 'web/suelta.png' }, ['ajeno']],
    [{ v: { tipo: 'tarjetas', items: [{ video: 'videos/bobs.mp4' }, { img: 'web/x.png' }] } }, ['ajeno', 'ajeno']],
    [{ encima: [{ tipo: 'pegado', img: 'web/actor.png' }] }, ['ajeno']],
    [{ encima: [{ tipo: 'logo', img: 'logos/nube.png' }] }, []],
    [{ fuente: 'blog', cita: CITA_NUNCA }, []]
  ]
  const vistas = corre(
    dir,
    `import director, origen
from pathlib import Path
m, _, _ = director.cargar()
m["clips"], m["imagenes"] = {"bobs": {"url": "${BOBS.url}"}}, {"oficina": {"url": "nasa:PIA1"}}
print(json.dumps([[p["clase"] for g in origen.piezas(mo, m, Path.cwd()) for p in g] for mo in json.loads(${JSON.stringify(JSON.stringify(entradas.map(([mo]) => mo)))})]))`
  )
  assert.deepEqual(
    vistas,
    entradas.map(([, c]) => c)
  )
})

test('la licencia de Commons y archive.org se lee en la ficha de cada obra; si no se puede, es ajeno', () => {
  const dir = episodio({
    ...SIN_PELICULA(),
    clips: { calle: { url: 'archive:calle' }, mudo: { url: 'archive:mudo' }, oficina: { url: 'mixkit:4421' } },
    imagenes: { torre: { url: 'commons:File:Torre.jpg' } }
  })
  const [pedidos, clases] = corre(
    dir,
    `from pathlib import Path
import director, origen, bancos
pedidos = []
def resolver(tipo, ref):
    pedidos.append([tipo, ref])
    if ref == "archive:mudo":
        raise bancos.Falla("no contesta")
    return {"url": "https://x.example", "pagina": "https://ficha.example", "licencia": "CC BY 4.0, Ana", "revisar": ""}
bancos.resolver = resolver
m, _, _ = director.cargar()
origen.preguntar(m, Path.cwd())
origen.preguntar({**m, "clips": {"calle": m["clips"]["calle"]}}, Path.cwd())
print(json.dumps([pedidos, [origen.clase_de(d, m, Path.cwd()) for d in [*m["clips"].values(), *m["imagenes"].values()]]]))`
  )
  assert.deepEqual(pedidos, [
    ['clip', 'archive:calle'],
    ['clip', 'archive:mudo'],
    ['foto', 'commons:File:Torre.jpg']
  ])
  assert.deepEqual(
    clases.map((c: string[]) => c[0]),
    ['licencia', 'ajeno', 'licencia', 'licencia']
  )
  assert.match(clases[1][1], /no se pudo leer su licencia en su ficha/)
})

test('es noticia lo que la voz comenta: no basta con que su página esté en `fuentes`', () => {
  const cine = 'https://cine.example/escena'
  const clips = { bobs: { ...BOBS, origen: 'noticia', autor: 'Un cine', fuente: 'cine' } }
  const m = conAjeno({ clip: 'bobs', rotulo: 'RECURSOS HUMANOS' }, { clips })
  m.fuentes = { ...(m.fuentes as object), cine: { url: cine, pie: 'cine.example' } }
  const clase = `import director, origen
from pathlib import Path
m, _, _ = director.cargar()
print(json.dumps(origen.clase_de(m["clips"]["bobs"], m, Path.cwd())))`
  const [ajeno, motivo] = corre(episodio(m), clase)
  assert.equal(ajeno, 'ajeno')
  assert.match(motivo, /de su página \(`cine`\) no hay ni una cita ni un dato/)
  // Con un dato del episodio que sale de esa página, sí.
  const dato = { dato: 'La escena dura 4 minutos', cita: 'dura 4 minutos', url: cine }
  assert.equal(corre(episodio(m, { datos: [...DATOS, dato] }), clase)[0], 'noticia')
})

test('un short sigue la regla del episodio del que sale y hereda lo que declaró de su material', () => {
  const short = (viejo: boolean) => {
    const clips = { bobs: { ...BOBS, origen: 'licencia', licencia: 'CC BY 4.0', autor: 'Ana' } }
    const plan = episodio(conAjeno({ clip: 'bobs' }, { clips }), { viejo })
    poner(join(plan, 'shorts.json'), { shorts: [{ id: 's1', smp: 'Una nube que se cae', puntos: [] }] })
    poner(join(plan, 'fuentes', 'material', 'origen.json'), {
      bancos: { 'archive:calle': { licencia: 'dominio público', pagina: 'https://ficha.example' } }
    })
    // El short usa los mismos clips sin volver a decir de quién son.
    const dir = episodio(
      conAjeno({ clip: 'bobs' }, { clips: { bobs: { desde: 41, hasta: 45 }, calle: { url: 'archive:calle' } } })
    )
    const r = python(dir, [join(SCRIPTS, 'short.py'), plan, 's1'])
    assert.equal(r.codigo, 0, r.dice)
    return dir
  }
  const clases = `import director, origen
from pathlib import Path
m, _, _ = director.cargar()
print(json.dumps([origen.clase_de(origen.datos_de(m, "clips", i, Path.cwd()), m, Path.cwd())[0] for i in ("bobs", "calle")]))`
  const nuevo = short(false)
  assert.deepEqual(corre(nuevo, clases), ['licencia', 'licencia'])
  assert.equal(revisa(nuevo).codigo, 0, revisa(nuevo).dice)
  const pon = (dir: string) => {
    const m = conAjeno({ clip: 'suelto' }, { clips: { suelto: BOBS } })
    poner(join(dir, 'momentos.json'), m)
    return revisa(dir)
  }
  const falla = pon(nuevo)
  assert.equal(falla.codigo, 1)
  assert.match(falla.dice, /clips\.suelto .*sin licencia/)
  const avisa = pon(short(true))
  assert.equal(avisa.codigo, 0, avisa.dice)
  assert.match(avisa.dice, /aviso: momento 10 .*clips\.suelto .*sin licencia/)
})

test('un clip ajeno que cumple los límites pasa', () => {
  const r = revisa(
    episodio(conAjeno({ clip: 'bobs', rotulo: 'RECURSOS HUMANOS' }, { clips: { bobs: { ...BOBS, origen: 'ajeno' } } }))
  )
  assert.equal(r.codigo, 0, r.dice)
})

test('lo ajeno que se pasa de los límites no pasa, con su momento y qué poner en su lugar', () => {
  const clips = { bobs: BOBS }
  const sinNada = revisa(episodio(conAjeno({ clip: 'bobs' }, { clips })))
  assert.equal(sinNada.codigo, 1)
  assert.match(sinNada.dice, /momento 10 \(«nadie recuerda»\): clips\.bobs .*sin licencia \(no dice su `origen`\)/)
  assert.match(sinNada.dice, /sin nada tuyo encima.*`rotulo`.*`sello`/)

  const largo = revisa(episodio(cambiado('aguantó casi', { meme: 'This Is Fine', rotulo: 'TODO BIEN' })))
  assert.equal(largo.codigo, 1)
  assert.match(largo.dice, /momento 4 \(«aguantó casi»\): memes\.this-is-fine .*se queda [\d.]+ s: son 3 como mucho/)
  assert.match(largo.dice, /captura de la noticia con su cita/)

  const abre = SIN_PELICULA()
  abre.momentos.splice(0, 1, { palabra: 'El martes', meme: 'This Is Fine', rotulo: 'MAR 12 ENE' })
  abre.momentos[1] = { palabra: 'no se cae', fuente: 'blog', cita: CITA_NUNCA }
  const apertura = revisa(episodio(abre))
  assert.equal(apertura.codigo, 1)
  assert.match(apertura.dice, /momento 1 \(«El martes»\): .*sale en el arranque: abre con la prueba/)

  // Dos en un episodio de poco más de un minuto: el segundo sobra.
  const dos = conAjeno({ clip: 'bobs', rotulo: 'RECURSOS HUMANOS' }, { clips })
  dos.momentos.splice(-1, 1, { palabra: 'un martes', meme: 'This Is Fine', rotulo: 'OTRO MARTES' })
  const sobra = revisa(episodio(dos))
  assert.equal(sobra.codigo, 1)
  assert.match(
    sobra.dice,
    /momento 19 \(«un martes»\): memes\.this-is-fine .*ya hay otro: va uno cada dos minutos.*En su lugar: un `sello`/
  )
  assert.doesNotMatch(sobra.dice, /momento 10 .*ya hay otro/)
})

test('uno cada dos minutos: cuántos caben según lo que dura y lo que los separa', () => {
  const dir = episodio(SIN_PELICULA())
  const cuenta = (total: number, inicios: number[]) =>
    corre(
      dir,
      `import origen
mo = {"rotulo": "X"}
v = [{"donde": "clips.x", "que": "", "que_momento": f"m{i}", "clase": "ajeno", "motivo": "", "datos": {}, "video": True, "captura": True, "k": i + 1, "ini": t, "fin": t + 3, "mos": [mo]} for i, t in enumerate(${JSON.stringify(inicios)})]
print(json.dumps([e.split(":")[0] for e in origen.fallos(v, ${total})[0]]))`
    ) as string[]
  assert.deepEqual(cuenta(75, [20]), [])
  assert.deepEqual(cuenta(75, [20, 50]), ['m1'])
  assert.deepEqual(cuenta(180, [20, 150]), ['m1'])
  assert.deepEqual(cuenta(360, [10, 130, 250]), [])
  assert.deepEqual(cuenta(360, [10, 100, 250]), ['m1'])
  assert.deepEqual(cuenta(360, [10, 130, 250, 355]), ['m3'])
})

test('el video de la noticia va con su autor y sin otro rótulo a la fuerza; si dura mucho o es casi todo, lo avisa', () => {
  const tema = { channel: 'Canal del Tema', title: 'La caída', webpage_url: VIDEO }
  const bien = revisa(episodio(cambiado('aguantó casi', { clip: 'tema@12', rotulo: 'SU DEMO' }), { tema }))
  assert.equal(bien.codigo, 0, bien.dice)

  const anonimo = revisa(episodio(cambiado('aguantó casi', { clip: 'tema@12', rotulo: 'SU DEMO' })))
  assert.equal(anonimo.codigo, 1)
  assert.match(anonimo.dice, /momento 4 .*no dice de quién es: ponle `autor` en `tema`/)

  // Su autor ya se ve encima: no hace falta un rótulo en cada trozo.
  const solo = revisa(episodio(cambiado('nadie recuerda', { clip: 'tema@12' }), { tema }))
  assert.equal(solo.codigo, 0, solo.dice)

  // Del diagrama al duelo, todo sobre el video: se queda más de diez segundos y pasa de la mitad del episodio.
  const seguido = SIN_PELICULA()
  const de = seguido.momentos.findIndex((mo) => mo.palabra === 'Básicamente')
  seguido.momentos[de] = { palabra: 'Básicamente', clip: 'tema@12', rotulo: 'SU DEMO', quieto: true }
  const largo = revisa(episodio(seguido, { tema }))
  assert.equal(largo.codigo, 0, largo.dice)
  assert.match(largo.dice, /aviso: momento 13 .*se queda \d+ s seguidos: mejor hasta 10/)
  const [, avisos] = corre(
    episodio(SIN_PELICULA()),
    `import origen
v = [{"donde": "tema", "que": "", "que_momento": f"m{i}", "clase": "noticia", "motivo": "", "datos": {"autor": "A"}, "video": True, "k": i, "ini": i * 12, "fin": i * 12 + 9, "mos": [{"sello": "X"}]} for i in range(5)]
print(json.dumps(origen.fallos(v, 60)))`
  )
  assert.match(avisos[0], /ocupa el 75% del episodio/)
})

test('el autor del video de la noticia se escribe en la escena, con la etiqueta de la fuente', () => {
  const dir = episodio(cambiado('aguantó casi', { clip: 'tema@12', rotulo: 'SU DEMO' }), {
    tema: { channel: 'Canal del Tema', title: 'La caída', webpage_url: VIDEO }
  })
  const beats = corre(dir, COMPILA) as { v: Record<string, unknown> }[]
  assert.equal(beats.find((b) => b.v.clip === 'clips/tema.mp4')?.v.fuente, 'Canal del Tema · YouTube')
})

/** guion.json tal como lo escribe el director, sin material en public/: sus beats. */
const COMPILA = `import shutil
import director
shutil.copy(${JSON.stringify(join(DIFF, 'plantilla', 'ubicar.py'))}, "ubicar.py")
m, g, mc = director.cargar()
plan, errores, _ = director.planear(m, g, mc)
guion = director.Director(m, g, mc).compilar(plan)
print(json.dumps([b for p in guion["parrafos"] for b in p["beats"]]))`

test('la portada nunca sale de algo ajeno', { skip: sinPillow }, () => {
  const portada = (viejo: boolean) =>
    corre(
      episodio(
        conAjeno({ clip: 'bobs', rotulo: 'RECURSOS HUMANOS' }, { clips: { bobs: { ...BOBS, origen: 'ajeno' } } }),
        { viejo }
      ),
      COMPILA.replace(
        /print.*$/,
        `import hacer, portada_diff
from pathlib import Path
Path("public/videos").mkdir(parents=True, exist_ok=True)
Path("public/videos/bobs.mp4").write_bytes(b"clip")
print(json.dumps(portada_diff.elegir(hacer.beats_de_portada(m, guion), Path("public"))[1]))`
      )
    )
  assert.equal(portada(false), '')
  // El de antes de los límites sigue saliendo de su clip.
  assert.equal(portada(true), 'videos/bobs.mp4')
})

test('con la voz medida, lo ajeno que dura más de lo que decían las palabras tampoco pasa', () => {
  const m = conAjeno({ clip: 'bobs', rotulo: 'RECURSOS HUMANOS' }, { clips: { bobs: { ...BOBS, origen: 'ajeno' } } })
  const mide = (lento: number, viejo = false) =>
    corre(
      episodio(m, { viejo }),
      COMPILA.replace(
        /print.*$/,
        `import hacer
from pathlib import Path
t, beats = 0, []
for b in (b for p in guion["parrafos"] for b in p["beats"]):
    dura = len(b["say"].split()) / 3 * (${lento} if b["v"].get("clip") else 1)
    beats.append({"id": b["id"], "inicio": t, "fin": t + dura})
    t += dura
Path("src/timeline.json").write_text(json.dumps({"duracion": t, "beats": beats}), encoding="utf8")
print(json.dumps(hacer.limites_con_la_voz(m, guion)))`
      )
    ) as string[]
  assert.deepEqual(mide(1), [])
  assert.match(mide(2)[0], /momento 10 .*se queda [\d.]+ s: son 3 como mucho/)
  assert.deepEqual(mide(2, true), [])
})

test('--revisa comprueba cada dato con su fuente, y dice qué páginas no se pudieron leer', () => {
  const cifra = revisa(
    episodio(SIN_PELICULA(), { datos: [{ ...DATOS[0], dato: 'Nube Clara promete 25 años sin caerse' }, DATOS[1]] })
  )
  assert.equal(cifra.codigo, 1)
  assert.match(cifra.dice, /CIFRA: Nube Clara promete 25 años sin caerse → 25 no sale en/)

  const cita = revisa(episodio(SIN_PELICULA(), { datos: [{ ...DATOS[0], cita: 'No se cae jamás en 10 años' }] }))
  assert.match(cita.dice, /CITA: Nube Clara promete 10 años .*lo más parecido en t0\.md/)

  const sinFicha = revisa(episodio(SIN_PELICULA(), { fichas: [{ ...DATOS[0], pedido: DATOS[0].dato }] }))
  assert.match(sinFicha.dice, /SIN FICHA: Nube Clara estuvo fuera 7 horas/)

  const nada = revisa(episodio(SIN_PELICULA(), { datos: [] }))
  assert.equal(nada.codigo, 1)
  assert.match(nada.dice, /no hay ni un dato con su cita/)

  const ciega = revisa(episodio(SIN_PELICULA(), { textos: { [BLOG]: TEXTOS[BLOG] }, datos: [DATOS[0]] }))
  assert.equal(ciega.codigo, 0, ciega.dice)
  assert.ok(
    ciega.dice.includes(`1 página(s) de \`fuentes\` no se pudieron leer y sus citas no se han comparado: ${ESTADO}`)
  )
  const sinTexto = revisa(episodio(SIN_PELICULA(), { textos: { [BLOG]: TEXTOS[BLOG] } }))
  assert.equal(sinTexto.codigo, 1)
  assert.ok(sinTexto.dice.includes(`${ESTADO} no está leída`), sinTexto.dice)
})

test('un short comprueba los datos de su plan que salen de sus páginas, y no los de otros shorts', () => {
  const dir = episodio(SIN_PELICULA(), { datos: [], textos: {} })
  for (const f of ['datos.json', 'fichas/citas.json', 'textos/indice.json']) rmSync(join(dir, 'fuentes', f))
  const plan = join(dir, 'fuentes', 'plan')
  poner(join(plan, 'textos', 'indice.json'), { [BLOG]: { archivo: 'a.md' }, [ESTADO]: { archivo: 'b.md' } })
  poner(join(plan, 'textos', 'a.md'), TEXTOS[BLOG])
  poner(join(plan, 'textos', 'b.md'), TEXTOS[ESTADO])
  const deOtro = { dato: 'Otra cosa 99', cita: 'no está', url: 'https://otra.example/x' }
  poner(join(plan, 'fichas', 'citas.json'), [...DATOS, deOtro])
  const bien = revisa(dir)
  assert.equal(bien.codigo, 0, bien.dice)
  assert.match(bien.dice, /2 datos cuadran/)
  poner(join(plan, 'fichas', 'citas.json'), [{ ...DATOS[0], dato: 'Nube Clara promete 25 años' }])
  assert.match(revisa(dir).dice, /CIFRA: Nube Clara promete 25 años/)
})

/** Un episodio de antes, con todo lo que hoy no pasaría: abre con un meme, dos clips de otros, sin fichas ni autores. */
const DE_ANTES = (): Momentos => {
  const m = SIN_PELICULA()
  const pon = (palabra: string, mo: Record<string, unknown>) => {
    m.momentos[m.momentos.findIndex((x) => x.palabra === palabra)] = { palabra, ...mo }
  }
  m.logos = { 'nube-clara': 'sitio:nubeclara.example', plataforma: 'sitio:plataforma.example' }
  m.clips = { bobs: BOBS, espejo: { url: 'https://www.youtube.com/watch?v=yyyyyyyyyyy', desde: 1, hasta: 9 } }
  m.imagenes = { oficina: { url: 'https://fotos.example/oficina.jpg' } }
  pon('El martes', { meme: 'This Is Fine', rotulo: 'MAR 12 ENE' })
  pon('no se cae', { fuente: 'blog', cita: CITA_NUNCA })
  pon('aguantó casi', { clip: 'bobs' })
  pon('nadie recuerda', { clip: 'tema@62', persona: 'vocera' })
  pon('el informe', { imagen: 'oficina', pie: 'archivo' })
  pon('libreta de papel', { clip: 'espejo', sello: 'ESPEJO' })
  m.personas = { vocera: { nombre: 'Una vocera', placa: 'VOCERA' } }
  return m
}

test('un episodio de antes: los límites solo avisan, y sale exactamente igual', () => {
  const dir = episodio(DE_ANTES(), { viejo: true, datos: [], fichas: [] })
  const r = revisa(dir)
  assert.equal(r.codigo, 0, r.dice)
  assert.match(r.dice, /aviso: momento 1 .*sale en el arranque/)
  assert.match(r.dice, /aviso: .*ya hay otro/)
  assert.match(r.dice, /aviso: no hay ni un dato con su cita/)
  // La huella de su guion.json, sacada con los scripts de antes de estos límites (94dca8c): lo que dibuja la plantilla.
  const beats = corre(dir, COMPILA)
  assert.equal(createHash('sha256').update(JSON.stringify(beats)).digest('hex'), HUELLA_DE_ANTES)
  // El mismo, nacido hoy, no pasa.
  assert.equal(revisa(episodio(DE_ANTES(), { datos: [], fichas: [] })).codigo, 1)
})
const HUELLA_DE_ANTES = '93f83eec5a58a79220354fdfa9d1d581c3984043bfb07864013224ca0af06555'

test('los créditos de todo lo que sale quedan listos para la descripción, y dice lo que falta', () => {
  const m = cambiado(
    'aguantó casi',
    { clip: 'tema@12', rotulo: 'SU DEMO' },
    {
      clips: { bobs: { ...BOBS, origen: 'ajeno', autor: 'Un estudio' } },
      imagenes: { oficina: { url: 'commons:File:Oficina vacía.jpg' }, nadie: { url: 'nasa:NO-SALE' } },
      personas: { vocera: { nombre: 'Una vocera' }, otra: { nombre: 'Otra' } }
    }
  )
  m.momentos.push({ palabra: 'un martes', imagen: 'oficina', persona: 'vocera' })
  const k = m.momentos.findIndex((mo) => mo.palabra === 'nadie recuerda')
  m.momentos[k] = { palabra: 'nadie recuerda', clip: 'bobs', rotulo: 'NADIE', persona: 'otra' }
  const dir = episodio(m, { tema: { channel: 'Canal del Tema', title: 'La caída', webpage_url: VIDEO } })
  const deOficina = { licencia: 'CC BY-SA 4.0, Ana', pagina: 'https://commons.example/oficina' }
  poner(join(dir, 'fuentes', 'material', 'origen.json'), {
    bancos: { 'commons:File:Oficina vacía.jpg': deOficina },
    imagenes: { oficina: deOficina },
    personas: { vocera: { licencia: 'CC BY 2.0', autor: 'Luis', pagina: 'https://commons.example/vocera' } }
  })
  const falta = corre(
    dir,
    'import director, origen\nfrom pathlib import Path\nprint(json.dumps(origen.escribir_creditos(director.cargar()[0], Path.cwd())))'
  )
  assert.deepEqual(falta, ['personas.otra: de quién es su foto (`autor`, `licencia` y `url`)'])
  const md = readFileSync(join(dir, 'creditos.md'), 'utf8')
  assert.equal(
    /```text\n([\s\S]*?)\n```/.exec(md)?.[1],
    `Video y material de la noticia:
- La caída · Canal del Tema · ${VIDEO}

Fuentes:
- blog de Nube Clara · 12 ene 2027 · ${BLOG}
- estado.nubeclara.example · 13 ene 2027 · ${ESTADO}

Material con licencia:
- Oficina vacía.jpg · CC BY-SA 4.0, Ana · https://commons.example/oficina
- Foto de Una vocera · Luis · CC BY 2.0 · https://commons.example/vocera

De otros autores:
- dos consultores entrevistan · Un estudio · ${BOBS.url}`
  )
  assert.match(
    md,
    /## De dónde sale cada licencia\n\n- imagenes\.oficina: «CC BY-SA 4\.0, Ana», leída en su ficha: https:\/\/commons\.example\/oficina\n- personas\.vocera: /
  )
})

test('la búsqueda enseña lo propio, la noticia y los bancos antes que lo de otros', () => {
  const dir = episodio(SIN_PELICULA())
  const r = python(dir, [
    '-c',
    `import subprocess, sys
sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
import metraje
metraje.en_los_bancos = lambda que: [{"ref": "mixkit:4421", "titulo": "empty office", "de": "Mixkit, libre"}]
metraje.hermit = lambda *a, **k: subprocess.CompletedProcess(a, 0, '{"id": "zzzzzzzzzzz", "duration": 61, "channel": "Un cine", "title": "Escena"}\\n', "")
metraje.buscar("certificado vencido", 3)`
  ])
  assert.equal(r.codigo, 0, r.dice)
  const donde = ['`sello`', ESTADO, BLOG, 'mixkit:4421', '"origen": "ajeno"', 'Un cine'].map((x) => r.dice.indexOf(x))
  assert.ok(donde.every((x) => x >= 0) && donde.every((x, i) => !i || x > donde[i - 1]), `${donde}\n${r.dice}`)
})

test('un clip o una imagen de los bancos guarda su licencia, también para el episodio siguiente', () => {
  const dir = episodio(SIN_PELICULA())
  const hecho = corre(
    dir,
    `import subprocess
from pathlib import Path
import hacer, origen
import bancos
licencias = {"commons:File:Bien.webm": "CC BY 4.0, Ana", "archive:mal": "ver su ficha en archive.org"}
def correr(cmd, **k):
    destino = Path(cmd[-1])
    destino.write_bytes(b"video")
    destino.with_suffix(".origen.json").write_text(json.dumps({"licencia": licencias[cmd[cmd.index("bajar") + 1]], "pagina": "https://ficha.example"}), encoding="utf8")
    return subprocess.CompletedProcess(cmd, 0, "", "")
hacer.correr = correr
tramo = {"desde": 0, "hasta": 3}
bien = hacer.clip("bien", {"url": "commons:File:Bien.webm", **tramo})
mal = hacer.clip("mal", {"url": "archive:mal", **tramo})
bancos.resolver = lambda tipo, ref: {"url": "https://x.example/a.jpg", "pagina": "https://ficha.example", "licencia": "CC BY-NC 4.0, Eva"}
foto = hacer.imagen("foto", {"url": "commons:File:Foto.jpg"})
print(json.dumps([bien, mal, foto, origen.apuntado(Path.cwd(), "clips", "bien"), origen.leer_json(hacer.METRAJE / "indice.json")]))`
  )
  const [bien, mal, foto, apunte, indice] = hecho
  assert.equal(bien, null)
  assert.match(mal, /clips\.mal: «archive:mal» no trae una licencia que deje publicarlo editado/)
  assert.match(foto, /imagenes\.foto: .*CC BY-NC/)
  assert.deepEqual(apunte, { licencia: 'CC BY 4.0, Ana', pagina: 'https://ficha.example' })
  assert.deepEqual(Object.keys(indice), ['bien'])
  assert.equal(indice.bien.licencia, 'CC BY 4.0, Ana')
  assert.ok(!existsSync(join(dir, 'public', 'videos', 'mal.mp4')))
  assert.ok(!existsSync(join(dir, 'public', 'videos', 'bien.origen.json')))
})

test('un id de clip que en la carpeta del noticiero ya es otro video no pasa', () => {
  const m = conAjeno(
    { clip: 'oficina', rotulo: 'VACÍA' },
    { clips: { oficina: { url: 'mixkit:4421', desde: 0, hasta: 3 } } }
  )
  assert.equal(revisa(episodio(m)).codigo, 0)
  const r = revisa(episodio(m, { metraje: { oficina: { url: BOBS.url, desde: 1, hasta: 4 } } }))
  assert.equal(r.codigo, 1)
  assert.match(r.dice, /clips\.oficina: ese nombre ya es de otro video/)
})

test('nuevo.py marca el episodio, y la guía ya no se contradice sobre lo de otros', () => {
  assert.match(readFileSync(join(SCRIPTS, 'nuevo.py'), 'utf8'), /"material": 1/)
  const lee = (f: string) => readFileSync(join(DIFF, f), 'utf8').replace(/\s+/g, ' ')
  const guias = ['SKILL.md', 'MATERIAL.md', 'ESTILO.md', 'REFERENCIAS.md', 'SHORTS.md', 'ESCENAS.md'].map(lee)
  assert.doesNotMatch(guias[0], /Los chistes llevan metraje encontrado/)
  assert.doesNotMatch(guias[3], /10 a 30 % del tiempo|seis por minuto/)
  for (const palabra of ['noticia', 'licencia', 'ajeno']) assert.ok(guias[0].includes(`\`${palabra}\``), palabra)
  assert.match(guias[0], /el código no ve qué hay dentro de un clip.*Si el usuario pide una película o un meme/)
  // Ninguna guía ni mensaje asegura que un clip no traiga reclamaciones.
  for (const t of [...guias, lee('scripts/origen.py'), lee('scripts/metraje.py')])
    assert.doesNotMatch(
      t,
      /(sin|libre de) (riesgo|reclamaci|copyright|strikes)|uso (justo|legítimo) (te )?(cubre|protege)|es seguro (usar|publicar)/i
    )
})

test('un rótulo de abajo no tapa el renglón de la fuente, y el que pide su sitio se queda en él', () => {
  const pone = (rotulo: unknown) => {
    const m = cambiado('El miércoles', { fuente: 'estado', cita: CITA_CAIDA, rotulo })
    const beats = corre(episodio(m), COMPILA) as { say: string; v: { fuente?: string; encima?: { y: number }[] } }[]
    const b = beats.find((x) => x.say.startsWith('El miércoles'))
    assert.equal(b?.v.fuente, 'estado.nubeclara.example · 13 ene 2027')
    return b?.v.encima?.[0].y ?? 0
  }
  // La zona del vertical mide 1156 px y el renglón de la fuente empieza a 54 del borde. Una banda de 110 px mide 143 de alto y,
  // girada 6°, el largo de «$41,200» la baja otros 28 por la izquierda, justo encima de la fuente.
  const y = pone('$41,200')
  assert.ok(y > 0.8 && y * 1156 + 143 / 2 + 28 <= 1156 - 54, `la banda baja hasta ${Math.round(y * 1156 + 99)}`)
  // Una fecha en letras, sin banda ni giro, no llegaba a la fuente: no se mueve.
  assert.equal(pone('MIÉ 13 ENE'), 0.88)
  assert.equal(pone({ texto: '$41,200', y: 0.93 }), 0.93)
  // La fuente sigue a la vista en los momentos que siguen la misma toma: ahí tampoco se tapa.
  const beats = corre(episodio(cambiado('41 mil', { rotulo: '$41,200' })), COMPILA) as {
    say: string
    v: { fuente?: string; sigue?: boolean; encima?: { y: number }[] }
  }[]
  const sigue = beats.find((x) => x.say.startsWith('41 mil'))
  assert.ok(sigue?.v.sigue && !sigue.v.fuente)
  assert.equal(sigue.v.encima?.[0].y, y)
})
