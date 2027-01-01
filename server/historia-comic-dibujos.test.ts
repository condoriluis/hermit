/**
 * Los dibujos de una historia en cómic (`dibujos.py --pide`): van de uno en uno por la misma ruta de Hermit que
 * `generar_imagen`. Hermit es un servidor de esta prueba, y Codex no está: nada sale a la red ni gasta.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import test from 'node:test'
import { type Historia, proyecto, sinPillow, SKILL } from './historia-comic-de-prueba.ts'
import { rutaPython } from './medios.ts'

type Pedido = {
  prompt: string
  formato: string
  referencias: string[]
  salida: string
  escena: string
  [k: string]: unknown
}

/** Un dibujo: un cuadro rojo sobre ese color. */
function png([r, g, b]: number[]): Buffer {
  const [an, al] = [756, 1344]
  const trozo = (tipo: string, datos: Buffer) => {
    const cuerpo = Buffer.concat([Buffer.from(tipo), datos])
    const [largo, suma] = [Buffer.alloc(4), Buffer.alloc(4)]
    largo.writeUInt32BE(datos.length)
    suma.writeUInt32BE(crc32(cuerpo))
    return Buffer.concat([largo, cuerpo, suma])
  }
  const cabeza = Buffer.alloc(13)
  cabeza.writeUInt32BE(an, 0)
  cabeza.writeUInt32BE(al, 4)
  cabeza.set([8, 2], 8)
  const lisa = Buffer.concat([Buffer.from([0]), Buffer.alloc(an * 3, Buffer.from([r, g, b]))])
  const conRojo = Buffer.from(lisa)
  conRojo.fill(Buffer.from([200, 40, 30]), 1 + 100 * 3, 1 + 650 * 3)
  const filas = Buffer.concat(Array.from({ length: al }, (_, y) => (y > 40 && y < 1300 ? conRojo : lisa)))
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    trozo('IHDR', cabeza),
    trozo('IDAT', deflateSync(filas)),
    trozo('IEND', Buffer.alloc(0))
  ])
}
const MAGENTA = [255, 0, 255]
const CUENTA = { cuentas: [{ correo: 'a@b.c' }], derechos: true }

/** Hermit de mentira: qué cuenta hay y qué pasa con cada pedido. Sin `sale`, el dibujo llega sobre magenta. */
async function conHermit<T>(
  o: { cuenta?: object; sale?: (p: Pedido) => object | number[] },
  haz: (corre: (...args: string[]) => Promise<{ codigo: number | null; dice: string }>, pedidos: Pedido[]) => Promise<T>
): Promise<T> {
  const pedidos: Pedido[] = []
  const servidor = createServer((req, res) => {
    let texto = ''
    req.on('data', (t) => (texto += t))
    req.on('end', () => {
      let dato: object = o.cuenta ?? CUENTA
      if (req.url === '/api/flow/generar') {
        const p = JSON.parse(texto) as Pedido
        pedidos.push(p)
        const sale = o.sale?.(p) ?? MAGENTA
        if (Array.isArray(sale)) writeFileSync(p.salida, png(sale))
        dato = Array.isArray(sale) ? { id: 'x', estado: 'lista' } : sale
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(dato))
    })
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  const limpio = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(python.*|.*_proxy)$/i.test(k)))
  const corre = async (...args: string[]) => {
    const p = spawn(rutaPython(), ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'dibujos.py'), ...args], {
      env: { ...limpio, HERMIT_URL: url }
    })
    let dice = ''
    for (const s of [p.stdout, p.stderr]) s.on('data', (t) => (dice += t))
    const codigo = await new Promise<number | null>((ok) => p.on('close', ok))
    return { codigo, dice: dice.replaceAll('\r\n', '\n') }
  }
  try {
    return await haz(corre, pedidos)
  } finally {
    await new Promise((ok) => servidor.close(ok))
  }
}

