export interface FormatoStream {
  url?: string
  manifest_url?: string
  protocol?: string
  format_id?: string
  vcodec?: string
  acodec?: string
  height?: number
  resolution?: string
  tbr?: number
  http_headers?: Record<string, string>
}

export interface StreamElegido {
  /** La entrada de vídeo para ffmpeg: un video solo, o el muxado que trae video y audio. */
  video?: string
  /** La entrada de audio aparte, si el live la da separada: así no se baja el vídeo dos veces. */
  audio?: string
  /** Si la entrada de vídeo elegida trae audio (formato muxado). */
  conAudio?: boolean
  vHeaders?: Record<string, string>
  aHeaders?: Record<string, string>
  /** Cuánto hay que retrasar el audio aparte (ms) para alinearlo con el vídeo: cuando las dos pistas vienen
   *  de pipelines con latencias distintas (TikTok: vídeo HLS con segundos de cola, audio FLV casi en vivo),
   *  el sonido se adelanta a la imagen esa diferencia. Se mide del manifiesto al conectar. */
  audioDelayMs?: number
  /** El m3u8 para previsualizar en el navegador (`hls.js`), si el live lo suelta. */
  stream: { url: string; headers?: Record<string, string> } | null
}

// Un live no siempre es m3u8: TikTok da el video en HLS pero el audio en un FLV `only_audio` por https, y
// ffmpeg lee ambos igual. Solo se abren m3u8 y flv: un `.mp4` por https suele ser un VOD, no un live.
const esLive = (f: FormatoStream) =>
  /m3u8/i.test(f.protocol ?? '') || /\.(m3u8|flv)(\?|#|$)/i.test(f.url ?? '') || !!f.manifest_url
const tieneVideo = (f: FormatoStream) => !!f.vcodec && f.vcodec !== 'none'
// yt-dlp a veces etiqueta mal la pista de audio de un live (TikTok da el FLV `only_audio` con `vcodec: h264`
// y sin `acodec`): la marca de solo-audio está en la URL o en el id del formato (`flv-ao`, `-audio`…).
const marcaAudio = (f: FormatoStream) =>
  /only_audio=1/i.test(f.url ?? '') || /[-_.](?:ao|audio)(?:[-_.]|$)/i.test(f.format_id ?? '')
const esVideo = (f: FormatoStream) => tieneVideo(f) && !marcaAudio(f)
// yt-dlp no siempre sabe el codec de audio de una pista HLS (`acodec: null` en las de solo audio de YouTube):
// ahí manda el `vcodec: 'none'` — una entrada de live sin vídeo y sin audio declarado es la pista de sonido.
const tieneAudio = (f: FormatoStream) =>
  f.acodec ? f.acodec !== 'none' : (f.vcodec === 'none' || marcaAudio(f)) && !!(f.url || f.manifest_url)
const altoDe = (f: FormatoStream) => f.height ?? (Number(/(\d{3,4})x\d+/.exec(f.resolution ?? '')?.[1]) || 0)
// A igual resolución y tasa, el m3u8 gana: se reconecta mejor que un FLV continuo.
const peso = (f: FormatoStream) => altoDe(f) * 10000 + (f.tbr ?? 0) + (/m3u8/i.test(f.protocol ?? '') ? 5000 : 0)

/**
 * De la ficha de yt-dlp (`-j`), las entradas que graba ffmpeg y la que previsualiza el navegador. Puro, para
 * probarlo: prefiere el video y el audio por separado (una descarga por pista), el formato muxado si es lo único
 * que hay, y como vista previa el `manifest_url` —la lista maestra con video y audio— del mejor formato con vídeo.
 */
export function elegirStreams(info: { formats?: FormatoStream[] }): StreamElegido {
  const formatos = (info.formats ?? []).filter((f) => f.url && esLive(f))
  const mejor = (fs: FormatoStream[]) =>
    fs.reduce<FormatoStream | undefined>((a, f) => (!a || peso(f) > peso(a) ? f : a), undefined)
  const videoSolo = mejor(formatos.filter((f) => esVideo(f) && !tieneAudio(f)))
  const audioSolo = mejor(formatos.filter((f) => tieneAudio(f) && !esVideo(f)))
  const ambos = mejor(formatos.filter((f) => esVideo(f) && tieneAudio(f)))
  let video: string | undefined
  let audio: string | undefined
  let conAudio = false
  let vHeaders: Record<string, string> | undefined
  let aHeaders: Record<string, string> | undefined
  if (videoSolo && audioSolo) {
    // Lo mejor: dos pistas separadas, una descarga cada una.
    video = videoSolo.url
    audio = audioSolo.url
    vHeaders = videoSolo.http_headers
    aHeaders = audioSolo.http_headers
  } else if (ambos) {
    // Solo queda el muxado (Twitch y compañía): una entrada con video y audio.
    video = ambos.url
    conAudio = true
    vHeaders = ambos.http_headers
  } else if (videoSolo) {
    video = videoSolo.url
    vHeaders = videoSolo.http_headers
  } else if (audioSolo) {
    // Un live solo de audio no da clips: la página lo dice antes de grabar.
    audio = audioSolo.url
    aHeaders = audioSolo.http_headers
  }
  // La vista previa quiere la lista maestra (lleva las pistas de audio y vídeo juntas): la del mejor formato
  // que la traiga; si no hay, el url de un formato muxado, que también la lleva. Si solo hay pistas separadas
  // (TikTok: video en HLS, audio en FLV), se previsualiza el mejor HLS de vídeo — sin sonido hasta que el
  // buffer local (que sí junta ambos) tenga segmentos.
  const conManifiesto = mejor(formatos.filter((f) => f.manifest_url && esVideo(f)))
  const muxadoVista = mejor(formatos.filter((f) => esVideo(f) && tieneAudio(f)))
  const hlsVista = mejor(formatos.filter((f) => /m3u8/i.test(f.protocol ?? '') && esVideo(f)))
  const urlVista = conManifiesto?.manifest_url ?? muxadoVista?.url ?? hlsVista?.url
  const headersVista = conManifiesto?.http_headers ?? muxadoVista?.http_headers ?? vHeaders ?? aHeaders
  return {
    video,
    audio,
    conAudio,
    vHeaders,
    aHeaders,
    stream: urlVista ? { url: urlVista, headers: headersVista } : null
  }
}

/**
 * Las entradas live que podrían traer video y audio en una sola peldaña (un FLV continuo, no un m3u8):
 * candidatas a muxado cuando las pistas elegidas vienen separadas y cada una llega por su pipeline.
 */
export function candidatosMuxados(formatos: FormatoStream[] | undefined, e: StreamElegido): FormatoStream[] {
  return (formatos ?? [])
    .filter(
      (f) =>
        f.url &&
        f.url !== e.video &&
        f.url !== e.audio &&
        esLive(f) &&
        esVideo(f) &&
        !/m3u8/i.test(f.protocol ?? '') &&
        !/\.m3u8(?:\?|#|$)/i.test(f.url) &&
        !f.manifest_url
    )
    .sort((a, b) => peso(b) - peso(a))
}

/** El `-headers` de ffmpeg para las cabeceras de un formato de yt-dlp. */
export const cabeceras = (h?: Record<string, string>) =>
  h && Object.keys(h).length
    ? [
        '-headers',
        Object.entries(h)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n') + '\r\n'
      ]
    : []
