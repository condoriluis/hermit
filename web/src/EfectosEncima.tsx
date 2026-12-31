import { memo, type ReactNode, useLayoutEffect, useMemo, useRef } from 'react'
import {
  colorDeEfecto,
  type EfectoEncima,
  mascaraDeEfecto,
  MIN_EFECTO,
  NOMBRES_EFECTO,
  PARAMS_EFECTO,
  type ParamsEfecto,
  paramsDeEfecto,
  type TipoEfecto,
  TOPE_EFECTOS
} from '../../shared/efectos'
import { enOrdenDeDibujo } from '../../shared/recortes'
import { CampoColor, CampoNumero, useAgarre } from './CamposInspector'
import {
  cambiarEfecto,
  conCambioEfecto,
  conParams,
  type CuadroDeEfecto,
  cuadroDeEfecto,
  duplicarEfecto,
  medidaDeLienzo,
  pintar,
  ponerEfecto
} from './efectos-encima'
import { filasEncima } from './filas-encima'
import { useIdioma } from './idioma'
import type { Medida } from './imagenes-encima'
import type { TextoClip } from './LineaDeTiempo'
import type { useRecortes } from './recortes-datos'
import { textos } from './textos'
import { toast } from './Toast'

/**
 * Los efectos encima del video (Spec 15.K2): la capa que los dibuja en el monitor, entre las imágenes y los textos, su
 * muestra en el panel Medios, su Inspector y lo que el Editor hace con ellos. Las cuentas están en `efectos-encima.ts`.
 */

/** La máscara de un efecto, en un lienzo de `ancho` × `alto`. Solo se vuelve a dibujar si cambia algo de lo que la decide. */
const Lienzo = memo(function Lienzo({
  tipo,
  params,
  t,
  dur,
  color,
  ancho,
  alto
}: { tipo: TipoEfecto; params?: ParamsEfecto } & CuadroDeEfecto & Medida) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  /** La memoria de un cuadro, que se vuelve a usar en el siguiente. */
  const memoria = useRef<{ mascara: Uint8Array; pixeles: ImageData } | null>(null)
  useLayoutEffect(() => {
    const ctx = lienzo.current?.getContext('2d')
    if (!ctx) return
    let m = memoria.current
    if (m?.pixeles.width !== ancho || m.pixeles.height !== alto) {
      m = { mascara: new Uint8Array(ancho * alto), pixeles: ctx.createImageData(ancho, alto) }
      memoria.current = m
    }
    pintar(m.pixeles.data, mascaraDeEfecto(tipo, params, t, dur, ancho, alto, m.mascara), color)
    ctx.putImageData(m.pixeles, 0, 0)
  }, [tipo, params, t, dur, color, ancho, alto])
  return <canvas ref={lienzo} className="monitor-efecto" width={ancho} height={alto} />
})

/** Los efectos en el segundo `t`, en un monitor de `marco` píxeles que enseña un `video` a `fps` cuadros por segundo. */
export function CapaEfectos({
  efectos,
  marco,
  video,
  fps,
  t
}: {
  efectos: EfectoEncima[]
  marco: Medida
  video: Medida
  fps: number
  t: number
}) {
  const medida = medidaDeLienzo(marco, video, window.devicePixelRatio || 1)
  return enOrdenDeDibujo(efectos).map((ef) => {
    const cuadro = cuadroDeEfecto(ef, t, fps)
    return cuadro && <Lienzo key={ef.id} tipo={ef.tipo} params={ef.params} {...cuadro} {...medida} />
  })
}

/** El momento en que mejor se reconoce cada uno: su muestra está quieta. */
const MOMENTO: Record<TipoEfecto, { t: number; dur: number }> = {
  vineta: { t: 0, dur: 5 },
  cine: { t: 5, dur: 5 },
  estelas: { t: 0.1, dur: 0.3 },
  barrido: { t: 0.16, dur: 0.33 }
}
const FUERTE: ParamsEfecto = { intensidad: 1 }
const MUESTRA: Medida = { ancho: 192, alto: 108 }

