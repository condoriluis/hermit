<p align="center">
  <img src="docs/imagenes/portada.png" alt="Hermit: tu agente de IA hace el video, tú lo ves trabajar. Gratis para Windows, Mac y Linux" width="100%">
</p>

<p align="center">
  <img alt="Windows, Mac y Linux" src="https://img.shields.io/badge/Windows%20%C2%B7%20Mac%20%C2%B7%20Linux-171512?logo=electron&logoColor=ede6d6">
  <img alt="Con IA" src="https://img.shields.io/badge/con-11%20agentes%20de%20IA-2dd4bf?labelColor=171512">
  <a href="LICENSE"><img alt="Licencia: Apache 2.0 con Commons Clause" src="https://img.shields.io/badge/licencia-Apache%202.0%20%2B%20Commons%20Clause-ede6d6?labelColor=171512"></a>
</p>

<p align="center">
  <a href="https://myhermit.vercel.app/#descargar"><b>Descargar</b></a> ·
  <a href="https://myhermit.vercel.app">Página oficial</a> ·
  <a href="https://myhermit.vercel.app/#apoyo">Apoyar</a>
</p>

---

**Hermit** es una app de escritorio que crea contenido de forma local: **videos** en 13 estilos (verticales para TikTok, Reels y Shorts, y horizontales para YouTube), **imágenes con IA** y **presentaciones** en PowerPoint y PDF. Eliges una tarjeta, le das un tema o un enlace, y tu agente de inteligencia artificial investiga, redacta, produce y te entrega el resultado en tu computadora. Todo transparente: ves el progreso en tiempo real y pides cambios en lenguaje natural.

Creado y mantenido por **luchodev**. Es gratis, y apoyarla es opcional. Lo que sí puede costar es tu agente de IA: Hermit trabaja con tu propia cuenta.

<p align="center">
  <img src="docs/imagenes/portada-app.png" alt="La pantalla de inicio de Hermit, con las cards de sus 13 estilos de video" width="86%">
</p>

## Requisitos

| Sistema | Versión                                       |
| ------- | --------------------------------------------- |
| Windows | 10 y 11, de 64 bits                           |
| Mac     | macOS 11 o superior, Intel y Apple Silicon    |
| Linux   | AppImage para x86_64, probado en Ubuntu 24.04 |

## Cómo funciona

Cada formato es una **herramienta** visible en la pantalla principal:

| Fase        | Qué pasa                                                             |
| ----------- | -------------------------------------------------------------------- |
| **Idea**    | Investiga el tema: lee el enlace, recopila fuentes y reúne material. |
| **Guion**   | Redacta el guion con gancho inicial y remate de impacto.             |
| **Voz**     | Puedes subir tu grabación de audio o generar voz con IA.             |
| **Video**   | Ensambla las escenas y renderiza el contenido localmente.            |
| **Entrega** | El resultado final listo: video, presentación o imagen.              |

## Correr desde el código

```bash
git clone https://github.com/condoriluis/hermit.git
cd hermit
npm ci
npm start
```

`npm start` inicia el servidor local en `http://localhost:4848` y abre la ventana de Hermit.

## Arquitectura

