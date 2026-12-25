import { useEffect, useState, type ReactNode } from 'react'
import { SE_ELIGE } from '../../shared/venta'
import { Dialogo } from './Dialogo'
import { Icono } from './Iconos'
import { rico, useTextos } from './idioma'
import { Logo } from './Logos'
import { OpcionesIdioma } from './OpcionesIdioma'
import { CuentaChatGPT, CuentaClaude, CuentaOpenCode, Requisitos } from './Opciones'
import { emitir, escuchar } from './senales'
import { recordado, recordar } from './recordado'
import './Bienvenida.css'

const VISTA = 'bienvenida'

/** Todos los agentes, según haya que pagar para usarlos. Los del rango gratis no son gratis: su uso gratis tiene límites. */
const OPCIONES = [
  {
    id: 'dePaga',
    agentes: [
      ['claude', 'Claude'],
      ['codex', 'ChatGPT'],
      ['deepseek', 'DeepSeek'],
      ['gemini', 'Gemini'],
      ['cursor', 'Cursor'],
      ['muse', 'Muse Code'],
      ['pi', 'Pi']
    ]
  },
  {
    id: 'gratis',
    agentes: [
      ['opencode', 'OpenCode'],
      ['antigravity', 'Antigravity'],
      ['grok', 'Grok'],
      ['devin', 'Devin']
    ]
  }
] as const

/** Opciones la vuelve a abrir. */
export const abrirBienvenida = () => emitir('bienvenida')
/** Si la primera bienvenida aún no se cerró: lo que quiera salir al abrir Hermit (`Novedades.tsx`) espera a que no esté. */
export const bienvenidaPendiente = () => {
  try {
    return !localStorage.getItem(VISTA)
  } catch {
    return false
  }
}

/**
 * La bienvenida: sale la primera vez que se abre Hermit y luego desde Opciones. Dice qué hace, qué hace falta (con lo
 * que falta a la vista, para hacerlo ahí mismo), cómo va un video, cuánto tarda y qué cuesta.
 */
export function Bienvenida({ version = '' }: { version?: string }) {
  const { bienvenida: t } = useTextos('marco')
  const [abierta, setAbierta] = useState(() => !recordado(VISTA))
  const [claude, setClaude] = useState<boolean>()
  const [chatgpt, setChatgpt] = useState<boolean>()
  const [opencode, setOpencode] = useState<boolean>()
  const [listo, setListo] = useState<boolean>()
  // En la app instalada en Windows: si Hermit está anclada a la barra de tareas. `null`, aquí no se ofrece.
  const [anclada, setAnclada] = useState<boolean | null>(null)
  const [anclando, setAnclando] = useState(false)
  const [sinPermiso, setSinPermiso] = useState(false)

  useEffect(() => {
    return escuchar('bienvenida', () => setAbierta(true))
  }, [])
  useEffect(() => {
    if (abierta) void window.hermit?.anclada().then(setAnclada, () => {})
  }, [abierta])

  /** Windows pregunta en su ventana; si no deja pedirlo, se dice cómo hacerlo a mano. */
  async function anclar() {
    setAnclando(true)
    const r = await window.hermit!.anclar().catch(() => 'windows' as const)
    setAnclando(false)
    if (r === 'anclada') setAnclada(true)
    setSinPermiso(r === 'windows')
  }

  function cerrar() {
    recordar(VISTA, '1')
    setAbierta(false)
  }

  if (!abierta) return null
  return (
    <Dialogo titulo={t.titulo} clase="bienvenida" onCerrar={cerrar}>
      <div className="bien-grid">
        <aside className="bien-marca">
          <img src="/icon.svg" alt="" />
          <h2>{t.saludo}</h2>
          <p>{t.que}</p>
          {version && <span className="bien-version">Hermit {version}</span>}
          <div className="bien-puntos">
            <span className="bien-punto">
              <Icono de="play" /> {t.puntoEstilo}
            </span>
            <span className="bien-punto">
              <Icono de="microfono" /> {t.puntoVoz}
            </span>
            <span className="bien-punto">
              <Icono de="usuario" /> {t.puntoPlan}
            </span>
          </div>
        </aside>

        <div className="bien-pasos">
          {/* Lo primero: quien no entiende este idioma lo cambia antes de leer lo demás. */}
          {SE_ELIGE && <OpcionesIdioma />}
          {/* Con uno basta. Con ChatGPT, además, hace las imágenes de los videos. */}
          <Paso n={1} titulo={t.agente} hecho={claude || chatgpt || opencode}>
            {t.agenteAyuda}
            {OPCIONES.map(({ id: grupo, agentes }) => (
              <div className="opcion" key={grupo}>
                <b>{t[grupo]}</b>
                <div>
                  <ul>
                    {agentes.map(([id, nombre]) => (
                      <li key={id}>
                        <Logo de={id} nombre={nombre} chico />
                        {nombre}
                      </li>
                    ))}
                  </ul>
                  {grupo === 'gratis' && <p>{t.gratisAyuda}</p>}
                </div>
              </div>
            ))}
            <CuentaClaude onFalta={(falta) => setClaude(falta === undefined ? undefined : !falta)} />
            <CuentaChatGPT onFalta={(falta) => setChatgpt(falta === undefined ? undefined : !falta)} />
            <CuentaOpenCode aviso onFalta={(falta) => setOpencode(falta === undefined ? undefined : !falta)} />
          </Paso>
          <Paso n={2} titulo={t.computadora} hecho={listo}>
            {t.computadoraAyuda}
            <Requisitos onListo={setListo} />
          </Paso>
          {anclada !== null && (
            <Paso n={3} titulo={t.aMano} hecho={anclada}>
              {anclada ? t.anclada : t.sinAnclar}
              {!anclada && (
                <div className="anclar">
                  <button className="boton" disabled={anclando} onClick={() => void anclar()}>
                    {anclando ? t.anclando : t.anclar}
                  </button>
                  {sinPermiso && <p className="small">{t.sinPermiso}</p>}
                </div>
              )}
            </Paso>
          )}
          <Paso n={anclada === null ? 3 : 4} titulo={t.primerVideo}>
            {rico(t.primerVideoAyuda, { b: (x) => <b>{x}</b> })}
          </Paso>
          <Paso n={anclada === null ? 4 : 5} titulo={t.gasto}>
            {t.gastoAyuda}
          </Paso>
        </div>
      </div>

      <div className="modal-actions">
        <button className="primary" autoFocus onClick={cerrar}>
          {t.empezar}
        </button>
      </div>
    </Dialogo>
  )
}

/** Un paso, con su número o, si ya está hecho, una palomita. */
function Paso({ n, titulo, hecho, children }: { n: number; titulo: string; hecho?: boolean; children: ReactNode }) {
  return (
    <section className={`paso${hecho ? ' hecho' : ''}`}>
      <span className="paso-n">{hecho ? <Icono de="palomita" /> : n}</span>
      <div className="paso-cuerpo">
        <strong>{titulo}</strong>
        <div className="paso-texto">{children}</div>
      </div>
    </section>
  )
}
