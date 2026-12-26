// convertir.mjs — hace mundo.json.gz, el mapa del mundo de los estilos, con la conversión de Natural Earth a TopoJSON del
// paquete «world-atlas» 2.0.2 (countries-50m.json). Solo hace falta para rehacerlo: el archivo hecho va en el repo.
//
//   node convertir.mjs <countries-50m.json> <mundo.json.gz>
//
// Redondea a 0,02 grados y pone a cada país su código ISO 3166-1 de dos letras y su nombre en español y en inglés.
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const Q = 50
// Los que Natural Earth escribe abreviados o con otro nombre que `Intl`.
const CODIGOS = {
  Vatican: 'VA', 'Marshall Is.': 'MH', 'N. Mariana Is.': 'MP', 'U.S. Virgin Is.': 'VI', 'United States of America': 'US',
  'S. Geo. and the Is.': 'GS', 'Br. Indian Ocean Ter.': 'IO', 'Pitcairn Is.': 'PN', 'Falkland Is.': 'FK',
  'Cayman Is.': 'KY', 'British Virgin Is.': 'VG', 'Turks and Caicos Is.': 'TC', Turkey: 'TR', 'S. Sudan': 'SS',
  'Solomon Is.': 'SB', 'St. Vin. and Gren.': 'VC', 'Cook Is.': 'CK', 'W. Sahara': 'EH', Macedonia: 'MK',
  Palestine: 'PS', 'Wallis and Futuna Is.': 'WF', 'St-Martin': 'MF', 'St-Barthélemy': 'BL', 'Fr. Polynesia': 'PF',
  'Fr. S. Antarctic Lands': 'TF', Åland: 'AX', 'Eq. Guinea': 'GQ', 'Dominican Rep.': 'DO', 'Faeroe Is.': 'FO',
  'Dem. Rep. Congo': 'CD', Congo: 'CG', Macao: 'MO', 'Hong Kong': 'HK', 'Central African Rep.': 'CF',
  'Cabo Verde': 'CV', Myanmar: 'MM', 'Bosnia and Herz.': 'BA', 'Heard I. and McDonald Is.': 'HM',
  'Antigua and Barb.': 'AG', Curaçao: 'CW', Kosovo: 'XK'
}
// Los que la fuente dibuja aparte y no tienen código, y los que se dicen de otra manera que en `Intl`.
const SIN_CODIGO = {
  Somaliland: ['Somalilandia', 'Somaliland'], 'N. Cyprus': ['Chipre del Norte', 'Northern Cyprus'],
  'Siachen Glacier': ['Glaciar de Siachen', 'Siachen Glacier'],
  'Indian Ocean Ter.': ['Territorios del Índico', 'Indian Ocean Territories'],
  'Ashmore and Cartier Is.': ['Islas Ashmore y Cartier', 'Ashmore and Cartier Islands']
}
const NOMBRES = {
  CD: ['República Democrática del Congo', 'Democratic Republic of the Congo'], CG: ['Congo', 'Congo'],
  CI: ['Costa de Marfil', 'Ivory Coast'], HK: ['Hong Kong', 'Hong Kong'], MO: ['Macao', 'Macao'], PS: ['Palestina', 'Palestine'], MM: ['Birmania', 'Myanmar']
}
const VIEJOS = new Set(['RH', 'YD', 'VD', 'NH', 'UK', 'TP', 'CS', 'YU', 'SU', 'AN', 'DD', 'FX', 'HV', 'DY'])

const [es, en] = ['es', 'en'].map((l) => new Intl.DisplayNames(l, { type: 'region', fallback: 'none' }))
const llano = (t) => t.toLowerCase().replaceAll('&', 'and').replace(/^st\. /, 'saint ').normalize('NFD').replace(/[^a-z ]/g, '')
const porNombre = new Map()
for (let i = 0; i < 676; i++) {
  const c = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26))
  if (!VIEJOS.has(c) && en.of(c)) porNombre.set(llano(en.of(c)), c)
}

const [entrada, salida] = process.argv.slice(2)
if (!salida) {
  console.error('Uso: node convertir.mjs <countries-50m.json> <mundo.json.gz>')
  process.exit(1)
}
const d = JSON.parse(readFileSync(entrada, 'utf8'))
const [sx, sy] = d.transform.scale
const [tx, ty] = d.transform.translate
const arcos = d.arcs.map((arco) => {
  let [x, y] = [0, 0]
  const puntos = []
  for (const [dx, dy] of arco) {
    x += dx
    y += dy
    const p = [Math.round((x * sx + tx) * Q), Math.round((y * sy + ty) * Q)]
    const u = puntos.at(-1)
    if (!u || u[0] !== p[0] || u[1] !== p[1]) puntos.push(p)
  }
  if (puntos.length === 1) puntos.push(puntos[0])
  return puntos.flatMap((p, i) => (i ? [p[0] - puntos[i - 1][0], p[1] - puntos[i - 1][1]] : p))
})
const paises = d.objects.countries.geometries.map((g) => {
  const n = g.properties.name
  const iso = SIN_CODIGO[n] ? null : (CODIGOS[n] ?? porNombre.get(llano(n)))
  if (iso === undefined) throw new Error(`Sin código: ${n}`)
  const nombres = SIN_CODIGO[n] ?? NOMBRES[iso] ?? [es.of(iso), en.of(iso)]
  const poligonos = g.type === 'MultiPolygon' ? g.arcs : g.type === 'Polygon' ? [g.arcs] : []
  return { iso, es: nombres[0], en: nombres[1], poligonos }
})
paises.sort((a, b) => (a.iso ?? `~${a.en}`).localeCompare(b.iso ?? `~${b.en}`, 'en'))
writeFileSync(salida, gzipSync(JSON.stringify({ q: Q, arcos, paises }), { level: 9 }))
console.log(`${paises.length} países, ${arcos.length} trazos`)
