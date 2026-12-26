import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, isAbsolute, join } from 'node:path'
import {
  type AjusteClip,
  ajustesDeGanancia,
  type CambioDeCapa,
  cajasDePiezas,
  cambioDeCapa,
  type ClipRecorte,
  type EstiloSubtitulo,
  archivoDelHueco,
  type HuecoDeclarado,
  huellaDeCapa,
  lugarDe,
  type MaterialCambiado,
  materialVigente,
  noCabeLaFila,
  normalizarMaterial,
  normalizarEstiloSubtitulo,
  normalizarSubtitulos,
  normalizarTextos,
  type OverlayTexto,
  piezasConSaltos,
  piezasDeTexto,
  type PistaAudio,
  type RangoVoz,
  type SubtituloItem,
  textoConSaltos,
  TIPOS_EDITABLES,
  type TipoCapa,
  tipoDePieza
} from '../../shared/recortes.ts'
import type { AccionTimeline } from '../../shared/recortes-acciones.ts'
import { guardar } from '../disco.ts'
import { en } from '../textos/exportar/en.ts'
import { es } from '../textos/exportar/es.ts'
import { textos } from '../textos/index.ts'

/**
 * Lo que un estilo declara de su video (`src/edicion.json`) y lo que la persona le cambió encima (`capas` de
 * `public/edicion.json`): las pistas, las capas, los subtítulos y las escenas que el Editor muestra, y guardar lo
 * cambiado. Cuándo se usa lo deciden `proyecto.ts`, `rutas-lecturas.ts` y `rutas-guardar.ts`, que este archivo nunca
 * importa.
 */

type Clip = ClipRecorte

