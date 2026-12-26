/**
 * El estudio: pone las piezas, las ilumina como en una foto de producto y las corta. Todo sale de lo que se le pasa para ese
 * cuadro (`Toma`), sin memoria de los anteriores.
 *
 * El corte es de verdad: lo que queda del lado que se quita no se dibuja, y donde el plano atraviesa un sólido se pinta su
 * tapa. Para saber dónde, se cuentan las caras de la pieza que hay detrás del plano en cada píxel (con la plantilla de la
 * tarjeta): si son impares, el plano está dentro de ella.
 */
import * as THREE from "three";
import type { Camara } from "./camara";
import type { Malla, V3 } from "./formas";
import { MATERIALES, type Material } from "./materiales";
import type { M4, Objeto } from "./mecanismo";

/** Se quita lo que cumple `n · p > d` en todos los planos a la vez: uno corta por la mitad; dos, un cuarto. */
export type Plano = { n: V3; d: number };
export type Toma = {
  camara: Camara;
  posturas: Record<string, M4>;
  aparta: Record<string, V3>;
  corte: Plano[];
  /** Cuánto se ve cada pieza (1 si no se dice). */
  ve?: Record<string, number>;
  /** Las que se encienden al nombrarlas, de 0 a 1. */
  brilla?: Record<string, number>;
  piso: number;
};
export type Aspecto = {
  fondo: [string, string]; // el centro y el borde del ciclorama
  piso: string;
  llave: string;
  relleno: string;
  contra: string;
  acento: string;
  luz: number;
  refleja: number;
  sombra: number;
};
export const ASPECTOS: Record<string, Aspecto> = {
  estudio: { fondo: ["#4b5059", "#15171b"], piso: "#2b2e34", llave: "#fff1de", relleno: "#b9cdea", contra: "#ffffff", acento: "#ff8a3c", luz: 1, refleja: 0.22, sombra: 0.6 },
};

const CORTE = /* glsl */ `
uniform vec4 uPlano[2];
uniform int uPlanos;
bool quitado(vec3 p) {
  if (uPlanos == 0) return false;
  if (dot(uPlano[0].xyz, p) - uPlano[0].w <= 0.0) return false;
  return uPlanos == 1 || dot(uPlano[1].xyz, p) - uPlano[1].w > 0.0;
}
`;

