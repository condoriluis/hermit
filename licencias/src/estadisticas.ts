/**
 * Las estadísticas de la página de venta (myhermit.vercel.app) y de las descargas, en la tabla `visitas`
 * (migración 0013). La landing avisa cada página vista con `POST /mide` (un `sendBeacon`, sin cookies ni
 * datos personales: el Worker guarda país y ciudad que dice Cloudflare, el sistema y si es móvil, y de dónde
 * se vino; la IP solo entra en el hash de `sesion`, que cambia cada día y no se puede deshacer). Cada descarga
 * real cuenta `/descargar` con su `?so=`.
 *
 * Leerlas es solo del creador. `GET /panel` es la página, sin datos ni llave (se actualiza sola cada 30 s); el
 * marcador es `/panel#llave=…`: el fragmento no llega al servidor ni a sus registros, y la página guarda la llave en
 * `sessionStorage` y la borra de la barra. `GET /estadisticas/datos` es lo que consulta, con la llave `PUBLICAR` en
 * `Authorization: Bearer` (`delCreador`, que compara con `iguales`). Sin ella o con otra, 401; `?llave=` no cuenta.
 */
import { type Env, Rechazo, cupo, delCreador, json } from './comun.ts'
import type { Sistema } from './descargas.ts'

/** Lo más que anota una misma sesión al día: una persona navega, no genera cientos de páginas. */
const VISITAS_AL_DIA = 300
/** Y una descarga: quien baja el instalador una vez no lo baja treinta. */
const DESCARGAS_AL_DIA = 30
/** Las filas de «En vivo» y de cada lista del panel. */
const EN_VIVO = 25
const LISTA = 15

interface Cf {
  country?: string
  city?: string
  region?: string
  timezone?: string
}

/** Lo que dice Cloudflare de la conexión (`request.cf`); fuera del Worker no está. */
const cfDe = (req: Request): Cf => (req as Request & { cf?: Cf }).cf ?? {}

const agente = (req: Request) => req.headers.get('user-agent') ?? ''

