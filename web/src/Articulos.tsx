import { type InputHTMLAttributes, useEffect, useState } from 'react'
import type { ArticulosConfig } from '../../shared/types'
import { api } from './api'
import { Icono } from './Iconos'
import { Segmento } from './Segmento'

/** El estado que se ve en la fila: el host de la API, o que falta conectarla. */
const host = (url?: string) => {
  try {
    return url ? new URL(url).host : ''
  } catch {
    return url ?? ''
  }
}

/**
 * Opciones → Artículos: la conexión con el blog donde publica la card «Artículos» — su API, su llave y, si la tiene,
 * su Cloudinary para la portada. Se guarda en `data/articulos.json` y la lee `skills/articulo-blog/scripts/publicar.mjs`.
 */
/** Solo strings no vacíos de un objeto JSON, para headers y rutas de respuesta. */
function soloTextos(o: unknown, claves?: string[]): Record<string, string> {
  const r: Record<string, string> = {}
  if (o && typeof o === 'object' && !Array.isArray(o))
    for (const [k, v] of Object.entries(o).slice(0, 15)) {
      if (claves && !claves.includes(k)) continue
      const valor = typeof v === 'string' ? v.trim() : ''
      if (k.trim() && valor) r[k.trim()] = valor
    }
  return r
}

/** La plantilla guardada, como objeto para el editor: los marcadores `{{x}}` quedan como texto entre comillas. */
function cuerpoDePlantilla(p: string): unknown {
  try {
    return JSON.parse(p)
  } catch {
    // Plantillas antiguas con marcadores sin comillas (`"title": {{title}}`): los entrecomilla y reintenta.
    const norm = p
      .replace(/\{\{\s*[\w-]+\s*\}\}/g, (m) => `"${m}"`)
      .replace(/""(\{\{\s*[\w-]+\s*\}\})""/g, '"$1"')
    try {
      return JSON.parse(norm)
    } catch {
      return undefined
    }
  }
}

/** El objeto JSON de «Ajustes avanzados» que se muestra en el editor, armado desde la config guardada. */
function avanzadoDe(c: ArticulosConfig): Record<string, unknown> {
  const o: Record<string, unknown> = {}
  if (c.method) o.metodo = c.method
  if (c.plantilla?.trim()) {
    const cuerpo = cuerpoDePlantilla(c.plantilla)
    // Si no se puede leer como JSON, se muestra el texto crudo para no perderlo al guardar.
    o.cuerpo = cuerpo !== undefined ? cuerpo : c.plantilla
  }
  const respuesta = soloTextos(c.respuesta, ['ok', 'id', 'slug'])
  if (Object.keys(respuesta).length) o.respuesta = respuesta
  const estados = soloTextos(c.estados, ['borrador', 'publicado'])
  if (Object.keys(estados).length) o.estados = estados
  if (c.categoryId !== undefined) o.categoria = c.categoryId
  return o
}

const EJEMPLO_AVANZADO = `{
  "metodo": "POST",
  "cuerpo": {
    "title": "{{title}}",
    "slug": "{{slug}}",
    "excerpt": "{{excerpt}}",
    "content": "{{content}}",
    "cover": "{{cover}}",
    "categoryId": "{{categoryId}}",
    "status": "{{estado}}",
    "tags": "{{tags}}"
  },
  "respuesta": { "ok": "success", "id": "id", "slug": "slug" },
  "estados": { "borrador": "DRAFT", "publicado": "PUBLISHED" },
  "categoria": 1
}`

/** Los datos del artículo que el formulario ofrece como marcador (más cualquier campo extra a mano). */
const MARCADORES = ['title', 'slug', 'excerpt', 'content', 'cover', 'tags', 'categoryId', 'estado']

/** Una fila del cuerpo: `campo` es el nombre en la API; `dato` el marcador del artículo; `valor` un literal fijo que gana sobre el marcador. */
type FilaCuerpo = { nombre: string; marcador: string; fijo: string }

