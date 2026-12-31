import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { hardwareInfo, picosAudioNativo } from './native.ts'

// Sin el módulo compilado (una copia recién clonada) todo esto se salta: el
// servidor usa FFmpeg y sigue igual.
const hayModulo = hardwareInfo() !== null
const hayFFmpeg = spawnSync('ffmpeg', ['-version']).status === 0

function wavDePrueba(ruta: string, segundos = 0.2) {
  const frecuencia = 44_100
  const canales = 2
  const muestras = Math.round(frecuencia * segundos)
  const datos = muestras * canales * 2
  const wav = Buffer.alloc(44 + datos)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + datos, 4)
  wav.write('WAVE', 8)
  wav.write('fmt ', 12)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(canales, 22)
  wav.writeUInt32LE(frecuencia, 24)
  wav.writeUInt32LE(frecuencia * canales * 2, 28)
  wav.writeUInt16LE(canales * 2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(datos, 40)
  for (let i = 0; i < muestras; i++) {
    const valor = Math.round(Math.sin((2 * Math.PI * 440 * i) / frecuencia) * 32767)
    wav.writeInt16LE(valor, 44 + i * 4)
    wav.writeInt16LE(valor, 46 + i * 4)
  }
  writeFileSync(ruta, wav)
}

test('el módulo de Rust reporta núcleos y memoria de la máquina', { skip: !hayModulo }, () => {
  const info = hardwareInfo()!
  assert.ok(info.cpuCores >= 1)
  assert.ok(info.totalMemoryMb >= info.availableMemoryMb)
  assert.ok(info.availableMemoryMb >= 0)
})

test('la onda nativa tiene 50 picos por segundo, de 0 a 255', { skip: !hayModulo }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-native-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const ruta = join(dir, 'voz.wav')
  wavDePrueba(ruta)

  const picos = await picosAudioNativo(ruta)
  assert.ok(picos)
  assert.equal(picos.length, 10)
  assert.deepEqual(Array.from(picos), Array(10).fill(255))
})

// Un MP4 no siempre dice sus canales en la cabecera: suponer dos dejaba la onda de un audio mono en la mitad de su tiempo.
for (const [nombre, canales] of [
  ['mono', 1],
  ['estéreo', 2]
] as const)
  test(`la onda de un MP4 ${nombre} dura lo mismo que su audio`, { skip: !hayModulo || !hayFFmpeg }, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'hermit-native-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const ruta = join(dir, 'clip.mp4')
    const entrada = ['-f', 'lavfi', '-i', 'color=s=64x64:d=2', '-f', 'lavfi', '-i', 'sine=f=300:d=2']
    const salida = ['-c:v', 'mpeg4', '-c:a', 'aac', '-ac', String(canales), '-shortest', ruta]
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...entrada, ...salida]).status, 0)

    const picos = await picosAudioNativo(ruta)
    assert.ok(picos)
    // AAC añade unas milésimas al principio y al final.
    assert.ok(Math.abs(picos.length - 100) <= 5, `${picos.length} picos para 2 s`)
  })

test('un audio que no se puede decodificar deja que FFmpeg lo intente', { skip: !hayModulo }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-native-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const ruta = join(dir, 'roto.wav')
  writeFileSync(ruta, 'no es un audio')
  assert.equal(await picosAudioNativo(ruta), null)
})
