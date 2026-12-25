/** Un texto cualquiera como HTML: se lee tal cual, sin que nada suyo haga de etiqueta. Entre etiquetas, no en un atributo. */
export const textoAHtml = (t: string) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