/** La muestra de un efecto en el panel Medios, dibujada con la misma máscara y algo más de fuerza: es muy pequeña. */
export function MuestraEfecto({ tipo }: { tipo: TipoEfecto }) {
  return (
    <span className="medios-efecto-muestra" aria-hidden="true">
      <Lienzo
        tipo={tipo}
        params={tipo === 'vineta' ? FUERTE : undefined}
        color={colorDeEfecto(tipo)}
        {...MOMENTO[tipo]}
        {...MUESTRA}
      />
    </span>
  )
}

/** Lo que el Editor hace con los efectos: elegir, poner, cambiar, duplicar y quitar uno, y su fila en la línea. */
export function useEfectosEncima(
  rec: ReturnType<typeof useRecortes>,
  { ahora, largo, irA }: { ahora(): number; largo: number; irA(t: number): void }
) {
  const idioma = useIdioma()
  const { efectos } = rec
  const id = rec.seleccion?.tipo === 'efecto' ? rec.seleccion.id : undefined
  const elegido = efectos.find((ef) => ef.id === id)
  const avisarTope = () =>
    void toast.error(textos('editor').noCabenEfectos, { descripcion: textos('editor').hastaEncima(TOPE_EFECTOS) })

  // biome-ignore lint/correctness/useExhaustiveDependencies: `NOMBRES_EFECTO` se lee en el idioma de ahora
  const mostrados = useMemo<TextoClip[]>(() => {
    const filas = filasEncima(efectos)
    return efectos.map((ef, i) => ({
      id: ef.id,
      tipo: 'efecto',
      texto: NOMBRES_EFECTO[ef.tipo],
      desde: ef.desde,
      hasta: ef.hasta,
      fila: filas[i]
    }))
  }, [efectos, idioma])

  /** Elige un efecto. El cabezal solo se mueve si desde donde está no se ve. */
  function elegir({ id, desde, hasta }: Pick<EfectoEncima, 'id' | 'desde' | 'hasta'>) {
    rec.seleccionar({ tipo: 'efecto', id })
    const t = ahora()
    if (t < desde || t >= hasta) irA(desde)
  }

  return {
    elegido,
    mostrados,
    elegir,
    /** Pone uno en `t` (el cabezal si no se dice) y lo elige. */
    poner(tipo: TipoEfecto, t = ahora()) {
      if (!(largo > 0))
        return void toast.error(textos('editor').sinVideo, {
          descripcion: textos('editor').sinVideoDetalle
        })
      const puesto = ponerEfecto(efectos, tipo, t, largo)
      if (!puesto) return avisarTope()
      rec.mutar((p) => ({ ...p, efectos: puesto.lista }))
      elegir(puesto.pieza)
    },
    /** Cambia el efecto `id`, en un paso de deshacer o, con `arrastrando`, dentro del arrastre en curso. */
    cambiar(id: string, cambio: (ef: EfectoEncima) => EfectoEncima, arrastrando = false) {
      const accion = arrastrando ? rec.arrastreMover : rec.mutar
      accion((p) => ({ ...p, efectos: cambiarEfecto(p.efectos ?? [], id, cambio) }))
    },
    /** Duplica el elegido: la copia cae justo después, con todo lo suyo. */
    duplicar() {
      const copia = elegido && duplicarEfecto(efectos, elegido.id)
      if (!copia) return avisarTope()
      rec.mutar((p) => ({ ...p, efectos: copia.lista }))
      rec.seleccionar({ tipo: 'efecto', id: copia.pieza.id })
    },
    /** Quita el elegido. */
    quitar() {
      rec.mutar((p) => ({ ...p, efectos: (p.efectos ?? []).filter((ef) => ef.id !== elegido?.id) }))
      rec.seleccionar(null)
    }
  }
}

