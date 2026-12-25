import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { clamp, dos, fechaCorta, hace, MESES_CORTOS, meses, mmss, tiempoSrt } from './formato.ts'
import { IDIOMA, ponerIdioma } from './idioma.ts'

afterEach(() => ponerIdioma('es-419'))

/*
 * Las copias que había antes de `formato.ts` (Spec 3), tal cual, para comprobar que lo nuevo escribe lo mismo. Donde
 * el cambio es a propósito (`hace`, el «0:60» de la música), el test lo dice.
 */
const antes = {
  dos: (n: number) => String(n).padStart(2, '0'),
  clamp: (v: number, a: number, b: number) => Math.min(Math.max(v, a), b),
  mesesCortos: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
  meses: [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre'
  ],
  // web/src/MisArticulos.tsx, MisPresentaciones.tsx, MisPublicaciones.tsx (`dia`)
  fechaCorta: (t: number) => {
    const d = new Date(t)
    return d.toLocaleDateString(IDIOMA, {
      day: 'numeric',
      month: 'short',
      ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {})
    })
  },
  // web/src/Reproductor.tsx, ClipsEnVivo.tsx, Subtitulos.tsx, YoutubeProgramar.tsx
  mmss: (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
  // web/src/Monitor.tsx
  reloj: (s: number, fino = false) => {
    s = Math.max(0, s || 0)
    const m = Math.floor(s / 60)
    const r = s - m * 60
    return fino ? `${m}:${r.toFixed(2).padStart(5, '0')}` : `${m}:${String(Math.floor(r)).padStart(2, '0')}`
  },
  // web/src/Musica.tsx, MusicaSelector.tsx
  musica: (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`,
  // server/subtitulos.ts
  tiempoSrt: (s: number) => {
    const total = Math.max(0, Math.round(s * 1000) / 1000)
    const t = {
      h: Math.floor(total / 3600),
      m: Math.floor((total % 3600) / 60),
      s: Math.floor(total % 60),
      frac: total % 1
    }
    return `${antes.dos(t.h)}:${antes.dos(t.m)}:${antes.dos(t.s)},${String(Math.round(t.frac * 1000) % 1000).padStart(3, '0')}`
  },
  // shared/recortes.ts (`fmtSrtTiempo`)
  fmtSrtTiempo: (seg: number) => {
    const ms = Math.max(0, Math.round(seg * 1000))
    const h = Math.floor(ms / 3_600_000)
    const m = Math.floor((ms % 3_600_000) / 60_000)
    const s = Math.floor((ms % 60_000) / 1000)
    const r = ms % 1000
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`
  }
}

/** Segundos de prueba: enteros, con decimales y los bordes de cada minuto y hora. */
const segundos = [
  ...Array.from({ length: 4000 }, (_, i) => i * 0.937),
  ...Array.from({ length: 2000 }, (_, i) => i * 1.001),
  0,
  0.0005,
  0.9995,
  59,
  59.4,
  59.999,
  60,
  3599.9995,
  3600,
  86399.999
]

test('dos y clamp escriben lo mismo que las copias', () => {
  for (const n of [0, 5, 9, 10, 59, 123]) assert.equal(dos(n), antes.dos(n))
  for (const [v, a, b] of [
    [5, 0, 10],
    [-1, 0, 10],
    [11, 0, 10],
    [5, 8, 3],
    [0.5, 0, 1]
  ])
    assert.equal(clamp(v, a, b), antes.clamp(v, a, b))
  assert.equal(clamp(5, 8, 3), 3, 'sin espacio gana el máximo, como en el Editor')
})

test('los meses en español son los que estaban escritos a mano', () => {
  assert.deepEqual(MESES_CORTOS, antes.mesesCortos)
  assert.deepEqual(meses('long', IDIOMA), antes.meses)
})

test('fechaCorta escribe lo mismo que las copias, con el año solo si no es este', () => {
  const ahora = Date.now()
  for (const t of [
    ahora,
    ahora - 40 * 86_400_000,
    new Date(2020, 8, 14).getTime(),
    new Date(new Date().getFullYear(), 0, 1).getTime()
  ])
    assert.equal(fechaCorta(t), antes.fechaCorta(t))
  assert.equal(fechaCorta(new Date(2026, 8, 14).getTime(), new Date(2026, 11, 1).getTime()), '14 sept')
  assert.equal(fechaCorta(new Date(2025, 8, 14).getTime(), new Date(2026, 11, 1).getTime()), '14 sept 2025')
})

test('mmss escribe lo mismo que las copias de m:ss y que el reloj del Monitor', () => {
  for (const s of segundos) {
    assert.equal(mmss(s), antes.mmss(s), `${s}`)
    assert.equal(mmss(s), antes.reloj(s), `${s}`)
    assert.equal(mmss(s, true), antes.reloj(s, true), `${s} fino`)
  }
  assert.equal(mmss(-3), '0:00')
  assert.equal(mmss(Number.NaN), '0:00')
})

test('la música, redondeada antes, ya no escribe «0:60»', () => {
  for (const s of segundos)
    if (antes.musica(s).endsWith(':60') === false) assert.equal(mmss(Math.round(s)), antes.musica(s), `${s}`)
  assert.equal(antes.musica(59.6), '0:60')
  assert.equal(mmss(Math.round(59.6)), '1:00')
})

test('tiempoSrt escribe lo mismo que las dos copias', () => {
  for (const s of [...segundos, ...Array.from({ length: 5000 }, (_, i) => i * 0.0137), 1.0005, 2.0015, 7199.9995]) {
    assert.equal(tiempoSrt(s), antes.tiempoSrt(s), `${s}`)
    assert.equal(tiempoSrt(s), antes.fmtSrtTiempo(s), `${s}`)
  }
  assert.equal(tiempoSrt(1.5), '00:00:01,500')
  assert.equal(tiempoSrt(-2), '00:00:00,000')
})

test('hace lo dice corto y en el idioma de la app', () => {
  const ahora = new Date(2026, 11, 21, 12).getTime()
  const min = 60_000
  assert.equal(hace(ahora, ahora), 'ahora')
  assert.equal(hace(ahora - 30_000, ahora), 'ahora')
  assert.equal(hace(ahora + 5 * min, ahora), 'ahora', 'lo que viene del futuro (otro reloj) es ahora')
  assert.equal(hace(ahora - 5 * min, ahora), 'hace 5 min')
  assert.equal(hace(ahora - 3 * 60 * min, ahora), 'hace 3 h')
  assert.equal(hace(ahora - 24 * 60 * min, ahora), 'ayer')
  assert.equal(hace(ahora - 4 * 24 * 60 * min, ahora), 'hace 4 días')
})

test('con la app en inglés, las fechas y los meses salen en inglés', () => {
  assert.deepEqual([meses('long'), meses('short')], [antes.meses, antes.mesesCortos])
  ponerIdioma('en')
  const ahora = new Date(2026, 11, 21, 12).getTime()
  const min = 60_000
  assert.equal(hace(ahora, ahora), 'now')
  assert.equal(hace(ahora - 5 * min, ahora), '5 min. ago')
  assert.equal(hace(ahora - 24 * 60 * min, ahora), 'yesterday')
  assert.equal(hace(ahora - 4 * 24 * 60 * min, ahora), '4 days ago')
  assert.equal(fechaCorta(new Date(2020, 2, 5).getTime()), 'Mar 5, 2020')
  assert.equal(meses('long')[0], 'January')
  assert.equal(meses('short')[8], 'Sep')
})