| Pieza                   | Con qué                                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ventana de escritorio   | [Electron](https://www.electronjs.org) empaquetado para Windows, Mac y Linux                                                                                                                      |
| Interfaz de usuario     | React 19 y Vite (`web/`)                                                                                                                                                                          |
| Servidor local          | Node.js (`server/`): sesiones, websockets, tareas en segundo plano                                                                                                                                |
| Página oficial          | Next.js, en su propio repo                                                                                                                                                                        |
| Los agentes             | Tu agente de IA favorito con tu propia cuenta: Claude, ChatGPT (Codex), Gemini, Devin, Grok, Cursor, Muse, Pi, DeepSeek, OpenCode y Antigravity                                                   |
| Los videos              | [Remotion](https://www.remotion.dev) en varios estilos, clips de Google Flow (Veo) en las novelas, y Python + FFmpeg para voz, subtítulos y montaje; las imágenes salen de Flow, ChatGPT o Gemini |
| El cobro y la comunidad | Un Worker de Cloudflare con D1 y R2 (`licencias/`); se paga con PayPal o QR                                                                                                                       |

```
electron/   la ventana de escritorio
server/     el servidor local que corre los agentes
web/        la interfaz
shared/     los tipos que comparten servidor e interfaz
skills/     las cards: 13 estilos de video, imágenes, presentaciones y sus herramientas
licencias/  el cobro del apoyo, la comunidad y las descargas (Cloudflare Worker)
nube/       la nube que publica en Instagram (Cloudflare Worker)
python/     los procesos de Python de Hermit
crates/     el módulo nativo de Rust
scripts/    compilar, publicar y desplegar
docs/       las decisiones (adr/) y las guías para agentes (agents/)
```

Las reglas del proyecto y el mapa del código están en [`AGENTS.md`](AGENTS.md) y
[`docs/agents/mapa.md`](docs/agents/mapa.md).

## Roadmap

Las metas se cuentan con las personas que apoyan hoy. Quien apoya recibe cada versión nueva 7 días antes que el resto;
si una meta se cumple antes, el creador la libera para todos desde la comunidad.

| Personas que apoyan | Qué sale                                                                |
| ------------------- | ----------------------------------------------------------------------- |
| 25                  | Hermit firmada por Apple: en Mac se abre sin avisos y se actualiza sola |
| 100                 | Publicar en Instagram y Facebook, con la API oficial de Meta            |
| 250                 | La tienda de estilos: sube los tuyos y usa los de la comunidad          |

Ya están hechas: publicar en **YouTube**, con su API oficial y tus propias credenciales de Google Cloud, y en
**TikTok**, con tu sesión. En Instagram ya puedes publicar si montas tu propia conexión con Meta y Cloudflare.

El orden lo puede cambiar la comunidad: se vota dentro de Hermit, y el voto de un Fundador vale doble.
[Míralo en vivo en la página](https://myhermit.vercel.app/#roadmap).

## Apoya a Hermit

Hermit es gratis y lo seguirá siendo. Si te sirve, puedes [apoyarla](https://myhermit.vercel.app/#apoyo) desde
5 USD al mes (o 50 USD al año): con ese apoyo salen las metas del roadmap. Las primeras 25 personas que apoyan son
**Fundadores** para siempre, con insignia en la comunidad, su nombre en los créditos de la página y voto doble.

## Aportar

Los PRs son bienvenidos. Lee [`CONTRIBUTING.md`](CONTRIBUTING.md) antes de empezar: la interfaz va en español, la
paleta es la de Hermit y cada cambio se comprueba en Windows, Mac y Linux. Para reportar un problema de seguridad, no
abras un issue: sigue [`SECURITY.md`](SECURITY.md).

## Créditos

El estilo **Documental** parte de EDITOR V1, de [NextPhase AI](https://www.skool.com/nextphase-5790/about), que
venía para HyperFrames; en Hermit se dibuja con Remotion.

## Licencia

**Gratis para usar y modificar, sin reventa.** Puedes usar Hermit para lo que quieras (también para trabajos de
paga), modificarla y compartirla. Lo que no puedes es venderla, ni una versión modificada, ni un servicio cuyo valor
venga de ella. Los videos que hagas son tuyos y los puedes vender. Es la [Apache 2.0 con Commons Clause](LICENSE), a
nombre de [luchodev](https://myhermit.vercel.app); por esa condición no es «open source» según la definición de la OSI.

Remotion, con que se dibujan varios estilos de video y los modelos 3D, tiene su
[propia licencia](https://www.remotion.dev/license): gratis para personas y
equipos pequeños; las empresas más grandes pagan la suya. Hermit no está afiliada, patrocinada ni respaldada por
Anthropic ni por OpenAI.

<p align="center"><sub>Hecho por <a href="https://myhermit.vercel.app">luchodev</a> en Bolivia</sub></p>