/** El Inspector de un efecto: sus ajustes, con los topes de `PARAMS_EFECTO`, y cuándo se ve. */
export function InspectorEfecto({
  efecto: ef,
  cambiar,
  alAgarrar,
  alSoltar,
  onEliminar
}: {
  efecto: EfectoEncima
  cambiar(cambio: (ef: EfectoEncima) => EfectoEncima, arrastrando?: boolean): void
  alAgarrar(): void
  alSoltar(): void
  onEliminar(): void
}) {
  // Sin hook: lo dibuja el Editor, que ya oye el cambio de idioma.
  const tx = textos('editor')
  const { arrastrando, agarrar } = useAgarre(alAgarrar, alSoltar)
  const valores = paramsDeEfecto(ef.tipo, ef.params)
  const largo = ef.hasta - ef.desde
  const poner = (params: ParamsEfecto, arrastre = false) => cambiar((x) => conParams(x, params), arrastre)
  const campos = Object.entries(PARAMS_EFECTO[ef.tipo]) as [keyof ParamsEfecto, { rango?: [number, number] }][]

  function campo(k: keyof ParamsEfecto, rango?: [number, number]): ReactNode {
    const nombre = tx.parametros[k]
    const valor = valores[k]
    if (rango) {
      const parte = Math.round((valor as number) * 100)
      return (
        <label key={k} className="rec-campo">
          <span className="rec-campo-fila">
            <span className="muted">{nombre}</span>
            <b>{parte}%</b>
          </span>
          <input
            type="range"
            min={rango[0] * 100}
            max={rango[1] * 100}
            step={1}
            value={parte}
            aria-valuetext={`${parte}%`}
            onPointerDown={agarrar}
            onChange={(e) => poner({ [k]: Number(e.target.value) / 100 }, arrastrando.current)}
          />
        </label>
      )
    }
    if (typeof valor === 'boolean')
      return (
        <div key={k} className="rec-campo">
          <span className="muted">{nombre}</span>
          {/* biome-ignore lint/a11y/useSemanticElements: dos pastillas, como los demás campos del Inspector */}
          <div className="rec-pills iguales" role="group" aria-label={nombre}>
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                className={`rec-pill${valor === v ? ' activa' : ''}`}
                aria-pressed={valor === v}
                onClick={() => poner({ [k]: v })}
              >
                {v ? tx.respira : tx.quieta}
              </button>
            ))}
          </div>
        </div>
      )
    return <CampoColor key={k} nombre={nombre} valor={valor as string} onCambio={(color) => poner({ [k]: color })} />
  }

  return (
    <>
      <div className="rec-inspector-head">
        <span className="rec-inspector-tipo">{tx.efecto}</span>
        <span className="rec-inspector-nombre">{NOMBRES_EFECTO[ef.tipo]}</span>
      </div>
      <div className="rec-inspector-cuerpo">
        {ef.tipo === 'vineta' && <span className="muted small">{tx.vinetaAyuda}</span>}
        {campos.map(([k, { rango }]) => campo(k, rango))}
        <div className="rec-grid-2">
          <CampoNumero
            nombre={tx.inicioS}
            valor={ef.desde}
            rango={[0, Number.POSITIVE_INFINITY]}
            paso={0.1}
            onCambio={(desde) => cambiar((x) => conCambioEfecto(x, { desde, hasta: desde + largo }))}
          />
          <CampoNumero
            nombre={tx.duracionS}
            valor={largo}
            rango={[MIN_EFECTO, Number.POSITIVE_INFINITY]}
            paso={0.1}
            onCambio={(d) => cambiar((x) => conCambioEfecto(x, { hasta: x.desde + d }))}
          />
        </div>
        <div className="rec-acciones-col">
          <button
            type="button"
            className="ghost small"
            disabled={!ef.params}
            onClick={() => cambiar((x) => conCambioEfecto(x, { params: undefined }))}
          >
            {tx.restablecerAjustes}
          </button>
          <button type="button" className="ghost small" onClick={onEliminar}>
            {tx.eliminarEfecto}
          </button>
        </div>
      </div>
    </>
  )
}
