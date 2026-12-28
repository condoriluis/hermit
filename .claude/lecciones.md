# Lecciones

Cómo trabaja el equipo de agentes en Hermit. Lo lee toda sesión, con `AGENTS.md` y `.claude/traspaso.md`, antes de
cualquier otra cosa. Crece: una regla por lección, nunca se reescribe entera. Una regla que el dueño da en el chat entra
aquí en la misma sesión, por PR.

## El dueño

- Se le escribe en español, breve y claro. Solo para pedir una aprobación, una decisión que es suya o algo que solo él
  puede hacer (probar en su compu, crear una etiqueta, cambiar la protección del repo).
- Paso a paso: antes de tocar código se le explica la spec y el plan, y se espera su «sí». Una cosa a la vez; nada de
  mandarle todo de golpe.
- Commit, push a ramas compartidas, fusión y etiquetas solo con su aprobación. Las etiquetas las crea él.
- Nada de parches ni inventos: cada arreglo quita la causa, con un diseño limpio. Nada se rompe.
- Solo el agente principal habla con el dueño. Los demás agentes le reportan al principal, nunca al dueño.
- Al pedir una fusión se dice el PR, qué cambia, las comprobaciones propias y el estado del CI en los 4 sistemas, y se
  pregunta en un párrafo aparte.

## El equipo

- Todos los agentes son senior.
- Una issue = un agente = una rama = una copia de trabajo (`.claude/worktrees/`) = un PR. El agente abre el PR y nunca
  fusiona.
- Los agentes siempre tienen trabajo: mientras uno corre o al terminar, se lanzan otros sobre issues `ready-for-agent`
  que no toquen los mismos archivos (ver «Archivos» y «En paralelo con» de cada issue).
- El principal revisa cada PR: corre él mismo `npm run typecheck`, `npm test` y `npm run comprobar-skills`, prueba el
  cambio, espera el CI y deja un comentario de revisión. Luego pide la fusión al dueño.
- Al entregar un agente, el principal comprueba punto por punto que hizo todo lo pedido: cada criterio de aceptación de
  la issue, cada punto de su encargo, solo los archivos de la issue, el test que falla sin el arreglo, el CI en los 4
  sistemas, el autor y el cierre de cada commit y la limpieza. Si algo falta, está mal o tiene errores, se lo devuelve al
  mismo agente para corregirlo en el mismo PR, y vuelve a revisar hasta que esté completo. Solo entonces avisa al dueño.
- Tras fusionar: se cierra la issue y se borran la copia de trabajo y las ramas del agente, para que nadie arrastre
  contexto viejo.
- Los agentes comparten una carpeta temporal, y uno ya borró archivos de otro (dos veces: un documento del dueño y los
  registros de un agente). Cada agente escribe solo en su subcarpeta (`agente-<issue>/`) de la carpeta temporal y borra
  solo esa subcarpeta.

## Git y GitHub

- Autor de todo commit: `condoriluis` con el correo `noreply` de la cuenta. Cada commit termina con `Co-Authored-By` y
  `Claude-Session`.
- Eso vale también para un merge, un revert o un cherry-pick: un `git merge --no-edit` salió con el autor «Claude» y sin
  las líneas de cierre, y el dueño lo marcó como error. Cuando el principal pide a un agente un commit o un merge, le da
  el comando entero (`git -c user.name=condoriluis -c user.email=<noreply> merge --no-edit -m "<mensaje y cierre>"`).
  Antes de pedir una fusión, el principal revisa la lista de commits del PR: si uno no es de `condoriluis` o le falta el
  cierre, se corrige antes de avisar al dueño.
- Las ramas salen de `desarrollo` y vuelven a ella por PR; una spec grande trabaja en `spec/NN-<nombre>` y sus fases
  entran ahí por PR. Se fusiona con «Rebase and merge», nunca squash.
- `main` y `desarrollo` están protegidas: PR obligatorio, los 5 trabajos del CI en verde e historia lineal.
- Los PR hacia una rama `spec/...` solo corren `calidad` y Ubuntu. El principal pide los cuatro sistemas (Ubuntu, Windows
  y dos Mac) sobre la rama del agente con `comprobar.yml`, para no descubrir en el PR final los fallos de uno solo.
- Solo `gh api` (REST). Las specs, issues y PR se escriben en inglés; el código, los comentarios y los documentos, en
  español.

## Código

- Antes de cambiar un archivo sin el formato de Biome, un commit aparte solo de formato (`npm run formato -- <archivo>`).
  Nunca Biome sobre una carpeta entera. Los `.md` que cambian también pasan por el formato (el CI los revisa).
- Una spec a la vez, en el orden del plan (#15). Cada spec se parte en fases medibles; primero se mide, luego se decide.
- Cada arreglo trae un test que falla sin él.
- En Windows, una carpeta que se vigila con `fs.watch` va con sus nombres largos (`largo()` de `server/disco.ts`).
- «Todo debe ser editable desde el Editor»: subtítulos, audio, estilos… sin inventos.
