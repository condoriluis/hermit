/**
 * Junta dos ediciones de la misma línea (issue 361): lo que la persona tiene en el Editor y lo que otro guardó mientras
 * tanto (el agente, u otra ventana), contra lo último que las dos tenían en común. Va elemento por elemento (un clip, un
 * audio, un texto, una imagen, un efecto, una línea de subtítulo o de voz, un ajuste del proyecto): lo que cambió uno
 * solo se queda como lo dejó, y si lo cambiaron los dos, vale lo de la persona y se dice cuál (`choques`). En las fotos
 * del deshacer vale lo del otro: volver atrás no se lleva lo que él cambió. Sin React ni disco.
 */
import { NOMBRES_EFECTO, normalizarEfectos } from './efectos.ts'
import { textos } from './textos/index.ts'
import {
  type AjusteClip,
  calcularPosiciones,
  type ClipRecorte,
  type FuenteDeclarada,
  fuentesDelDoc,
  idDeFuenteNueva,
  limpiarAjuste,
  limpiarAudio,
  normalizarAudioPistas,
  normalizarEstadoPista,
  normalizarEstiloSubtitulo,
  normalizarExport,
  normalizarImagenes,
  normalizarSubtitulos,
  normalizarTextos,
  proyectarSubtitulos,
  renombrarClip,
  type SnapshotEdicion,
  type SubtituloItem
} from './recortes.ts'

export type EdicionConFuentes = SnapshotEdicion & { fuentes?: FuenteDeclarada[] }
/** Cada campo de la edición, con su valor o `undefined`: si a `juntarUna` le falta uno, no compila. */
type TodosLosCampos = { [K in keyof Required<EdicionConFuentes>]: EdicionConFuentes[K] }

/** El JSON de un valor con las claves en orden: dos iguales dan lo mismo, se armaran como se armaran. */
const estable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x
  ) ?? ''

/**
 * Cómo se compara un elemento: limpio como lo guarda el servidor. Lo que el Editor mandó y lo que se lee después no se
 * escriben igual (redondeos, valores de siempre), y sin esto parecería que lo cambió otro. Se recuerda por objeto: las
 * fotos del deshacer comparten los suyos.
 */
function comparador<T>(limpiar: (x: T) => unknown): (x: T) => string {
  const vistos = new WeakMap<object, string>()
  return (x) => {
    if (!x || typeof x !== 'object') return estable(limpiar(x))
    const visto = vistos.get(x)
    if (visto !== undefined) return visto
    const clave = estable(limpiar(x))
    vistos.set(x, clave)
    return clave
  }
}
const deClip = comparador((x: AjusteClip) => limpiarAjuste(x) ?? 'sin ajustes')
const deAudio = comparador(limpiarAudio)
const deTexto = comparador((x: NonNullable<SnapshotEdicion['textos']>[number]) => normalizarTextos([x]))
const deImagen = comparador((x: NonNullable<SnapshotEdicion['imagenes']>[number]) => normalizarImagenes([x]))
const deEfecto = comparador((x: NonNullable<SnapshotEdicion['efectos']>[number]) => normalizarEfectos([x]))
const deSubtitulo = comparador((x: SubtituloItem) => normalizarSubtitulos([x]))
/** Una línea anclada dice lo de su ancla: su segundo de salida cambia al mover un clip, y eso no es cambiarla. */
const deAnclada = comparador((x: SubtituloItem) => {
  const [s] = normalizarSubtitulos([x])
  return s?.ancla ? { id: s.id, ancla: s.ancla, color: s.color, fila: s.fila } : s
})

/** Los dos cambiaron `que` (cómo se llama, en el idioma de ahora): `true` si vale lo del otro (en una foto del deshacer) y no lo de la persona. */
type Choque = (que: string) => boolean

