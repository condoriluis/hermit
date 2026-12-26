import { useEffect, useMemo, useRef, useState } from 'react'
import type { Card, PistaMusica } from '../../shared/types'
import { mmss } from '../../shared/formato'
import { Picker } from './Composer'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { CATEGORIA_GENERAL, nombreCategoria, ordenCategoria } from '../../shared/tipos-musica'

const fmt = (s?: number) => (s ? mmss(Math.round(s)) : '')

/**
 * El «Música» del compositor de un video (`card.musica`): «Sin música», «Automática» —la elige el agente de la
 * biblioteca de Hermit según el tema, o la sintetizada del estilo en las cards sin `musicaPistas`— y, en las que la
 * aceptan, cada pista de `data/musica/` por categoría, con su duración y un botón para oírla antes de elegir. Lo elegido
 * va en la línea `Música:` del primer mensaje (`lineaMusica`, `shared/voz.ts`).
 */
export function SelectorMusica({
  card,
  pistas,
  valor,
  titulo,
  onCambio
}: {
  card: Pick<Card, 'musica' | 'musicaPistas'>
  pistas?: PistaMusica[]
  valor: string
  /** El de la pista elegida al guardarla: se ve si la biblioteca no la trae (no ha contestado, o ya no está). */
  titulo?: string
  onCambio(v: string): void
}) {
  const t = useTextos('medios').selector
  const grupos = useMemo(() => {
    const base = {
      label: t.grupo,
      options: [
        { value: '', label: t.sinMusica },
        {
          value: 'auto',
          label: card.musicaPistas ? t.automaticaAgente : t.automaticaSintetizada
        }
      ]
    }
    if (!card.musicaPistas || !pistas?.length) return [base]
    const por = new Map<string, PistaMusica[]>()
    for (const p of pistas) {
      const c = p.categoria?.trim() || CATEGORIA_GENERAL
      por.set(c, [...(por.get(c) ?? []), p])
    }
    return [
      base,
      ...[...por.entries()]
        .sort(([a], [b]) => ordenCategoria(a, b))
        .map(([categoria, options]) => ({
          label: nombreCategoria(categoria),
          options: options.map((p) => ({ value: p.nombre, label: p.titulo, detalle: fmt(p.segundos) }))
        }))
    ]
  }, [pistas, card.musicaPistas, t])

  const pista = pistas?.find((p) => p.nombre === valor)
  const texto = valor === '' ? t.sinMusica : valor === 'auto' ? t.automatica : (pista?.titulo ?? titulo ?? valor)
  return (
    <span className="musica-eleccion">
      <Picker
        flotante
        buscar
        menuWidth={320}
        nombre={t.nombre}
        titulo={t.ayuda}
        label={t.elegida(texto)}
        value={valor}
        groups={grupos}
        onChange={onCambio}
      />
      {pista && <OirPista pista={pista} />}
    </span>
  )
}

/** El botón para oír la pista elegida entera, antes de mandarla. Uno a la vez; se calla al cambiar de card o de pista. */
function OirPista({ pista }: { pista: PistaMusica }) {
  const t = useTextos('medios').selector
  const [sonando, setSonando] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  useEffect(
    () => () => {
      audio.current?.pause()
      audio.current = null
    },
    [pista.nombre]
  )
  const alternar = () => {
    if (sonando) {
      audio.current?.pause()
      setSonando(false)
      return
    }
    const a = (audio.current ??= new Audio(`/api/musica/sonido?pista=${encodeURIComponent(pista.nombre)}`))
    a.onended = () => setSonando(false)
    void a.play().then(
      () => setSonando(true),
      () => setSonando(false)
    )
  }
  return (
    <button
      type="button"
      className="musica-oido"
      aria-label={sonando ? t.pararPista(pista.titulo) : t.oirPista(pista.titulo)}
      title={sonando ? t.parar : t.oirEntera(pista.titulo)}
      onClick={alternar}
    >
      <Icono de={sonando ? 'pausa' : 'play'} />
    </button>
  )
}