/** La sesión es la conexión y el día, resumidos: cuenta visitantes sin guardar su IP. */
async function sesion(req: Request): Promise<string> {
  const dia = new Date().toISOString().slice(0, 10)
  const h = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`hermit:${req.headers.get('cf-connecting-ip') ?? ''}:${agente(req)}:${dia}`)
  )
  return [...new Uint8Array(h)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** El sistema en que navega quien visita, por su User-Agent. */
export function soDe(ua: string): string {
  if (/windows/i.test(ua)) return 'Windows'
  if (/android/i.test(ua)) return 'Android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'iOS'
  if (/mac os x|macintosh/i.test(ua)) return 'Mac'
  if (/linux/i.test(ua)) return 'Linux'
  return 'Otro'
}

/** Si entra desde el teléfono o la tableta, o desde la computadora. */
export function dispDe(ua: string): string {
  return /mobi|android|iphone|ipad|ipod/i.test(ua) ? 'móvil' : 'escritorio'
}

const MOTORES = [
  ['google', 'Google'],
  ['bing', 'Bing'],
  ['duckduckgo', 'DuckDuckGo'],
  ['yahoo', 'Yahoo'],
  ['ecosia', 'Ecosia'],
  ['baidu', 'Baidu'],
  ['yandex', 'Yandex']
] as const
const REDES = [
  ['tiktok', 'TikTok'],
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['youtube', 'YouTube'],
  ['youtu.be', 'YouTube'],
  ['whatsapp', 'WhatsApp'],
  ['telegram', 'Telegram'],
  ['t.me', 'Telegram'],
  ['reddit', 'Reddit'],
  ['twitter', 'X'],
  ['x.com', 'X'],
  ['linkedin', 'LinkedIn'],
  ['pinterest', 'Pinterest']
] as const
/** Si `host` es ese dominio o cuelga de él (`google.com.mx`, `m.youtube.com`), sin confundir `notgoogle.com`. */
const esDominio = (host: string, dominio: string) =>
  host === dominio || host.startsWith(`${dominio}.`) || host.endsWith(`.${dominio}`) || host.includes(`.${dominio}.`)

/**
 * De dónde se vino, como dominio o nombre conocido: el `referer` se queda en su host (nada de la ruta ni del
 * correo). Sin él, `null` (directo o la página misma, que el panel enseña como «directo»/«la página»).
 */
export function refDe(cabecera: string | null): string | null {
  if (!cabecera) return null
  let host: string
  try {
    host = new URL(cabecera).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
  if (!host || host === 'localhost' || host === '127.0.0.1') return null
  // La página y sus previews de Vercel (`myhermit-xxxx-….vercel.app`) son el mismo dominio: myhermit.vercel.app.
  if (host === 'myhermit.vercel.app' || host.endsWith('.vercel.app')) return 'myhermit.vercel.app'
  for (const [d, n] of [...MOTORES, ...REDES]) if (esDominio(host, d)) return n
  return host.slice(0, 60)
}

/** Una fila de `visitas`, con lo que se sabe de la conexión. */
async function anotar(
  req: Request,
  env: Env,
  ses: string,
  tipo: 'pagina' | 'descarga',
  ruta: string | null,
  so: string | null
): Promise<void> {
  const cf = cfDe(req)
  await env.DB.prepare(
    'INSERT INTO visitas (ts, sesion, tipo, ruta, ref, pais, ciudad, so, disp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      new Date().toISOString(),
      ses,
      tipo,
      ruta,
      refDe(req.headers.get('referer')),
      cf.country ?? null,
      cf.city ?? null,
      so ?? soDe(agente(req)),
      dispDe(agente(req))
    )
    .run()
}

/**
 * `POST /mide`: la página vista que avisa la landing (`{p: ruta}`). Nunca falla de cara a quien visita: aunque el
 * cuerpo no sea válido o se pase del cupo, contesta 204.
 */
export async function visita(req: Request, env: Env): Promise<Response> {
  const c = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const ruta = typeof c.p === 'string' && c.p.startsWith('/') ? c.p.slice(0, 120) : '/'
  const ses = await sesion(req)
  if (await cupo(env, ses, 'visitas', VISITAS_AL_DIA)) await anotar(req, env, ses, 'pagina', ruta, null).catch(() => {})
  return new Response(null, { status: 204 })
}

/**
 * Una descarga de verdad (la que sirve el binario, no el aviso de Mac ni una repetición por `Range`): la llama
 * `/descargar` con `ctx.waitUntil`, así que no retrasa la descarga ni la rompe si D1 falla.
 */
export async function descarga(req: Request, env: Env, so: Sistema): Promise<void> {
  const ses = await sesion(req)
  if (!(await cupo(env, ses, 'descargas', DESCARGAS_AL_DIA))) return
  await anotar(req, env, ses, 'descarga', null, so)
}

/**
 * `GET /panel`: la página de las estadísticas, que se actualiza sola cada 30 s. No lleva datos ni llave, así que no la
 * pide: los datos los trae ella con la llave en la cabecera. La firma es la de las demás rutas de `index.ts`.
 */
export async function panel(_req: Request, _env: Env, _url: URL): Promise<Response> {
  return new Response(pagina(), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer'
    }
  })
}

