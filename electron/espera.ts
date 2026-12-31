import { textos } from './textos.ts'

/** Lo que tarda en aparecer: abrir Hermit suele tomar menos de un segundo, y ahí no debe parpadear nada. */
const TRAS = '1s'

/**
 * Lo que enseña la ventana mientras el servidor no contesta. Al estrenar una versión hay que poner sus estilos, y en una
 * computadora lenta son unos segundos: sin esto la ventana estaba vacía. No anima nada sin fin, y se puede arrastrar,
 * porque la barra de la app aún no está. `estreno`: es la primera vez que se abre esta versión.
 */
export function paginaDeEspera(idioma: string, estreno: boolean): string {
  const t = textos('electron')
  const html = `<!doctype html><html lang="${idioma}"><meta charset="utf-8"><title>Hermit</title><style>
html,body{height:100%;margin:0;background:#0b0e11}
body{display:grid;place-content:center;text-align:center;font:14px/1.5 system-ui,sans-serif;color:#8b97a5;-webkit-app-region:drag;user-select:none;opacity:0;animation:ver .2s ${TRAS} forwards}
b{display:block;font-size:20px;font-weight:600;color:#e8edf2}
@keyframes ver{to{opacity:1}}
</style><body role="status"><b>${t.abriendo}</b>${estreno ? t.abriendoEstreno : ''}</body></html>`
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}
