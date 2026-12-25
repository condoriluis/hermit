import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname } from 'node:path'
import type { Card } from '../../shared/types.ts'
import {
  archivoDeSonido,
  catalogoSonidos,
  copiarAlProyecto,
  copiarImagenAlProyecto,
  importarMedio
} from '../biblioteca-medios.ts'
import { imagenPieza } from '../piezas.ts'
import { servir } from '../servir.ts'
import { falla, json, responderError } from '../http.ts'
import type { Sessions } from '../sessions.ts'
import { archivoDePista, listaPistas } from '../video-de-imagen.ts'
import { dondeDeUrl, type proyectosDelEditor } from './peticion.ts'

/**
 * Las rutas del panel Medios (`/api/recortes/sonidos`, `/sonido`, `/importar` y `/medio`). Lo que hacen está en
 * `server/biblioteca-medios.ts`. Este archivo nunca importa `server/recortes.ts`.
 */
export function rutasDeMedios({
  cards,
  sessions,
  proyectoDePeticion
}: Pick<ReturnType<typeof proyectosDelEditor>, 'proyectoDePeticion'> & { cards: () => Card[]; sessions: Sessions }) {
  // El catálogo de sonidos del panel Medios y cada sonido para escucharlo: de las skills, no de un proyecto.
  async function darSonidos(res: ServerResponse): Promise<boolean> {
    const sonidos = await catalogoSonidos()
    json(res, 200, { sonidos: sonidos.map(({ ruta: _r, ...s }) => s) })
    return true
  }
  async function darSonido(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const ruta = await archivoDeSonido(url.searchParams.get('id') ?? '')
    if (!ruta) {
      responderError(res, falla(404, 'exportar', 'sinSonido'))
      return true
    }
    servir(req, res, ruta, 'no-cache')
    return true
  }

  // Importar de la computadora: el cuerpo crudo, como «Añadir música». Un audio a `audio/`; un video a `videos/` y una
  // foto a `imagenes/`, que la interfaz pone en la pista principal (Spec 15.I).
  async function importar(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const dondeDe = dondeDeUrl(url)
    const p = await proyectoDePeticion(dondeDe())
    if (!p) {
      responderError(res, falla(404, 'exportar', 'hiloSinClips'))
      return true
    }
    const medio = await importarMedio(req, p.proyecto, url.searchParams.get('nombre') ?? '')
    if (medio) json(res, 200, { ok: true, ...medio })
    else responderError(res, falla(400, 'exportar', 'medioNoVale'))
    return true
  }

  // Música de `data/musica` o un sonido del catálogo, copiado al proyecto (una copia por contenido). Una foto de «Mis
  // imágenes», igual, a `imagenes/`: solo la que la galería lista como imagen terminada.
  async function copiarMedio(
    res: ServerResponse,
    proyecto: string,
    medio: { origen?: unknown; id?: unknown }
  ): Promise<boolean> {
    const id = typeof medio.id === 'string' ? medio.id : ''
    if (medio.origen === 'imagen') {
      const pieza = imagenPieza(cards(), sessions, id)
      if (!pieza) responderError(res, falla(404, 'exportar', 'sinEsaImagen'))
      else json(res, 200, { ok: true, imagen: await copiarImagenAlProyecto(proyecto, pieza.ruta, pieza.titulo) })
      return true
    }
    let origen: string | undefined
    let nombre = ''
    if (medio.origen === 'musica') {
      origen = archivoDePista(id)
      nombre = listaPistas().find((x) => x.nombre === id)?.titulo ?? basename(id, extname(id))
    } else if (medio.origen === 'sonido') {
      const s = (await catalogoSonidos()).find((x) => x.id === id)
      origen = s?.ruta
      nombre = s?.nombre ?? ''
    }
    if (!origen) {
      responderError(res, falla(404, 'exportar', 'sinEseMedio'))
      return true
    }
    json(res, 200, { ok: true, audio: await copiarAlProyecto(proyecto, origen, nombre) })
    return true
  }

  return { darSonidos, darSonido, importar, copiarMedio }
}
