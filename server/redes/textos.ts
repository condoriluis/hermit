import { query } from '@anthropic-ai/claude-agent-sdk'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, dirname, join, relative, sep } from 'node:path'
import { z } from 'zod'
import { errorDe, primeraLinea } from '../../shared/errores.ts'
import { NOMBRE_AGENTE } from '../../shared/providers.ts'
import type { IdiomaPieza } from '../../shared/idioma.ts'
import type { Borrador, Card, Publicacion, RedesDelEstilo, VideoHecho } from '../../shared/types.ts'
import { programaClaude, rutaAgente } from '../agentes.ts'
import { codexModels } from '../codex.ts'
import { huella } from '../disco.ts'
import { EN_IDIOMA, idiomaDeVideo } from '../idioma-pieza.ts'
import { videosDe } from '../piezas.ts'
import { cuerpo as body, falla, json } from '../http.ts'
import { redactarOpenCode } from '../opencode.ts'
import type { Sessions } from '../sessions.ts'
import { redactarCodexYoutube } from '../youtube-redactor.ts'

/**
 * El texto y los hashtags con que un video sale en las redes: los propone un agente, y se revisan antes de programar
 * (`POST /api/redes/borradores`). Aquí nada se guarda ni se publica. `index.ts` pone los datos, que son de todas las
 * redes, y mira antes si `redes.json` se pudo leer. Van en el idioma de la pieza (`idiomaDeVideo`), no en el de la app.
 */

/** Un hashtag como lo quieren las redes: letras, números y guion bajo, sin `#`. */
const limpiarTag = (t: string) => t.replace(/[^\p{L}\p{N}_]/gu, '')

/** La forma del texto para redes, que Codex respeta al pie de la letra (`outputSchema`). */
const ESQUEMA_TEXTO = {
  type: 'object',
  additionalProperties: false,
  required: ['texto', 'tags'],
  properties: { texto: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }
}

const instruccionRedes = (idioma: IdiomaPieza) =>
  `Escribes la descripción de videos verticales para TikTok, Shorts y Reels, ${idioma === 'es-419' ? 'en español' : EN_IDIOMA[idioma]}, con el JSON pedido. Todo lo que necesitas va en el mensaje: no uses herramientas ni abras archivos, y no inventes nada que no esté en los archivos del video.`

/**
 * El texto de un video, con el mejor agente que haya sin herramientas: Claude, luego Codex y por último OpenCode. Si no
 * está (quien usa otro agente no lo bajó) o no pudo, con el siguiente.
 */
async function escribir(
  prompt: string,
  carpeta: string,
  idioma: IdiomaPieza
): Promise<{ texto: string; tags?: string[] }> {
  const agentes = (['claude', 'codex', 'opencode'] as const).filter((p) => rutaAgente(p))
  if (!agentes.length) throw falla(500, 'redes', 'sinQuienEscriba')
  let error: unknown
  for (const p of agentes) {
    try {
      let salida = ''
      if (p === 'opencode')
        salida = await redactarOpenCode(
          undefined,
          carpeta,
          prompt,
          [],
          'Escribes el texto de videos para redes. No uses herramientas ni abras archivos: contesta solo con el JSON que se pide.'
        )
      else if (p === 'codex') {
        const modelo = (await codexModels())[0]?.id
        if (!modelo) throw falla(500, 'redes', 'codexSinModelos')
        salida = await redactarCodexYoutube(
          modelo,
          carpeta,
          prompt,
          [],
          ESQUEMA_TEXTO,
          undefined,
          undefined,
          instruccionRedes(idioma)
        )
      } else
        for await (const m of query({
          prompt,
          options: {
            ...programaClaude(),
            model: 'sonnet',
            tools: [],
            maxTurns: 1,
            settingSources: [],
            persistSession: false,
            cwd: carpeta
          }
        }))
          if (m.type === 'result' && m.subtype === 'success' && !m.is_error) salida = m.result
      const json = JSON.parse(/\{[\s\S]*\}/.exec(salida)?.[0] ?? 'null') as { texto?: string; tags?: string[] } | null
      if (json?.texto) return { texto: json.texto, tags: json.tags }
      error = falla(500, 'redes', 'sinTexto', NOMBRE_AGENTE[p])
    } catch (e) {
      error = e
    }
  }
  throw error
}

/** Lo que pone `index.ts`. */
interface Redes {
  datos: { publicaciones: Publicacion[] }
  sessions: Sessions
  cards: () => Card[]
  /** Lo de cada estilo: sus hashtags fijos. */
  ajustes: (cardId: string) => RedesDelEstilo
}

