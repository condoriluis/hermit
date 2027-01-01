export const es = {
  // server/espacio.ts
  grupos: {
    temporales: {
      nombre: 'Temporales de los renders',
      detalle: 'Lo que Remotion deja en la carpeta temporal al empaquetar y renderizar. Nada lo vuelve a usar.'
    },
    renders: {
      nombre: 'Pedazos de render',
      detalle:
        'Las partes que se guardan para no renderizar todo otra vez, de videos terminados o que no tocas hace días. Los videos finales se quedan; si cambias uno, su siguiente render tarda más.'
    },
    modulos: {
      nombre: 'Dependencias repetidas',
      detalle: 'Cada video traía su propia copia de lo mismo (cerca de 1 GB). Queda una sola, que comparten todos.'
    },
    caches: {
      nombre: 'Cachés viejas del empaquetado',
      detalle: 'Remotion guarda una nueva cada vez que cambia algo y nunca borra las viejas. Quedan las dos más nuevas.'
    },
    perfiles: {
      nombre: 'Perfiles viejos del navegador',
      detalle: 'Copias de respaldo de perfiles del navegador que ya se cambiaron.'
    },
    fuentes: {
      nombre: 'Videos bajados de internet',
      detalle:
        'Los originales de videos que terminaste hace más de una semana. El video final no los usa; si lo rehaces, se vuelven a bajar.'
    },
    python: {
      nombre: 'Otra copia del Python de Hermit',
      detalle: 'Una instalación vieja de la IA local (torch, Whisper) que Hermit ya no usa.'
    },
    adjuntos: {
      nombre: 'Adjuntos de hilos borrados',
      detalle: 'Imágenes y audios que pegaste en hilos que ya no existen, de hace más de una semana.'
    },
    agentes: {
      nombre: 'Basura de los agentes y de Python',
      detalle:
        'Carpetas de configuración vacías que los agentes crean en la carpeta del estilo, y los `__pycache__` de los episodios. Todo se rehace solo.'
    },
    sueltos: {
      nombre: 'Archivos sueltos en la carpeta del estilo',
      detalle:
        'Lo que quedó en la raíz del estilo en vez de dentro de su episodio: scripts de un solo uso, capturas, restos de agentes. La marca de tu estilo no se toca; revísalos antes de borrar.'
    }
  },
  ocupado: 'Ya se está liberando espacio. Espera a que termine.',
  seQueda: 'Hay una carpeta que no se toca: se está renderizando, exportando o subtitulando un video de su carpeta.',
  grupoDesconocido: 'No conozco ese grupo.',
  // server/trabajo.ts
  raizDelDisco: 'Elige una carpeta, no la raíz del disco.',
  elRepo: 'Esa carpeta es el repo de Hermit. Elige otra.',
  noEsCarpeta: (ruta: string) => `${ruta} no es una carpeta.`
}
