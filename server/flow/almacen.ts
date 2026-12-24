import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CALMA,
  type Descanso,
  descansoNuevo,
  descansoVids,
  esperaDeLectura,
  type FalloLectura,
  type Motivo,
  RECUERDA_RECHAZO,
  type Saldo,
  saldoVigente as vigente,
  VIDEO_MAS_BARATO
} from '../../shared/flow.ts'
import type { GastoFlow, SaldoFlow } from '../../shared/types.ts'
import { guardar } from '../disco.ts'

/**
 * Lo que Hermit recuerda de cada cuenta de Google (descansos, saldos, uso, rechazos por contenido y lecturas fallidas) y
 * los ajustes de Flow: `data/flow/ajustes.json`, que solo se escribe con `guardarAjustes`. La fila, el reparto y el
 * navegador están en `index.ts`, que lee y cambia los campos de `ajustes`: ese objeto nunca se reemplaza por otro.
 */

interface Ajustes {
  /** Hasta cuándo se va con calma tras una frenada. */
  calmaHasta?: number
  aportar?: boolean
  derechos?: string
  proyectos?: Record<string, string>
  descansos?: Record<string, Descanso>
  /** El descanso de Google Vids, aparte del de Flow: gasta su propio cupo de video (`vids.ts`), no créditos. */
  descansosVids?: Record<string, Descanso>
  /** El archivo de Vids de cada cuenta (el que solo abre el panel «Vídeo de IA»). */
  proyectosVids?: Record<string, string>
  saldos?: Record<string, SaldoFlow>
  /** Por día (AAAA-MM-DD, del equipo) y por cuenta, los videos hechos y sus créditos. */
  uso?: Record<string, Record<string, GastoFlow>>
  /** Por escena (su `escena`, o su `salida` si no la mandan), los rechazos de Flow por su contenido: cuándo y cuántos. */
  rechazos?: Record<string, { veces: number; ultimo: number }>
  prioritaria?: string
  /** Por cuenta, por qué falló la última lectura de su saldo y cuándo se reintenta (`leerSaldos`). */
  erroresLeer?: Record<string, { motivo: FalloLectura; veces: number; ultimo: number; proximo: number; dicho?: string }>
}

export const dia = (ms: number) => new Date(ms).toLocaleDateString('sv')
/** Los días de `uso` que se guardan. */
const DIAS_DE_USO = 62
export const sumar = (a: GastoFlow, b: GastoFlow): GastoFlow => ({
  videos: a.videos + b.videos,
  creditos: a.creditos + b.creditos,
  imagenes: (a.imagenes ?? 0) + (b.imagenes ?? 0),
  gemini: (a.gemini ?? 0) + (b.gemini ?? 0)
})
export const NADA: GastoFlow = { videos: 0, creditos: 0, imagenes: 0, gemini: 0 }