async function enProyecto(haz: (dir: string) => Promise<void>, cambia?: (h: Historia) => void) {
  const dir = proyecto(cambia)
  try {
    await haz(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
}
const nombres = (pedidos: Pedido[]) => pedidos.map((p) => p.escena.split('/')[1])
/** Un dibujo más en que sale Elena: lleva su hoja de referencia. */
const conOtroDeElena = (h: Historia) => {
  h.dibujos['elena-cara'] = {
    que: 'The face of the woman filling the frame, looking at the river',
    personajes: ['elena'],
    puntos: { cara: [0.5, 0.4] }
  }
}

test('dibujos.py: sin --pide solo escribe la lista', { skip: sinPillow }, () =>
  enProyecto((dir) =>
    conHermit({}, async (corre, pedidos) => {
      const r = await corre('--en', dir)
      assert.equal(r.codigo, 0, r.dice)
      assert.deepEqual(pedidos, [])
      const lista = JSON.parse(readFileSync(join(dir, 'fuentes/dibujos/pedidos.json'), 'utf8'))
      assert.equal(lista[0].nombre, 'elena', 'la hoja del personaje va primero')
    })
  )
)

test(
  'dibujos.py: primero las hojas de los personajes, luego los demás con ellas, y lo hecho no se repite',
  { skip: sinPillow },
  () =>
    enProyecto(
      (dir) =>
        conHermit({}, async (corre, pedidos) => {
          const hojas = await corre('--en', dir, '--pide', '--imagenes', 'gemini')
          assert.equal(hojas.codigo, 0, hojas.dice)
          assert.deepEqual(nombres(pedidos), ['elena'])
          assert.match(hojas.dice, /MIRA/)
          assert.match(hojas.dice, /lanza --pide otra vez/)
          assert.ok(existsSync(join(dir, 'fuentes/dibujos/elena.jpg')))
          assert.ok(!existsSync(join(dir, 'fuentes/dibujos/_elena.jpg')))

          // Con qué se hacen se dijo una vez.
          const resto = await corre('--en', dir, '--pide')
          assert.equal(resto.codigo, 0, resto.dice)
          assert.deepEqual(nombres(pedidos).slice(1).sort(), ['elena-cara', 'pueblo-fondo', 'rio-fondo'])
          for (const p of pedidos) {
            assert.equal(p.motor, 'gemini')
            assert.equal(p.tipo, 'imagen')
            assert.equal(p.formato, '9:16')
            assert.doesNotMatch(p.prompt, /elena/i)
          }
          const cara = pedidos.find((p) => p.escena.endsWith('/elena-cara'))
          assert.deepEqual(cara?.referencias, [join(dir, 'fuentes', 'dibujos', 'elena.jpg')])

          const nada = await corre('--en', dir, '--pide')
          assert.equal(nada.codigo, 0, nada.dice)
          assert.equal(pedidos.length, 4)
          assert.match(nada.dice, /4 de 4 dibujos listos/)
        }),
      conOtroDeElena
    )
)

test('dibujos.py: uno que puso el usuario no se pide, y uno malo se repite hasta dos veces', { skip: sinPillow }, () =>
  enProyecto((dir) =>
    conHermit({ sale: (p) => (p.prompt.includes('Fix this') ? MAGENTA : [40, 90, 60]) }, async (corre, pedidos) => {
      await corre('--en', dir)
      writeFileSync(join(dir, 'fuentes/dibujos/rio-fondo.png'), png([0, 0, 200]))
      const r = await corre('--en', dir, '--pide')
      assert.deepEqual(nombres(pedidos), ['elena'])
      assert.match(r.dice, /elena no viene sobre magenta liso/)

      for (const veces of [1, 2]) {
        const otra = await corre('--en', dir, '--otra', 'elena', '--corrige', 'six fingers on the left hand')
        assert.equal(otra.codigo, 0, otra.dice)
        assert.match(pedidos.at(-1)?.prompt ?? '', /Fix this from the previous attempt: six fingers/)
        assert.ok(existsSync(join(dir, `fuentes/dibujos/antes/elena-${veces}.jpg`)))
      }
      const tercera = await corre('--en', dir, '--otra', 'elena')
      assert.equal(tercera.codigo, 1)
      assert.match(tercera.dice, /ya se repitió 2 veces/)
      assert.equal(pedidos.length, 3)
      assert.ok(existsSync(join(dir, 'fuentes/dibujos/elena.jpg')))
    })
  )
)

test('dibujos.py: si no se puede, lo dice en llano y no sigue pidiendo', { skip: sinPillow }, () =>
  enProyecto(async (dir) => {
    const casos: [Parameters<typeof conHermit>[0], RegExp, number][] = [
      [{ cuenta: { cuentas: [] } }, /no hay cuenta de Google.*Dile al usuario que conecte su cuenta/, 0],
      [{ cuenta: { cuentas: [{}], derechos: false } }, /confirmar los derechos/, 0],
      [
        { sale: () => ({ id: 'x', estado: 'esperando', aviso: 'Vuelven a las 15:00.' }) },
        /Vuelven a las 15:00.*fila de Hermit/,
        1
      ]
    ]
    for (const [o, dice, cuantos] of casos)
      await conHermit(o, async (corre, pedidos) => {
        const r = await corre('--en', dir, '--pide')
        assert.equal(r.codigo, 1, r.dice)
        assert.match(r.dice, dice)
        assert.doesNotMatch(r.dice, /Traceback/)
        assert.equal(pedidos.length, cuantos)
      })
    // Un rechazo no pierde el dibujo que había al repetirlo.
    await conHermit({}, (corre) => corre('--en', dir, '--pide'))
    await conHermit({ sale: () => ({ id: 'x', estado: 'error', error: 'Flow no quiso.' }) }, async (corre) => {
      const r = await corre('--en', dir, '--otra', 'elena')
      assert.equal(r.codigo, 1)
      assert.match(r.dice, /Flow no quiso/)
      assert.ok(existsSync(join(dir, 'fuentes/dibujos/elena.jpg')))
    })
    const sin = await new Promise<string>((ok) => {
      const p = spawn(
        rutaPython(),
        ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'dibujos.py'), '--en', dir, '--pide'],
        {
          env: { ...process.env, HERMIT_URL: 'http://127.0.0.1:9', no_proxy: '*' }
        }
      )
      let dice = ''
      for (const s of [p.stdout, p.stderr]) s.on('data', (t) => (dice += t))
      p.on('close', () => ok(dice))
    })
    assert.match(sin, /no contesta Hermit.*que esté abierto/)
  }, conOtroDeElena)
)
