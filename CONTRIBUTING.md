# Cómo aportar a Hermit

Gracias por querer mejorar Hermit. Antes de abrir un PR:

1. **Abre un issue primero** si el cambio es grande o cambia cómo se usa la app, para hablarlo antes de que trabajes.
2. **Lee [`AGENTS.md`](AGENTS.md)**: ahí están las reglas del proyecto. Las más importantes:
   - La interfaz y los comentarios van en español.
   - Rápida y sencilla antes que completa: antes de añadir algo, piensa si se puede quitar otra cosa.
   - La paleta es la de Hermit (`web/src/styles.css`) y los iconos son de trazo (`web/src/Iconos.tsx`), nunca emojis.
   - Lo de un sistema (Windows, Mac o Linux) lleva su par en los otros.
3. **Comprueba tu cambio** con `npm run typecheck` y `npm test` y, si tocaste `skills/`, con `npm run comprobar-skills`.
4. **Formato por archivo**: antes de cambiar un archivo que aún no tiene el formato de Biome, dale formato en un commit
   aparte, solo de formato (`npm run formato -- <archivo>`, o `cargo fmt` en Rust); luego, tu cambio. La CI (`Calidad`)
   revisa el formato de los archivos que cambian. `npm run lint` muestra los avisos del código que tocas.
5. **Un PR por tema, hacia `desarrollo`**, con una descripción de qué cambia y por qué. `main` recibe `desarrollo` cuando
   un conjunto de cambios está terminado y probado.

## Lo que no entra

- Material de otras personas sin permiso: videos, imágenes, música, voces o transcripciones.
- Llaves, tokens o datos personales.
- Nada que haga que Hermit envíe datos de quien la usa a otro lado sin decirlo.

## Tu aporte y la licencia

Hermit se publica con la [Apache 2.0 con Commons Clause](LICENSE). Al enviar un aporte (código, skills, textos o
imágenes):

- Confirmas que es tuyo o que tienes derecho a aportarlo.
- Aceptas que se publique con la licencia de este repo.
- Le das a luchodev un permiso mundial, gratuito, perpetuo, irrevocable y no exclusivo para usarlo, modificarlo,
  sublicenciarlo y distribuirlo, también en la versión oficial de Hermit y en sus servicios de paga (por ejemplo, lo
  que en el roadmap dice «para quien apoya»).

Sigues siendo dueño de tu aporte y puedes usarlo como quieras.