/** `GET /estadisticas/datos`: lo que el panel consulta para dibujarse y refrescarse, con la llave en la cabecera. */
export async function datos(req: Request, env: Env, _url: URL): Promise<Response> {
  if (!delCreador(req, env)) throw new Rechazo(401, 'No autorizado.')
  const hoy = new Date().toISOString().slice(0, 10)
  const q = <T>(sql: string, ...binds: (string | number)[]) =>
    env.DB.prepare(sql)
      .bind(...binds)
      .all<T>()
  const [totales, ultimos, paises, ciudades, horas, sistemas_, dispositivos, referentes, porSo] = await Promise.all([
    q<{ total: number; unicos: number; hoy: number; descargas: number }>(
      `SELECT COUNT(*) AS total, COUNT(DISTINCT sesion) AS unicos,
              SUM(CASE WHEN substr(ts, 1, 10) = ? THEN 1 ELSE 0 END) AS hoy,
              SUM(CASE WHEN tipo = 'descarga' THEN 1 ELSE 0 END) AS descargas
       FROM visitas`,
      hoy
    ),
    q<Vista>(`SELECT ts, tipo, ruta, pais, ciudad, ref, so, disp FROM visitas ORDER BY id DESC LIMIT ${EN_VIVO}`),
    q<Grupo>(
      `SELECT COALESCE(pais, '??') AS clave, COUNT(*) AS n, COUNT(DISTINCT sesion) AS u FROM visitas WHERE tipo = 'pagina' GROUP BY clave ORDER BY n DESC LIMIT ${LISTA}`
    ),
    q<Ciudad>(
      `SELECT COALESCE(pais, '??') AS pais, COALESCE(ciudad, '??') AS ciudad, COUNT(*) AS n FROM visitas WHERE tipo = 'pagina' GROUP BY pais, ciudad ORDER BY n DESC LIMIT ${LISTA}`
    ),
    q<{ h: number; n: number }>(
      `SELECT CAST(strftime('%H', ts) AS INTEGER) AS h, COUNT(*) AS n FROM visitas WHERE tipo = 'pagina' GROUP BY h`
    ),
    q<Grupo>(
      `SELECT COALESCE(so, '??') AS clave, COUNT(*) AS n FROM visitas WHERE tipo = 'pagina' GROUP BY clave ORDER BY n DESC`
    ),
    q<Grupo>(
      `SELECT COALESCE(disp, '??') AS clave, COUNT(*) AS n FROM visitas WHERE tipo = 'pagina' GROUP BY clave ORDER BY n DESC`
    ),
    q<Grupo>(
      `SELECT COALESCE(ref, 'directo') AS clave, COUNT(*) AS n FROM visitas WHERE tipo = 'pagina' GROUP BY clave ORDER BY n DESC LIMIT ${LISTA}`
    ),
    q<Grupo>(
      `SELECT COALESCE(so, '??') AS clave, COUNT(*) AS n, COUNT(DISTINCT sesion) AS u FROM visitas WHERE tipo = 'descarga' GROUP BY clave ORDER BY n DESC`
    )
  ])
  const horas24 = Array.from({ length: 24 }, (_, h) => horas.results.find((r) => r.h === h)?.n ?? 0)
  // Los previews de Vercel guardados antes del cambio se leen como el dominio real, juntos.
  const refMap = new Map<string, number>()
  for (const f of referentes.results) {
    const clave = f.clave.endsWith('.vercel.app') ? 'myhermit.vercel.app' : f.clave
    refMap.set(clave, (refMap.get(clave) ?? 0) + f.n)
  }
  const referentesLimpios = [...refMap.entries()]
    .map(([clave, n]) => ({ clave, n }))
    .sort((a, b) => b.n - a.n)
    .slice(0, LISTA)
  return json({
    ahora: new Date().toISOString(),
    total: totales.results[0]?.total ?? 0,
    unicos: totales.results[0]?.unicos ?? 0,
    hoy: totales.results[0]?.hoy ?? 0,
    descargas: totales.results[0]?.descargas ?? 0,
    ultimos: ultimos.results,
    paises: paises.results,
    ciudades: ciudades.results,
    horas: horas24,
    sistemas: sistemas_.results,
    dispositivos: dispositivos.results,
    referentes: referentesLimpios,
    descargasPorSo: porSo.results
  })
}

interface Grupo {
  clave: string
  n: number
  u?: number
}
interface Ciudad {
  pais: string
  ciudad: string
  n: number
}
interface Vista {
  ts: string
  tipo: string
  ruta: string | null
  pais: string | null
  ciudad: string | null
  ref: string | null
  so: string | null
  disp: string | null
}

/** Nombres de los países que más llegan, para leer el panel sin buscar códigos ISO. */
const PAISES: Record<string, string> = {
  BO: 'Bolivia',
  CO: 'Colombia',
  AR: 'Argentina',
  CL: 'Chile',
  PE: 'Perú',
  VE: 'Venezuela',
  EC: 'Ecuador',
  PY: 'Paraguay',
  UY: 'Uruguay',
  CR: 'Costa Rica',
  PA: 'Panamá',
  DO: 'Rep. Dominicana',
  GT: 'Guatemala',
  HN: 'Honduras',
  SV: 'El Salvador',
  NI: 'Nicaragua',
  CU: 'Cuba',
  PR: 'Puerto Rico',
  ES: 'España',
  US: 'Estados Unidos',
  BR: 'Brasil',
  PT: 'Portugal',
  DE: 'Alemania',
  FR: 'Francia',
  IT: 'Italia',
  GB: 'Reino Unido',
  NL: 'Países Bajos',
  CA: 'Canadá',
  IN: 'India',
  CN: 'China',
  JP: 'Japón',
  KR: 'Corea del Sur',
  AU: 'Australia'
}

/**
 * La página del panel: HTML+CSS+JS de un solo archivo, con la paleta de Hermit y barras en CSS puro. Pide
 * `/estadisticas/datos` cada 30 s y se dibuja sola; todo texto entra por `textContent`, sin HTML de fuera.
 */