/** El ruido que da el grano de cada material: una textura que se repite sin costura. */
function ruidoTextura(): THREE.DataTexture {
  const n = 256;
  const datos = new Uint8Array(n * n * 4);
  const azar = (x: number, y: number, s: number) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const capa = (x: number, y: number, celdas: number, s: number) => {
    const [u, v] = [(x / n) * celdas, (y / n) * celdas];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const f = (t: number) => t * t * (3 - 2 * t);
    const [a, b] = [f(u - i), f(v - j)];
    const g = (p: number, q: number) => azar(p % celdas, q % celdas, s);
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      datos[k] = 255 * (0.5 * capa(x, y, 8, 1) + 0.3 * capa(x, y, 16, 2) + 0.2 * capa(x, y, 32, 3));
      datos[k + 1] = 255 * (0.6 * capa(x, y, 64, 4) + 0.4 * capa(x, y, 128, 5));
      datos[k + 2] = 255 * azar(x, y, 6);
      datos[k + 3] = 255 * capa(x, y, 32, 7);
    }
  const t = new THREE.DataTexture(datos, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const ACABADO = { liso: 0, cepillado: 1, fundido: 2, carne: 3, veta: 4, torneado: 5 } as const;

/** Las cajas de luz del estudio, que es lo que un metal refleja: sin ellas un cromo es gris. */
function ambiente(r: THREE.WebGLRenderer, a: Aspecto): THREE.Texture {
  const s = new THREE.Scene();
  const caja = (color: string, fuerza: number, w: number, h: number, pos: V3) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(fuerza), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  const cuarto = new THREE.Mesh(
    new THREE.SphereGeometry(30, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "varying vec3 p; void main(){ float y = normalize(p).y; gl_FragColor = vec4(mix(vec3(0.07,0.072,0.08), vec3(0.42,0.44,0.48), smoothstep(-0.6, 0.9, y)), 1.0); }",
    }),
  );
  s.add(cuarto);
  caja(a.llave, 7.5 * a.luz, 8, 5, [-8, 9, 8]);
  caja(a.relleno, 3.2 * a.luz, 3.4, 13, [13, 2, 5]);
  caja(a.contra, 5 * a.luz, 12, 2.2, [2, 9, -11]);
  caja(a.contra, 5 * a.luz, 1.6, 12, [-13, 1, -5]);
  // Un panel enorme y tenue de frente: es lo que da color a una cara de metal que mira a la cámara.
  caja(a.llave, 0.95 * a.luz, 17, 13, [-3, 3, 13]);
  caja("#ffffff", 0.7 * a.luz, 20, 4, [0, -8, 9]);
  const g = new THREE.PMREMGenerator(r);
  const t = g.fromScene(s, 0.018, 0.1, 100).texture;
  g.dispose();
  return t;
}

const PANTALLA = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

export class Estudio {
  private r: THREE.WebGLRenderer;
  private escena = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera();
  private piezas = new Map<string, { grupo: THREE.Group; eslabones: THREE.Mesh[]; mat: THREE.MeshStandardMaterial; u: Record<string, THREE.IUniform>; cuenta: THREE.Mesh[]; tapas: THREE.Mesh[]; caja: THREE.Box3; corta: boolean }>();
  private planos = { uPlano: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uPlanos: { value: 0 } };
  private luz: THREE.DirectionalLight;
  private piso: THREE.Mesh;
  private pisoU: Record<string, THREE.IUniform>;
  private rt: THREE.WebGLRenderTarget;
  private rtEspejo: THREE.WebGLRenderTarget;
  private rtAo: THREE.WebGLRenderTarget;
  private rtAo2: THREE.WebGLRenderTarget;
  private pinta = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private lienzo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private ao: THREE.ShaderMaterial;
  private limpia: THREE.ShaderMaterial;
  private final: THREE.ShaderMaterial;
  private ruido = ruidoTextura();
  private tam: number;

  constructor(
    canvas: HTMLCanvasElement,
    private objeto: Objeto,
    mallas: Record<string, Malla>,
    private ancho: number,
    private alto: number,
    aspecto: Aspecto,
  ) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.r = r;
    r.setPixelRatio(1);
    r.setSize(ancho, alto, false);
    r.autoClear = false;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    const caja = new THREE.Box3();
    for (const m of Object.values(mallas)) caja.union(new THREE.Box3(new THREE.Vector3(...m.min), new THREE.Vector3(...m.max)));
    this.tam = 1;

    this.escena.environment = ambiente(r, aspecto);
    this.escena.environmentIntensity = 0.95 * aspecto.luz;
    this.luz = new THREE.DirectionalLight(aspecto.llave, 2.6 * aspecto.luz);
    this.luz.castShadow = true;
    this.luz.shadow.mapSize.set(2048, 2048);
    this.luz.shadow.radius = 9;
    this.luz.shadow.bias = -0.0004;
    this.luz.shadow.normalBias = 0.015;
    const contra = new THREE.DirectionalLight(aspecto.contra, 1.5 * aspecto.luz);
    contra.position.set(5, 6, -8);
    this.escena.add(this.luz, this.luz.target, contra);

    let orden = 0;
    for (const [id, p] of Object.entries(objeto.piezas)) this.piezas.set(id, this.pieza(p.material, p.color, mallas[id], orden++, p.corta !== false && !p.cadena, p.cadena?.n ?? 0));

    const medio = (w: number, h: number, mas: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...mas });
    this.rt = medio(ancho, alto, { samples: 4, stencilBuffer: true, depthTexture: this.hondo(ancho, alto) });
    const [w4, h4] = [Math.round(ancho / 2.5), Math.round(alto / 2.5)];
    this.rtEspejo = medio(w4, h4, { stencilBuffer: true, depthTexture: this.hondo(w4, h4) });
    const [w2, h2] = [Math.round(ancho / 2), Math.round(alto / 2)];
    this.rtAo = medio(w2, h2, { depthBuffer: false });
    this.rtAo2 = medio(w2, h2, { depthBuffer: false });

    const [c0, c1] = aspecto.fondo.map((c) => new THREE.Color(c));
    this.pisoU = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      c0: { value: c0 },
      c1: { value: c1 },
      cp: { value: new THREE.Color(aspecto.piso) },
      espejo: { value: this.rtEspejo.texture },
      hondoEspejo: { value: this.rtEspejo.depthTexture },
      pantalla: { value: new THREE.Vector2(ancho, alto) },
      refleja: { value: aspecto.refleja },
      sombra: { value: aspecto.sombra },
      radio: { value: 6 },
      centro: { value: new THREE.Vector3() },
      ruido: { value: this.ruido },
    };
    const FONDO = "vec3 fondo(vec2 u){ vec2 d = (u - vec2(0.5, 0.56)) * vec2(0.95, 0.9); return mix(c0, c1, smoothstep(0.0, 0.72, length(d))); }";
    this.piso = new THREE.Mesh(
      new THREE.CircleGeometry(400, 64),
      new THREE.ShaderMaterial({
        lights: true,
        uniforms: this.pisoU,
        vertexShader: /* glsl */ `
          #include <common>
          #include <shadowmap_pars_vertex>
          varying vec3 vP;
          void main() {
            vec3 objectNormal = vec3(0.0, 0.0, 1.0);
            vec3 transformedNormal = normalMatrix * objectNormal;
            vec4 worldPosition = modelMatrix * vec4(position, 1.0);
            vP = worldPosition.xyz;
            gl_Position = projectionMatrix * viewMatrix * worldPosition;
            #include <shadowmap_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <packing>
          #include <lights_pars_begin>
          #include <shadowmap_pars_fragment>
          #include <shadowmask_pars_fragment>
          uniform vec3 c0, c1, cp, centro;
          uniform sampler2D espejo;
          uniform vec2 pantalla;
          uniform float refleja, sombra, radio;
          varying vec3 vP;
          ${FONDO}
          void main() {
            vec2 u = gl_FragCoord.xy / pantalla;
            float lejos = length(vP.xz - centro.xz) / radio;
            float cerca = 1.0 - smoothstep(0.5, 2.6, lejos);
            if (cerca <= 0.0) discard;
            vec3 f = fondo(u);
            // El piso es el mismo ciclorama, un poco más claro donde cae la luz.
            vec3 c = mix(f, f * 0.55 + cp * 0.75, cerca);
            c *= mix(1.0, getShadowMask(), sombra * cerca);
            vec3 s = vec3(0.0);
            // Piso satinado: el reflejo se deshace cuanto más lejos está lo que refleja.
            float giro = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
            for (int i = 0; i < 9; i++) {
              float a = giro + float(i) * 2.39996;
              s += texture2D(espejo, vec2(u.x, 1.0 - u.y) + vec2(cos(a), sin(a) * pantalla.x / pantalla.y) * 0.02 * sqrt((float(i) + 0.5) / 9.0)).rgb;
            }
            s /= 9.0;
            float roce = pow(1.0 - clamp(normalize(cameraPosition - vP).y, 0.0, 1.0), 2.5);
            c += s * refleja * (0.35 + roce) * cerca;
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    this.piso.rotation.x = -Math.PI / 2;
    this.piso.receiveShadow = true;
    this.piso.renderOrder = -1;
    this.escena.add(this.piso);

    const hondo = { tHondo: { value: this.rt.depthTexture }, cercaLejos: { value: new THREE.Vector2(0.1, 100) }, abre: { value: new THREE.Vector2(1, 1) } };
    const LEE = /* glsl */ `
      uniform sampler2D tHondo; uniform vec2 cercaLejos; uniform vec2 abre;
      float lejos(vec2 u) { float z = texture2D(tHondo, u).x; return cercaLejos.x * cercaLejos.y / (cercaLejos.y - z * (cercaLejos.y - cercaLejos.x)); }
      vec3 donde(vec2 u) { float z = lejos(u); return vec3((u * 2.0 - 1.0) * abre * z, -z); }`;
    // La sombra que las piezas se hacen entre sí: lo que asienta una cosa sobre otra.
    this.ao = new THREE.ShaderMaterial({
      uniforms: { ...hondo, radio: { value: 0.4 }, paso: { value: new THREE.Vector2(1 / w2, 1 / h2) } },
      vertexShader: PANTALLA,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float radio; uniform vec2 paso;
        ${LEE}
        void main() {
          vec3 p = donde(vUv);
          if (p.z < -cercaLejos.y * 0.9) { gl_FragColor = vec4(1.0, -p.z, 0.0, 1.0); return; }
          vec3 dx = donde(vUv + vec2(paso.x, 0.0)) - p, dx2 = p - donde(vUv - vec2(paso.x, 0.0));
          vec3 dy = donde(vUv + vec2(0.0, paso.y)) - p, dy2 = p - donde(vUv - vec2(0.0, paso.y));
          vec3 n = normalize(cross(abs(dx.z) < abs(dx2.z) ? dx : dx2, abs(dy.z) < abs(dy2.z) ? dy : dy2));
          float giro = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
          vec2 r = radio / (-p.z * abre) * 0.5;
          float s = 0.0;
          for (int i = 0; i < 14; i++) {
            float k = (float(i) + 0.5) / 14.0;
            float a = giro + float(i) * 2.39996;
            vec3 v = donde(vUv + vec2(cos(a), sin(a)) * r * k) - p;
            float d2 = dot(v, v);
            s += max(0.0, dot(v, n) - 0.012 * -p.z * 0.1) / (d2 + 0.0004) * max(0.0, 1.0 - d2 / (radio * radio)) * sqrt(d2 + 0.0004);
          }
          gl_FragColor = vec4(clamp(1.0 - s * 1.9 / 14.0, 0.0, 1.0), -p.z, 0.0, 1.0);
        }`,
    });
    this.limpia = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, paso: { value: new THREE.Vector2(1 / w2, 1 / h2) } },
      vertexShader: PANTALLA,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D t; uniform vec2 paso;
        void main() {
          vec2 c = texture2D(t, vUv).xy; float s = 0.0, w = 0.0;
          for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
            vec2 q = texture2D(t, vUv + vec2(float(x), float(y)) * paso).xy;
            float k = exp(-abs(q.y - c.y) * 14.0 / c.y * 6.0);
            s += q.x * k; w += k;
          }
          gl_FragColor = vec4(s / w, c.y, 0.0, 1.0);
        }`,
    });
    this.final = new THREE.ShaderMaterial({
      uniforms: { ...hondo, t: { value: this.rt.texture }, tAo: { value: this.rtAo2.texture }, c0: { value: c0 }, c1: { value: c1 } },
      vertexShader: PANTALLA,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D t, tAo; uniform vec3 c0, c1;
        ${LEE}
        ${FONDO}
        // La curva de película: las luces altas se doblan en vez de quemarse.
        vec3 pelicula(vec3 x) { x *= 0.92; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main() {
          float z = texture2D(tHondo, vUv).x;
          vec3 c = z >= 1.0 ? fondo(vUv) : texture2D(t, vUv).rgb * mix(0.16, 1.0, texture2D(tAo, vUv).x);
          vec2 d = vUv - 0.5;
          c *= 1.0 - dot(d, d) * 0.42;
          c = pelicula(c);
          c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
          gl_FragColor = vec4(c + g / 200.0, 1.0);
        }`,
    });
  }

  private hondo(w: number, h: number) {
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type);
    d.format = THREE.DepthStencilFormat;
    return d;
  }

  private material(m: Material, tapa: boolean): { mat: THREE.MeshStandardMaterial; u: Record<string, THREE.IUniform> } {
    const base = { color: new THREE.Color(tapa ? (m.dentro ?? m.color) : m.color), metalness: tapa ? m.metal * 0.55 : m.metal, roughness: tapa ? 0.5 : m.aspero };
    const mat = m.barniz && !tapa ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: m.barniz, clearcoatRoughness: 0.2 }) : new THREE.MeshStandardMaterial(base);
    const u: Record<string, THREE.IUniform> = {
      ...this.planos,
      uRuido: { value: this.ruido },
      uGrano: { value: m.grano },
      uBrilla: { value: 0 },
      uAcento: { value: new THREE.Color("#ff8a3c") },
      uCual: { value: 0 },
      uEscala: { value: 1 },
    };
    const acabado = ACABADO[m.acabado];
    mat.customProgramCacheKey = () => `${acabado}-${tapa}-${!!m.barniz}`;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = `varying vec3 vMundo; varying vec3 vSuyo; varying vec3 vSuNormal;\n${s.vertexShader}`.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvSuyo = position; vSuNormal = normal; vMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
      s.fragmentShader = `varying vec3 vMundo; varying vec3 vSuyo; varying vec3 vSuNormal;
        uniform sampler2D uRuido; uniform float uGrano, uBrilla; uniform vec3 uAcento; uniform int uCual;
        ${CORTE}
        ${s.fragmentShader}`
        .replace(
          "#include <clipping_planes_fragment>",
          tapa
            ? "if (uPlanos == 2 && dot(uPlano[1 - uCual].xyz, vMundo) - uPlano[1 - uCual].w <= 0.0) discard;"
            : "if (quitado(vMundo)) discard;",
        )
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${tapa ? GRANO_TAPA : GRANO[acabado]}`)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += uAcento * uBrilla * (0.12 + 0.5 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0));");
    };
    return { mat, u };
  }

  private pieza(nombre: string, color: string | undefined, malla: Malla, orden: number, corta: boolean, eslabones: number) {
    const m = { ...(MATERIALES[nombre] ?? MATERIALES.acero), ...(color ? { color, dentro: MATERIALES[nombre]?.dentro } : {}) };
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(malla.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(malla.nor, 3));
    g.setIndex(new THREE.BufferAttribute(malla.idx, 1));
    const { mat, u } = this.material(m, false);
    const cuerpo = new THREE.Mesh(g, mat);
    cuerpo.castShadow = cuerpo.receiveShadow = true;
    const sinCorte = { uPlano: this.planos.uPlano, uPlanos: { value: 0 } };
    if (!corta) Object.assign(u, sinCorte);
    // La sombra también sabe del corte: lo que se quitó no tapa la luz.
    const sombra = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    sombra.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, corta ? this.planos : sinCorte);
      s.vertexShader = `varying vec3 vMundo;\n${s.vertexShader}`.replace("#include <project_vertex>", "#include <project_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      s.fragmentShader = `varying vec3 vMundo;\n${CORTE}\n${s.fragmentShader}`.replace("#include <clipping_planes_fragment>", "if (quitado(vMundo)) discard;");
    };
    cuerpo.customDepthMaterial = sombra;
    const grupo = new THREE.Group();
    grupo.matrixAutoUpdate = false;
    // Una cadena es un eslabón repetido: comparten la malla y el material.
    const hilera = Array.from({ length: eslabones }, () => {
      const e = new THREE.Mesh(g, mat);
      e.castShadow = e.receiveShadow = true;
      e.customDepthMaterial = sombra;
      e.matrixAutoUpdate = false;
      grupo.add(e);
      return e;
    });
    if (!eslabones) grupo.add(cuerpo);
    const cuenta: THREE.Mesh[] = [];
    const tapas: THREE.Mesh[] = [];
    if (corta)
      for (const cual of [0, 1]) {
        const c = new THREE.Mesh(
          g,
          new THREE.ShaderMaterial({
            uniforms: { ...this.planos, uCual: { value: cual } },
            side: THREE.DoubleSide,
            colorWrite: false,
            depthWrite: false,
            depthTest: false,
            stencilWrite: true,
            stencilFunc: THREE.AlwaysStencilFunc,
            stencilZPass: THREE.InvertStencilOp,
            stencilZFail: THREE.InvertStencilOp,
            vertexShader: "varying vec3 vMundo; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vMundo = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
            fragmentShader: "uniform vec4 uPlano[2]; uniform int uCual; varying vec3 vMundo; void main(){ if (dot(uPlano[uCual].xyz, vMundo) - uPlano[uCual].w > 0.0) discard; gl_FragColor = vec4(1.0); }",
          }),
        );
        c.renderOrder = 10 + orden * 4 + cual * 2;
        const t = this.material(m, true);
        t.u.uCual.value = cual;
        t.u.uBrilla = u.uBrilla;
        Object.assign(t.mat, { stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilRef: 0, side: THREE.DoubleSide });
        const tapa = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), t.mat);
        tapa.receiveShadow = true;
        tapa.renderOrder = c.renderOrder + 1;
        tapa.onAfterRender = (r) => r.clearStencil();
        grupo.add(c);
        this.escena.add(tapa);
        cuenta.push(c);
        tapas.push(tapa);
      }
    this.escena.add(grupo);
    return { grupo, eslabones: hilera, mat, u, cuenta, tapas, caja: new THREE.Box3(new THREE.Vector3(...malla.min), new THREE.Vector3(...malla.max)), corta };
  }

  private pasa(mat: THREE.ShaderMaterial, a: THREE.WebGLRenderTarget | null) {
    this.lienzo.material = mat;
    this.r.setRenderTarget(a);
    this.r.render(this.lienzo, this.pinta);
  }

  /** Cuántos triángulos se dibujan en total. */
  dibuja(t: Toma): void {
    const { r, cam } = this;
    this.planos.uPlanos.value = t.corte.length;
    t.corte.forEach((p, i) => this.planos.uPlano.value[i].set(...p.n, p.d));
    const todo = new THREE.Box3();
    const q = new THREE.Quaternion();
    for (const [id, p] of this.piezas) {
      const ve = t.ve?.[id] ?? 1;
      p.grupo.visible = ve > 0.01;
      p.grupo.matrix.fromArray(t.posturas[id]);
      const [x, y, z] = t.aparta[id] ?? [0, 0, 0];
      p.grupo.matrix.premultiply(new THREE.Matrix4().makeTranslation(x, y, z));
      p.grupo.matrixWorldNeedsUpdate = true;
      p.u.uBrilla.value = t.brilla?.[id] ?? 0;
      const caja = p.eslabones.length ? new THREE.Box3() : p.caja.clone().applyMatrix4(p.grupo.matrix);
      for (const [k, e] of p.eslabones.entries()) {
        e.matrix.fromArray(t.posturas[`${id}#${k}`]);
        e.matrixWorldNeedsUpdate = true;
        caja.union(p.caja.clone().applyMatrix4(e.matrix.clone().premultiply(p.grupo.matrix)));
      }
      if (p.grupo.visible) todo.union(caja);
      if (!p.corta) continue;
      for (const i of [0, 1]) {
        const plano = t.corte[i];
        let toca = false;
        if (plano && p.grupo.visible) {
          const n = new THREE.Vector3(...plano.n);
          const c = caja.getCenter(new THREE.Vector3());
          const m = caja.getSize(new THREE.Vector3()).multiplyScalar(0.5);
          toca = Math.abs(n.dot(c) - plano.d) < Math.abs(n.x) * m.x + Math.abs(n.y) * m.y + Math.abs(n.z) * m.z && n.dot(new THREE.Vector3(...t.camara.pos)) > plano.d;
          if (toca) {
            // La tapa es un cuadrado del tamaño de la pieza, puesto sobre el plano.
            const lado = m.length() * 2.05;
            q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
            p.tapas[i].position.copy(c).addScaledVector(n, plano.d - n.dot(c));
            p.tapas[i].quaternion.copy(q);
            p.tapas[i].scale.set(lado, lado, 1);
          }
        }
        p.cuenta[i].visible = p.tapas[i].visible = toca;
      }
    }
    const centro = todo.getCenter(new THREE.Vector3());
    const radio = Math.max(0.5, todo.getSize(new THREE.Vector3()).length() / 2);
    this.piso.position.set(centro.x, t.piso, centro.z);
    this.pisoU.centro.value.copy(centro);
    this.pisoU.radio.value = radio;

    const c = t.camara;
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...c.der), new THREE.Vector3(...c.arr), new THREE.Vector3(...c.ade).negate());
    cam.fov = c.fov;
    cam.aspect = this.ancho / this.alto;
    const dist = centro.distanceTo(new THREE.Vector3(...c.pos));
    cam.near = Math.max(0.05, dist - radio * 2.2);
    cam.far = dist + radio * 60;
    cam.position.set(...c.pos);
    cam.quaternion.setFromRotationMatrix(m);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // La luz principal, arriba a la izquierda de quien mira: gira con la cámara, como en un estudio donde gira la mesa.
    const de = new THREE.Vector3(...c.der).multiplyScalar(-0.62).addScaledVector(new THREE.Vector3(...c.ade), -0.62).add(new THREE.Vector3(0, 0.95, 0)).normalize();
    this.luz.position.copy(centro).addScaledVector(de, radio * 3);
    this.luz.target.position.copy(centro);
    this.luz.target.updateMatrixWorld();
    const s = this.luz.shadow.camera;
    Object.assign(s, { left: -radio * 1.15, right: radio * 1.15, top: radio * 1.15, bottom: -radio * 1.15, near: radio, far: radio * 6 });
    s.updateProjectionMatrix();
    this.escena.environmentRotation.set(0, Math.atan2(c.ade[0], -c.ade[2]) * -1, 0);

    // El reflejo del piso: la misma escena vista desde debajo.
    const refleja = this.pisoU.refleja.value > 0 && c.pos[1] > t.piso;
    if (refleja) {
      this.piso.visible = false;
      const vuelta = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * t.piso, 0);
      const e = cam.clone();
      e.matrixAutoUpdate = false;
      // Una cámara reflejada cambia de mano; se deshace volteando el cuadro al leerlo.
      e.matrixWorld.multiplyMatrices(vuelta, cam.matrixWorld).multiply(new THREE.Matrix4().makeScale(1, -1, 1));
      e.matrixWorldInverse.copy(e.matrixWorld).invert();
      e.matrixWorldAutoUpdate = false;
      r.setRenderTarget(this.rtEspejo);
      r.setClearColor(0x000000, 0);
      r.clear(true, true, true);
      r.render(this.escena, e);
      this.piso.visible = true;
    }
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, true);
    r.shadowMap.autoUpdate = !refleja;
    r.render(this.escena, cam);
    r.shadowMap.autoUpdate = true;

    const ty = Math.tan((c.fov * Math.PI) / 360);
    for (const x of [this.ao, this.final]) {
      x.uniforms.cercaLejos.value.set(cam.near, cam.far);
      x.uniforms.abre.value.set(ty * cam.aspect, ty);
    }
    this.ao.uniforms.radio.value = radio * 0.16;
    this.pasa(this.ao, this.rtAo);
    this.limpia.uniforms.t.value = this.rtAo.texture;
    this.pasa(this.limpia, this.rtAo2);
    this.pasa(this.final, null);
  }
}

