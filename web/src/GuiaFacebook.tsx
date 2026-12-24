import { useEffect, useState } from 'react'
import { api } from './api.ts'
import { Icono, type NombreIcono } from './Iconos.tsx'

/**
 * La guía para conectar Facebook, paso a paso: crear la app en Meta for Developers, registrar la dirección de
 * retorno de la nube del usuario, copiar sus llaves y conectar. Cada paso enlaza a la pantalla real de Meta; la
 * dirección de retorno y el App ID salen de `/api/redes/facebook/app`, así que son los de ESE usuario.
 */

interface Paso {
  icono: NombreIcono
  titulo: string
  lineas: string[]
  /** Una dirección de código entre línea y línea (la de retorno de OAuth). */
  codigo?: string
  tabla?: { permiso: string; hace: string }[]
  nota?: string
  url?: string
  urlTexto?: string
}

function pasos(cfg: { redirect: string; id: string | null }): Paso[] {
  const app = cfg.id ? `https://developers.facebook.com/apps/${cfg.id}` : 'https://developers.facebook.com/apps/'
  return [
    {
      icono: 'cubo',
      titulo: 'Tu nube de Cloudflare',
      lineas: [
        'Hermit publica desde tu propia nube de Cloudflare (un Worker gratis en tu cuenta): los videos y la vuelta del inicio de sesión de Facebook pasan por ella, aunque esta computadora esté apagada.',
        'En esta misma tarjeta, cuando falte, pulsa «Mostrar cómo montar la nube» y pega un token de Cloudflare con permisos de Workers y R2. Se hace una sola vez.',
        'La dirección de retorno del paso 5 sale de esta nube: sin ella no hay URL que registrar en Meta.'
      ],
      nota: 'Si ya montaste la nube para Instagram, no hay que repetirlo: es la misma para todas las redes.',
      url: 'https://dash.cloudflare.com/profile/api-tokens',
      urlTexto: 'Crear el token en Cloudflare'
    },
    {
      icono: 'globo',
      titulo: 'Entrar a Meta for Developers',
      lineas: [
        'Abre Meta for Developers e inicia sesión con la cuenta de Facebook que administra tu página.',
        'Todavía no configures nada: primero creamos la aplicación desde Meta.'
      ],
      nota: 'De preferencia usa la misma cuenta que administra la página que vas a publicar: es la que autorizará el acceso en Hermit.',
      url: 'https://developers.facebook.com/',
      urlTexto: 'Abrir Meta for Developers'
    },
    {
      icono: 'ajustes',
      titulo: 'Crear la app',
      lineas: [
        'En «Mis aplicaciones» pulsa «Crear app».',
        'Elige el caso de uso «Administrar todos los aspectos de tu página» (Manage everything on your Page). Es el correcto: trae los permisos de página y permite publicar la app con verificación individual.',
        'NO elijas «Otros» (esa app legacy no trae los permisos de página) ni vincules negocios o portafolios al crearla.'
      ],
      nota: 'La web de Meta puede verse en inglés o español; es el mismo caso de uso. Sin vincular portafolios, la app se puede publicar después con verificación individual (solo tu documento, sin empresa).',
      url: 'https://developers.facebook.com/apps/creation/',
      urlTexto: 'Crear una app'
    },
    {
      icono: 'flecha',
      titulo: 'Agregar Facebook Login',
      lineas: [
        'En los casos de uso, Meta ya incluye el producto «Inicio de sesión con Facebook» (Facebook Login). Si no aparece, agrégalo desde el catálogo de productos.',
        'Activa la opción «Inicio de sesión de OAuth web» en su configuración.',
        'Con este producto, la cuenta puede autorizarse desde Hermit.'
      ],
      nota: 'Sin este producto no aparece el flujo de conexión ni el botón «Conectar».',
      url: `${app}/use_cases/`,
      urlTexto: 'Abrir los casos de uso'
    },
    {
      icono: 'documento',
      titulo: 'Configuración básica',
      lineas: [
        'Entra a «Configuración → Información básica» de la app.',
        '«Dominios de la app»: si tienes web o página, su dominio (sin https:// ni rutas); si no, puedes dejarlo vacío — el inicio de sesión de Hermit no lo usa.',
        '«URL de la política de privacidad»: Meta la exige para publicar la app; usa la de tu proyecto.',
        '«Identificador de la app» (App ID): cópialo.',
        '«Clave secreta de la app» (App Secret): aparece oculta tras «Mostrar»; cópiala y pégala en Hermit junto al App ID, en el formulario de esta misma tarjeta (puedes volver a mostrarla en Meta cuando quieras, pero trátala como una contraseña).'
      ],
      nota: 'El App Secret es una contraseña: se guarda en las variables de tu usuario, nunca en el navegador ni en la guía.',
      url: `${app}/settings/`,
      urlTexto: 'Abrir la información básica'
    },
    {
      icono: 'ajustes',
      titulo: 'Dirección de retorno OAuth',
      lineas: [
        'En la configuración de Facebook Login agrega la URL válida de redireccionamiento de OAuth:',
        'Debe coincidir exactamente con la que usa Hermit; si difiere, Facebook rechaza la conexión.',
        'Meta no acepta http://localhost en una app publicada: por eso la vuelta pasa por tu nube de Hermit y de ahí llega a esta computadora.'
      ],
      ...(cfg.redirect ? { codigo: cfg.redirect } : {}),
      nota: cfg.redirect ? undefined : 'Primero monta tu nube en esta misma sección: la dirección sale de ella.',
      url: `${app}/fb-login/settings/`,
      urlTexto: 'Abrir la configuración de Facebook Login'
    },
    {
      icono: 'escudo',
      titulo: 'Activar los permisos',
      lineas: [
        'En «Casos de uso → Administrar páginas → Permisos y funciones», activa estos permisos:',
        'Además activa pages_read_user_content (el caso de uso la exige: si falta, el login falla con «Invalid Scopes»).',
        'Activa también business_management: desde la API v19+, las páginas que pertenecen a un Portafolio/negocio solo se devuelven si la app pide este permiso. Sin él, esas páginas NO aparecen al conectar.'
      ],
      tabla: [
        { permiso: 'pages_show_list', hace: 'Ver la lista de páginas de la cuenta conectada.' },
        { permiso: 'pages_manage_posts', hace: 'Publicar posts y videos programados.' },
        { permiso: 'pages_read_engagement', hace: 'Leer comentarios, reacciones y métricas de tus páginas.' },
        { permiso: 'pages_manage_engagement', hace: 'Responder y ocultar comentarios desde Hermit.' },
        {
          permiso: 'business_management',
          hace: 'Obligatorio si una página pertenece a un negocio: sin él, esa página no se lista.'
        },
        { permiso: 'pages_read_user_content', hace: 'Requisito del caso de uso: actívala o el login falla.' }
      ],
      nota: 'En modo desarrollo los permisos funcionan con cuentas que tienen rol en la app (la tuya) y administradores de la página: business_management basta con tu rol, sin App Review.',
      url: 'https://developers.facebook.com/docs/permissions/reference',
      urlTexto: 'Referencia de permisos de Meta'
    },
    {
      icono: 'campana',
      titulo: 'Comentarios: no hace falta webhook',
      lineas: [
        'Los comentarios de tus posts los trae Hermit solo: la nube de tu usuario los lee de la API de Meta cada 30 minutos y los guarda.',
        'Por eso NO necesitas configurar el producto Webhooks ni suscripciones: es lo único de la guía del otro sistema que aquí no aplica.',
        'Si quieres leerlos antes, el botón «Actualizar» en «Mis publicaciones» revisa tus páginas al momento.'
      ],
      url: 'https://developers.facebook.com/docs/graph-api/webhooks',
      urlTexto: 'Documentación de Webhooks'
    },
    {
      icono: 'palomita',
      titulo: 'Conectar la cuenta',
      lineas: [
        'Vuelve a la tarjeta de Facebook en Opciones → Redes y pulsa «Conectar» (o «Reconectar»).',
        'Se abrirá la ventana de Facebook: revisa los permisos y pulsa Continuar.',
        'Si tus páginas pertenecen a un negocio (Portafolio), Meta pide además autorizar el negocio en esa misma ventana: acéptalo, o esas páginas no aparecerán.',
        'Hermit guarda el token (válido ~60 días) y lo renueva; si expira, «Reconectar» lo actualiza.'
      ],
      nota: 'Si ya conectaste antes sin autorizar el negocio, Meta no vuelve a preguntarlo: Hermit reconecta con auth_type=rerequest. Si aun así no aparece, en la ventana de Facebook usa «Editar configuraciones previas».',
      url: `${app}/`,
      urlTexto: 'Abrir el panel de tu app'
    },
    {
      icono: 'informacion',
      titulo: 'Desarrollo o publicada',
      lineas: [
        'Con la app En desarrollo, las publicaciones solo las ven la cuenta con rol en la app (la tuya) y los administradores de la página.',
        'Para que todos vean los posts: publica la app (botón «Publicar» del panel superior). Solo la puede publicar una app creada con el caso de uso del paso 2.',
        'Para publicarla necesitas una verificación de identidad: individual (solo tu documento, sin empresa) o de negocio.'
      ],
      nota: 'Si al publicar te exige verificación de negocio, asegúrate de haber creado la app sin portafolio y usa la verificación individual.',
      url: `${app}/`,
      urlTexto: 'Abrir el panel de tu app'
    },
    {
      icono: 'palomita',
      titulo: '¡Cuenta conectada!',
      lineas: [
        'Verás la cuenta conectada y el listado de sus páginas en esta tarjeta.',
        'Si la cuenta aún no tiene páginas o quieres otra, créala desde Facebook y vuelve a pulsar «Reconectar» para traerla.',
        'Ya puedes programar videos y publicaciones, y responder los comentarios de «Mis publicaciones».'
      ],
      url: 'https://www.facebook.com/pages/creation/',
      urlTexto: 'Crear una página de Facebook'
    }
  ]
}

