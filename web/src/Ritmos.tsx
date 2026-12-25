import { useEffect, useState } from 'react'
import { horaLegible, horasDelRitmo, resumenRitmo } from '../../shared/ritmo'
import type { CalendarioRed, EstadoRitmo, RedId, Ritmo } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { rico, useTextos } from './idioma'
import { Logo } from './Logos'
import { claveDestino } from './Redes'
import { emitir, escuchar } from './senales'
import './Ritmos.css'

const NOMBRE: Record<RedId, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube'
}

/**
 * En «Mis videos»: a qué ritmo salen los videos. Cada destino tiene el suyo: cada cuenta de TikTok el suyo (si no
 * tiene, el de la red), Instagram el de la red (`server/redes/`); YouTube el suyo (`server/youtube.ts`). Guardarlo vale
 * para lo que programes después. Lo que ya tiene hora pasa al ritmo nuevo solo con «Pasar al ritmo nuevo», que pide
 * confirmación: es una decisión aparte, no un efecto de guardar.
 */
export function Ritmos() {
  const t = useTextos('redes').ritmo
  const [hay, setHay] = useState<Record<string, boolean>>({})
  const ver = (base: string) => (si: boolean) => setHay((h) => ({ ...h, [base]: si }))
  return (
    <div className="ritmos">
      <RitmosRedes onAlguna={ver('/api/redes')} />
      <RitmoDe
        base="/api/youtube"
        titulo="YouTube"
        logos={['youtube']}
        evento="youtube"
        onConectada={ver('/api/youtube')}
      />
      {Object.keys(hay).length === 2 && !hay['/api/redes'] && !hay['/api/youtube'] && (
        <p className="muted small">{t.conecta}</p>
      )}
    </div>
  )
}

/** Un ritmo por cada destino conectado (cada cuenta de TikTok, Instagram): los de `/api/redes/calendario`. */
function RitmosRedes({ onAlguna }: { onAlguna(si: boolean): void }) {
  const t = useTextos('redes')
  const [destinos, setDestinos] = useState<CalendarioRed[] | null>(null)
  const leer = () => api<CalendarioRed[]>('/api/redes/calendario').then(setDestinos, () => setDestinos([]))
  useEffect(() => {
    void leer()
    const dejarRedes = escuchar('redes', leer)
    const dejarReleer = escuchar('redes-releer', leer)
    return () => (dejarRedes(), dejarReleer())
  }, [])
  useEffect(() => {
    if (destinos) onAlguna(destinos.length > 0)
  }, [destinos])
  // La entrada `posts` de Facebook es su segundo calendario (los posts tienen su ritmo): el editor de abajo ya la cubre.
  // El `youtube` del calendario es el de los Shorts; el de los videos largos es el `/api/youtube` de abajo, y se nombra
  // aparte para que no haya dos «YouTube» iguales.
  return (destinos ?? [])
    .filter((d) => !d.posts)
    .map((d) => (
      <div key={claveDestino(d)} className="ritmo-grupo">
        <RitmoDe
          base="/api/redes"
          d={claveDestino(d)}
          titulo={d.red === 'youtube' ? 'YouTube Shorts' : d.nombre ? `${NOMBRE[d.red]} ${d.nombre}` : NOMBRE[d.red]}
          logos={[d.red]}
          evento="redes-releer"
          onConectada={() => {}}
        />
        {/* Facebook mezcla videos y posts: cada tipo tiene su ritmo (los posts viven en la nube y no se reacomodan). */}
        {d.red === 'facebook' && (
          <RitmoDe
            base="/api/redes"
            d={claveDestino(d)}
            posts
            titulo={t.dePosts(d.nombre ?? 'Facebook')}
            logos={['facebook']}
            evento="redes-releer"
            onConectada={() => {}}
          />
        )}
      </div>
    ))
}

const hoy = () => new Date().toLocaleDateString('sv')

