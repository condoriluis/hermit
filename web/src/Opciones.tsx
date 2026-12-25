import { type ReactNode, useEffect, useState } from 'react'
import { NAVEGADOR_REDES, type Opciones as Datos } from '../../shared/types'
import { api } from './api'
import { abrirBienvenida } from './Bienvenida'
import { abrirNovedades } from './Novedades'
import { Picker } from './Composer'
import { EspacioDisco } from './Espacio' // espacio en disco
import { TuEquipo } from './Equipo' // tu equipo
import { Icono, type NombreIcono } from './Iconos'
import { SuscripcionOpciones } from './Licencia' // apoyo
import { BotonNavegador } from './Navegador'
import { Logo } from './Logos'
import { RadarOpciones } from './RadarOpciones' // radar
import { ConNavegadorRedes, RedesOpciones } from './Redes' // redes
import { YoutubeOpciones } from './Youtube'
import { ArticulosOpciones } from './Articulos' // el blog de los artículos
import { DictadoAdmin } from './DictadoAdmin' // el dictado con Deepgram, solo el creador
import { FlowOpciones } from './Flow' // Google Flow
import { useVoz, VozOpciones } from './Voz' // voz
import { SE_ELIGE, VENTA } from '../../shared/venta'
import { Musica } from './Musica' // la biblioteca de música de data/musica
import { Grupo } from './OpcionesBase'
import { Agentes, CuentaAgente, CuentaCodex, CuentaOpenCode, OTROS_AGENTES } from './OpcionesCuentas'
import { useRequisitos, Herramientas } from './OpcionesRequisitos'
import { Avisos } from './OpcionesAvisos'
import { OpcionesIdioma } from './OpcionesIdioma'
import { rico, useTextos } from './idioma'
import './Opciones.css'
import { idioma } from '../../shared/idioma'

export {
  CuentaClaude,
  CuentaChatGPT,
  CuentaOpenCode,
  CuentaAgente,
  OTROS_AGENTES,
  useCuentasConectadas,
  sinClaudeDe
} from './OpcionesCuentas'
export { Requisitos } from './OpcionesRequisitos'

/**
 * Opciones: una lista de ajustes por grupos. Cada fila es una cosa: su logo, su nombre y debajo lo que es o cómo está
 * puesta (a veces se abre para cambiarla); a la derecha su estado, verde si está bien, menta si te toca hacer algo, y
 * lo que se puede hacer con ella, en un botón o en un desplegable.
 */
export function Opciones({
  creador,
  onDone,
  seccion: inicial
}: {
  creador: boolean
  onDone(): void
  seccion?: string
}) {
  const [iniciando, setIniciando] = useState(false)
  // El hilo de la página que se conecta (`redes:<cuenta>` en TikTok con varias): el globo abre esa.
  const [hiloIniciando, setHiloIniciando] = useState<string | undefined>()
  const onIniciando = (si: boolean, hilo?: string) => (setIniciando(si), setHiloIniciando(hilo))
  // A la derecha, como en los hilos, el navegador de las redes mientras inicias sesión en él: se abre solo al conectar
  // TikTok, y el globo del título lo enseña o lo esconde.
  return (
    <ConNavegadorRedes puede={iniciando}>
      <Ajustes
        creador={creador}
        seccion={inicial}
        onDone={onDone}
        iniciando={iniciando}
        hiloIniciando={hiloIniciando}
        onIniciando={onIniciando}
      />
    </ConNavegadorRedes>
  )
}

type Seccion =
  | 'redes'
  | 'agentes'
  | 'voz'
  | 'flow'
  | 'articulos'
  | 'llaves'
  | 'dictado'
  | 'musica'
  | 'radar'
  | 'avisos'
  | 'idioma'
  | 'equipo'
  | 'herramientas'
  | 'apoyo'
  | 'ayuda'