/** De un elemento, el que queda: el de quien lo cambió o, si lo cambiaron los dos, el que diga `choca`. */
function deTres<T>(
  base: T | undefined,
  mio: T | undefined,
  suyo: T | undefined,
  clave: (x: T) => string,
  choca: () => boolean
): T | undefined {
  if (mio === base) return suyo
  const [b, m, s] = [base, mio, suyo].map((x) => (x === undefined ? undefined : clave(x)))
  if (m === b) return suyo
  return s !== b && s !== m && choca() ? suyo : mio
}

/** Lo mismo, clave por clave. */
function porClave<T>(
  base: Record<string, T> = {},
  mio: Record<string, T> = {},
  suyo: Record<string, T> = {},
  clave: (x: T) => string,
  choca: (id: string) => boolean
): Record<string, T> {
  const out: Record<string, T> = {}
  for (const id of new Set([...Object.keys(suyo), ...Object.keys(mio)])) {
    const x = deTres(base[id], mio[id], suyo[id], clave, () => choca(id))
    if (x !== undefined) out[id] = x
  }
  return out
}

/**
 * El orden de las dos listas en una: el de quien movió algo (el de la persona, si los dos), y lo que solo tiene la otra,
 * detrás de lo que allí tenía delante. Lo que alguna quitó sigue aquí: lo saca quien llama.
 */
function juntarOrden(base: string[], mio: string[], suyo: string[]): { orden: string[]; choca: boolean } {
  const [enMio, enSuyo] = [new Set(mio), new Set(suyo)]
  const comunes = new Set(base.filter((id) => enMio.has(id) && enSuyo.has(id)))
  const [b, m, s] = [base, mio, suyo].map((l) => l.filter((id) => comunes.has(id)).join('\n'))
  const [guia, otra] = m === b ? [suyo, mio] : [mio, suyo]
  const orden = [...guia]
  const puestos = new Set(guia)
  otra.forEach((id, i) => {
    if (puestos.has(id)) return
    orden.splice(i ? orden.indexOf(otra[i - 1]) + 1 : 0, 0, id)
    puestos.add(id)
  })
  return { orden, choca: m !== b && s !== b && s !== m }
}

/** Una lista por el id de cada elemento. Un id repetido (de un proyecto viejo) cuenta por su lugar: no se pierde ninguno. */
function porId<T extends { id: string; ref?: boolean }>(lista: T[] = []): Record<string, T> {
  const out: Record<string, T> = {}
  for (const x of lista) {
    const id = `${x.ref ? 'ref' : 'propio'} ${x.id}`
    let n = 1
    while (out[`${id} ${n}`]) n++
    out[`${id} ${n}`] = x
  }
  return out
}

function juntarLista<T extends { id: string; ref?: boolean }>(
  base: T[] | undefined,
  mio: T[] | undefined,
  suyo: T[] | undefined,
  clave: (x: T) => string,
  choca: (x: T) => boolean
): T[] {
  if (mio === base) return suyo ?? []
  const [b, m, s] = [porId(base), porId(mio), porId(suyo)]
  const quedan = porClave(b, m, s, clave, (id) => choca(m[id] ?? s[id]))
  return juntarOrden(Object.keys(b), Object.keys(m), Object.keys(s)).orden.flatMap((id) => quedan[id] ?? [])
}

/** Lo que escribió la persona, en un renglón y sin pasar de 40 letras. Las comillas las pone la frase. */
const corto = (t: string) => {
  const linea = t.replace(/\s+/g, ' ').trim()
  return linea.length > 40 ? `${linea.slice(0, 39)}…` : linea
}

function juntarVoces(
  base: SnapshotEdicion['voces'],
  mio: SnapshotEdicion['voces'],
  suyo: SnapshotEdicion['voces'],
  choca: Choque
): SnapshotEdicion['voces'] {
  if (!base || !mio || !suyo) return suyo
  return {
    personajes: porClave(base.personajes, mio.personajes, suyo.personajes, estable, (n) =>
      choca(textos('linea').vozPersonaje(n))
    ),
    // Desde el Editor no se añaden ni se quitan líneas ni escenas (`vocesAGuardar`): las que hay son las del archivo.
    escenas: Object.fromEntries(
      Object.entries(suyo.escenas).map(([clip, lineas]) => [
        clip,
        mio.escenas[clip]?.length === lineas.length
          ? lineas.map((suya, i) => {
              const mia = mio.escenas[clip][i]
              return (
                deTres(base.escenas[clip]?.[i], mia, suya, estable, () =>
                  choca(textos('linea').lineaVoz(corto(mia.texto)))
                ) ?? suya
              )
            })
          : lineas
      ])
    )
  }
}

