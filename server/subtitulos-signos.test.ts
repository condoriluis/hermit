import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { pythonDelSistema } from './medios.ts'

/*
 * Los signos de los subtítulos (issue 774): cada palabra lleva los suyos, y solo la coma o el punto y coma con que acaba
 * una línea se quitan. Se comprueba en la base y en lo que escribe el director de cada estilo (`pruebas-subtitulos/
 * estilos.py`), en los dos formatos y en los dos idiomas, midiendo que la línea quepa en su caja. Sin voz ni render.
 */

const REPO = join(import.meta.dirname, '..')
const python = pythonDelSistema()
const corre = promisify(execFile)
const LINEAS = join(import.meta.dirname, 'pruebas-subtitulos', 'estilos.py')
/** Los que además dibujan con Pillow y numpy, que en el CI no siempre están. */
const DIBUJAN = ['anuncio', 'collage', 'expediente', 'puestos-cartel', 'puestos-lamina', 'propio', 'analisis']
const hayDibujo = spawnSync(python, ['-c', 'import PIL, numpy']).status === 0

type Linea = { palabras: string[]; mide: number; cabe: number }
type Segmento = { start: number; end: number; text: string }

const voz = (...frases: string[]): Segmento[] => frases.map((text, i) => ({ start: i * 5, end: i * 5 + 5, text }))
const lineas = async (estilo: string, formato: string, segmentos: Segmento[]): Promise<Linea[]> => {
  const args = ['-I', '-B', '-X', 'utf8', LINEAS, estilo, formato, JSON.stringify(segmentos)]
  const { stdout } = await corre(python, args, { encoding: 'utf8', maxBuffer: 1 << 24 })
  return JSON.parse(stdout.trim().split('\n').at(-1) ?? '')
}
const base = (programa: string, ...args: unknown[]) => {
  const cabeza = `import json, sys\nsys.path.insert(0, ${JSON.stringify(join(REPO, 'skills', 'video-base', 'scripts'))})\nimport subtitulos\n`
  const r = spawnSync(
    python,
    ['-I', '-B', '-X', 'utf8', '-c', cabeza + programa, ...args.map((a) => JSON.stringify(a))],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null')
}

const ESTILOS = [
  ...['minimal', 'centro', 'crimen', 'top', 'archivo', 'varela', 'propio'].map((n) => `base-${n}`),
  ...['propio', 'propio_de_antes', 'clips', 'crimen', 'expediente', 'top', 'puestos-cartel', 'puestos-lamina'],
  ...['publicidad', 'anuncio', 'collage', 'datos', 'relato', 'narrada', 'reddit', 'historia', 'politica', 'analisis'],
  ...['atlas', 'noche', 'cartel'].map((a) => `mapas-animados-${a}`),
  ...['estudio', 'lamina', 'cristal'].map((a) => `por-dentro-${a}`)
]
const ES = voz(
  'Al girar mueve una leva, la leva libera dos bolas.',
  '¿Y si la llave es de otro?',
  'Pasa esto: ¡no abre!',
  'Naturalmente, precisamente, ningún responsable administrativo respondió públicamente.'
)
const EN = voz(
  'When it turns, the cam moves, and two balls drop.',
  'What if the key is not yours?',
  "Here's what happens: it won't open!",
  'Unfortunately, surprisingly, no administrator responded immediately afterwards.'
)

for (const estilo of ESTILOS)
  test(`${estilo}: cada palabra lleva sus signos y la línea cabe, en los dos formatos y los dos idiomas`, {
    skip: DIBUJAN.includes(estilo) && !hayDibujo ? 'sin Pillow o numpy' : false
  }, async () => {
    for (const formato of ['vertical', 'horizontal'])
      for (const segmentos of [ES, EN]) {
        const suyas = await lineas(estilo, formato, segmentos)
        const caso = `${formato}: ${suyas.map((l) => l.palabras.join(' ')).join(' | ')}`
        const dichas = segmentos.flatMap((s) => s.text.toUpperCase().split(' '))
        const vistas = suyas.flatMap((l) => l.palabras.map((p, i) => ({ p, ultima: i === l.palabras.length - 1 })))
        assert.equal(vistas.length, dichas.length, caso)
        for (const [i, { p, ultima }] of vistas.entries()) {
          const dicha = dichas[i]
          // Al final de la línea se va la coma; el punto, solo en los estilos que ya no lo llevaban.
          const valen = ultima ? [dicha, dicha.replace(/[,;]$/, ''), dicha.replace(/\.$/, '')] : [dicha]
          assert.ok(valen.includes(p.toUpperCase()), `«${p}» por «${dicha}» en ${caso}`)
          if (ultima) assert.doesNotMatch(p, /[,;]$/, caso)
        }
        // La tabla de anchos y Pillow redondean distinto: hasta un 1 %.
        for (const l of suyas) assert.ok(l.mide <= l.cabe * 1.01, `${l.palabras.join(' ')}: ${l.mide} de ${l.cabe}`)
      }
  })

test('un signo suelto va con su palabra, y ninguno sale solo', () => {
  const vistas = (texto: string, punto = true) =>
    base(
      `texto, punto = json.loads(sys.argv[1]), json.loads(sys.argv[2])
palabras = [(i, i + 1, w) for i, w in enumerate(texto.split())]
estilo = {**subtitulos.ESTILOS["minimal"], "palabras": 9, "punto": punto}
print(json.dumps([[list(p) for p in subtitulos.palabras_vistas(g, punto)] for g in subtitulos.grupos_de_lineas(palabras, estilo, 1920, 1080)]))`,
      texto,
      punto
    ) as [number, number, string][][]
  const texto = (v: [number, number, string][][]) => v.map((l) => l.map((p) => p[2]).join(' '))
  // El signo lleva también su tiempo a la palabra.
  assert.deepEqual(vistas('¿ Y ahora ?'), [
    [
      [0, 2, '¿Y'],
      [2, 4, 'ahora?']
    ]
  ])
  assert.deepEqual(texto(vistas('Una leva , dos bolas ; y ya .')), ['Una leva, dos bolas', 'y ya.'])
  assert.deepEqual(texto(vistas('Cuesta 5 % más — dicen —')), ['Cuesta 5 % más— dicen—'])
  assert.deepEqual(texto(vistas('— Hola, {dijo} ,')), ['—Hola, dijo'])
  assert.deepEqual(texto(vistas(', ... ¿')), [])
  assert.deepEqual(texto(vistas('Dos bolas. Y ya, fin.', false)), ['Dos bolas', 'Y ya, fin'])
})

/*
 * Los estilos que duplicó un usuario son copias de los de antes: importan `linea` y limpian con ella cada palabra. Este es
 * el dibujo de uno (el Top de la Spec 28) y las líneas que daba entonces.
 */
const DUPLICADO = `
from subtitulos import ESTILOS, grupos_de_lineas, linea, palabras_tiempo
def subtitulos_de_antes(grupos):
    fuera = []
    for g in grupos:
        palabras = [(ini, fin, texto) for ini, fin, texto in g if texto.strip()]
        partes = []
        for ini, fin, texto in palabras:
            w = linea(texto)
            if not w:
                continue
            partes.append(w)
        fuera.append(" ".join(partes))
    return fuera
seg = json.loads(sys.argv[1])
varela = {**ESTILOS["varela"], "palabras": 3, "tam_v": 92 / 880, "tam_h": 60 / 1360}
print(json.dumps([subtitulos_de_antes(grupos_de_lineas(palabras_tiempo(seg, 0.0), e, *c))
                  for e, c in ((ESTILOS["top"], (1080, 1920)), (ESTILOS["top"], (1920, 1080)), (varela, (880, 1920)))]))`

test('un estilo duplicado de antes sigue dibujando sus líneas como entonces', () => {
  const segmentos = voz('Al girar mueve una leva, la leva libera dos bolas.', '¿Y si la llave es de otro?')
  const [vertical, horizontal, mixta] = base(DUPLICADO, segmentos)
  const top = ['Al girar mueve', 'una leva la', 'leva libera dos', 'bolas.', 'Y si la', 'llave es de', 'otro']
  assert.deepEqual([vertical, horizontal], [top, top])
  // Sin mayúsculas, aunque parta de `ESTILOS`: se mide como la pinta.
  assert.deepEqual(mixta, top)
})

test('una palabra que se parte en trozos no deja su signo solo en el último', () => {
  const trozos = base(`import re
estilo = subtitulos.ESTILOS["archivo"]
malos = []
for n in range(10, 60):
    ps = [(0, 1, "¿" + "m" * n + "?!,"), (1, 2, "sí,"), (2, 3, "ya")]
    for g in subtitulos.grupos_de_lineas(ps, estilo, 1080, 1920):
        malos += [w for _, _, w in subtitulos.palabras_vistas(g) if not re.search(r"\\w", w)]
print(json.dumps(malos))`)
  assert.deepEqual(trozos, [])
})

test('Documental: una palabra corregida conserva los signos de sus dos lados', {
  skip: !hayDibujo && 'sin Pillow o numpy'
}, () => {
  const r = base(`sys.path.insert(0, ${JSON.stringify(join(REPO, 'skills', 'video-documental', 'components'))})
from director import con_arreglos
print(json.dumps([con_arreglos({"cripto": "Crypto"})(w) for w in ("¿cripto?", "«cripto»,", "cripto", "otra,")]))`)
  assert.deepEqual(r, ['¿Crypto?', '«Crypto»,', 'Crypto', 'otra,'])
})
