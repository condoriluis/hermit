/**
 * El lienzo del aspecto cómic: cada dibujo es una lámina a su distancia, la cámara se mueve entre ellas y la página las
 * reparte en viñetas. Las medidas van en px del cuadro del video; una capa, a cualquier distancia, sale de su tamaño con
 * la cámara quieta. Qué hace cada cosa en cada cuadro lo dice `comic-planos.ts`.
 */
import * as THREE from "three";
import { staticFile } from "remotion";
import { sprites } from "./comic-sprites";
import { sitio, type Suyo } from "./comic-suyos";

export type V2 = [number, number];
/** Una articulación: lo que está más allá de `p` hacia `dir` gira `a` con suavidad. Puntos de la imagen de 0 a 1; `r` y `lat`, en altos de imagen. */
export type Hueso = { p: V2; dir: V2; a: number; r: number; lat: number; largo?: number };
export type Capa = { tex: string; x: number; y: number; alto?: number; ancho?: number; d: number; giro?: number; piv?: V2; sx?: number; sy?: number; voltea?: boolean; alfa?: number; mece?: number; ola?: [number, number, number]; huesos?: Hueso[]; suma?: number; onda?: number; cae?: number; t?: number; tinta?: [string, number] };
export type Cam = { x?: number; y?: number; z?: number; giro?: number; yaw?: number; pitch?: number };
export type Escena = { cam: Cam; capas: Capa[] };
export type Vineta = { escena: Escena; q?: V2[]; borde?: number; corre?: V2; puntos?: number; roto?: number; tinta?: [string, string, number] };
export type Post = { flash?: [string, string, number]; barre?: V2; lineas?: [number, number, number, string]; tiembla?: V2; duo?: [string, string, number]; zafa?: number; orilla?: number; t: number };
export type Pagina = { vinetas: Vineta[]; post: Post; papel?: string };