export function GuiaFacebook({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [actual, setActual] = useState(0)
  const [cfg, setCfg] = useState<{ redirect: string; id: string | null } | null>(null)

  useEffect(() => {
    if (!open) return
    setActual(0)
    api<{ redirect?: string | null; id?: string | null }>('/api/redes/facebook/app')
      .then((r) => setCfg({ redirect: r.redirect ?? '', id: r.id ?? null }))
      .catch(() => setCfg({ redirect: '', id: null }))
  }, [open])

  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open, onClose])

  if (!open) return null
  const lista = pasos(cfg ?? { redirect: '', id: null })
  const paso = lista[Math.min(actual, lista.length - 1)]
  const ultimo = actual >= lista.length - 1

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal guia-fb"
        role="dialog"
        aria-modal="true"
        aria-label="Conectar Facebook, paso a paso"
        onClick={(e) => e.stopPropagation()}
      >
        <aside className="guia-fb-rail">
          <div className="guia-fb-rail-titulo">
            <strong>Conectar Facebook</strong>
            <span className="muted small">Paso a paso · {lista.length} pasos</span>
          </div>
          <ol className="guia-fb-pasos">
            {lista.map((p, i) => (
              <li key={p.titulo}>
                <button
                  className={`guia-fb-paso${i === actual ? ' on' : ''}${i < actual ? ' hecho' : ''}`}
                  onClick={() => setActual(i)}
                >
                  <span className="guia-fb-paso-n">{i < actual ? <Icono de="palomita" /> : i + 1}</span>
                  <span className="guia-fb-paso-t">
                    <strong>{p.titulo}</strong>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <div className="guia-fb-rail-pie">
            <span className="muted small">
              Paso {actual + 1} de {lista.length}
            </span>
          </div>
        </aside>
        <div className="guia-fb-pagina">
          <div className="guia-fb-cabeza">
            <div className="guia-fb-paso-tit">
              <span className="guia-fb-icono">
                <Icono de={paso.icono} />
              </span>
              <div>
                <h2>{paso.titulo}</h2>
                <p className="muted small">
                  Paso {actual + 1} de {lista.length}
                </p>
              </div>
            </div>
            <button className="boton-ayuda" onClick={onClose} aria-label="Cerrar guía">
              <Icono de="cerrar" />
            </button>
          </div>
          <div className="guia-fb-cuerpo">
            <ul className="guia">
              {paso.lineas.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
            {paso.codigo && <code className="guia-fb-codigo">{paso.codigo}</code>}
            {paso.tabla && (
              <table className="guia-fb-tabla">
                <tbody>
                  {paso.tabla.map((p) => (
                    <tr key={p.permiso}>
                      <td>
                        <code>{p.permiso}</code>
                      </td>
                      <td>{p.hace}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {paso.nota && <p className="guia-fb-nota small">{paso.nota}</p>}
          </div>
          <div className="guia-fb-pie">
            <button className="ghost" disabled={actual === 0} onClick={() => setActual(Math.max(0, actual - 1))}>
              <Icono de="atras" /> Anterior
            </button>
            <div className="guia-fb-pie-acciones">
              {paso.url && (
                <a className="ghost" href={paso.url} target="_blank" rel="noreferrer">
                  {paso.urlTexto ?? 'Abrir'} <Icono de="fuera" />
                </a>
              )}
              <button className="primary" onClick={() => (ultimo ? onClose() : setActual(actual + 1))}>
                {ultimo ? 'Listo' : 'Siguiente'} <Icono de={ultimo ? 'palomita' : 'siguiente'} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