/** La edición `mio` con lo que cambió en `suyo` desde `base`. Con `clips`, cada subtítulo va luego con su clip. */
function juntarUna(
  base: EdicionConFuentes,
  mio: EdicionConFuentes,
  suyo: EdicionConFuentes,
  clips: ClipRecorte[] | undefined,
  choca: Choque
): EdicionConFuentes {
  const t = textos('linea')
  const suyos = { ...suyo.ajustes }
  /** Una copia de partir un clip que cambiaron los dos, hecha por aquel cuyo cambio no queda: se va con ese cambio. */
  const sinCopia = new Map<string, string>()
  const nombreDe = (id: string) => {
    const f = [...(mio.fuentes ?? []), ...(suyo.fuentes ?? [])].find((x) => x.id === id)
    const { fuente } = mio.ajustes[id] ?? suyos[id] ?? {}
    return t.clip(corto(f?.nombre ?? (fuente ? t.copia(fuente) : id)))
  }
  const ajustes = porClave(base.ajustes, mio.ajustes, suyos, deClip, (id) => {
    const valeSuyo = choca(nombreDe(id))
    const [queda, seVa] = valeSuyo ? [suyos, mio.ajustes] : [mio.ajustes, suyos]
    for (const [k, x] of Object.entries(seVa)) if (x.fuente === id && !base.ajustes[k] && !queda[k]) sinCopia.set(k, id)
    return valeSuyo
  })
  for (const k of sinCopia.keys()) delete ajustes[k]

  let fuentes = suyo.fuentes ?? mio.fuentes
  if (mio.fuentes && suyo.fuentes) {
    fuentes = juntarLista(base.fuentes, mio.fuentes, suyo.fuentes, estable, () => false)
    // Un clip que se queda por ser de la persona necesita su archivo, aunque el otro lo quitara.
    for (const [id, x] of Object.entries(ajustes)) {
      const real = x.fuente ?? id
      const f = mio.fuentes.find((y) => y.id === real)
      if (x !== mio.ajustes[id] || !f || fuentes.some((y) => y.id === real)) continue
      fuentes = [...fuentes, f]
      if (mio.ajustes[real]) ajustes[real] = mio.ajustes[real]
    }
  }

  const igual = (a: string[], b: string[]) => a.join('\n') === b.join('\n')
  let { orden } = mio
  if (igual(mio.orden, base.orden)) orden = suyo.orden
  else if (!igual(suyo.orden, base.orden)) {
    // Sin orden guardado, los clips van como están.
    const [b, m, s] = [base, mio, suyo].map((x) => (x.orden.length ? x.orden : Object.keys(x.ajustes)))
    const junto = juntarOrden(b, m, s)
    orden = junto.choca && choca(t.ordenClips) ? juntarOrden(b, s, m).orden : junto.orden
  }
  // Lo que alguno quitó de la línea sale; el clip que sigue, no: sin su lugar, iría al final.
  orden = orden.filter((id) => ajustes[id] || !(base.ajustes[id] || mio.ajustes[id] || suyos[id]))

  // Las palabras ancladas a una copia que se fue van en los mismos segundos de su fuente.
  const enSuFuente = (lista: SubtituloItem[] | undefined) =>
    sinCopia.size
      ? lista?.map((s) => {
          const clip = s.ancla && sinCopia.get(s.ancla.clip)
          return s.ancla && clip ? { ...s, ancla: { ...s.ancla, clip } } : s
        })
      : lista
  let subtitulos = juntarLista(
    base.subtitulos,
    enSuFuente(mio.subtitulos),
    enSuFuente(suyo.subtitulos),
    clips ? deAnclada : deSubtitulo,
    (x) => choca(t.subtitulo(corto(x.texto)))
  )
  if (clips) {
    const enLinea = fuentes ? fuentesDelDoc(clips, { clips: ajustes, fuentes }) : clips
    subtitulos = proyectarSubtitulos(subtitulos, calcularPosiciones(enLinea, ajustes, orden))
  }

  const ajuste = <K extends 'subEstilo' | 'formato' | 'exportar' | 'pistaVideo' | 'pistaAudio'>(
    k: K,
    limpiar: (x: SnapshotEdicion[K]) => unknown,
    nombre: string
  ) =>
    deTres(
      base[k],
      mio[k],
      suyo[k],
      (x) => estable(limpiar(x)),
      () => choca(nombre)
    )
  const audioPistas = porClave(
    base.audioPistas,
    mio.audioPistas,
    suyo.audioPistas,
    (x) => estable(normalizarAudioPistas({ 0: x })),
    () => choca(t.filaAudio)
  )
  const junta: TodosLosCampos = {
    ajustes,
    orden,
    audios: juntarLista(base.audios, mio.audios, suyo.audios, deAudio, (x) => choca(t.audio(corto(x.nombre)))),
    textos: juntarLista(base.textos, mio.textos, suyo.textos, deTexto, (x) => choca(t.texto(corto(x.texto)))),
    imagenes: juntarLista(base.imagenes, mio.imagenes, suyo.imagenes, deImagen, (x) =>
      choca(t.imagen(corto(x.nombre ?? x.src.slice(x.src.lastIndexOf('/') + 1))))
    ),
    efectos: juntarLista(base.efectos, mio.efectos, suyo.efectos, deEfecto, (x) =>
      choca(t.efecto(corto(NOMBRES_EFECTO[x.tipo])))
    ),
    subtitulos,
    subEstilo: ajuste('subEstilo', (subEstilo) => normalizarEstiloSubtitulo({ subEstilo }), t.estiloSubtitulos),
    formato: ajuste('formato', (x) => x, t.formato),
    exportar: ajuste('exportar', (exportar) => normalizarExport({ exportar }), t.exportar),
    pistaVideo: ajuste('pistaVideo', normalizarEstadoPista, t.pistaVideo),
    pistaAudio: ajuste('pistaAudio', normalizarEstadoPista, t.pistaAudio),
    audioPistas: Object.keys(audioPistas).length ? audioPistas : undefined,
    voces: juntarVoces(base.voces, mio.voces, suyo.voces, choca),
    fuentes
  }
  // Lo que no hay va sin su clave, como en lo que se lee.
  return Object.fromEntries(Object.entries(junta).filter(([, v]) => v !== undefined)) as EdicionConFuentes
}

