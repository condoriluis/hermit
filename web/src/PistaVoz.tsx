/**
 * La voz generada en el Editor (Spec 15.D): la fila «Voz» de la línea de tiempo, con cada línea de `voces/esc-NN.json`
 * en su segundo de salida (`lineasDeVoz`, la regla de `voz_tts.py`), y su inspector: el texto, quién la dice y la voz
 * del personaje, y «Regenerar», que hace solo esa línea (`POST /api/recortes/voz/regenerar`). Una línea no se mueve a
 * mano: va con su clip. La que se cambió y aún no suena en el MP4 de su voz dice «Sin regenerar».
 */
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { enIdioma } from '../../server/textos/index.ts'
import type { Dicho } from '../../shared/errores'
import { editarLineaVoz, type LineaDeVoz, type VocesProyecto } from '../../shared/recortes'
import { textos } from '../../shared/textos/index.ts'
import { api } from './api'
import { textoDe } from './edicion'
import { Icono } from './Iconos'
import { useIdioma, useTextos } from './idioma'

export type LineaElegida = { clip: string; indice: number }

const esLa = (l: LineaDeVoz, e?: LineaElegida) => !!e && e.clip === l.clip && e.indice === l.indice

/** La fila «Voz»: un elemento por tramo que suena de cada línea; el primero lleva quién habla y el texto. */
export const PistaVoz = memo(function PistaVoz({
  lineas,
  porSeg,
  elegida,
  onElegir,
  visIni,
  visFin
}: {
  lineas: LineaDeVoz[]
  porSeg: number
  elegida?: LineaElegida
  onElegir(l: LineaDeVoz): void
  visIni: number
  visFin: number
}) {
  const { voz } = useTextos('linea')
  return (
    <div className="pista pista-voz">
      {lineas.flatMap((l) =>
        l.tramos
          .filter((t) => t.fin >= visIni && t.en <= visFin)
          .map((t) => (
            <div
              key={`${l.clip}-${l.indice}-${t.en}`}
              className={`voz-linea${l.sinRegenerar ? ' sin-regenerar' : ''}${esLa(l, elegida) ? ' elegida' : ''}`}
              style={{ left: t.en * porSeg, width: Math.max(6, (t.fin - t.en) * porSeg) }}
              title={(l.sinRegenerar ? voz.lineaSinRegenerar : voz.linea)(l.quien, l.texto)}
              onPointerDown={(e) => {
                if (e.button !== 0) return
                // Es suya: ni recorre la línea ni marca un corte.
                e.stopPropagation()
                onElegir(l)
              }}
            >
              {l.sinRegenerar && <Icono de="alerta" />}
              <span className="voz-linea-etq">
                {t === l.tramos[0] ? (
                  <>
                    <b>{l.quien}</b> {l.texto}
                  </>
                ) : (
                  l.texto
                )}
              </span>
            </div>
          ))
      )}
    </div>
  )
})

/** Cómo va la regeneración de una línea en este proyecto (la de `GET /api/recortes/voz/estado`). Su `clave` y sus `datos`
 *  son los de `etapa`; sin `etapa`, aún se guarda lo pendiente. */
export type RegenVoz = Dicho & { clip: string; indice: number; progreso: number; etapa?: string }

/**
 * Regenerar una línea: guarda antes lo pendiente (la línea editada tiene que estar en `voces/`), la pide y, mientras
 * tanto, pregunta cada medio segundo cómo va. El resultado llega con el aviso `timeline` del servidor, que recarga.
 */
export function useRegenerarVoz(sesion: string, guardarAntes: () => Promise<unknown>) {
  const [enCurso, setEnCurso] = useState<RegenVoz | null>(null)
  const [error, setError] = useState<unknown>()
  useIdioma()
  const vivo = useRef(true)
  // En modo estricto React monta, desmonta y vuelve a montar: se marca vivo en cada montaje, no solo al crear la ref.
  useEffect(() => {
    vivo.current = true
    return () => {
      vivo.current = false
    }
  }, [])
  const regenerar = useCallback(
    async (clip: string, indice: number) => {
      setError(undefined)
      setEnCurso({ clip, indice, progreso: 0 })
      const q = new URLSearchParams({ sesion }).toString()
      const sondeo = setInterval(() => {
        void api<{ regenerando: RegenVoz | null }>(`/api/recortes/voz/estado?${q}`)
          .then((r) => {
            if (vivo.current && r.regenerando?.clip === clip && r.regenerando.indice === indice)
              setEnCurso(r.regenerando)
          })
          .catch(() => {})
      }, 500)
      try {
        await guardarAntes()
        await api('/api/recortes/voz/regenerar', { sesion, clip, indice })
      } catch (e) {
        if (vivo.current) setError(e)
      } finally {
        clearInterval(sondeo)
        if (vivo.current) setEnCurso(null)
      }
    },
    [sesion, guardarAntes]
  )
  return { enCurso, error: error === undefined ? '' : textoDe(error), regenerar }
}

