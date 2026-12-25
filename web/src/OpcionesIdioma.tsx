import { useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Idioma } from '../../shared/idioma.ts'
import { IDIOMAS_A_ELEGIR } from '../../shared/idiomas-a-elegir.ts'
import { api } from './api'
import { Picker } from './Composer'
import { Icono } from './Iconos'
import { useIdioma, useTextos } from './idioma'
import { Grupo } from './OpcionesBase'

/** Cada idioma se llama en el suyo: así lo encuentra quien abrió la app en el que no entiende. */
const NOMBRES = { 'es-419': 'Español', en: 'English' }

/**
 * Opciones → Idioma. El servidor lo guarda y avisa a todas las ventanas, esta también: aquí no se cambia nada hasta que
 * llega ese aviso (`App.tsx`). El español alargado solo sirve para programar (`shared/idioma.ts`).
 */
export function OpcionesIdioma() {
  const t = useTextos('base')
  const actual = useIdioma()
  const [error, setError] = useState('')
  const nombre = (i: Idioma) => (i === 'es-419-x-largo' ? t.alargado : NOMBRES[i])

  function elegir(idioma: string) {
    setError('')
    api('/api/idioma', { idioma }).catch((e) => setError(mensaje(e)))
  }

  return (
    <Grupo titulo={t.idioma}>
      <div className="item">
        <div className="fila">
          <span className="logo" aria-hidden>
            <Icono de="globo" />
          </span>
          <div className="fila-nombre">
            <strong>{t.idiomaDeHermit}</strong>
            <span>{t.idiomaAyuda}</span>
          </div>
          <Picker
            className="acciones"
            abajo
            nombre={t.idioma}
            label={nombre(actual)}
            value={actual}
            groups={[{ label: t.idioma, options: IDIOMAS_A_ELEGIR.map((i) => ({ value: i, label: nombre(i) })) }]}
            onChange={elegir}
          />
        </div>
        {error && <p className="bad small fila-extra">{error}</p>}
      </div>
    </Grupo>
  )
}