/** El texto plano del HTML de una capa (`<span class="w">hola</span>` → `hola`), para su fila en la línea. */
function textoDe(html: unknown): string {
  if (typeof html !== 'string') return ''
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/** El archivo de un material: el `src` de un clip de `videos[]`, o el de la primera imagen o video de su HTML. */
function archivoDe(c: { src?: unknown; html?: unknown }): string {
  if (typeof c.src === 'string' && c.src.trim()) return c.src.trim()
  if (typeof c.html !== 'string') return ''
  return /<(?:img|video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(c.html)?.[1]?.trim() ?? ''
}

/**
 * Lo que la skill declaró al montar el video (`<proyecto>/src/edicion.json`): sus pistas de sonido (voz, música
 * y cada efecto, con su tiempo en cuadros), sus capas y —si los midió palabra a palabra— los subtítulos.
 * Es lo que deja al Editor mostrar el video por partes —video, audio, música, efectos, textos, subtítulos— en vez de
 * un solo bloque. Los subtítulos solo entran si la skill los declara (`subtitulos[]`, o capas de subtítulo); si van
 * quemados en el MP4 sin declarar, la línea no los inventa.
 * Cada capa de `clips[]` y `videos[]` es del tipo que dice su `pieza` (el contrato de `docs/agents/editor-declaracion.md`
 * y la tabla `PIEZAS_DECLARADAS`): un texto, una tarjeta o un material es una fila de texto, un subtítulo una de
 * subtítulo, y un adorno (o una pieza fuera de la tabla) no es fila. Todas son de referencia (`ref`): se ven y se
 * eligen, pero no se guardan en `recortes.json` (Spec 15.O). Las que la declaración marca `editable` (un texto, una
 * tarjeta o un subtítulo de un estilo que vuelve a dibujarlas con lo cambiado, Spec 15.P) salen `editable`, con la
 * versión del estilo (`estilo`) y ya con lo que el Editor les cambió (`capasDe`, de `public/edicion.json`).
 * También sus escenas (`escenas[]`): son las del montaje de verdad, y así la línea las marca aunque el motor en vivo
 * ya no esté corriendo (un video terminado).
 * `origenClip` (el nombre del MP4 del proyecto `post`) se marca en la voz: su fila ocupa el lugar del audio del
 * clip —que el montaje ya quemó en ese MP4— en vez de sumarse encima.
 */
export function leerDeclaracion(
  proyecto: string,
  origenClip?: string
): {
  audios: PistaAudio[]
  textos: OverlayTexto[]
  subtitulos: SubtituloItem[]
  escenas: { nombre: string; desde: number; hasta: number }[]
  estiloSubtitulos?: EstiloSubtitulo
} | null {
  let doc: any
  try {
    doc = JSON.parse(readFileSync(join(proyecto, 'src', 'edicion.json'), 'utf8'))
  } catch {
    return null
  }
  if (!doc || typeof doc !== 'object') return null
  const fps = Number(doc.fps) > 0 ? Number(doc.fps) : 30
  const totalF = Math.max(0, Math.round(Number(doc.duracion) || 0))
  const seg = (f: number) => Math.round((f / fps) * 100) / 100
  // `src` va relativo a `public/` (lo deja `pistas.py`): se resuelve a la carpeta del proyecto y debe existir.
  const ruta = (src: unknown): string | null => {
    if (typeof src !== 'string' || !src.trim()) return null
    const rel = src.trim().replaceAll('\\', '/')
    const abs = isAbsolute(rel) ? rel : join(proyecto, 'public', rel)
    if (!existsSync(abs)) return null
    return isAbsolute(rel) ? rel : `public/${rel}`
  }
  const audios: PistaAudio[] = []
  const pista = (id: string, nombre: string, e: any, carril: number, esVoz = false) => {
    const src = e && typeof e === 'object' ? ruta(e.src) : null
    if (!src) return
    const desde = Math.max(0, Math.round(Number(e.desde) || 0))
    const crudo = Number.isFinite(Number(e.hasta)) && Number(e.hasta) > desde ? Math.round(Number(e.hasta)) : 0
    const hasta = Math.max(
      desde + 1,
      crudo ? (totalF ? Math.min(totalF, crudo) : crudo) : totalF || desde + Math.round(fps * 4)
    )
    const volumen = Number.isFinite(Number(e.volumen)) ? Math.min(2, Math.max(0, Number(e.volumen))) : 1
    const fin = seg(hasta - desde)
    if (fin <= 0) return
    audios.push({
      id,
      nombre,
      src,
      inicio: 0,
      fin,
      en: seg(desde),
      volumen,
      silencio: false,
      fadeIn: 0,
      fadeOut: 0,
      carril,
      ...(esVoz && origenClip ? { origenClip } : {})
    })
  }
  const sonido = doc.sonido && typeof doc.sonido === 'object' ? doc.sonido : {}
  pista('dec-voz', es.pistaVoz, sonido.voz, 0, true)
  pista('dec-musica', es.pistaMusica, sonido.musica, 1)
  // La envolvente de la música (`ganancia`), como los fundidos y el ducking de su pista (15.N).
  const voz = audios.find((a) => a.id === 'dec-voz')
  const musica = audios.find((a) => a.id === 'dec-musica')
  if (musica) {
    const rango: RangoVoz | undefined = voz && [voz.en - musica.en, voz.en + voz.fin - musica.en]
    Object.assign(musica, ajustesDeGanancia(sonido.musica.ganancia, musica.fin, rango))
  }
  if (Array.isArray(sonido.sfx)) sonido.sfx.forEach((e: any, i: number) => pista(`dec-sfx-${i}`, es.pistaEfecto, e, 2))
  const capas: any[] = [
    ...(Array.isArray(doc.clips) ? doc.clips : []),
    ...(Array.isArray(doc.videos) ? doc.videos : [])
  ].filter((c) => c && typeof c === 'object')
  const idDe = (c: { id?: unknown }, i: number) => (typeof c.id === 'string' && c.id ? c.id : `dec-capa-${i + 1}`)
  // Lo que el Editor cambió de las capas editables: solo se lee si alguna lo es (un proyecto de antes no lo toca).
  const cambios = capas.some((c) => esEditable(c)) ? capasDe(proyecto) : {}
  // Lo mismo con el material: solo si el estilo declara huecos (uno de antes se queda de solo lectura).
  const deMaterial = materialDeLasFilas(proyecto, doc)
  // Los textos van al Editor con sus saltos de línea (`piezasConSaltos`); una línea de subtítulos, en un renglón.
  const editable = (c: CapaDeclarada, id: string) => {
    const piezas = tipoDePieza(c.pieza) === 'subtitulo' ? piezasDeTexto(c.html) : piezasConSaltos(c.html)
    const f0 = Math.round(Number(c.f0) || 0)
    const f1 = Math.round(Number(c.f1) || 0)
    const o = vigente(c, cambios[id])
    const nf0 = o?.f0 ?? f0
    const nf1 = o?.f1 ?? f1
    const tramo = nf1 > nf0 && (!totalF || nf1 <= totalF) ? [nf0, nf1] : [f0, f1]
    const textos = tipoDePieza(c.pieza) === 'tarjeta' ? piezas.map((p, k) => o?.textos?.[k] ?? p) : undefined
    const texto = textos ? juntar(textos) : (o?.texto ?? piezas.join(' '))
    // Para los avisos del Editor (issue 186): la caja de cada pieza, dónde la dibuja el estilo y si lo cambiado no cabe
    // ni con la letra mínima (la misma regla con que la plantilla lo recorta).
    const cajas = cajasDePiezas(c.html)
    const subtitulo = tipoDePieza(c.pieza) === 'subtitulo'
    const noCabe = noCabeLaFila({
      texto,
      textos,
      estilo: { texto: piezas.join(' '), textos: textos ? piezas : undefined },
      cajas,
      subtitulo
    })
    return {
      texto,
      estiloTexto: piezas.join(' '),
      piezas,
      textos,
      avisos: { cajas, lugar: lugarDe(c.html), ...(noCabe ? { noCabe: true } : {}) },
      f0,
      f1,
      desde: seg(tramo[0]),
      hasta: seg(tramo[1])
    }
  }
  const textos = normalizarTextos(
    capas.flatMap((c, i) => {
      const tipo = tipoDePieza(c.pieza)
      if (tipo !== 'texto' && tipo !== 'tarjeta' && tipo !== 'material') return []
      if (esEditable(c)) {
        const e = editable(c, idDe(c, i))
        return [
          {
            id: idDe(c, i),
            texto: e.texto,
            desde: e.desde,
            hasta: e.hasta,
            ref: true,
            ...(tipo === 'texto' ? {} : { capa: tipo }),
            editable: true,
            ...(e.textos ? { textos: e.textos } : {}),
            ...e.avisos,
            estilo: {
              texto: e.estiloTexto,
              desde: seg(e.f0),
              hasta: seg(e.f1),
              ...(e.textos ? { textos: e.piezas } : {})
            }
          }
        ]
      }
      const archivo = tipo === 'material' ? archivoDe(c) : ''
      const texto = tipo === 'material' ? basename(archivo.replaceAll('\\', '/')) : textoDe(c.html)
      return [
        {
          id: idDe(c, i),
          texto,
          desde: seg(Number(c.f0) || 0),
          hasta: seg(Number(c.f1) || 0),
          ref: true,
          ...(tipo === 'texto' ? {} : { capa: tipo }),
          ...(tipo === 'material' ? deMaterial(c.hueco) : {})
        }
      ]
    })
  )
  // Los subtítulos que la skill midió palabra a palabra (`subtitulos[]`, con `inicio`/`fin` en segundos y sus
  // `palabras`): los que el render quemó en el MP4. Son de referencia (`ref`, como los textos): se ven y se recorren,
  // pero no se guardan ni se vuelven a dibujar en la previa. Sin ellos, las capas de subtítulo de la composición (el
  // motor), con su texto y su tramo; con ellos no, que saldrían dobles. Si no van declarados, la línea no los inventa.
  // Una línea de subtítulos editable (la de una capa que el estilo vuelve a dibujar con lo cambiado), con su texto y su
  // tramo de ahora y los del estilo.
  const lineaEditable = (c: CapaDeclarada, id: string) => {
    const e = editable(c, id)
    return {
      id,
      texto: e.texto,
      inicio: e.desde,
      fin: e.hasta,
      ref: true,
      editable: true,
      ...e.avisos,
      estilo: { texto: e.estiloTexto, inicio: seg(e.f0), fin: seg(e.f1) }
    }
  }
  // Una línea medida que es la de una capa editable (su id) sale como esa capa, editable; sus palabras medidas van
  // mientras su texto y su tramo sean los del estilo (S-DOC-2).
  const lineasEditables = new Map<string, CapaDeclarada>(
    capas.flatMap((c, i) => (tipoDePieza(c.pieza) === 'subtitulo' && esEditable(c) ? [[idDe(c, i), c]] : []))
  )
  const medidos = normalizarSubtitulos(doc.subtitulos ?? [])
  const subtitulos = (
    medidos.length
      ? !lineasEditables.size
        ? medidos
        : normalizarSubtitulos(
            medidos.map((s) => {
              const c = lineasEditables.get(s.id)
              if (!c) return s
              const l = lineaEditable(c, s.id)
              const igual = l.texto === l.estilo.texto && l.inicio === l.estilo.inicio && l.fin === l.estilo.fin
              return igual && s.palabras ? { ...l, palabras: s.palabras } : l
            })
          )
      : normalizarSubtitulos(
          capas.flatMap((c, i) => {
            if (tipoDePieza(c.pieza) !== 'subtitulo') return []
            if (esEditable(c)) return [lineaEditable(c, idDe(c, i))]
            return [
              { id: idDe(c, i), texto: textoDe(c.html), inicio: seg(Number(c.f0) || 0), fin: seg(Number(c.f1) || 0) }
            ]
          })
        )
  ).map((s) => ({ ...s, ref: true as const }))
  // El estilo propio de los subtítulos del estilo (`estiloSubtitulos` de la declaración: posición, tamaño, caja…):
  // la línea lo usa para la previa fiel y el Editor sabe que el genérico no aplica.
  const estiloSubtitulos = normalizarEstiloSubtitulo(doc.estiloSubtitulos)
  // Las escenas del montaje (`escenas[]`, en cuadros): las del video de verdad, para que la línea las marque aunque
  // el motor en vivo ya no corra.
  const escenas = (Array.isArray(doc.escenas) ? doc.escenas : [])
    .map((e: any) => ({
      nombre: typeof e?.nombre === 'string' ? e.nombre.trim() : '',
      desde: seg(Number(e?.f0) || 0),
      hasta: seg(Number(e?.f1) || 0)
    }))
    .filter((e: { nombre: string; desde: number; hasta: number }) => e.nombre && e.hasta > e.desde)
  if (!audios.length && !textos.length && !subtitulos.length && !escenas.length) return null
  return { audios, textos, subtitulos, escenas, ...(estiloSubtitulos ? { estiloSubtitulos } : {}) }
}

/** La declaración de un proyecto `post`, con la voz en el lugar del audio de su MP4 si es uno solo (`origenClip`). */
export const declaracionPost = (proyecto: string, clips: { nombre: string }[]) =>
  leerDeclaracion(proyecto, clips.length === 1 ? clips[0].nombre : undefined)

/**
 * Las pistas que la declaración pone mientras `recortes.json` (`crudo`) no tenga las suyas: el GET del Editor y las
 * acciones del agente (`leerDocumento`, el MCP `editor`) las sacan de aquí y ven la misma línea (issue 202). El MP4 ya
 * trae ese audio quemado: al rearmarlo desde las pistas separadas no se suma otra vez, así que cada clip sin ajuste
 * guardado sale mudo y con el audio separado (`mudos`), como lo guarda el Editor. `null`: la línea se queda como está.
 */
export function pistasDeclaradas<T extends Clip>(
  decl: { audios: PistaAudio[] } | null,
  crudo: unknown,
  clips: T[],
  guardados: Record<string, AjusteClip>
): { audios: PistaAudio[]; clips: T[]; mudos: T[] } | null {
  const enArchivo = !!crudo && typeof crudo === 'object' && Array.isArray((crudo as { audios?: unknown }).audios)
  if (!decl?.audios.length || enArchivo) return null
  const mudos = clips
    .filter((c) => !guardados[c.nombre])
    .map((c) => ({ ...c, silencio: true, audioSeparado: true, volumen: 0 }))
  return { audios: decl.audios, clips: clips.map((c) => mudos.find((m) => m.nombre === c.nombre) ?? c), mudos }
}

/** Una capa de `clips[]` tal como llega del archivo: cada campo se comprueba al usarlo. */
type CapaDeclarada = {
  id?: unknown
  f0?: unknown
  f1?: unknown
  html?: unknown
  pieza?: unknown
  editable?: unknown
  hueco?: unknown
}

/** Una capa que su estilo vuelve a dibujar con lo cambiado (`editable: true`) y de un tipo que el Editor edita. */
const esEditable = (c: CapaDeclarada) =>
  c.editable === true && TIPOS_EDITABLES.includes(tipoDePieza(c.pieza) as TipoCapa)

/**
 * El cambio guardado de una capa, si se hizo sobre la versión que la declaración tiene ahora (su `huella`): uno sin
 * huella, o el de una capa vieja que tenía el mismo id, es huérfano y no se aplica.
 */
function vigente(c: CapaDeclarada, v: unknown): CambioDeCapa | undefined {
  const o = cambioDeCapa(v)
  return o?.huella && o.huella === huellaDeCapa(c.pieza, c.html, c.f0, c.f1) ? o : undefined
}

/** Los textos de una tarjeta como una sola línea: su `texto` en la fila. */
const juntar = (textos: string[]) => textos.join(' ').replace(/\s+/g, ' ').trim()

/** La edición a mano del video (`public/edicion.json`, V8), o `{}` si no está o no es un objeto. */
function edicionDe(proyecto: string): Record<string, unknown> {
  try {
    const d = JSON.parse(readFileSync(join(proyecto, 'public', 'edicion.json'), 'utf8'))
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {}
  } catch {
    return {}
  }
}

/** Lo que el Editor cambió de las capas del estilo (`capas` de `public/edicion.json`), por su id. */
export function capasDe(proyecto: string): Record<string, unknown> {
  const c = edicionDe(proyecto).capas
  return c && typeof c === 'object' && !Array.isArray(c) ? (c as Record<string, unknown>) : {}
}

/** El material que la persona cambió (`material` de `public/edicion.json`), por el id de su hueco. */
export function materialDe(proyecto: string): Record<string, unknown> {
  const m = edicionDe(proyecto).material
  return m && typeof m === 'object' && !Array.isArray(m) ? (m as Record<string, unknown>) : {}
}

/** Un hueco, con el `nombre` que el Editor enseña en vez del de su archivo, si el estilo lo da. */
type Hueco = HuecoDeclarado & { nombre?: unknown }

/** Los huecos que declara un estilo: las fotos y los clips que se pueden cambiar (issue 662). */
const huecosDe = (doc: { huecos?: unknown } | null): Record<string, Hueco> =>
  doc?.huecos && typeof doc.huecos === 'object' && !Array.isArray(doc.huecos)
    ? Object.fromEntries(Object.entries(doc.huecos).filter(([, h]) => h && typeof h === 'object'))
    : {}

/** El `nombre` de un hueco, sin carpetas y corto: el archivo del proyecto puede decir cualquier cosa. */
const nombreDeHueco = ({ nombre }: Hueco) =>
  typeof nombre === 'string'
    ? basename(
        nombre
          .replaceAll('\\', '/')
          .replace(/[\s\p{C}]+/gu, ' ')
          .trim()
      )
        .slice(0, 120)
        .trim()
    : ''

/** Lo que la fila de un material dice de su hueco: el archivo de la persona que va en él, si falta, o si uno se quedó sin sitio. */
function materialDeLasFilas(proyecto: string, doc: { huecos?: unknown }): (hueco: unknown) => Partial<OverlayTexto> {
  const huecos = huecosDe(doc)
  if (!Object.keys(huecos).length) return () => ({})
  const material = materialDe(proyecto)
  const vigentes = materialVigente(huecos, material)
  const usadas = new Set(Object.values(vigentes).map((v) => v.clave))
  // Lo que ya no se aplica se dice donde iba: donde sigue su archivo, o donde el agente puso otro.
  const sueltos = Object.entries(material).flatMap(([clave, v]) => {
    const m = usadas.has(clave) ? undefined : normalizarMaterial(v)
    return m ? [{ archivo: archivoDelHueco(clave), momento: clave.split('-')[1], nombre: m.nombre }] : []
  })
  return (hueco) => {
    if (typeof hueco !== 'string' || !Object.hasOwn(huecos, hueco)) return {}
    const cambio = vigentes[hueco]?.cambio
    const [archivo, momento] = hueco.split('-')
    const suelto = cambio ? undefined : sueltos.find((s) => s.archivo === archivo || s.momento === momento)
    const texto = nombreDeHueco(huecos[hueco])
    return {
      hueco,
      ...(texto ? { texto } : {}),
      ...(huecos[hueco].tipo === 'foto' ? { soloFoto: true } : {}),
      ...(cambio ? { material: cambio } : {}),
      ...(cambio && !existsSync(join(proyecto, 'public', cambio.src)) ? { falta: true } : {}),
      ...(suelto ? { sinSitio: suelto.nombre } : {})
    }
  }
}

/** Los archivos de la persona que el video usa y ya no están: con uno solo no se exporta. */
export function materialQueFalta(proyecto: string): string[] {
  try {
    const doc = JSON.parse(readFileSync(join(proyecto, 'src', 'edicion.json'), 'utf8'))
    return Object.values(materialVigente(huecosDe(doc), materialDe(proyecto)))
      .filter(({ cambio }) => !existsSync(join(proyecto, 'public', cambio.src)))
      .map(({ cambio }) => cambio.nombre)
  } catch {
    return []
  }
}

/**
 * El `material` que queda al guardar las filas del Editor. Solo cambian los huecos que llegan: el cambio de cada uno va con
 * su clave de ahora, y una fila sin él quita el suyo. Lo que no se aplica a ninguno (el agente puso otra foto) se queda.
 */
function materialNuevo(proyecto: string, doc: { huecos?: unknown } | null, textos: unknown): Record<string, unknown> {
  const huecos = huecosDe(doc)
  const material = materialDe(proyecto)
  if (!Object.keys(huecos).length) return material
  const vigentes = materialVigente(huecos, material)
  const llegan = new Map<string, MaterialCambiado | undefined>()
  for (const t of normalizarTextos(textos))
    if (t.ref && t.hueco && Object.hasOwn(huecos, t.hueco) && !llegan.get(t.hueco)) llegan.set(t.hueco, t.material)
  const nuevo = { ...material }
  for (const [hueco, m] of llegan) {
    if (JSON.stringify(m) === JSON.stringify(vigentes[hueco]?.cambio)) continue
    if (vigentes[hueco]) delete nuevo[vigentes[hueco].clave]
    if (m && !(m.tipo === 'clip' && huecos[hueco].tipo === 'foto')) nuevo[hueco] = m
  }
  return nuevo
}

/**
 * Guarda lo que el Editor cambió de las capas editables del estilo (Spec 15.P) en `public/edicion.json` → `capas`: por
 * el id de cada capa, solo lo que difiere de la declaración (el `texto`, los `textos` de una tarjeta, `f0` y `f1` en
 * cuadros). Una fila igual a la del estilo (restaurada) quita su cambio; una capa que no es editable, o un estilo cuyo
 * render no las lee, no recibe nada (X6). El archivo que puso en lugar de una foto o un clip (issue 662) va igual, en
 * `material`, por el id de su hueco. Lo demás de la edición (las escenas, los subtítulos V8) se queda. La
 * declaración (`src/edicion.json`) no se escribe nunca. Dice si cambió el archivo. Lo llama el guardado del Editor.
 */
export function guardarCapasDelEstilo(proyecto: string, textos: unknown, subtitulos: unknown): boolean {
  let doc: { fps?: unknown; clips?: unknown; huecos?: unknown } | null
  try {
    doc = JSON.parse(readFileSync(join(proyecto, 'src', 'edicion.json'), 'utf8'))
  } catch {
    return false
  }
  const fps = Number(doc?.fps) > 0 ? Number(doc?.fps) : 30
  const declaradas = new Map<string, CapaDeclarada>()
  for (const c of Array.isArray(doc?.clips) ? (doc.clips as CapaDeclarada[]) : [])
    if (c && typeof c === 'object' && typeof c.id === 'string' && esEditable(c)) declaradas.set(c.id, c)
  if (!declaradas.size && !Object.keys(huecosDe(doc)).length) return false
  const ed = edicionDe(proyecto)
  const capas: Record<string, CambioDeCapa> = {}
  // Lo guardado de una capa que sigue siendo editable se queda si su fila no llega (un texto vaciado no es fila); el
  // huérfano (hecho sobre otra versión de la capa con ese id) sale.
  for (const [id, v] of Object.entries(capasDe(proyecto))) {
    const c = declaradas.get(id)
    const o = c && vigente(c, v)
    if (o) capas[id] = o
  }
  // Un texto se guarda con sus saltos de línea (`\n`), como los trae el campo del Editor; en una línea de subtítulos,
  // que va en un renglón, un salto es un espacio.
  const cambio = (id: string, texto: string, textos: string[] | undefined, desde: number, hasta: number) => {
    const c = declaradas.get(id)
    if (!c) return
    const linea = tipoDePieza(c.pieza) === 'subtitulo'
    const piezas = linea ? piezasDeTexto(c.html) : piezasConSaltos(c.html)
    const f0 = Math.round(Number(c.f0) || 0)
    const f1 = Math.round(Number(c.f1) || 0)
    const o: CambioDeCapa = {}
    if (tipoDePieza(c.pieza) === 'tarjeta') {
      const nuevos = piezas.map((p, k) => (typeof textos?.[k] === 'string' ? textoConSaltos(textos[k]) : p))
      if (nuevos.some((t, k) => t !== piezas[k])) o.textos = nuevos
    } else {
      const t = linea ? texto.replace(/\s+/g, ' ').trim() : textoConSaltos(texto)
      if (t && t !== piezas.join(' ')) o.texto = t
    }
    const n0 = Math.round(desde * fps)
    const n1 = Math.round(hasta * fps)
    if (n1 > n0) {
      if (n0 !== f0) o.f0 = n0
      if (n1 !== f1) o.f1 = n1
    }
    if (Object.keys(o).length) capas[id] = { ...o, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }
    else delete capas[id]
  }
  const esLinea = (id: string) => tipoDePieza(declaradas.get(id)?.pieza) === 'subtitulo'
  for (const t of normalizarTextos(textos))
    if (t.ref && declaradas.has(t.id) && !esLinea(t.id)) cambio(t.id, t.texto, t.textos, t.desde, t.hasta)
  for (const s of normalizarSubtitulos(subtitulos))
    if (s.ref && esLinea(s.id)) cambio(s.id, s.texto, undefined, s.inicio, s.fin)
  const { capas: _, material: _m, ...resto } = ed
  const material = materialNuevo(proyecto, doc, textos)
  // Un estilo sin capas editables no toca las que haya: no las lee.
  const quedan = declaradas.size ? capas : capasDe(proyecto)
  const nuevo = {
    ...resto,
    ...(Object.keys(quedan).length ? { capas: quedan } : {}),
    ...(Object.keys(material).length ? { material } : {})
  }
  if (JSON.stringify(nuevo) === JSON.stringify(ed)) return false
  mkdirSync(join(proyecto, 'public'), { recursive: true })
  guardar(join(proyecto, 'public', 'edicion.json'), `${JSON.stringify(nuevo, null, 2)}\n`)
  return true
}

/**
 * Los ids de las filas de texto que salen de la declaración (las de solo lectura), para no guardarlas nunca como
 * propias. Los subtítulos no: los medidos se llaman `sub-N`, como los que el usuario hace con «Auto-subtítulos», y a
 * esos los separa su marca `ref`.
 */
export function textosDeclarados(proyecto: string): Set<string> {
  return new Set((leerDeclaracion(proyecto)?.textos ?? []).map((x) => x.id))
}

/** La frase de una pista de sonido que declara el estilo, por su id (`leerDeclaracion`). */
const claveDePista = (id: string) =>
  /^dec-voz\b/.test(id)
    ? 'pistaVoz'
    : /^dec-musica\b/.test(id)
      ? 'pistaMusica'
      : /^dec-sfx\b/.test(id)
        ? 'pistaEfecto'
        : undefined

/**
 * Las pistas de sonido del estilo se llaman en español en el disco y para el agente; el Editor las enseña en el idioma
 * de la app, y al guardar vuelven a su nombre. Una que la persona o el agente llamó de otra forma no se toca.
 */
export const pistasParaVer = (audios: PistaAudio[]): PistaAudio[] =>
  audios.map((a) => {
    const clave = claveDePista(a.id)
    return clave && a.nombre === es[clave] ? { ...a, nombre: textos('exportar')[clave] } : a
  })
export const pistasParaGuardar = (audios: PistaAudio[]): PistaAudio[] =>
  audios.map((a) => {
    const clave = claveDePista(a.id)
    return clave && [en[clave], textos('exportar')[clave]].includes(a.nombre) ? { ...a, nombre: es[clave] } : a
  })

/**
 * Un `addText` (del MCP o de un agente) nunca toma el id de una capa declarada: con ese id se niega —la capa es de
 * solo lectura—, y sin id recibe el primer `txt-N` libre, el que el Editor le habría dado si no lo usa una capa.
 */
export function conIdPropio(a: AccionTimeline, textos: OverlayTexto[], declarados: Set<string>): AccionTimeline {
  if (a?.tipo !== 'addText' || !declarados.size) return a
  const pedido = typeof a.id === 'string' ? a.id.trim() : ''
  if (pedido) {
    if (declarados.has(pedido))
      // texto-fijo: lo lee el agente, que es quien manda `addText`
      throw new Error(`«${pedido}» es una capa del estilo: es de solo lectura. Usa otro id para un texto propio.`)
    return a
  }
  let n = textos.length + 1
  if (!declarados.has(`txt-${n}`)) return a
  const propios = new Set(textos.map((t) => t.id))
  while (declarados.has(`txt-${n}`) || propios.has(`txt-${n}`)) n++
  return { ...a, id: `txt-${n}` }
}