/** El inspector de una línea de voz. `conocidas`: las voces que se pueden elegir (`vocesDelElenco`). */
export function InspectorVoz({
  linea,
  voces,
  conocidas,
  onCambiar,
  regen,
  onRegenerar,
  exportando
}: {
  linea: LineaDeVoz
  voces: VocesProyecto
  conocidas: string[]
  onCambiar(voces: VocesProyecto): void
  regen: { enCurso: RegenVoz | null; error: string }
  onRegenerar(): void
  exportando: boolean
}) {
  const t = useTextos('linea').voz
  // El texto se escribe aquí y entra a la edición (y a deshacer) al salir del campo o con Ctrl+Enter: una letra no
  // es un paso de deshacer.
  const [texto, setTexto] = useState(linea.texto)
  /** Por qué no valió el último cambio: se dice al leerlo, en el idioma de ahora. */
  const [rechazo, setRechazo] = useState<() => string>()
  useEffect(() => {
    setTexto(linea.texto)
    setRechazo(undefined)
  }, [linea.texto])
  const cambiar = (cambio: { texto?: string; quien?: string; voz?: string }) => {
    const { clip, indice } = linea
    const editar = () => editarLineaVoz(voces, clip, indice, cambio, conocidas, textos('editor').lineaVoz)
    try {
      const nuevas = editar()
      if (nuevas !== voces) onCambiar(nuevas)
      setRechazo(undefined)
    } catch (e) {
      // Probarlo otra vez no cambia nada, y falla con la misma frase en el idioma de ese momento.
      setRechazo(() => () => {
        try {
          editar()
        } catch (ahora) {
          return textoDe(ahora)
        }
        return textoDe(e)
      })
    }
  }
  const voz = voces.personajes[linea.quien] ?? ''
  const suyas = Object.values(voces.escenas)
    .flat()
    .filter((l) => l.quien === linea.quien).length
  const aqui = regen.enCurso?.clip === linea.clip && regen.enCurso.indice === linea.indice
  const otra = !!regen.enCurso && !aqui
  return (
    <>
      <div className="rec-inspector-head">
        <span className="rec-inspector-tipo">{t.tipo}</span>
        <span className="rec-inspector-nombre" title={t.nombre(linea.clip, linea.indice + 1)}>
          {t.nombre(linea.clip, linea.indice + 1)}
        </span>
      </div>
      <div className="rec-inspector-cuerpo">
        {linea.sinRegenerar && (
          <span className="voz-estado sin-regenerar">
            <Icono de="alerta" /> {t.sinRegenerar}
          </span>
        )}
        <label className="rec-campo">
          <span className="muted">{t.texto}</span>
          <textarea
            className="rec-input-txt"
            rows={3}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={() => texto !== linea.texto && cambiar({ texto })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                cambiar({ texto })
              }
              // Los atajos del Editor (Supr, espacio, Ctrl+Z) no se disparan mientras se escribe.
              e.stopPropagation()
            }}
          />
        </label>
        <label className="rec-campo">
          <span className="muted">{t.personaje}</span>
          <select className="voz-select" value={linea.quien} onChange={(e) => cambiar({ quien: e.target.value })}>
            {Object.keys(voces.personajes).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="rec-campo">
          <span className="muted">{t.vozDe(linea.quien)}</span>
          <select className="voz-select" value={voz} onChange={(e) => cambiar({ voz: e.target.value })}>
            {!voz && <option value="">{t.sinVoz}</option>}
            {conocidas.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <span className="muted small">{t.cambiaEnTodas(linea.quien, suyas)}</span>
        </label>
        {rechazo && <span className="voz-estado error">{rechazo()}</span>}
        <div className="rec-acciones-col">
          <button
            type="button"
            className="ghost small voz-regenerar"
            disabled={!linea.sinRegenerar || !!regen.enCurso || exportando}
            title={exportando ? t.exportando : linea.sinRegenerar ? t.regenerarAyuda : t.yaSuena}
            onClick={onRegenerar}
          >
            <Icono de="recargar" /> {aqui ? t.regenerando : t.regenerar}
          </button>
          {aqui && regen.enCurso && (
            <div className="voz-progreso" role="progressbar" aria-valuenow={regen.enCurso.progreso}>
              <div style={{ width: `${Math.max(4, regen.enCurso.progreso)}%` }} />
              <span className="muted small">
                {regen.enCurso.etapa ? enIdioma(regen.enCurso.etapa, regen.enCurso) : t.guardando}
              </span>
            </div>
          )}
          {otra && <span className="muted small">{t.otra}</span>}
          {regen.error && <span className="voz-estado error">{regen.error}</span>}
        </div>
      </div>
    </>
  )
}
