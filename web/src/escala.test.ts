import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

/**
 * El texto de la interfaz tiene una sola escala (Spec 19, R7): 11, 12, 13, 14, 16, 20 y 26, como variables de `tokens.css`.
 * Ninguna hoja escribe otro tamaño: se elige el del papel del texto, que está dicho junto a las variables.
 */
const WEB = import.meta.dirname
const leer = (f: string) => readFileSync(join(WEB, f), 'utf8')
const hojas = readdirSync(WEB).filter((f) => f.endsWith('.css'))

const ESCALA = [11, 12, 13, 14, 16, 20, 26]

/** Los dos tamaños de fuera de la escala, con su nombre en `tokens.css`: cada uno, en su único sitio. */
const FUERA: Record<string, string> = {
  'EstudioCreacion.css .creacion-portada h1': 'var(--texto-portada)',
  'Nuevo.css .card-icon': 'var(--dibujo-card)'
}
/** Lo que no es texto de la interfaz: muestras en pequeño de lo que se quema en un video. Copian su letra y sus medidas. */
const MUESTRAS: Record<string, string> = {
  'Clips.css .envivo-vista-portada b': '14px',
  'Clips.css .envivo-vista-portada span': '9.5px',
  'Clips.css .envivo-vista-sub': '12px',
  'Clips.css .envivo-vista-sub.minimal': '13px',
  'Clips.css .envivo-vista-sub.top': '15px',
  'Clips.css .envivo-vista-sub.archivo': '14px',
  'Clips.css .envivo-vista-sub.varela': '13px',
  'Clips.css .envivo-vista-sub.crimen': '10.5px',
  'Clips.css .envivo-vista-corner': '9px',
  'Editor.css .cuadro-titular': '6cqw',
  'Editor.css .cuadro-meme span': '5.1cqw',
  'Editor.css .cuadro-tarjetas': '5.4cqw',
  'PanelMedios.css .medios-texto-muestra .plantilla-titulo': '18px',
  'PanelMedios.css .medios-texto-muestra .plantilla-etiqueta': '12px',
  'PanelMedios.css .medios-texto-muestra .plantilla-pill': '12px',
  'PanelMedios.css .medios-texto-muestra .plantilla-minimal': '14px'
}

/** Cada tamaño de letra de una hoja, con el selector de su regla: el de `font-size` y el de `font`. */
function tamanos(hoja: string): { selector: string; valor: string }[] {
  const sin = hoja.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...sin.matchAll(/([^{}]*)\{([^{}]*)\}/g)].flatMap(([, selector, cuerpo]) =>
    [...cuerpo.matchAll(/(?<![-\w])font(-size)?\s*:\s*([^;]+)/gi)].map((m) => ({
      selector: selector.replace(/\s+/g, ' ').trim(),
      // En `font` el tamaño es lo que va antes de la familia o de «/ interlineado».
      valor: (m[1]
        ? m[2]
        : (m[2].match(/^inherit$|var\(--(?:texto|dibujo)-\w+\)|[\d.]+[a-z%]+|\w+\(.*?\)/i)?.[0] ?? m[2])
      )
        .replace(/!important/, '')
        .trim()
    }))
  )
}
/** `0` esconde el texto de un botón que queda en su icono, e `inherit` deja el del padre. */
const vale = (valor: string) =>
  valor === '0' || valor === 'inherit' || ESCALA.some((n) => valor === `var(--texto-${n})`)

test('tokens.css tiene la escala entera, y nada más que sus dos excepciones', () => {
  const tokens = Object.fromEntries(
    [...leer('tokens.css').matchAll(/^\s*--((?:texto|dibujo)-[\w-]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2]])
  )
  assert.deepEqual(tokens, {
    ...Object.fromEntries(ESCALA.map((n) => [`texto-${n}`, `${n}px`])),
    'texto-portada': 'clamp(26px, 4vw, 34px)',
    'dibujo-card': '34px'
  })
})

test('ninguna hoja usa un tamaño de letra fuera de la escala', () => {
  const hallados: Record<string, string> = {}
  for (const f of hojas)
    for (const { selector, valor } of tamanos(leer(f))) if (!vale(valor)) hallados[`${f} ${selector}`] = valor
  assert.deepEqual(hallados, { ...FUERA, ...MUESTRAS })
})

test('el buscador de tamaños ve las dos maneras de escribirlos', () => {
  assert.deepEqual(
    tamanos(
      `/* a { font-size: 9px } */ a { font-size: 12.5px; color: red } @media (width < 1200px) { b,
      i { font: 600 13px/1.5 Inter } } u { font: var(--texto-14) / 1.55 Inter } p { font: inherit; font-size:0.9em }`
    ),
    [
      { selector: 'a', valor: '12.5px' },
      { selector: 'b, i', valor: '13px' },
      { selector: 'u', valor: 'var(--texto-14)' },
      { selector: 'p', valor: 'inherit' },
      { selector: 'p', valor: '0.9em' }
    ]
  )
  for (const malo of ['12.5px', '12px', '0.9em', 'clamp(12px, 2vw, 14px)', 'var(--texto-15)', 'small'])
    assert.equal(vale(malo), false, malo)
})