const FOV = 40, TAN = Math.tan((FOV * Math.PI) / 360), REF = 5;
export let W = 1080, H = 1920;
/** El cuadro del video. */
export const mide = (w: number, h: number) => { W = w; H = h; };
export const px = (d: number) => (2 * d * TAN) / H;
/** Dónde cae en pantalla el punto (x, y) de la distancia d. */
export const proyecta = (c: Cam, x: number, y: number, d: number): V2 => {
  const k = px(d), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(c.pitch ?? 0, c.yaw ?? 0, c.giro ?? 0, "YXZ")).invert();
  const v = new THREE.Vector3((x - W / 2) * k - (c.x ?? 0) * px(REF), (H / 2 - y) * k + (c.y ?? 0) * px(REF), -d + (c.z ?? 0)).applyQuaternion(q);
  return [W / 2 + (v.x / -v.z / TAN) * (H / 2), H / 2 - (v.y / -v.z / TAN) * (H / 2)];
};
const color = (c: string) => { const n = parseInt(c.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const abre = async (src: string) => { const i = new Image(); i.src = staticFile(src); await i.decode(); return i; };
/** La imagen del usuario en un lienzo que mide lo que el dibujo que había: su sitio y su tamaño en el plano no cambian. */
async function pon(s: Suyo, antes: HTMLImageElement) {
  const suya = await abre(s.src), l = document.createElement("canvas"); [l.width, l.height] = [antes.naturalWidth, antes.naturalHeight];
  const c = l.getContext("2d")!; c.imageSmoothingQuality = "high"; c.drawImage(suya, ...sitio(s, suya.naturalWidth, suya.naturalHeight, l.width, l.height)); return l;
}
const PLENO = "varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }";

/** La página entera, con margen para que su borde no se vea. */
export const pleno = (): V2[] => [[-90, -90], [W + 90, -90], [W + 90, H + 90], [-90, H + 90]];

export class Motor {
  r: THREE.WebGLRenderer; cam = new THREE.PerspectiveCamera(FOV, W / H, 0.05, 100); esc = new THREE.Scene(); laminas: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  tex = new Map<string, THREE.Texture>(); usado = new Map<string, number>(); vez = 0; rt: THREE.WebGLRenderTarget[]; pag: THREE.WebGLRenderTarget; geo = new THREE.PlaneGeometry(1, 1, 64, 64); geoS = new THREE.PlaneGeometry(1, 1, 1, 1);
  plana = new THREE.Scene(); orto = new THREE.Camera(); vin: THREE.ShaderMaterial; post: THREE.ShaderMaterial; cuad: THREE.Mesh;
  constructor(lienzo: HTMLCanvasElement, public k: number, public suyos: Map<string, Suyo> = new Map()) {
    this.r = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: false, preserveDrawingBuffer: true }); this.r.setPixelRatio(1); this.r.setSize(W * k, H * k, false); this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.autoClear = false;
    const o = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }; this.rt = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(W * k, H * k, o)); this.pag = new THREE.WebGLRenderTarget(W * k, H * k, o);
    for (const [n, c] of Object.entries(sprites())) { const t = new THREE.CanvasTexture(c); this.ajusta(t); this.tex.set(`s:${n}`, t); }
    this.vin = new THREE.ShaderMaterial({ transparent: true, depthTest: false, uniforms: { a: { value: null }, q: { value: [0, 1, 2, 3].map(() => new THREE.Vector2()) }, borde: { value: 0 }, corre: { value: new THREE.Vector2() }, puntos: { value: 1 }, c1: { value: new THREE.Vector3() }, c2: { value: new THREE.Vector3() }, duo: { value: 0 }, roto: { value: 0 }, wh: { value: new THREE.Vector2(W, H) } }, vertexShader: PLENO, fragmentShader: `
      varying vec2 v; uniform sampler2D a; uniform vec2 q[4]; uniform float borde,puntos,duo,roto; uniform vec2 corre,wh; uniform vec3 c1,c2;
      void main(){ vec2 p=vec2(v.x,1.-v.y)*wh; float s=-1e5; for(int i=0;i<4;i++){ vec2 A=q[i],B=q[(i+1)%4]; vec2 e=normalize(B-A); float w=dot(p-A,e); s=max(s,dot(p-A,vec2(e.y,-e.x))+roto*(abs(fract(w/97.)-.5)*1.1+abs(fract(w/41.+.3)-.5)*.5-.4)); }
        float al=1.-smoothstep(-.7,.7,s); if(puntos<1.){ vec2 g=mat2(.82,.57,-.57,.82)*p/46.; vec2 c=fract(g)-.5; float k=clamp(puntos*2.6-(1.-v.y)*1.2+.0,0.,1.6); al*=1.-smoothstep(k*.74-.03,k*.74+.03,length(c)+.0001); }
        if(al<.002) discard; vec2 u=(p-corre)/wh; vec3 c=texture2D(a,vec2(u.x,1.-u.y)).rgb; float l=dot(c,vec3(.3,.59,.11)); c=mix(c,mix(c1,c2,smoothstep(.08,.85,l)),duo);
        float b=smoothstep(-borde-.7,-borde+.7,s)*step(.01,borde); float n=sin(p.x*.09)+sin(p.y*.071+p.x*.03); b=max(b,step(.01,borde)*smoothstep(-borde-1.8-n*1.2,-borde-.4-n*1.2,s)); c=mix(c,vec3(.09,.07,.122),b); gl_FragColor=vec4(c,al); }` });
    this.post = new THREE.ShaderMaterial({ depthTest: false, uniforms: { a: { value: null }, f1: { value: new THREE.Vector3() }, f2: { value: new THREE.Vector3() }, fk: { value: 0 }, barre: { value: new THREE.Vector2() }, tiembla: { value: new THREE.Vector2() }, lin: { value: new THREE.Vector3() }, linc: { value: new THREE.Vector3() }, d1: { value: new THREE.Vector3() }, d2: { value: new THREE.Vector3() }, dk: { value: 0 }, zafa: { value: 0 }, orilla: { value: 1 }, t: { value: 0 }, wh: { value: new THREE.Vector2(W, H) } }, vertexShader: PLENO, fragmentShader: `
      varying vec2 v; uniform sampler2D a; uniform vec3 f1,f2,lin,linc,d1,d2; uniform float fk,dk,zafa,orilla,t; uniform vec2 barre,tiembla,wh;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec3 lee(vec2 u){ if(abs(barre.x)+abs(barre.y)<.001) return texture2D(a,u).rgb; vec3 s=vec3(0.); for(int i=0;i<12;i++) s+=texture2D(a,u+barre*(float(i)/11.-.5)).rgb; return s/12.; }
      void main(){ vec2 u=v+tiembla; vec2 z=vec2(.7+zafa,-.4-zafa*.6)/wh; vec3 c=lee(u); c.r=mix(c.r,lee(u+z).r,.75); c.b=mix(c.b,lee(u-z).b,.6);
        vec2 p=vec2(v.x,1.-v.y)*wh; float l=dot(c,vec3(.3,.59,.11));
        c=mix(c,mix(d1,d2,smoothstep(.05,.8,l)),dk);
        if(lin.z>0.){ vec2 q=p-lin.xy; float an=atan(q.y,q.x)*30.; float i=floor(an); float n=h(vec2(i,floor(t*12.))); float w=.5*smoothstep(.0,1.,length(q)/(min(wh.x,wh.y)*.833)-.32+(n-.6)*.75)*lin.z; float m=step(.45,n)*(1.-smoothstep(w-.04,w+.04,abs(fract(an)-.5))); c=mix(c,linc,m*.92); }
        vec2 e=(v-.5)*vec2(1.,1.12); float o=smoothstep(.46,.92,length(e))*orilla; vec2 g=fract(mat2(.88,.47,-.47,.88)*p/13.)-.5; float dot_=1.-smoothstep(o*.55-.06,o*.55+.06,length(g)); c=mix(c,c*vec3(.30,.24,.42),dot_*step(.02,o)*.72);
        if(fk>0.){ float s=step(.42,l); c=mix(c,mix(f1,f2,s),fk); }
        float gr=h(floor(p/1.5))*.6+h(floor(p/5.))*.4; c*=.972+.045*gr; gl_FragColor=vec4(c,1.); }` });
    this.cuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.vin); this.cuad.frustumCulled = false; this.plana.add(this.cuad);
  }
  ajusta(t: THREE.Texture) { t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; }
  /** Trae los dibujos que faltan y suelta los que llevan rato sin salir. */
  async trae(ns: string[]) {
    this.vez++; await Promise.all([...new Set(ns)].map(async (n) => { this.usado.set(n, this.vez); if (this.tex.has(n)) return; const i = await abre(`dibujos/${n}.png`), suyo = this.suyos.get(n); const t = suyo ? new THREE.CanvasTexture(await pon(suyo, i)) : new THREE.Texture(i); this.ajusta(t); this.tex.set(n, t); }));
    for (const [n, v] of this.usado) if (v < this.vez - 40) { this.tex.get(n)?.dispose(); this.tex.delete(n); this.usado.delete(n); }
  }
  lamina(i: number) {
    if (!this.laminas[i]) { const m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { a: { value: null }, alfa: { value: 1 }, mece: { value: 0 }, onda: { value: 0 }, cae: { value: 0 }, t: { value: 0 }, pr: { value: 1 }, ola: { value: new THREE.Vector3() }, suma: { value: 0 }, hp: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, hd: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, tc: { value: new THREE.Vector3() }, tk: { value: 0 } },
      vertexShader: "varying vec2 v; uniform float mece,onda,cae,t,pr; uniform vec3 ola; uniform vec4 hp[3],hd[3]; void main(){ v=uv; vec2 q=vec2(uv.x*pr,1.-uv.y); for(int i=0;i<3;i++){ if(hp[i].z!=0.){ vec2 e=q-hp[i].xy, d=hd[i].xy; float l=abs(e.x*d.y-e.y*d.x); float w=smoothstep(0.,hp[i].w,dot(e,d))*(1.-smoothstep(hd[i].z,hd[i].z*1.5,l)); if(hd[i].w>0.) w*=1.-smoothstep(hd[i].w,hd[i].w*1.6,dot(e,d)); float a=hp[i].z*w; q=hp[i].xy+vec2(e.x*cos(a)-e.y*sin(a),e.x*sin(a)+e.y*cos(a)); } } vec3 p=vec3(q.x/pr-.5,.5-q.y,0.); float b=1.-uv.y, h=smoothstep(.5,1.,uv.y); p.x+=mece*b*b; p.y+=onda*sin(uv.x*9.+t*6.)*h; p.x+=onda*.5*sin(uv.y*9.+t*5.)*h; p.y-=cae*pow(abs(uv.x-.5)*2.,2.); p.y+=ola.x*sin(uv.x*ola.y+t*ola.z)*(.3+.7*uv.y); p.x+=ola.x*.45/pr*sin(uv.x*ola.y*1.7+t*ola.z*.8+1.)*uv.y*uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }",
      fragmentShader: "varying vec2 v; uniform sampler2D a; uniform float alfa,tk,suma; uniform vec3 tc; void main(){ vec4 c=texture2D(a,v); c.rgb=mix(c.rgb,tc*c.a,tk); gl_FragColor=vec4(c.rgb*alfa,c.a*alfa*(1.-suma)); }" })); m.frustumCulled = false; this.laminas[i] = m; this.esc.add(m); }
    return this.laminas[i];
  }
  pinta(e: Escena, a: THREE.WebGLRenderTarget) {
    const c = e.cam; this.cam.position.set((c.x ?? 0) * px(REF), -(c.y ?? 0) * px(REF), -(c.z ?? 0)); this.cam.rotation.set(c.pitch ?? 0, c.yaw ?? 0, c.giro ?? 0, "YXZ");
    this.laminas.forEach((m) => (m.visible = false));
    e.capas.forEach((l, i) => { if (l.d - (c.z ?? 0) < 0.12 || (l.alfa ?? 1) <= 0) return; const m = this.lamina(i), t = this.tex.get(l.tex); if (!t) throw new Error(`Falta el dibujo ${l.tex}`); const im = t.image as { width: number; height: number }; const k = px(l.d), pr = im.width / im.height; m.geometry = l.tex.startsWith("s:") ? this.geoS : this.geo;
      const al = l.alto && l.ancho ? Math.max(l.alto, l.ancho / pr) : l.alto ?? (l.ancho ?? 100) / pr, an = al * pr; const [pu, pv] = l.piv ?? [0.5, 0.5]; const g = -(l.giro ?? 0), sx = (l.sx ?? 1) * (l.voltea ? -1 : 1), sy = l.sy ?? 1; const [ox, oy] = [(0.5 - pu) * an * sx, (pv - 0.5) * al * sy]; const [X, Y] = [(l.x - W / 2) + (pu - 0.5) * an, (H / 2 - l.y) - (pv - 0.5) * al];
      m.position.set((X + ox * Math.cos(g) - oy * Math.sin(g)) * k, (Y + ox * Math.sin(g) + oy * Math.cos(g)) * k, -l.d); m.rotation.z = g; m.scale.set(an * k * sx, al * k * sy, 1); m.renderOrder = i; m.visible = true;
      const u = m.material.uniforms; u.a.value = t; u.alfa.value = l.alfa ?? 1; u.mece.value = l.mece ?? 0; u.onda.value = l.onda ?? 0; u.cae.value = l.cae ?? 0; u.t.value = l.t ?? 0; u.pr.value = pr; u.suma.value = l.suma ?? 0; u.ola.value.set(...(l.ola ?? [0, 0, 0])); for (let j = 0; j < 3; j++) { const h = l.huesos?.[j]; u.hp.value[j].set((h?.p[0] ?? 0) * pr, h?.p[1] ?? 0, h?.a ?? 0, h?.r ?? 1); if (h) { const n = Math.hypot(...h.dir); u.hd.value[j].set(h.dir[0] / n, h.dir[1] / n, h.lat, h.largo ?? 0); } } u.tk.value = l.tinta?.[1] ?? 0; if (l.tinta) u.tc.value = color(l.tinta[0]); });
    this.r.setRenderTarget(a); this.r.setClearColor("#17121f", 1); this.r.clear(); this.r.render(this.esc, this.cam);
  }
  dibuja(p: Pagina) {
    const sola = p.vinetas.length === 1 && !p.vinetas[0].q && !p.vinetas[0].tinta; p.vinetas.forEach((x, i) => this.pinta(x.escena, this.rt[i])); let fin = this.rt[0];
    if (!sola) { this.r.setRenderTarget(this.pag); this.r.setClearColor(p.papel ?? "#fff0d0", 1); this.r.clear(); this.cuad.material = this.vin; const u = this.vin.uniforms;
      p.vinetas.forEach((x, i) => { const q = x.q ?? pleno(); q.forEach((z, j) => u.q.value[j].set(z[0], z[1])); u.a.value = this.rt[i].texture; u.borde.value = x.borde ?? 0; u.corre.value.set(...(x.corre ?? [0, 0])); u.puntos.value = x.puntos ?? 1; u.roto.value = x.roto ?? 0; u.duo.value = x.tinta?.[2] ?? 0; if (x.tinta) { u.c1.value = color(x.tinta[0]); u.c2.value = color(x.tinta[1]); } this.r.render(this.plana, this.orto); }); fin = this.pag; }
    const u = this.post.uniforms, o = p.post; u.a.value = fin.texture; u.fk.value = o.flash?.[2] ?? 0; if (o.flash) { u.f1.value = color(o.flash[0]); u.f2.value = color(o.flash[1]); } u.dk.value = o.duo?.[2] ?? 0; if (o.duo) { u.d1.value = color(o.duo[0]); u.d2.value = color(o.duo[1]); } u.barre.value.set(...(o.barre ?? [0, 0])); u.tiembla.value.set(...(o.tiembla ?? [0, 0])); u.lin.value.set(o.lineas?.[0] ?? 0, o.lineas?.[1] ?? 0, o.lineas?.[2] ?? 0); if (o.lineas) u.linc.value = color(o.lineas[3]); u.zafa.value = o.zafa ?? 0; u.orilla.value = o.orilla ?? 1; u.t.value = o.t;
    this.cuad.material = this.post; this.r.setRenderTarget(null); this.r.render(this.plana, this.orto);
  }
}