/** El grano de cada acabado, en el espacio de la pieza: se mueve con ella. */
const TRI = "vec3 pesa = pow(abs(vSuNormal), vec3(4.0)); pesa /= pesa.x + pesa.y + pesa.z;";
const lee = (p: string, k: string) => `(texture2D(uRuido, ${p}.yz * ${k}) * pesa.x + texture2D(uRuido, ${p}.xz * ${k}) * pesa.y + texture2D(uRuido, ${p}.xy * ${k}) * pesa.z)`;
const GRANO: string[] = [
  "",
  // cepillado: rayas largas en un sentido
  `{ ${TRI} float g = (texture2D(uRuido, vSuyo.yz * vec2(0.035, 5.3)).g * pesa.x + texture2D(uRuido, vSuyo.xz * vec2(5.3, 0.035)).g * pesa.y + texture2D(uRuido, vSuyo.xy * vec2(0.035, 5.3)).g * pesa.z) - 0.5;
     float m = ${lee("vSuyo", "0.21")}.r - 0.5; roughnessFactor = clamp(roughnessFactor + uGrano * (g * 0.3 + m * 0.12), 0.04, 1.0); diffuseColor.rgb *= 1.0 + uGrano * (g * 0.09 + m * 0.03); }`,
  // fundido: arena
  `{ ${TRI} vec4 g = ${lee("vSuyo", "1.4")}; vec4 m = ${lee("vSuyo", "0.23")}; roughnessFactor = clamp(roughnessFactor + uGrano * ((g.g - 0.5) * 0.3 + (m.r - 0.5) * 0.25), 0.05, 1.0); diffuseColor.rgb *= 1.0 + uGrano * ((g.g - 0.5) * 0.26 + (m.r - 0.5) * 0.24); }`,
  // carne: manchas y vetas finas
  `{ ${TRI} vec4 g = ${lee("vSuyo", "0.42")}; vec4 v = ${lee("vSuyo.yxz", "vec2(0.4, 2.2)")}; roughnessFactor = clamp(roughnessFactor + uGrano * (v.g - 0.5) * 0.35, 0.08, 1.0); diffuseColor.rgb *= 1.0 + uGrano * ((g.r - 0.5) * 0.7 + (v.g - 0.5) * 0.35); diffuseColor.r += uGrano * (g.a - 0.5) * 0.05; }`,
  // veta: madera
  `{ ${TRI} float g = ${lee("vSuyo", "vec2(0.12, 1.6)")}.r; diffuseColor.rgb *= 0.72 + uGrano * g * 0.6; roughnessFactor += (g - 0.5) * 0.2; }`,
  // torneado: anillos alrededor del eje
  `{ float r = length(vSuyo.xy); float g = texture2D(uRuido, vec2(r * 2.6, vSuyo.z * 2.6)).g - 0.5; roughnessFactor = clamp(roughnessFactor + uGrano * g * 0.3, 0.04, 1.0); diffuseColor.rgb *= 1.0 + uGrano * g * 0.1; }`,
];
/** La cara recién cortada: fresada, con sus marcas en diagonal. */
const GRANO_TAPA = `{ float d = (vMundo.x + vMundo.y - vMundo.z); float g = texture2D(uRuido, vec2(d * 1.7, (vMundo.x - vMundo.y) * 0.06)).g - 0.5; float m = texture2D(uRuido, vMundo.xy * 0.3).r - 0.5; roughnessFactor = clamp(roughnessFactor + g * 0.3, 0.1, 1.0); diffuseColor.rgb *= 1.0 + g * 0.14 + m * 0.1; }`;