function Ajustes({
  creador,
  onDone,
  iniciando,
  hiloIniciando,
  onIniciando,
  seccion: inicial
}: {
  creador: boolean
  onDone(): void
  iniciando: boolean
  hiloIniciando?: string
  onIniciando(si: boolean, hilo?: string): void
  seccion?: string
}) {
  const t = useTextos('opciones')
  const { idioma: nombreIdioma } = useTextos('base')
  const req = useRequisitos(true)
  // Uno para Voz y Google Flow: la cuenta de la voz también genera en Flow, y quitarla en uno la quita en el otro.
  const voz = useVoz()
  const secciones: { id: Seccion; nombre: string; icono: NombreIcono }[] = [
    { id: 'redes', nombre: t.secciones.redes, icono: 'compartir' },
    { id: 'agentes', nombre: t.secciones.agentes, icono: 'usuario' },
    { id: 'voz', nombre: t.secciones.voz, icono: 'microfono' },
    { id: 'flow', nombre: t.secciones.flow, icono: 'play' },
    { id: 'musica', nombre: t.secciones.musica, icono: 'musica' },
    ...(!VENTA || creador
      ? [{ id: 'articulos' as const, nombre: t.secciones.articulos, icono: 'documento' as const }]
      : []),
    ...(!VENTA || creador ? [{ id: 'llaves' as const, nombre: t.secciones.llaves, icono: 'codigo' as const }] : []),
    ...(!VENTA || creador
      ? [{ id: 'dictado' as const, nombre: t.secciones.dictado, icono: 'microfono' as const }]
      : []),
    { id: 'radar', nombre: t.secciones.radar, icono: 'radar' },
    { id: 'avisos', nombre: t.secciones.avisos, icono: 'campana' },
    ...(SE_ELIGE ? [{ id: 'idioma' as const, nombre: nombreIdioma, icono: 'globo' as const }] : []),
    { id: 'equipo', nombre: t.secciones.equipo, icono: 'personas' },
    { id: 'herramientas', nombre: t.secciones.herramientas, icono: 'ajustes' },
    ...(VENTA ? [{ id: 'apoyo' as const, nombre: t.secciones.apoyo, icono: 'estrella' as const }] : []),
    { id: 'ayuda', nombre: t.secciones.ayuda, icono: 'pregunta' }
  ]
  // La sección inicial puede venir del enlace (`#/opciones/flow`); si no existe para este usuario, cae en Redes.
  const [seccion, setSeccion] = useState<Seccion>(
    secciones.some((s) => s.id === inicial) ? (inicial as Seccion) : 'redes'
  )
  return (
    <div className="opciones">
      {/* La página scrollea a todo lo ancho (la barra en el borde); el contenido va centrado con tope. */}
      <div className="opciones-dentro">
        <button className="ghost" onClick={onDone}>
          {t.volver}
        </button>
        <div className="opciones-titulo">
          <h1>{t.titulo}</h1>
          {iniciando && <BotonNavegador hilo={hiloIniciando ?? NAVEGADOR_REDES} trabajando={false} />}
        </div>
        <div className="opciones-cuerpo">
          <nav className="opciones-nav" aria-label={t.seccionesDe}>
            {secciones.map((s) => (
              <button
                key={s.id}
                className={`opciones-nav-item${seccion === s.id ? ' on' : ''}`}
                onClick={() => setSeccion(s.id)}
              >
                <Icono de={s.icono} />
                <span>{s.nombre}</span>
              </button>
            ))}
          </nav>
          <div className="opciones-pantalla">
            {seccion === 'redes' && (
              <>
                {/* Las redes, lo primero: es por donde salen los videos. Cada quien las conecta con sus propias credenciales. */}
                <section className="grupo redes-grupo">
                  <div className="redes-cabeza">
                    <div>
                      <h2>{t.secciones.redes}</h2>
                      <p>{t.redes.intro}</p>
                    </div>
                    <a className="boton" href="#/mis-videos" title={t.redes.programarAyuda}>
                      {t.redes.programar}
                    </a>
                  </div>
                  <div className="panel">
                    <RedesOpciones onIniciando={onIniciando} creador={creador} />
                    <YoutubeOpciones />
                  </div>
                  <p className="grupo-nota">{t.redes.nota}</p>
                </section>
              </>
            )}
            {seccion === 'agentes' && (
              <Grupo titulo={t.secciones.agentes} nota={t.notas.agentes}>
                <Agentes />
                <CuentaCodex />
                <CuentaOpenCode />
                {OTROS_AGENTES.map((p) => (
                  <CuentaAgente key={p} p={p} />
                ))}
              </Grupo>
            )}
            {seccion === 'voz' && (
              <Grupo titulo={t.secciones.voz} nota={t.notas.voz}>
                <VozOpciones voz={voz} />
              </Grupo>
            )}
            {seccion === 'flow' && (
              <Grupo titulo={t.secciones.flow} nota={t.notas.flow}>
                <FlowOpciones voz={voz} />
              </Grupo>
            )}
            {seccion === 'musica' && <Musica />}
            {seccion === 'articulos' && (!VENTA || creador) && (
              <Grupo titulo={t.secciones.articulos} nota={t.notas.articulos}>
                <ArticulosOpciones />
              </Grupo>
            )}
            {/* Solo sirven a Ideas: sin la de YouTube, las recomendaciones van con el canal conectado. */}
            {seccion === 'llaves' && (!VENTA || creador) && (
              <Grupo titulo={t.secciones.llaves}>
                <Llave id="youtube" />
                <Llave id="meta" />
              </Grupo>
            )}
            {seccion === 'dictado' && (!VENTA || creador) && (
              <Grupo titulo={t.secciones.dictado} nota={t.notas.dictado}>
                <DictadoAdmin activa={seccion === 'dictado'} />
              </Grupo>
            )}
            {seccion === 'radar' && (
              <Grupo titulo={t.secciones.radar} nota={t.notas.radar}>
                <RadarOpciones />
              </Grupo>
            )}
            {seccion === 'avisos' && (
              <Grupo titulo={t.secciones.avisos}>
                <Avisos />
              </Grupo>
            )}
            {seccion === 'idioma' && SE_ELIGE && <OpcionesIdioma />}
            {seccion === 'equipo' && (
              <>
                <TuEquipo />
                <EspacioDisco />
              </>
            )}
            {seccion === 'herramientas' && <Herramientas req={req} />}
            {seccion === 'apoyo' && VENTA && (
              <Grupo titulo={t.secciones.apoyo} nota={t.notas.apoyo}>
                <SuscripcionOpciones />
              </Grupo>
            )}
            {seccion === 'ayuda' && (
              <Grupo titulo={t.secciones.ayuda}>
                <div className="item">
                  <div className="fila">
                    <span className="logo">
                      <Icono de="pregunta" />
                    </span>
                    <div className="fila-nombre">
                      <strong>{t.ayuda.bienvenida}</strong>
                      <span>{t.ayuda.bienvenidaDetalle}</span>
                    </div>
                    <button className="boton" onClick={abrirBienvenida}>
                      {t.ayuda.verBienvenida}
                    </button>
                  </div>
                </div>
                <div className="item">
                  <div className="fila">
                    <span className="logo">
                      <Icono de="video" />
                    </span>
                    <div className="fila-nombre">
                      <strong>{t.ayuda.novedades}</strong>
                      <span>{t.ayuda.novedadesDetalle}</span>
                    </div>
                    <button className="boton" onClick={abrirNovedades}>
                      {t.ayuda.verNovedades}
                    </button>
                  </div>
                </div>
              </Grupo>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Las llaves de API que usa Hermit: dónde se saca cada una y a dónde llevan los enlaces de su ayuda (para qué es y cómo
 * se saca, en los textos). `logo`, si no es el de su id.
 */
const LLAVES: Record<
  'youtube' | 'meta',
  { nombre: string; url: string; logo?: string; enlaces: Record<string, string> }
> = {
  youtube: {
    nombre: 'YouTube',
    url: 'https://console.cloud.google.com/apis/credentials',
    enlaces: { cloud: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com' }
  },
  // No es el token de la nube, que publica: este lee, con inicio de sesión con Facebook.
  meta: {
    nombre: 'Instagram (Meta)',
    url: 'https://developers.facebook.com/tools/debug/accesstoken/',
    logo: 'instagram',
    enlaces: {
      apps: 'https://developers.facebook.com/apps/',
      explorador: 'https://developers.facebook.com/tools/explorer/',
      depurador: 'https://developers.facebook.com/tools/debug/accesstoken/'
    }
  }
}

/** Cómo se saca una llave, con sus enlaces y sus saltos de línea. */
const ayudaDe = (ayuda: string, enlaces: Record<string, string>) =>
  rico(ayuda, {
    br: () => <br />,
    ...Object.fromEntries(
      Object.entries(enlaces).map(([marca, url]) => [
        marca,
        (x: ReactNode) => (
          <a href={url} target="_blank" rel="noreferrer">
            {x}
          </a>
        )
      ])
    )
  })

/** Una llave de API. La app no trae ninguna: cada computadora pone la suya, y se prueba antes de guardarla. */
function Llave({ id }: { id: keyof typeof LLAVES }) {
  const t = useTextos('opciones')
  const base = useTextos('base')
  const l = LLAVES[id]
  const [datos, setDatos] = useState<Datos | null>(null)
  const [llave, setLlave] = useState('')
  const [pegando, setPegando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api<Datos>('/api/opciones').then(setDatos, (e) => setError(e.message))
  }, [])

  function guardar(valor: string | null) {
    setOcupado(true)
    setError('')
    api<Datos>(`/api/opciones/${id}`, { llave: valor })
      .then((d) => (setDatos(d), setLlave(''), setPegando(false)))
      .catch((e) => setError(e.message))
      .finally(() => setOcupado(false))
  }

  function elegir(que: string) {
    if (que === 'cambiar') setPegando(true)
    if (que === 'ver') window.open(l.url, '_blank', 'noreferrer')
    if (que === 'quitar') guardar(null)
  }

  // Con el servidor sin reiniciar, aún no sabe de la llave de YouTube: se ve como sin poner.
  const g = datos?.[id]
  // El token de Meta caduca: se avisa una semana antes, como el de la nube en las Redes.
  const caduca = id === 'meta' ? datos?.meta?.caduca : undefined
  const vence =
    caduca && caduca - Date.now() < 7 * 864e5
      ? (caduca < Date.now() ? t.llave.caduco : t.llave.caduca)(
          new Date(caduca).toLocaleDateString(idioma(), { day: 'numeric', month: 'long' })
        )
      : ''
  return (
    <div className="item">
      <div className="fila">
        <Logo de={l.logo ?? id} nombre={l.nombre} />
        <div className="fila-nombre">
          <strong>{l.nombre}</strong>
          <span>{t.llaves[id].para}</span>
        </div>
        {!datos ? (
          <span className="muted small">{error ? '' : t.mirando}</span>
        ) : g ? (
          <Picker
            className="acciones"
            label={<span className="estado mono">…{g.final}</span>}
            value=""
            disabled={ocupado}
            groups={[
              {
                label: t.llave.titulo,
                options: [
                  { value: 'cambiar', label: t.llave.cambiar },
                  { value: 'ver', label: t.llave.ver },
                  { value: 'quitar', label: base.quitar }
                ]
              }
            ]}
            onChange={elegir}
          />
        ) : (
          !pegando && (
            <button className="primary" onClick={() => setPegando(true)}>
              {t.llave.anadir}
            </button>
          )
        )}
      </div>
      {pegando && (
        <form className="fila-extra" onSubmit={(e) => (e.preventDefault(), llave.trim() && guardar(llave))}>
          <div className="opcion-fila">
            <input
              type="password"
              autoFocus
              placeholder={t.llave.pega}
              value={llave}
              onChange={(e) => setLlave(e.target.value)}
              autoComplete="off"
            />
            <button className="primary" disabled={ocupado || !llave.trim()}>
              {ocupado ? t.llave.probando : base.guardar}
            </button>
            <button type="button" className="ghost" onClick={() => (setPegando(false), setLlave(''))}>
              {base.cancelar}
            </button>
          </div>
          <p className="muted small">
            {ayudaDe(t.llaves[id].ayuda, l.enlaces)} {t.llave.dondeQueda}
          </p>
        </form>
      )}
      {vence && !pegando && <p className="bad small fila-extra">{vence}</p>}
      {error && <p className="bad small fila-extra">{error}</p>}
    </div>
  )
}
