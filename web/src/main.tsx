import { createRoot } from 'react-dom/client'
import { VENTA } from '../../shared/venta'
import { App } from './App'
import { empezarIdioma } from './idioma'
import { Recordatorio } from './Licencia'
import './tokens.css'
import './styles.css'
import './Nuevo.css'
import './Hilo.css'
import './Dialogos.css'

empezarIdioma(document.documentElement)

// La app que se vende recuerda, cada tantos inicios, que se puede apoyar a Hermit.
createRoot(document.getElementById('root')!).render(
  <>
    <App />
    {VENTA && <Recordatorio />}
  </>
)