export function textosDeVideo({ datos, sessions, cards, ajustes }: Redes) {
  // Las llamadas para escribir textos que están en marcha.
  let escribiendoTextos = 0

  /**
   * El texto de un video: el mismo que lleva en otra red; si no, uno que escribe el mejor agente disponible con lo que hay en su carpeta: el
   * guion, el plan de cortes, sus notas. Los hashtags fijos del estilo van primero.
   */
  async function borrador(card: Card, { ruta, sessionId }: VideoHecho): Promise<Borrador> {
    const a = ajustes(card.id)
    // Si ya va a otro destino, va el mismo texto: el video es el mismo.
    const h = huella(ruta)
    const otra = h ? datos.publicaciones.find((p) => p.huella === h && p.texto) : undefined
    if (otra) return { ruta, texto: otra.texto, tags: unirTags(a.tags, otra.tags) }
    const partes = ruta.split(`${sep}out${sep}`)
    const carpeta = partes.length > 1 ? partes[0] : dirname(ruta)
    // Primero lo que mejor dice de qué trata el video; luego lo demás, de lo más corto a lo más largo.
    const primero = ['short.json', 'shorts.json', 'redes.json', 'guion.md', 'shorts.md']
    const rango = (f: string) => (primero.includes(f) ? primero.indexOf(f) : primero.length)
    const textos = readdirSync(carpeta)
      .filter((f) => /\.(md|json|txt)$/.test(f) && !/^(package|package-lock|tsconfig|hermit)\.json$/.test(f))
      .map((f) => ({ f, n: tamano(join(carpeta, f)) }))
      .sort((x, y) => rango(x.f) - rango(y.f) || x.n - y.n)
    let contexto = ''
    for (const { f } of textos) {
      if (contexto.length > 30000) break
      contexto += `\n\n===== ${f} =====\n${readFileSync(join(carpeta, f), 'utf8').slice(0, 15000)}`
    }
    // Un `<nombre>-video.mp4` es una imagen pasada a video para las redes (`server/video-de-imagen.ts`): su texto habla
    // de lo que dice la imagen, no del movimiento.
    const deImagen = /-video\.mp4$/i.test(basename(ruta)) ? basename(ruta).replace(/-video\.mp4$/i, '') : undefined
    const idioma = idiomaDeVideo(sessions, { sessionId })
    const prompt = [
      `Escribe la descripción de un video vertical para redes (TikTok, Shorts, Reels), ${EN_IDIOMA[idioma]}, para el canal del usuario.`,
      deImagen
        ? `El video es \`${relative(carpeta, ruta).replaceAll('\\', '/')}\`: un video corto hecho de una sola imagen (la que está en su carpeta con el mismo nombre), del estilo «${card.title}». Abajo van los archivos de su carpeta: el \`encargo.md\` dice qué se pidió y el \`lista.json\`, el prompt de cada imagen; en las del estudio de Imágenes, un \`.txt\` con el prompt, el estilo y el modelo de esa imagen. La descripción habla de lo que dice la imagen, no del movimiento.`
        : `El video es \`${relative(carpeta, ruta).replaceAll('\\', '/')}\`, del estilo «${card.title}». Abajo van los archivos de su carpeta.`,
      `Si es uno de varios cortes de un episodio (por ejemplo \`out/redes/2-algo.mp4\`), habla solo de ese corte; \`out/el-diff-final.mp4\` (o \`out/redes/0-completo.mp4\`, en los de antes) es el episodio entero.`,
      ``,
      `- Una o dos frases cortas (menos de 200 caracteres) con el planteamiento y su giro completos, sin guardarte el giro para el video (en una noticia: quién prometió o hizo qué, y cómo le salió al revés). No inventes nada que no esté en los archivos.`,
      `- Que lo entienda alguien que no sigue la tecnología: nombra lo que la gente conoce (Photoshop, Call of Duty, ElevenLabs) y nada de jerga («DNS», «throughput», «prefijo»). Lo que mejor funcionó: «Pidió frenar a los hackers de IA que metieron patinetas en Call of Duty. El hacker era él.»`,
      `- Sin hashtags en el texto, sin emojis de relleno y sin «en este video».`,
      `- Aparte, de 2 a 4 hashtags del tema${idioma === 'es-419' ? '' : `, ${EN_IDIOMA[idioma]}`}, sin # ni espacios (por ejemplo: IA, Claude, Photoshop).`,
      ``,
      `Responde solo con JSON: {"texto": "…", "tags": ["…"]}`,
      contexto
    ].join('\n')
    escribiendoTextos++
    try {
      const json = await escribir(prompt, carpeta, idioma)
      return { ruta, texto: json.texto.trim(), tags: unirTags(a.tags, json.tags ?? []) }
    } catch (e) {
      // Sin quien lo escriba, el video no se queda fuera: va vacío, para escribirlo a mano.
      return { ruta, texto: '', tags: unirTags(a.tags, []), aviso: primeraLinea(e) }
    } finally {
      escribiendoTextos--
    }
  }

  /** Las rutas de los textos. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname
    const post = req.method === 'POST'

    // Los textos que propone el agente, para revisarlos antes de programar.
    if (path === '/api/redes/borradores' && post) {
      const { cardId, rutas } = await body(req, z.object({ cardId: z.string(), rutas: z.array(z.string()) }))
      const card = cards().find((c) => c.id === cardId)
      if (!card) throw falla(404, 'redes', 'estiloNoExiste')
      const validas = new Map(videosDe(card, sessions).map((v) => [v.ruta, v]))
      const salida: (Borrador | { ruta: string; error: string })[] = []
      // De tres en tres, para no tardar uno por uno.
      for (let i = 0; i < rutas.length; i += 3)
        salida.push(
          ...(await Promise.all(
            rutas.slice(i, i + 3).map((ruta) => {
              const v = validas.get(ruta)
              return (v ? borrador(card, v) : Promise.reject(falla(400, 'redes', 'noEsDelEstilo'))).catch((err) => ({
                ruta,
                ...errorDe(err),
                error: primeraLinea(err)
              }))
            })
          ))
        )
      return json(res, 200, salida)
    }

    return false
  }

  return { api, escribiendo: () => escribiendoTextos > 0 }
}

function tamano(ruta: string) {
  try {
    return statSync(ruta).size
  } catch {
    return -1
  }
}

/** Junta hashtags sin repetir (sin importar mayúsculas), en orden: primero los fijos. */
export function unirTags(fijos: string[], otros: string[]) {
  const vistos = new Set<string>()
  return [...fijos, ...otros]
    .map(limpiarTag)
    .filter((t) => t && !vistos.has(t.toLowerCase()) && vistos.add(t.toLowerCase()))
}