/**
 * Lo que el otro añadió con un id que la persona usó para otra cosa (los dos pusieron `img-1`) toma uno libre: son dos
 * elementos y se quedan los dos. Un video o una foto de la pista principal cambia también en `clips`, que dice su archivo.
 */
function conIdsLibres(
  base: EdicionConFuentes,
  mias: EdicionConFuentes[],
  suya: EdicionConFuentes,
  clips: ClipRecorte[]
): { suya: EdicionConFuentes; clips: ClipRecorte[] } {
  const libres = <T extends { id: string; ref?: boolean }>(
    de: (e: EdicionConFuentes) => T[] | undefined,
    clave: (x: T) => string
  ) => {
    const lista = de(suya)
    const deBase = new Set(de(base)?.map((x) => x.id))
    // Solo se compara lo que él añadió: el historial trae cada elemento muchas veces.
    const nuevos = new Set(lista?.filter((x) => !x.ref && !deBase.has(x.id)).map((x) => x.id))
    if (!nuevos.size) return lista
    const deMias = new Map<string, Set<string>>()
    for (const x of new Set(mias.flatMap((e) => de(e) ?? []))) {
      const claves = deMias.get(x.id) ?? new Set()
      deMias.set(x.id, nuevos.has(x.id) ? claves.add(clave(x)) : claves)
    }
    const usados = new Set([...(lista ?? []).map((x) => x.id), ...deBase, ...deMias.keys()])
    return lista?.map((x) => {
      const claves = deMias.get(x.id)
      if (x.ref || !nuevos.has(x.id) || !claves || claves.has(clave(x))) return x
      let n = 2
      while (usados.has(`${x.id}-${n}`)) n++
      usados.add(`${x.id}-${n}`)
      return { ...x, id: `${x.id}-${n}` }
    })
  }
  let nueva: EdicionConFuentes = {
    ...suya,
    audios: libres((e) => e.audios, deAudio) ?? [],
    ...(suya.textos ? { textos: libres((e) => e.textos, deTexto) } : {}),
    ...(suya.imagenes ? { imagenes: libres((e) => e.imagenes, deImagen) } : {}),
    ...(suya.efectos ? { efectos: libres((e) => e.efectos, deEfecto) } : {}),
    ...(suya.subtitulos ? { subtitulos: libres((e) => e.subtitulos, deSubtitulo) } : {})
  }
  const deMias = mias.flatMap((e) => e.fuentes ?? [])
  const usados = new Set([...deMias, ...(suya.fuentes ?? [])].map((f) => f.id))
  for (const { id, ruta, tipo } of suya.fuentes ?? []) {
    if (base.fuentes?.some((f) => f.id === id) || !deMias.some((f) => f.id === id && f.ruta !== ruta)) continue
    const otro = idDeFuenteNueva(tipo, usados)
    usados.add(otro)
    const { ajustes, orden, audios, subtitulos } = nueva
    const doc = renombrarClip({ version: 2, clips: ajustes, orden, audios, subtitulos }, id, otro)
    nueva = {
      ...nueva,
      ajustes: doc.clips as Record<string, AjusteClip>,
      orden: doc.orden ?? [],
      audios: doc.audios ?? [],
      ...(doc.subtitulos ? { subtitulos: doc.subtitulos } : {}),
      fuentes: nueva.fuentes?.map((f) => (f.id === id ? { ...f, id: otro } : f))
    }
    clips = clips.map((c) => (c.nombre === id ? { ...c, nombre: otro } : c))
  }
  return { suya: nueva, clips }
}

