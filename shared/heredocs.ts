/**
 * Los archivos que un comando escribe con un heredoc (`cat > guion.md <<'EOF'`, `cat <<EOF > x`, `tee x <<EOF`), hasta
 * donde llegó el comando. La ruta va como la escribió el agente: relativa, a la carpeta donde está su consola.
 */
export function heredocs(command: string): { path: string; text: string }[] {
  const ruta = String.raw`("[^"\n]+"|'[^'\n]+'|[^\s;&|]+)`
  const fin = String.raw`<<-?\s*(['"]?)(\w+)`
  const abre = new RegExp(
    String.raw`(?:\bcat\s*>\s*${ruta}\s*${fin}\2|\bcat\s*${fin}\4\s*>\s*${ruta}|\btee\s+${ruta}\s*${fin}\8)[^\n]*\n`,
    'g'
  )
  const hechos: { path: string; text: string }[] = []
  for (let m; (m = abre.exec(command)); ) {
    const path = (m[1] ?? m[6] ?? m[7]).replace(/^(['"])(.*)\1$/, '$2')
    const marca = m[3] ?? m[5] ?? m[9]
    const cuerpo = command.slice(abre.lastIndex)
    const cierre = new RegExp(`^${marca}$`, 'm').exec(cuerpo)
    hechos.push({ path, text: cierre ? cuerpo.slice(0, Math.max(0, cierre.index - 1)) : cuerpo })
    if (!cierre) break
    abre.lastIndex += cierre.index + marca.length
  }
  return hechos
}

/** El comando sin los datos que escribe (`momentos.json`): en su fila se lee qué hace, no lo que lleva el archivo. */
export const sinDatos = (command: string) =>
  heredocs(command)
    .filter((h) => /\.json$/i.test(h.path) && h.text)
    .reduce((c, h) => c.replace(h.text, () => '…'), command)