/** El ritmo de un destino (`d`, la llave de `claveDestino`; sin ella, el de toda la API): los campos, «Guardar» y, si lo programado va con otro ritmo, «Pasar al ritmo nuevo». */
function RitmoDe(props: {
  base: string
  titulo: string
  logos: string[]
  evento: 'youtube' | 'redes-releer'
  d?: string
  posts?: boolean
  onConectada(si: boolean): void
}) {
  const t = useTextos('redes').ritmo
  const base = useTextos('base')
  const [estado, setEstado] = useState<EstadoRitmo | null>(null)
  const [form, setForm] = useState<Ritmo | null>(null)
  const [error, setError] = useState('')
  /** Cuántas cambiaron de hora al pasar al ritmo nuevo. */
  const [hecho, setHecho] = useState<number | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const d = `${props.d ? `?d=${encodeURIComponent(props.d)}` : ''}${props.posts ? `${props.d ? '&' : '?'}posts=1` : ''}`
  const recibir = (r: EstadoRitmo) => (setEstado(r), setForm(r.ritmo))
  useEffect(() => {
    api<EstadoRitmo>(`${props.base}/ritmo${d}`).then(
      (r) => (recibir(r), props.onConectada(r.conectada)),
      () => props.onConectada(false)
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.base, props.d])
  if (!estado?.conectada || !form) return null

  const cambiado = JSON.stringify(form) !== JSON.stringify(estado.ritmo)
  function poner(cambio: Partial<Ritmo>) {
    // Al pasar a «cada 2 días» o más, se empieza a contar hoy.
    if (cambio.cadaDias && cambio.cadaDias > 1 && form!.cadaDias === 1) cambio.inicio = hoy()
    setForm({ ...form!, ...cambio })
    setError('')
    setHecho(null)
  }
  function guardar() {
    setGuardando(true)
    api<EstadoRitmo>(`${props.base}/ritmo`, {
      ...form,
      ...(props.d ? { d: props.d } : {}),
      ...(props.posts ? { posts: true } : {})
    })
      .then(recibir, (e) => setError(e.message))
      .finally(() => setGuardando(false))
  }
  async function pasar() {
    const r = await api<EstadoRitmo & { movidas: number }>(`${props.base}/reacomodar`, props.d ? { d: props.d } : {})
    recibir(r)
    setHecho(r.movidas)
    emitir(props.evento)
  }
  const numero = (v: string) => Math.round(Number(v))

  return (
    <div className="ritmo">
      <div className="ritmo-cabeza">
        {props.logos.map((l) => (
          <Logo key={l} de={l} chico />
        ))}
        <strong>{props.titulo}</strong>
        <span className="muted">{t.ahora(resumenRitmo(estado.ritmo))}</span>
      </div>
      <div className="ritmo-campos">
        {rico(t.campos(form.porDia, form.cadaDias, !!props.posts), {
          porDia: () => (
            <input
              type="number"
              min={1}
              max={24}
              aria-label={t.porDia}
              value={form.porDia}
              onChange={(e) => poner({ porDia: numero(e.target.value) })}
            />
          ),
          cadaDias: () => (
            <input
              type="number"
              min={1}
              max={30}
              aria-label={t.cadaDias}
              value={form.cadaDias}
              onChange={(e) => poner({ cadaDias: numero(e.target.value) })}
            />
          ),
          inicio: () => (
            <input
              type="date"
              aria-label={t.primerDia}
              value={form.inicio}
              onChange={(e) => poner({ inicio: e.target.value })}
            />
          ),
          desde: () => (
            <input
              type="time"
              aria-label={t.horaPrimero}
              value={form.desde}
              onChange={(e) => poner({ desde: e.target.value })}
            />
          ),
          cadaMin: () => (
            <input
              type="number"
              min={5}
              max={720}
              step={5}
              aria-label={t.minutos}
              value={form.cadaMin}
              onChange={(e) => poner({ cadaMin: numero(e.target.value) })}
            />
          )
        })}
        {cambiado && (
          <button className="primary" disabled={guardando} onClick={guardar}>
            {base.guardar}
          </button>
        )}
      </div>
      {cambiado && form.porDia > 0 && <p className="muted small">{t.salen(horasDelRitmo(form).map(horaLegible))}</p>}
      {error && <p className="bad small">{error}</p>}
      {!cambiado && estado.cambian > 0 && (
        <div className="ritmo-aviso">
          <span>{t.cambian(estado.cambian)}</span>
          <button className="primary" onClick={() => setConfirmar(true)}>
            {t.pasar}
          </button>
        </div>
      )}
      {!cambiado && estado.fijas > 0 && <p className="muted small">{t.fijas(estado.fijas)}</p>}
      {hecho !== null && <p className="ritmo-hecho small">{t.movidas(hecho)}</p>}
      {confirmar && (
        <Confirm
          title={t.pasarTitulo(props.titulo)}
          action={t.pasar}
          onConfirm={pasar}
          onClose={() => setConfirmar(false)}
        >
          <p>{t.pasarAyuda(estado.cambian, resumenRitmo(estado.ritmo))}</p>
          <p className="muted">
            {t.noSeRepite}
            {estado.fijas > 0 && ` ${t.fijasQuedan(estado.fijas)}`}
          </p>
        </Confirm>
      )}
    </div>
  )
}