/**
 * Junta la edición guardada por otro (`suya`) con cada una de las `mias`: la primera es la que se ve, y las demás, las
 * fotos del deshacer, donde lo que cambiaron los dos queda como lo dejó el otro: deshacer quita solo pasos de la persona. `base`: lo último que las dos tenían en común.
 * `clips`: las fuentes de la línea que leyó `suya`; `conAnclas`, si sus subtítulos van con su clip (un proyecto de clips).
 * Devuelve las mismas ediciones juntadas, los `clips` (con el id nuevo del que tomó otro) y lo que cambiaron los dos en
 * la que se ve, dicho en el idioma de ahora: es para enseñarlo, no para comparar.
 */
export function juntarEdiciones(
  base: EdicionConFuentes,
  mias: EdicionConFuentes[],
  suya: EdicionConFuentes,
  { clips = [], conAnclas = false }: { clips?: ClipRecorte[]; conAnclas?: boolean } = {}
): { juntas: EdicionConFuentes[]; clips: ClipRecorte[]; choques: string[] } {
  const libre = conIdsLibres(base, mias, suya, clips)
  const choques = new Set<string>()
  const juntas = mias.map((mia, i) =>
    mia === base
      ? libre.suya
      : juntarUna(base, mia, libre.suya, conAnclas ? libre.clips : undefined, (que) => {
          if (i === 0) choques.add(que)
          return i > 0
        })
  )
  return { juntas, clips: libre.clips, choques: [...choques] }
}