function pagina(): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Hermit · Estadísticas</title>
<style>
:root{--fondo:#0b0e11;--tarjeta:#12161b;--borde:#232a33;--texto:#e8edf2;--suave:#8b97a5;--acento:#2dd4bf;--acento-suave:#5eead4}
*{box-sizing:border-box}body{margin:0;background:var(--fondo);color:var(--texto);font:15px/1.5 system-ui,sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:20px;margin:0}h2{font-size:13px;margin:0 0 12px;color:var(--suave);font-weight:600;text-transform:uppercase;letter-spacing:.06em}
.cab{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:20px}
.cab small{color:var(--suave)}
.tarjetas{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px}
.tarjeta{background:var(--tarjeta);border:1px solid var(--borde);border-radius:12px;padding:16px;transition:transform .3s ease,border-color .3s ease}
.tarjeta:hover{transform:translateY(-3px);border-color:#2dd4bf66}
.tarjeta b{display:block;font-size:26px;font-weight:800;font-variant-numeric:tabular-nums}
.tarjeta span{color:var(--suave);font-size:13px}
.rejilla{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.caja{background:var(--tarjeta);border:1px solid var(--borde);border-radius:12px;padding:16px;min-width:0}
.caja.ancha{grid-column:1/-1}
@keyframes entra{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.caja,.tarjeta{animation:entra .5s cubic-bezier(.22,1,.36,1) both}
.caja:nth-child(2){animation-delay:.05s}.caja:nth-child(3){animation-delay:.1s}.caja:nth-child(4){animation-delay:.15s}.caja:nth-child(5){animation-delay:.2s}.caja:nth-child(6){animation-delay:.25s}.caja:nth-child(7){animation-delay:.3s}.caja:nth-child(8){animation-delay:.35s}.caja:nth-child(9){animation-delay:.4s}
table{width:100%;border-collapse:collapse;font-size:14px}
td,th{padding:7px 8px;text-align:left;border-bottom:1px solid var(--borde);white-space:nowrap}
th{color:var(--suave);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.05em}
td:last-child,th:last-child{text-align:right}
tr:last-child td{border-bottom:0}
.mono{font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--suave)}
.punto{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;background:var(--acento)}
.barra{display:grid;grid-template-columns:minmax(90px,1.2fr) 2fr auto;gap:10px;align-items:center;padding:4px 0;font-size:13px}
.pista{height:8px;background:var(--borde);border-radius:4px;overflow:hidden}
.pista i{display:block;height:100%;background:linear-gradient(90deg,var(--acento),var(--acento-suave));border-radius:4px;transition:width .9s cubic-bezier(.22,1,.36,1)}
.barra:hover .pista i{filter:brightness(1.2)}
.barra b{text-align:right;font-variant-numeric:tabular-nums}
.horas{height:130px;padding-top:4px}
.horas svg{width:100%;height:118px;display:block;overflow:visible}
.hora-area{fill:url(#horaGrad);opacity:0;transition:opacity 1s ease .45s}
.hora-linea{fill:none;stroke:var(--acento);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset 1.4s cubic-bezier(.22,1,.36,1)}
.hora-punto{fill:var(--acento-2);stroke:var(--bg);stroke-width:2}
.hora-punto:hover{stroke-width:4}
.hora-eje{stroke:var(--borde);stroke-width:1}
.hora-etiqueta{fill:var(--suave);font-size:11px;font-family:ui-monospace,Consolas,monospace}
.vacio{color:var(--suave);font-size:14px;padding:12px 0}
.entrar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:var(--tarjeta);border:1px solid var(--borde);border-radius:12px;padding:16px;margin-bottom:16px}
.entrar[hidden]{display:none}
.entrar label{color:var(--suave);font-size:13px}
.entrar input{flex:1;min-width:200px;background:var(--fondo);color:var(--texto);border:1px solid var(--borde);border-radius:8px;padding:8px 10px;font:inherit}
.entrar button{background:var(--acento);color:var(--fondo);border:0;border-radius:8px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer}
#error{display:none;background:#3a1d1d;border:1px solid #7a3535;color:#f3b8b8;border-radius:10px;padding:12px;margin-bottom:16px;font-size:14px}
@media(max-width:640px){.barra{grid-template-columns:1fr auto}.pista{grid-column:1/-1;order:3}}
@media(prefers-reduced-motion:reduce){.caja,.tarjeta{animation:none!important}.pista i,.hora-linea,.hora-area{transition:none!important}}
</style></head><body><main>
<div id="error">No se pudieron leer las estadísticas. Si es la primera vez, aplica la migración 0013 y despliega el Worker.</div>
<form class="entrar" id="entrar" hidden><label for="llave">Llave del creador</label><input id="llave" type="password" autocomplete="current-password" required><button>Entrar</button></form>
<div class="cab"><h1>Hermit · Estadísticas</h1><small id="actualizado"></small></div>
<div class="tarjetas" id="tarjetas"></div>
<div class="rejilla">
  <section class="caja ancha"><h2>En vivo</h2><div id="vivo"></div></section>
  <section class="caja"><h2>Países</h2><div id="paises"></div></section>
  <section class="caja"><h2>Ciudades</h2><div id="ciudades"></div></section>
  <section class="caja ancha"><h2>Visitas por hora (UTC)</h2><div class="horas" id="horas"></div></section>
  <section class="caja"><h2>Sistema</h2><div id="sistemas"></div></section>
  <section class="caja"><h2>Dispositivo</h2><div id="dispositivos"></div></section>
  <section class="caja"><h2>De dónde vienen</h2><div id="referentes"></div></section>
  <section class="caja"><h2>Descargas por sistema</h2><div id="descargas"></div></section>
</div>
</main>
<script>
const PAISES=${JSON.stringify(PAISES)};
const $=id=>document.getElementById(id);
const num=n=>Number(n||0).toLocaleString('es');
// Lo que dice quien visita (ruta, ciudad, sistema) entra como texto: se recorta y se escapa antes de ir al HTML.
const esc=s=>String(s??'').slice(0,80).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function pais(c){return c==='??'?'—':(PAISES[c]||c)}
function barras(el,filas,{etiqueta=f=>f.clave}={}){
  if(!filas.length){el.innerHTML='<div class="vacio">Todavía no hay datos.</div>';return}
  const tope=Math.max(...filas.map(f=>Number(f.n)||0),1);
  el.innerHTML=filas.map(f=>'<div class="barra"><span>'+esc(etiqueta(f))+'</span><span class="pista"><i data-w="'+Math.round(Number(f.n)/tope*100)+'%" style="width:0"></i></span><b>'+num(f.n)+'</b></div>').join('');
  requestAnimationFrame(()=>{for(const i of el.querySelectorAll('.pista i'))i.style.width=i.dataset.w});
}
// Los números de las tarjetas suben desde 0 al cargar.
function cuenta(b,fin){
  const t0=performance.now(),dur=700;
  const paso=t=>{const p=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-p,3);b.textContent=num(Math.round(fin*e));if(p<1)requestAnimationFrame(paso)};
  requestAnimationFrame(paso);
}
function tabla(el,head,filas){
  if(!filas.length){el.innerHTML='<div class="vacio">Todavía no hay datos.</div>';return}
  el.innerHTML='<table><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr>'+filas.map(f=>'<tr>'+f.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</table>';
}
const hora=t=>new Date(t).toLocaleString('es',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
const NOMBRES_SO={windows:'Windows',mac:'Mac Intel','mac-arm64':'Mac Apple Silicon',linux:'Linux'};
// La llave del creador: del fragmento #llave= (no llega al servidor ni a sus registros) o del campo. Vive en
// sessionStorage, se borra de la barra de direcciones y viaja solo en la cabecera.
const GUARDA='hermit-panel-llave';
const frag=/(?:^#|&)llave=([^&]*)/.exec(location.hash);
if(frag){try{sessionStorage.setItem(GUARDA,decodeURIComponent(frag[1]))}catch(e){}}
if(frag||location.search)history.replaceState(null,'',location.pathname);
const llave=()=>sessionStorage.getItem(GUARDA)||'';
function pedirLlave(){$('entrar').hidden=false;$('llave').focus()}
$('entrar').addEventListener('submit',ev=>{
  ev.preventDefault();
  const v=$('llave').value.trim();
  if(!v)return;
  sessionStorage.setItem(GUARDA,v);
  $('llave').value='';$('entrar').hidden=true;
  cargar();
});
async function cargar(){
  const k=llave();
  if(!k){pedirLlave();return}
  try{
    const r=await fetch('/estadisticas/datos',{headers:{authorization:'Bearer '+k},cache:'no-store'});
    // Otra llave o ya no vale: se olvida y se vuelve a pedir.
    if(r.status===401){sessionStorage.removeItem(GUARDA);$('error').style.display='none';pedirLlave();return}
    if(!r.ok)throw 0;
    const d=await r.json();
    $('error').style.display='none';
    $('actualizado').textContent='Actualizado '+new Date(d.ahora).toLocaleTimeString('es')+' · cada 30 s';
    const tar=$('tarjetas');
    tar.innerHTML=[['Visitas',d.total],['Personas únicas',d.unicos],['Hoy',d.hoy],['Descargas',d.descargas]].map(([t,v])=>'<div class="tarjeta"><b>0</b><span>'+t+'</span></div>').join('');
    [...tar.children].forEach((c,i)=>cuenta(c.querySelector('b'),[['Visitas',d.total],['Personas únicas',d.unicos],['Hoy',d.hoy],['Descargas',d.descargas]][i][1]));
    tabla($('vivo'),['Hora','Qué','Dónde','Detalle'],d.ultimos.map(v=>[
      '<span class="mono">'+hora(v.ts)+'</span>',
      v.tipo==='descarga'?'<span class="punto"></span>Descarga '+esc(NOMBRES_SO[v.so]||v.so||''):'<span class="punto"></span>Página',
      esc([pais(v.pais),v.ciudad!=='??'?v.ciudad:null].filter(Boolean).join(', ')||'—'),
      '<span class="mono">'+esc(v.ruta||(v.so?v.so:'')||'')+'</span>'
    ]));
    barras($('paises'),d.paises,{etiqueta:f=>pais(f.clave)});
    barras($('ciudades'),d.ciudades,{etiqueta:f=>pais(f.pais)+', '+f.ciudad});
    // El día por hora: línea de área SVG que se dibuja sola, con puntos y su número al pasar el cursor
    const hh=$('horas'), W=1000, H=118, pad=28, base=H-16, maxH=Math.max(...d.horas,1);
    const pts=d.horas.map((n,h)=>[pad+h*(W-2*pad)/23, base-6-(n/maxH)*(base-30)]);
    let linea='M'+pts[0][0].toFixed(1)+' '+pts[0][1].toFixed(1);
    for(let i=0;i<pts.length-1;i++){
      const p0=pts[Math.max(0,i-1)],p1=pts[i],p2=pts[i+1],p3=pts[Math.min(pts.length-1,i+2)];
      linea+=' C'+(p1[0]+(p2[0]-p0[0])/6).toFixed(1)+' '+(p1[1]+(p2[1]-p0[1])/6).toFixed(1)+' '+(p2[0]-(p3[0]-p1[0])/6).toFixed(1)+' '+(p2[1]-(p3[1]-p1[1])/6).toFixed(1)+' '+p2[0].toFixed(1)+' '+p2[1].toFixed(1);
    }
    const area=linea+' L'+pts[23][0].toFixed(1)+' '+base+' L'+pts[0][0].toFixed(1)+' '+base+' Z';
    hh.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none"><defs><linearGradient id="horaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".32"/><stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/></linearGradient></defs>'
      +'<line class="hora-eje" x1="'+pad+'" y1="'+base+'" x2="'+(W-pad)+'" y2="'+base+'"/>'
      +[0,6,12,18,21].map(h=>'<text class="hora-etiqueta" x="'+(pad+h*(W-2*pad)/23)+'" y="'+(H-2)+'" text-anchor="middle">'+h+'</text>').join('')
      +'<path class="hora-area" d="'+area+'"/>'
      +'<path class="hora-linea" d="'+linea+'" pathLength="1"/>'
      +pts.map((p,i)=>'<circle class="hora-punto" cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3.5"><title>'+i+':00 · '+num(d.horas[i])+' visitas</title></circle>').join('')
      +'</svg>';
    requestAnimationFrame(()=>{const l=hh.querySelector('.hora-linea');if(l)l.style.strokeDashoffset='0';const a=hh.querySelector('.hora-area');if(a)a.style.opacity='1'});
    barras($('sistemas'),d.sistemas);
    barras($('dispositivos'),d.dispositivos);
    barras($('referentes'),d.referentes);
    barras($('descargas'),d.descargasPorSo,{etiqueta:f=>NOMBRES_SO[f.clave]||f.clave});
  }catch(e){$('error').style.display='block'}
}
cargar();setInterval(cargar,30000);
</script></body></html>`
}
