import assert from 'node:assert/strict'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { rutas } from './almacenamiento.ts'
import { enIdioma } from './textos/index.ts'
import {
  aguantaCuda,
  elegirPython,
  faltaFfmpeg,
  ffmpegAlcanza,
  instalacionDe,
  instalandoAlgo,
  instalarMejora,
  motorDe,
  moverPython,
  pasoDePip,
  sinRueda
} from './requisitos.ts'

afterEach(() => ponerIdioma('es-419'))

function carpetas() {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-mover-'))
  const de = join(raiz, 'bajando', 'python')
  mkdirSync(join(de, 'Lib'), { recursive: true })
  writeFileSync(join(de, 'python.exe'), 'exe')
  writeFileSync(join(de, 'Lib', 'os.py'), 'os')
  return { raiz, de, a: join(raiz, 'listo', 'python') }
}

test('mueve el Python y quita uno a medias que hubiera en el destino', async (t) => {
  const { raiz, de, a } = carpetas()
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  mkdirSync(a, { recursive: true })
  writeFileSync(join(a, 'viejo.txt'), 'sin python.exe')
  await moverPython(de, a, 1)
  assert.equal(readFileSync(join(a, 'python.exe'), 'utf8'), 'exe')
  assert.ok(existsSync(join(a, 'Lib', 'os.py')))
  assert.ok(!existsSync(join(a, 'viejo.txt')))
})

test('con un archivo abierto (el antivirus), lo copia en vez de moverlo', {
  skip: process.platform !== 'win32'
}, async (t) => {
  const { raiz, de, a } = carpetas()
  const abierto = openSync(join(de, 'Lib', 'os.py'), 'r')
  t.after(() => (closeSync(abierto), rmSync(raiz, { recursive: true, force: true })))
  await moverPython(de, a, 1)
  assert.equal(readFileSync(join(a, 'python.exe'), 'utf8'), 'exe')
  assert.equal(readFileSync(join(a, 'Lib', 'os.py'), 'utf8'), 'os')
})

test('dice en qué va pip: qué baja y cuánto pesa, y los modelos', () => {
  assert.equal(
    pasoDePip(
      'Downloading https://download.pytorch.org/whl/cu128/torch-2.8.0%2Bcu128-cp312-cp312-win_amd64.whl (3466.1 MB)'
    )?.texto,
    'Bajando torch (3,5 GB)'
  )
  assert.equal(
    pasoDePip('  Downloading nvidia_cudnn_cu12-9.10.2.21-py3-none-manylinux_2_27_x86_64.whl (706.8 MB)')?.texto,
    'Bajando nvidia_cudnn_cu12 (706,8 MB)'
  )
  assert.equal(pasoDePip('Installing collected packages: torch, whisperx')?.texto, 'Instalando los paquetes')
  assert.equal(pasoDePip('Bajando large-v3')?.texto, 'Bajando el modelo large-v3')
  assert.equal(pasoDePip('Requirement already satisfied: numpy in c:\python'), undefined)
})

test('en inglés, la descarga dice lo mismo con el mismo tamaño, y lo ya dicho cambia con el idioma', () => {
  const torch = 'Downloading torch-2.8.0-cp312-cp312-win_amd64.whl (3466.1 MB)'
  const antes = pasoDePip(torch)!
  assert.equal(antes.texto, 'Bajando torch (3,5 GB)')
  ponerIdioma('en')
  assert.equal(pasoDePip(torch)?.texto, 'Downloading torch (3.5 GB)')
  assert.equal(
    pasoDePip('  Downloading nvidia_cudnn_cu12-9.10.2.21-py3-none-any.whl (706.8 MB)')?.texto,
    'Downloading nvidia_cudnn_cu12 (706.8 MB)'
  )
  assert.equal(pasoDePip('Bajando large-v3')?.texto, 'Downloading the large-v3 model')
  // Lo que se guardó en español mientras bajaba.
  assert.equal(enIdioma(antes.texto, antes), 'Downloading torch (3.5 GB)')
  assert.equal(faltaFfmpeg('5.1.2')?.texto, 'You have FFmpeg 5.1.2 and need 6.0 or newer: Hermit downloads its own.')
})

