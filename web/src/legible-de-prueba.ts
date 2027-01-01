import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Un ejemplo de cada archivo de datos que una etapa de `cards.json` puede enseñar, para `legible.test.ts`. Los que tienen
 * proyecto de prueba salen de él; los demás copian la forma que documenta su skill.
 */
const SERVER = join(import.meta.dirname, '..', '..', 'server')
type Archivos = Record<string, string>
const json = (x: unknown) => JSON.stringify(x, null, 2)

/** Los textos de un proyecto de prueba de `server/`. */
function proyecto(...ruta: string[]): Archivos {
  const dir = join(SERVER, ...ruta)
  if (!existsSync(dir)) throw new Error(`Falta el proyecto de prueba ${dir}`)
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => /\.(json|md)$/.test(f) && !/LEEME|cajas/.test(f))
      .map((f) => [f, readFileSync(join(dir, f), 'utf8')])
  )
}

const CITAS = [
  {
    dato: 'El servicio estuvo fuera 7 horas',
    cita: 'The service was down for seven hours',
    url: 'https://estado.nubeclara.example/incidentes/7',
    pedido: 'cuánto duró',
    otras: [{ cita: 'Siete horas sin servicio', url: 'https://diario.example/nube' }]
  },
  { dato: 'Un enlace que no es web', cita: 'Nadie lo renovó', url: 'javascript:alert(1)', pedido: null, otras: [] }
]

const EL_DIFF = {
  gancho: 'La nube / que no se caía',
  fuentes: { blog: { url: 'https://nubeclara.example/blog', pie: 'Nube Clara, su blog' } },
  personas: { ana: { nombre: 'Ana Ríos', foto: 'fuentes/ana.jpg' } },
  logos: { nube: 'web/nube.png' },
  momentos: [
    { palabra: 'El martes', fuente: 'blog', cita: 'It never goes down', es: 'No se cae nunca', rotulo: 'Nunca' },
    { palabra: 'Ni un', rotulo: { texto: '10 años', tacha: 'sin caídas' }, sello: 'PROMESA', marca: 'never goes' },
    { palabra: 'promete su', persona: 'ana' },
    {
      palabra: 'Básicamente, cada',
      diagrama: {
        titulo: 'La puerta y el certificado',
        nodos: [
          { id: 'visita', texto: 'Visita', icono: 'web/v.png' },
          { id: 'puerta', texto: 'Puerta' }
        ],
        flechas: [['visita', 'puerta']]
      }
    },
    {
      palabra: 'Prometieron diez',
      v: {
        tipo: 'duelo',
        izq: { nombre: 'La nube', dato: '20 horas' },
        der: { nombre: 'La libreta', dato: '2 siglos' }
      }
    },
    { palabra: 'Esto fue', meme: 'web/meme_1.jpg', corrige: 'sube el encuadre medio punto' }
  ]
}

const DOCUMENTAL = {
  aspecto: 'microfilm',
  titulo: 'La torre de 300 metros',
  portada_titulo: 'La torre que iban a tirar',
  sin_clips: 'no hay clips de esa época en el banco',
  material: {
    torre: { archivo: 'fuentes/torre.jpg' },
    decreto: { pagina: 'https://archivo.example/decreto', marca: 'veinte años' },
    obra: { clip: 'pexels:1234', desde: 3 },
    emisora: { logo: 'emisora.example' }
  },
  momentos: [
    { palabra: 'La torre iba', ve: 'torre', forma: 'marco', grande: '300 metros', golpe: 'tirar' },
    { palabra: 'Un decreto', ve: 'decreto', grande: { texto: '20 años', tipo: 'sello' } },
    { palabra: 'Mientras tanto', ve: ['obra', 'torre'], entra: 'cae' },
    { palabra: 'Yo estuve', ve: 'cara' },
    { palabra: 'Nadie escribió', ve: 'maquina', mega: 'NADIE' },
    { palabra: 'Y entonces', ve: 'negro' }
  ]
}

const CLIPS = {
  fuente: 'fuentes/entrevista_larga.mp4',
  de_quien: { es: 'permiso', quien: 'Ana Ríos', como: 'Ana dio permiso por correo' },
  gancho_forma: 'rotulo',
  firma: true,
  cortes: [
    {
      desde: 62.4,
      hasta: 98,
      nombre: 'la-deuda',
      gancho: 'Debía más de lo que ganaba',
      titulo: 'Así salí de la deuda',
      portada_titulo: 'Salí de la deuda',
      subtitulos: true,
      acento: `#${'ff8800'}`,
      intro: { texto: 'Ana perdió su negocio en 2019', planos: ['fuentes/a.jpg'] },
      contexto: { titulo: 'El crédito', lineas: ['12% al mes', 'Sin contrato'], en: 4 },
      cierre: { frase: 'nunca más', texto: 'Anota lo que debes', pregunta: '¿Tú qué harías?' }
    },
    { desde: 300, hasta: 341.5, nombre: 'el-socio', gancho: 'Mi socio se fue', titulo: 'El día que se fue' }
  ],
  compilacion: { titulo: 'Lo mejor de Ana', orden: [1, 0], razon: 'Primero la caída y luego la salida' }
}