/** El formato clásico, como filas del formulario cuando aún no hay plantilla propia. */
const FILAS_CLASICAS: FilaCuerpo[] = [
  { nombre: 'title', marcador: 'title', fijo: '' },
  { nombre: 'slug', marcador: 'slug', fijo: '' },
  { nombre: 'excerpt', marcador: 'excerpt', fijo: '' },
  { nombre: 'content', marcador: 'content', fijo: '' },
  { nombre: 'cover', marcador: 'cover', fijo: '' },
  { nombre: 'categoryId', marcador: 'categoryId', fijo: '' },
  { nombre: 'status', marcador: 'estado', fijo: '' },
  { nombre: 'tags', marcador: 'tags', fijo: '' }
]

/** El valor fijo de una fila: número, booleano u objeto si el texto lo es; si no, texto. */
function valorFijo(v: string): unknown {
  const t = v.trim()
  try {
    return JSON.parse(t)
  } catch {
    return t
  }
}

export function ArticulosOpciones() {
  const [config, setConfig] = useState<ArticulosConfig | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [d, setD] = useState({ apiUrl: '', apiKey: '', authHeader: '', endpoint: '', status: 'DRAFT' as 'DRAFT' | 'PUBLISHED', avanzado: '', cloudName: '', cloudKey: '', cloudSecret: '', folder: '' })
  const [ver, setVer] = useState<Record<string, boolean>>({})
  const [avanzado, setAvanzado] = useState(false)
  const [pestana, setPestana] = useState<'form' | 'json'>('form')
  const [extras, setExtras] = useState<{ n: string; v: string }[]>([])
  // La fila nueva del cuerpo: vive fuera del JSON hasta que tenga nombre y dato, y ahí pasa a formar parte de él.
  const [filaNueva, setFilaNueva] = useState<FilaCuerpo | null>(null)
  const [probando, setProbando] = useState(false)
  const [prueba, setPrueba] = useState<{ ok: boolean; texto: string } | null>(null)
  // Marcadores «depuestos» por un valor fijo: el JSON solo guarda uno u otro, así que el marcador se recuerda aquí
  // mientras el fijo esté puesto y vuelve a la fila si el fijo se vacía.
  const [marcadores, setMarcadores] = useState<Record<string, string>>({})

  /** Llena el formulario con la config que devuelve el servidor (al cargar y tras guardar). */
  const llenar = (c: ArticulosConfig) => {
    setConfig(c)
    const av = avanzadoDe(c)
    setD({
      apiUrl: c.apiUrl ?? '',
      apiKey: c.apiKey ?? '',
      authHeader: c.authHeader ?? '',
      endpoint: c.endpoint ?? '',
      status: c.status ?? 'DRAFT',
      avanzado: Object.keys(av).length ? JSON.stringify(av, null, 2) : '',
      cloudName: c.cloudinary?.cloudName ?? '',
      cloudKey: c.cloudinary?.apiKey ?? '',
      cloudSecret: c.cloudinary?.apiSecret ?? '',
      folder: c.cloudinary?.folder ?? 'articulos'
    })
    setExtras(Object.entries(c.headers ?? {}).map(([n, v]) => ({ n, v })))
  }

  useEffect(() => {
    api<ArticulosConfig>('/api/articulos/config').then(llenar, (e) => setError(e.message))
  }, [])

  // La prueba vale para los valores de ahora: si cambian, el resultado viejo ya no aplica.
  useEffect(() => setPrueba(null), [d.apiUrl, d.apiKey, d.authHeader, d.endpoint, extras])

  /** Pregunta al servidor si la conexión del formulario responde, sin guardar ni publicar nada. */
  const probar = () => {
    setError('')
    setPrueba(null)
    setProbando(true)
    const dePrueba: Record<string, string> = {}
    for (const { n, v } of extras) {
      const nombre = n.trim()
      const valor = v.trim()
      if (nombre && valor) dePrueba[nombre] = valor
    }
    api<{ ok: boolean; detalle: string }>('/api/articulos/probar', {
      apiUrl: d.apiUrl,
      apiKey: d.apiKey,
      authHeader: d.authHeader.trim() || undefined,
      endpoint: d.endpoint.trim() || undefined,
      headers: Object.keys(dePrueba).length ? dePrueba : undefined
    })
      .then((r) => setPrueba({ ok: r.ok, texto: r.detalle }))
      .catch((e) => setPrueba({ ok: false, texto: e.message }))
      .finally(() => setProbando(false))
  }

  function guardar() {
    setError('')
    // El JSON de ajustes avanzados: un solo objeto con todo lo que la API pida distinto.
    let av: Record<string, unknown> = {}
    const txtAvanzado = d.avanzado.trim()
    if (txtAvanzado) {
      try {
        av = JSON.parse(txtAvanzado)
      } catch {
        setError('El JSON de ajustes avanzados no es válido: revisa comillas y llaves.')
        return
      }
      if (!av || typeof av !== 'object' || Array.isArray(av)) {
        setError('Los ajustes avanzados deben ser un objeto JSON ({ ... }).')
        return
      }
      if (Array.isArray(av.cuerpo)) {
        setError('«cuerpo» debe ser un objeto de campos o texto, no una lista: la lista se perdería al guardar.')
        return
      }
    }
    const metodo = String(av.metodo ?? '').trim().toUpperCase()
    const categoria = av.categoria
    // Headers: los de los inputs mandan; si el JSON trae "headers", quedan debajo como respaldo.
    const deInputs: Record<string, string> = {}
    for (const { n, v } of extras) {
      const nombre = n.trim()
      const valor = v.trim()
      if (nombre && valor) deInputs[nombre] = valor
      else if (nombre || valor) {
        setError('Cada header extra necesita nombre y valor; borra el que esté a medias.')
        return
      }
    }
    const headers = { ...soloTextos(av.headers), ...deInputs }
    const body: ArticulosConfig = {
      apiUrl: d.apiUrl,
      apiKey: d.apiKey,
      authHeader: d.authHeader.trim() || undefined,
      endpoint: d.endpoint || '/api/articles',
      method: metodo === 'POST' || metodo === 'PUT' || metodo === 'PATCH' ? metodo : undefined,
      plantilla: typeof av.cuerpo === 'string' ? av.cuerpo.trim() || undefined : av.cuerpo && typeof av.cuerpo === 'object' && !Array.isArray(av.cuerpo) ? JSON.stringify(av.cuerpo) : undefined,
      respuesta: Object.keys(soloTextos(av.respuesta, ['ok', 'id', 'slug'])).length ? soloTextos(av.respuesta, ['ok', 'id', 'slug']) : undefined,
      estados: Object.keys(soloTextos(av.estados, ['borrador', 'publicado'])).length ? soloTextos(av.estados, ['borrador', 'publicado']) : undefined,
      headers: Object.keys(headers).length ? headers : undefined,
      categoryId: typeof categoria === 'number' && Number.isFinite(categoria) && categoria > 0 ? Math.floor(categoria) : typeof categoria === 'string' && categoria.trim() ? categoria.trim() : undefined,
      status: d.status,
      cloudinary: d.cloudName || d.cloudKey || d.cloudSecret ? { cloudName: d.cloudName, apiKey: d.cloudKey, apiSecret: d.cloudSecret, folder: d.folder || 'articulos' } : undefined
    }
    setOcupado(true)
    api<ArticulosConfig>('/api/articulos/config', body)
      .then((c) => {
        llenar(c)
        setPestana('form')
        setFilaNueva(null)
        setAbierto(false)
      })
      .catch((e) => setError(e.message))
      .finally(() => setOcupado(false))
  }

  const cl = d.cloudName || d.cloudKey || d.cloudSecret
  /** El JSON de ajustes avanzados como objeto; null si el texto no es JSON válido. */
  const avObj = (() => {
    try {
      const o = JSON.parse(d.avanzado.trim() || '{}')
      return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : null
    } catch {
      return null
    }
  })()
  /** Escribe un cambio en el JSON de ajustes; las claves con valor `undefined` se borran. */
  const ponerAv = (cambios: Record<string, unknown>) => {
    if (!avObj) return
    const nuevo = { ...avObj }
    for (const [k, v] of Object.entries(cambios)) {
      if (v === undefined) delete nuevo[k]
      else nuevo[k] = v
    }
    setD({ ...d, avanzado: JSON.stringify(nuevo, null, 2) })
  }
  // El cuerpo como filas campo→dato/valor; lo que no sea texto (números, objetos) se conserva para la pestaña JSON.
  const cuerpo = avObj?.cuerpo
  const cuerpoObj = cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? (cuerpo as Record<string, unknown>) : {}
  const esMarcador = (v: unknown) => typeof v === 'string' && /^\{\{\s*[\w-]+\s*\}\}$/.test(v.trim())
  const filas: FilaCuerpo[] = []
  for (const [nombre, v] of Object.entries(cuerpoObj)) {
    // Un valor que no es texto (número, lista, objeto) se muestra como JSON en «o valor»: si no, el campo desaparecería
    // del formulario en cuanto se escribiera — `valorFijo` lo guarda con su tipo real y `JSON.stringify` lo devuelve.
    if (typeof v === 'string') filas.push(esMarcador(v) ? { nombre, marcador: v.trim().replace(/^\{\{|\}\}$/g, '').trim(), fijo: '' } : { nombre, marcador: marcadores[nombre] ?? '', fijo: v })
    else filas.push({ nombre, marcador: marcadores[nombre] ?? '', fijo: JSON.stringify(v) })
  }
  // Sin plantilla propia se muestran los campos clásicos: editarlos materializa el cuerpo completo.
  const filasBase = avObj?.cuerpo === undefined ? FILAS_CLASICAS : filas
  const ponerFilas = (nuevas: FilaCuerpo[]) => {
    const nuevo: Record<string, unknown> = {}
    const siguientes: Record<string, string> = {}
    for (const f of nuevas) {
      const n = f.nombre.trim()
      if (!n) continue
      const fijo = f.fijo?.trim()
      const m = f.marcador.trim()
      if (fijo) {
        // El valor fijo gana en el JSON, pero el marcador queda recordado en `siguientes` por si el fijo se vacía.
        nuevo[n] = valorFijo(fijo)
        if (m) siguientes[n] = m
      } else if (m) {
        nuevo[n] = `{{${m}}}`
      }
    }
    setMarcadores(siguientes)
    // `{}` explícito si no queda ninguno: así no vuelven a aparecer los campos clásicos.
    ponerAv({ cuerpo: Object.keys(nuevo).length ? nuevo : {} })
  }
  /** Cambia una fila del cuerpo (las guardadas en el JSON y la nueva borrador). */
  const cambiarFila = (i: number, parche: Partial<FilaCuerpo>) => {
    if (i >= filasBase.length) {
      // Es la fila borrador: solo pasa al JSON cuando tiene campo y dato o valor.
      const f = { ...filaNueva!, ...parche }
      if (f.nombre.trim() && (f.marcador.trim() || f.fijo?.trim())) {
        ponerFilas([...filasBase, f])
        setFilaNueva(null)
      } else {
        setFilaNueva(f)
      }
      return
    }
    ponerFilas(filasBase.map((f, j) => (j === i ? { ...f, ...parche } : f)))
  }
  const quitarFila = (i: number) => {
    if (i >= filasBase.length) {
      setFilaNueva(null)
      return
    }
    ponerFilas(filasBase.filter((_, j) => j !== i))
  }
  const filasVista = [...filasBase, ...(filaNueva ? [filaNueva] : [])]
  // Lo que la pestaña JSON muestra: el texto guardado, o el cuerpo clásico armado desde el formulario.
  const avanzadoVista =
    d.avanzado.trim() ||
    (avObj?.cuerpo === undefined ? JSON.stringify({ cuerpo: Object.fromEntries(FILAS_CLASICAS.map((f) => [f.nombre, `{{${f.marcador}}}`])) }, null, 2) : '')
  /** Un campo del formulario; con `secreta`, el input es de contraseña con el ojito para verla. */
  const campo = (nombre: string, valor: string, cambiar: (v: string) => void, extra: InputHTMLAttributes<HTMLInputElement> = {}, clave?: string) => (
    <label className="opcion-fila">
      <span className="muted small" style={{ flex: '0 0 120px' }}>{nombre}</span>
      {clave ? (
        <span className="opcion-clave">
          <input type={ver[clave] ? 'text' : 'password'} value={valor} onChange={(e) => cambiar(e.target.value)} autoComplete="off" spellCheck={false} {...extra} />
          <button type="button" className="ojo" title={ver[clave] ? 'Ocultar' : 'Ver'} aria-label={ver[clave] ? 'Ocultar la llave' : 'Ver la llave'} onClick={() => setVer({ ...ver, [clave]: !ver[clave] })}>
            <Icono de="ojo" />
          </button>
        </span>
      ) : (
        <input value={valor} onChange={(e) => cambiar(e.target.value)} autoComplete="off" spellCheck={false} {...extra} />
      )}
    </label>
  )

  return (
    <div className="item">
      <div className="fila">
        <span className="logo">
          <Icono de="documento" />
        </span>
        <div className="fila-nombre">
          <strong>Tu blog</strong>
          <span>
            {config?.apiUrl
              ? `Los artículos de la card «Artículo para tu blog» se publican en ${host(config.apiUrl)}${config.cloudinary?.cloudName ? ' · con portada automática' : ''}`
              : 'Conecta tu blog para que la card «Artículo para tu blog» escriba y publique directo, sin copiar y pegar.'}
          </span>
        </div>
        {config === null && !error ? (
          <span className="muted small">Mirando…</span>
        ) : (
          <button className={config?.apiUrl ? 'boton' : 'primary'} onClick={() => setAbierto(!abierto)}>
            {config?.apiUrl ? 'Cambiar' : 'Conectar'}
          </button>
        )}
      </div>
      {abierto && (
        <form
          className="fila-extra"
          onSubmit={(e) => {
            // Sin envío implícito: Enter en cualquier input no guarda ni cierra; se guarda con el botón.
            e.preventDefault()
          }}
        >
          {campo('Dirección de tu blog', d.apiUrl, (v) => setD({ ...d, apiUrl: v }), { placeholder: 'https://tublog.com', type: 'url', required: true })}
          {campo('Ruta del endpoint', d.endpoint, (v) => setD({ ...d, endpoint: v }), { placeholder: '/api/articles' })}
          {campo('Nombre del header', d.authHeader, (v) => setD({ ...d, authHeader: v }), { placeholder: 'x-api-key' })}
          {campo('Llave de tu blog', d.apiKey, (v) => setD({ ...d, apiKey: v }), { placeholder: 'El valor de ese header', required: true }, 'apiKey')}
          <p className="muted small">Se envía a <code>dirección + ruta</code> con la llave en el header indicado. Los valores por defecto (<code>/api/articles</code>, <code>x-api-key</code>) sirven para casi todos los blogs.</p>
          <div className="opcion-fila">
            <span className="muted small" style={{ flex: '0 0 120px' }}>Salida por defecto</span>
            <Segmento
              label="Salida por defecto"
              valor={d.status}
              opciones={[
                { id: 'DRAFT', texto: 'Borrador' },
                { id: 'PUBLISHED', texto: 'Publicado' }
              ]}
              onCambio={(id) => setD({ ...d, status: id })}
            />
          </div>
          <button type="button" className="ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setAvanzado(!avanzado)} aria-expanded={avanzado}>
            {avanzado ? '▾' : '▸'} Ajustes avanzados{avanzado ? '' : ' — solo si tu blog los pide'}
          </button>
          {avanzado && (
            <>
              <Segmento
                label="Vista de los ajustes de la API"
                valor={pestana}
                opciones={[
                  { id: 'form', texto: 'Formulario' },
                  { id: 'json', texto: 'JSON' }
                ]}
                onCambio={(id) => setPestana(id as 'form' | 'json')}
              />
              {pestana === 'json' || avObj === null ? (
                <div className="opcion-fila" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <textarea
                    value={avanzadoVista}
                    onChange={(e) => setD({ ...d, avanzado: e.target.value })}
                    rows={14}
                    spellCheck={false}
                    placeholder={EJEMPLO_AVANZADO}
                    style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12, width: '100%', resize: 'vertical' }}
                  />
                  {avObj === null && d.avanzado.trim() ? (
                    <span className="bad small">El JSON no es válido: corrígelo aquí para volver al formulario.</span>
                  ) : (
                    <span className="muted small">
                      Un solo JSON con lo que tu blog pida distinto: <code>metodo</code>, <code>cuerpo</code> (con marcadores como <code>{'"{{title}}"'}</code>), <code>respuesta</code>, <code>estados</code> y <code>categoria</code>. Vacío = formato clásico.
                    </span>
                  )}
                </div>
              ) : (
                <>
                  <div className="opcion-fila">
                    <span className="muted small" style={{ flex: '0 0 120px' }}>Método</span>
                    <Segmento
                      label="Método"
                      valor={String(avObj.metodo ?? 'POST')}
                      opciones={[
                        { id: 'POST', texto: 'POST' },
                        { id: 'PUT', texto: 'PUT' },
                        { id: 'PATCH', texto: 'PATCH' }
                      ]}
                      onCambio={(id) => ponerAv({ metodo: id })}
                    />
                  </div>
                  <div className="opcion-fila" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                    <span className="muted small">Campos del cuerpo</span>
                    {filasVista.map((f, i) => (
                      <span key={i} className="opcion-fila" style={{ gap: 8 }}>
                        <span className="muted small" style={{ flex: '0 0 34px' }}>campo</span>
                        <input value={f.nombre} placeholder="nombre en tu API (ej. title)" title="El nombre del campo que tu API espera recibir" onChange={(e) => cambiarFila(i, { nombre: e.target.value })} spellCheck={false} style={{ flex: 1 }} />
                        <span className="muted small" style={{ flex: '0 0 34px' }}>dato</span>
                        <input value={f.marcador} placeholder="dato del artículo" title="Qué dato del artículo va en ese campo (title, content, tags…)" list="marcadores-articulo" onChange={(e) => cambiarFila(i, { marcador: e.target.value })} spellCheck={false} style={{ flex: 1 }} />
                        <span className="muted small" style={{ flex: '0 0 40px' }}>o valor</span>
                        <input value={f.fijo} placeholder="fijo" title="Un valor fijo que se envía tal cual (gana sobre el dato). Número, texto o JSON: 3, draft, [a,b]" onChange={(e) => cambiarFila(i, { fijo: e.target.value })} spellCheck={false} style={{ flex: 1 }} />
                        <button type="button" className="quitar" title="Quitar este campo" aria-label="Quitar este campo" onClick={() => quitarFila(i)}>
                          <Icono de="cerrar" />
                        </button>
                      </span>
                    ))}
                    <button type="button" className="ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => !filaNueva && setFilaNueva({ nombre: '', marcador: '', fijo: '' })}>
                      + Añadir campo
                    </button>
                    <datalist id="marcadores-articulo">
                      {MARCADORES.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                    <span className="muted small">Llena «dato» para un marcador del artículo, u «o valor» para un literal fijo — si hay valor, gana sobre el dato.</span>
                    {avObj?.cuerpo !== undefined && (typeof cuerpo !== 'object' || cuerpo === null || Array.isArray(cuerpo)) && (
                      <span className="bad small">Este cuerpo no se puede editar en el formulario: cámbialo en la pestaña JSON.</span>
                    )}
                  </div>
                  <div className="opcion-fila" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                    <span className="muted small">Headers extra</span>
                    {extras.map((h, i) => (
                      <span key={i} className="opcion-fila" style={{ gap: 8 }}>
                        <input placeholder="Nombre" value={h.n} onChange={(e) => setExtras(extras.map((x, j) => (j === i ? { ...x, n: e.target.value } : x)))} spellCheck={false} />
                        <input placeholder="Valor" value={h.v} onChange={(e) => setExtras(extras.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} spellCheck={false} />
                        <button type="button" className="quitar" title="Quitar este header" aria-label="Quitar este header" onClick={() => setExtras(extras.filter((_, j) => j !== i))}>
                          <Icono de="cerrar" />
                        </button>
                      </span>
                    ))}
                    <button type="button" className="ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setExtras([...extras, { n: '', v: '' }])}>
                      + Añadir header
                    </button>
                    <span className="muted small">Solo si tu blog pide más headers además del de la llave.</span>
                  </div>
                </>
              )}
              <p className="muted small" style={{ marginTop: 6 }}>
                Cloudinary <span className="muted">(opcional, para que la portada se suba sola)</span>
              </p>
              {campo('Nube', d.cloudName, (v) => setD({ ...d, cloudName: v }), { placeholder: 'cloud-name' })}
              {campo('Llave', d.cloudKey, (v) => setD({ ...d, cloudKey: v }), { placeholder: 'API key' })}
              {campo('Secreto', d.cloudSecret, (v) => setD({ ...d, cloudSecret: v }), { placeholder: 'API secret' }, 'cloudSecret')}
              {campo('Carpeta', d.folder, (v) => setD({ ...d, folder: v }), { placeholder: 'articulos' })}
              <p className="muted small">
                Cloudinary es el servicio que aloja la portada: sin él los artículos salen sin imagen; con él, Hermit la sube sola. Las credenciales están en{' '}
                <a href="https://console.cloudinary.com/settings/api-keys" target="_blank" rel="noopener">
                  tu panel de Cloudinary ↗
                </a>
                .
              </p>
            </>
          )}
          <div className="opcion-fila">
            <button type="button" className="ghost" disabled={probando || ocupado || !d.apiUrl.trim() || !d.apiKey.trim()} onClick={probar}>
              {probando ? 'Probando…' : 'Probar conexión'}
            </button>
            <button type="button" className="primary" disabled={ocupado || !d.apiUrl.trim() || !d.apiKey.trim()} onClick={guardar}>
              {ocupado ? 'Guardando…' : 'Guardar'}
            </button>
            {config?.apiUrl && (
              <button
                type="button"
                className="ghost"
                disabled={ocupado}
                onClick={() => {
                  setOcupado(true)
                  api<ArticulosConfig>('/api/articulos/config', {})
                    .then((c) => {
                      setConfig(c)
                      setD({ apiUrl: '', apiKey: '', authHeader: '', endpoint: '', status: 'DRAFT', avanzado: '', cloudName: '', cloudKey: '', cloudSecret: '', folder: 'articulos' })
                      setExtras([])
                      setPestana('form')
                      setFilaNueva(null)
                      setMarcadores({})
                      setAbierto(false)
                    })
                    .catch((e) => setError(e.message))
                    .finally(() => setOcupado(false))
                }}
              >
                Quitar conexión
              </button>
            )}
            <button type="button" className="ghost" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          </div>
          {!cl && <p className="muted small">Sin Cloudinary los artículos salen sin portada alojada; con ella, la imagen se sube sola.</p>}
          {prueba && <p className={`small ${prueba.ok ? 'ok' : 'bad'}`}>{prueba.texto}</p>}
          {error && <p className="bad small">{error}</p>}
        </form>
      )}
      {error && !abierto && <p className="bad small fila-extra">{error}</p>}
    </div>
  )
}