test('cambiar de idioma a media instalación no la corta: sigue la misma, dicha en el idioma nuevo', async (t) => {
  // Nada se baja ni se instala: la carpeta es de prueba, la descarga se queda esperando y acaba en un 503.
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-instalar-'))
  const suyas = rutas()
  const antes = { ...suyas }
  Object.assign(suyas, { pythonHermit: join(raiz, 'python'), modelos: join(raiz, 'modelos') })
  t.after(() => (Object.assign(suyas, antes), rmSync(raiz, { recursive: true, force: true })))
  const pedidas: AbortSignal[] = []
  let contestar = (_: Response) => {}
  t.mock.method(globalThis, 'fetch', (_url: string, { signal }: { signal: AbortSignal }) => {
    pedidas.push(signal)
    return new Promise<Response>((ok) => (contestar = ok))
  })
  const hasta = async (que: () => unknown) => {
    for (let i = 0; i < 1500 && !que(); i++) await new Promise((r) => setTimeout(r, 20))
    assert.ok(que())
  }

  instalarMejora(raiz)
  await hasta(() => pedidas.length)
  assert.equal(instalacionDe('mejora').paso, 'Bajando Python')
  ponerIdioma('en')
  const { estado, paso, pasoDicho } = instalacionDe('mejora')
  assert.deepEqual(
    { estado, paso, pasoDicho },
    {
      estado: 'instalando',
      paso: 'Downloading Python',
      pasoDicho: { clave: 'opciones.bajandoPython', datos: undefined }
    }
  )
  assert.equal(instalandoAlgo(), 'Installing Parakeet. Wait for it to finish.')
  assert.equal(pedidas.length, 1)
  assert.ok(!pedidas[0].aborted)

  contestar(new Response('', { status: 503 }))
  await hasta(() => !instalacionDe('mejora').estado)
  const fallo = instalacionDe('mejora')
  assert.equal(fallo.clave, 'opciones.sinBajar')
  assert.match(fallo.error!, /^Couldn’t download https:.* \(503\)$/)
  ponerIdioma('es-419')
  assert.match(instalacionDe('mejora').error!, /^No se pudo bajar https:.* \(503\)$/)
  assert.equal(pedidas.length, 1)
})

test('pasa al Python de Hermit si no hay rueda para el tuyo, no por cualquier fallo de pip', () => {
  assert.ok(
    sinRueda('ERROR: Could not find a version that satisfies the requirement onnxruntime (from versions: none)')
  )
  assert.ok(sinRueda('ERROR: No matching distribution found for onnxruntime'))
  assert.ok(
    sinRueda('ERROR: ResolutionImpossible: for help visit https://pip.pypa.io/en/latest/topics/dependency-resolution/')
  ) // el de Python 3.15
  assert.ok(!sinRueda('ERROR: Could not install packages due to an OSError: [Errno 28] No space left on device'))
  assert.ok(!sinRueda('WARNING: Retrying after connection broken by NewConnectionError'))
})

test('el torch de CUDA solo con una NVIDIA, un controlador y una memoria que lo aguantan', () => {
  assert.ok(aguantaCuda('8.6, 581.57, 6144'))
  assert.ok(aguantaCuda('6.1, 560.94, 4096\n7.5, 528.33, 4096')) // dos tarjetas: basta una
  assert.ok(!aguantaCuda('6.1, 581.57, 8192')) // una Pascal: el cu128 ya no la usa
  assert.ok(!aguantaCuda('8.6, 528.24, 6144'))
  assert.ok(!aguantaCuda('7.5, 581.57, 2048')) // una MX450 de 2 GB: Whisper no cabe, va Parakeet
  assert.ok(!aguantaCuda('Field "compute_cap" is not a valid field to query.'))
  assert.ok(!aguantaCuda(''))
})

test('el motor de la voz sale de la carpeta del Python de Hermit', () => {
  assert.equal(motorDe('3.12.15-cu128-hermit'), 'whisper')
  assert.equal(motorDe('3.12.14-cu128-2e23ffa6'), 'whisper') // el de la app de YouTube archivada
  assert.equal(motorDe('3.12.15-cpu-hermit'), 'parakeet')
  assert.equal(motorDe('3.12.15-onnx-hermit'), 'parakeet-solo')
})

test('de varios Python de Hermit se usa el suyo y, entre iguales, el más nuevo', () => {
  const fechas: Record<string, number> = {
    '3.12.14-cu128-2e23ffa6': 3,
    '3.12.15-cpu-hermit': 1,
    '3.12.15-cu128-hermit': 2
  }
  assert.equal(
    elegirPython(Object.keys(fechas), (id) => fechas[id]),
    '3.12.15-cu128-hermit'
  )
  assert.equal(
    elegirPython(['3.12.14-cu128-2e23ffa6'], () => 0),
    '3.12.14-cu128-2e23ffa6'
  )
  assert.equal(
    elegirPython([], () => 0),
    undefined
  )
})

test('FFmpeg sirve desde la 6.0: uno más viejo cuenta como que falta y se dice por qué', () => {
  for (const v of ['6.0', '6.1.1', '7.1', '8.0.1']) assert.ok(ffmpegAlcanza(v), v)
  for (const v of ['5.1.2', '4.4.2', '4.4']) assert.ok(!ffmpegAlcanza(v), v)
  // Una compilación de git no dice su número (`ffmpeg version N-112345-g…`): se da por buena.
  assert.ok(ffmpegAlcanza(''))
  assert.equal(
    faltaFfmpeg('5.1.2')?.texto,
    'Tienes FFmpeg 5.1.2 y hace falta 6.0 o uno más nuevo: Hermit baja el suyo.'
  )
  assert.equal(faltaFfmpeg('6.1.1'), undefined)
  assert.equal(faltaFfmpeg(null), undefined)
})