const CRIMEN_ANTIGUO = {
  titulo: 'El vagón sellado',
  escenas: [
    {
      palabra: 'A las dos',
      look: 'archivo_frio',
      material: [{ foto: 'fuentes/vagon.jpg', desde: 0 }],
      titular: 'Las 2:10'
    },
    { palabra: 'Nadie vio', look: 'noche', material: [{ clip: 'fuentes/tren.mp4', desde: 4 }] }
  ]
}

const POST = {
  subreddit: 'r/relatos',
  autor: 'u/alguien_de_paso',
  tiempo: 'hace 3 días',
  titulo: 'Encontré una maleta con mi nombre',
  votos: 12400,
  comentarios: 830,
  enlace: 'https://www.reddit.com/r/relatos/comments/abc'
}

const PUBLICACION = {
  titulo: 'Tres ideas para ordenar tu semana',
  texto: 'Empieza por lo difícil.\n\nY deja el viernes libre. #orden',
  link: 'https://blog.example/semana',
  tipo: 'foto'
}

const ARTICULO = {
  title: 'Cómo cuidar una planta de interior',
  slug: 'cuidar-planta-interior',
  excerpt: 'Agua, luz y paciencia.',
  content:
    '<h2 class="x">La luz</h2><p>Ponla <strong>cerca</strong> de la <a href="https://plantas.example">ventana</a>.</p><ul><li>Riega poco</li></ul><script>alert({a:1})</script><a href="javascript:alert(1)">aquí</a>',
  categoryId: 'cat_82hd1',
  status: 'DRAFT',
  tags: ['plantas', 'casa']
}

const PRESENTACION = {
  titulo: 'Ventas del año',
  subtitulo: 'Resumen para el equipo',
  autor: 'Equipo de ventas',
  acento: `#${'3366ff'}`,
  fondo: 'claro',
  slides: [
    { tipo: 'portada', titulo: 'Ventas del año', subtitulo: 'Resumen para el equipo' },
    { tipo: 'seccion', titulo: 'Lo que creció' },
    {
      tipo: 'contenido',
      titulo: 'Tres líneas suben',
      puntos: ['Café: 12%', 'Té: 8%'],
      imagen: 'img/cafe.png',
      notas: 'Contar lo del café'
    },
    { tipo: 'cierre', titulo: 'Gracias' }
  ]
}

/** Lo que hay en la carpeta de un video de cada card. Cada etapa enseña de aquí lo que coincide con su glob. */
export const EJEMPLOS: Record<string, Archivos[]> = {
  'video-el-diff': [{ 'fuentes/fichas/citas.json': json(CITAS), 'guion.json': json(EL_DIFF) }],
  'reel-collage': [proyecto('collage', 'cucaracha'), proyecto('collage', 'despertador')],
  'video-documental': [{ 'momentos.json': json(DOCUMENTAL) }],
  'video-reddit': [{ 'fuentes/tema/post.json': json(POST), ...proyecto('pruebas-narrada', 'corta') }],
  'video-crimen': [
    proyecto('pruebas-crimen', 'corta'),
    proyecto('pruebas-crimen', 'larga'),
    { 'escenas.json': json(CRIMEN_ANTIGUO) }
  ],
  'historia-real': [proyecto('pruebas-historia-real', 'corta'), proyecto('pruebas-historia-real', 'larga')],
  'video-clips': [{ 'cortes.json': json(CLIPS) }],
  'video-politica': [proyecto('pruebas-politica', 'corta'), proyecto('pruebas-politica', 'larga')],
  'video-propio': [proyecto('pruebas-propio', 'valle'), proyecto('pruebas-propio', 'lampara')],
  'datos-animados': [proyecto('datos-animados', 'bicicletas'), proyecto('datos-animados', 'frutas')],
  'mapas-animados': [proyecto('pruebas-mapas-animados', 'roma'), proyecto('pruebas-mapas-animados', 'vuelta')],
  'por-dentro': [proyecto('pruebas-por-dentro', 'candado'), proyecto('pruebas-por-dentro', 'corazon')],
  'facebook-posts': [{ 'publicacion.json': json(PUBLICACION) }],
  'articulo-blog': [{ 'articulo.json': json(ARTICULO) }],
  presentaciones: [{ 'presentacion.json': json(PRESENTACION) }]
}

/** Las claves de un archivo de ejemplo: ninguna puede leerse en la pantalla. */
export function claves(x: unknown, en = new Set<string>()): Set<string> {
  if (Array.isArray(x)) for (const y of x) claves(y, en)
  else if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) {
      en.add(k)
      claves(v, en)
    }
  return en
}
