import { useEffect, useMemo, useRef, useState } from 'react'
import type { Card, PistaMusica } from '../../shared/types'
import { Picker } from './Composer'
import { Icono } from './Iconos'
import { CATEGORIA_GENERAL, pesoCategoria } from '../../shared/tipos-musica'

const fmt = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '')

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
  onCambio
}: {
  card: Pick<Card, 'musica' | 'musicaPistas'>
  pistas?: PistaMusica[]
  valor: string
  onCambio(v: string): void
}) {
  const grupos = useMemo(() => {
    const base = {
      label: 'Música',
      options: [
        { value: '', label: 'Sin música' },
        {
          value: 'auto',
          label: card.musicaPistas
            ? 'Automática — la elige el agente según el video'
            : 'Automática — sintetizada, libre de derechos'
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
        .sort(([a], [b]) => pesoCategoria(a) - pesoCategoria(b) || a.localeCompare(b, 'es'))
        .map(([label, options]) => ({
          label,
          options: options.map((p) => ({ value: p.nombre, label: p.titulo, detalle: fmt(p.segundos) }))
        }))
    ]
  }, [pistas, card.musicaPistas])

  const pista = pistas?.find((p) => p.nombre === valor)
  const texto = valor === '' ? 'Sin música' : valor === 'auto' ? 'Automática' : (pista?.titulo ?? valor)
  return (
    <span className="musica-eleccion">
      <Picker
        flotante
        buscar
        menuWidth={320}
        nombre="Música de fondo"
        titulo="La música que suena debajo de la voz; «Automática» la elige el agente según el tema"
        label={`Música: ${texto}`}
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
      aria-label={sonando ? `Parar ${pista.titulo}` : `Oír ${pista.titulo}`}
      title={sonando ? 'Parar' : `Oír «${pista.titulo}» entera`}
      onClick={alternar}
    >
      <Icono de={sonando ? 'pausa' : 'play'} />
    </button>
  )
}