export function almacenFlow(carpeta: string) {
  const archivoAjustes = join(carpeta, 'ajustes.json')
  let ajustes: Ajustes = {}
  try {
    ajustes = JSON.parse(readFileSync(archivoAjustes, 'utf8'))
  } catch {
    // Aún no se usó.
  }
  const guardarAjustes = () => (
    mkdirSync(carpeta, { recursive: true }), guardar(archivoAjustes, JSON.stringify(ajustes, null, 1))
  )

  /** Sin créditos, descansa hasta que se renueven, si se sabe cuándo. Una frenada (de Google) calma a todas: Google las ve juntas. */
  function descansar(correo: string, motivo: Motivo, dicho?: string) {
    const ahora = Date.now()
    ajustes.descansos = {
      ...ajustes.descansos,
      [correo]: descansoNuevo(motivo, ahora, ajustes.descansos?.[correo], ajustes.saldos?.[correo]?.renueva, dicho)
    }
    // Solo las frenadas reales de Google activan la calma global (frenar todas 60 min).
    // Los fallos de navegador ('navegador') son internos de Playwright: no es que Google esté viendo "actividad inusual".
    if (motivo === 'frenada') ajustes.calmaHasta = ahora + CALMA
    guardarAjustes()
  }

  /** Descansa solo de Vids. Su frenada no calma a Flow: es un límite de un minuto, no «actividad inusual». */
  function descansarVids(correo: string, motivo: Motivo) {
    if (motivo === 'sesion') return descansar(correo, motivo)
    ajustes.descansosVids = { ...ajustes.descansosVids, [correo]: descansoVids(motivo, Date.now()) }
    guardarAjustes()
  }

  /** Lo que se leyó que le queda: sin para un video, descansa; con, deja de descansar por créditos. */
  function apuntarSaldo(correo: string, s: Saldo | null) {
    if (!s) return
    const maximo = Math.max(ajustes.saldos?.[correo]?.maximo ?? 0, s.creditos)
    ajustes.saldos = { ...ajustes.saldos, [correo]: { ...s, leido: Date.now(), maximo } }
    if (s.creditos < VIDEO_MAS_BARATO) return descansar(correo, 'creditos')
    if (ajustes.descansos?.[correo]?.motivo === 'creditos') {
      const { [correo]: _, ...resto } = ajustes.descansos
      ajustes.descansos = resto
    }
    guardarAjustes()
  }

  /** Lo que la cuenta produjo: videos con sus créditos, e imágenes por motor (`imagenes` de Flow, `gemini` de Gemini). */
  function apuntarUso(
    correo: string,
    gasto: { creditos: number; videos?: number; imagenes?: number; gemini?: number }
  ) {
    const hoy = dia(Date.now())
    const desde = dia(Date.now() - DIAS_DE_USO * 86_400_000)
    const uso = Object.fromEntries(Object.entries(ajustes.uso ?? {}).filter(([d]) => d >= desde))
    uso[hoy] = {
      ...uso[hoy],
      [correo]: sumar(uso[hoy]?.[correo] ?? NADA, {
        videos: gasto.videos ?? 1,
        creditos: gasto.creditos,
        imagenes: gasto.imagenes ?? 0,
        gemini: gasto.gemini ?? 0
      })
    }
    ajustes.uso = uso
    guardarAjustes()
  }

  /** La clave de la escena para contar sus rechazos: la `escena` que mandó el agente, o su `salida` si no la mandó. */
  const claveDe = (t: { escena?: string; salida: string }) => t.escena?.trim() || t.salida

  /** Las veces que Flow rechazó por contenido esta escena, de los rechazos que aún se recuerdan. */
  const rechazosDe = (clave: string, ahora: number) => {
    const r = ajustes.rechazos?.[clave]
    return r && ahora - r.ultimo < RECUERDA_RECHAZO ? r.veces : 0
  }

  /** Apunta un rechazo por contenido de esa escena y dice cuántos van. Los viejos se olvidan: esto no crece sin fin. */
  function apuntarRechazo(clave: string, ahora: number): number {
    const deAntes = Object.fromEntries(
      Object.entries(ajustes.rechazos ?? {}).filter(([, r]) => ahora - r.ultimo < RECUERDA_RECHAZO)
    )
    const veces = (deAntes[clave]?.veces ?? 0) + 1
    ajustes.rechazos = { ...deAntes, [clave]: { veces, ultimo: ahora } }
    guardarAjustes()
    return veces
  }

  /** Lo que la cuenta tiene ahora, de lo último que se leyó (`saldoVigente`, en `shared/flow.ts`). */
  const saldoVigente = (correo: string, ahora: number) => vigente(ajustes.saldos?.[correo], ahora)

  /**
   * Apunta por qué falló la lectura del saldo de una cuenta y hasta cuándo no reintentarlo (`esperaDeLectura`):
   * reintentarla en cada apertura de Opciones solo martilla Flow sin arreglar nada. Lo que leyó bien la olvida.
   */
  function fallarLectura(correo: string, motivo: FalloLectura, dicho?: string) {
    const antes = ajustes.erroresLeer?.[correo]
    const veces = (antes?.veces ?? 0) + 1
    const ahora = Date.now()
    ajustes.erroresLeer = {
      ...ajustes.erroresLeer,
      [correo]: {
        motivo,
        veces,
        ultimo: ahora,
        proximo: ahora + esperaDeLectura(veces),
        ...(dicho ? { dicho: dicho.slice(0, 300) } : {})
      }
    }
    guardarAjustes()
  }

  const olvidarFallo = (correo: string) => {
    if (!ajustes.erroresLeer?.[correo]) return
    const { [correo]: _, ...resto } = ajustes.erroresLeer
    ajustes.erroresLeer = resto
  }

  return {
    ajustes,
    guardarAjustes,
    descansar,
    descansarVids,
    apuntarSaldo,
    apuntarUso,
    claveDe,
    rechazosDe,
    apuntarRechazo,
    saldoVigente,
    fallarLectura,
    olvidarFallo
  }
}
