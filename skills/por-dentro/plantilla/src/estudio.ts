/**
 * El estudio: pone las piezas, las ilumina como en una foto de producto y las corta. Todo sale de lo que se le pasa para ese
 * cuadro (`Toma`), sin memoria de los anteriores.
 *
 * El corte es de verdad: lo que queda del lado que se quita no se dibuja, y donde el plano atraviesa un sólido se pinta su
 * tapa. Para saber dónde, se cuentan las caras de la pieza que hay detrás del plano en cada píxel (con la plantilla de la
 * tarjeta): si son impares, el plano está dentro de ella.
 */
import * as THREE from "three";
import type { Camara } from "./camara.ts";
import { ESCENARIOS, PAPEL, type Aspecto, type Escenario } from "./escenarios.ts";
import type { Malla, V3 } from "./formas.ts";
import { barrido, juntas, MATERIALES, type Material } from "./materiales.ts";
import { cerca, delante, type Estado, ido, type Mesa, ORILLA } from "./plan.ts";
import { corriente, gira, latido, por, vale, type M4, type Objeto } from "./mecanismo.ts";
import type { MallaPieza } from "./objeto.ts";

/** Se quita lo que cumple `n · p > d` en todos los planos a la vez: uno corta por la mitad; dos, un cuarto. */
export type Plano = { n: V3; d: number };
export type Toma = {
  camara: Camara;
  vars: Record<string, number>;
  posturas: Record<string, M4>;
  aparta: Record<string, V3>;
  corte: Plano[];
  /** El corte por una superficie del objeto (`cortes`): `sale`, cuánto se ha ido la parte de delante, de 0 a 1. */
  tajo?: Estado["tajo"];
  /** Cuánto se ve cada pieza (1 si no se dice). */
  ve?: Record<string, number>;
  /** Las que se ven a través, de 0 a 1. */
  fantasma?: Record<string, number>;
  /** Las que se encienden al nombrarlas, de 0 a 1. */
  brilla?: Record<string, number>;
  /** Lo que corre por dentro, y cuánto se ve. */
  caminos?: Record<string, number>;
  mesa: Mesa;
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
function ambiente(r: THREE.WebGLRenderer, a: Escenario): THREE.Texture {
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
  const q = -a.lado;
  caja(a.llave, 7.5 * a.luz, 8, 5, [-8 * q, 9, 8]);
  caja(a.relleno, 3.2 * a.luz, 3.4, 13, [13 * q, 2, 5]);
  caja(a.contra, 5 * a.luz, 12, 2.2, [2 * q, 9, -11]);
  caja(a.contra, 5 * a.luz, 1.6, 12, [-13 * q, 1, -5]);
  // Un panel enorme y tenue de frente: es lo que da color a una cara de metal que mira a la cámara.
  caja(a.llave, 0.95 * a.luz, 17, 13, [-3 * q, 3, 13]);
  caja("#ffffff", 0.7 * a.luz, 20, 4, [0, -8, 9]);
  const g = new THREE.PMREMGenerator(r);
  const t = g.fromScene(s, 0.018, 0.1, 100).texture;
  g.dispose();
  return t;
}

/** Lo que mueve cada punto antes de ponerlo en su sitio: la forma que cambia (una válvula) y el latido. */
const mueve = (n: number) => /* glsl */ `
  attribute vec3 pos2; attribute vec3 nor2; uniform float uMorfa;
  ${n ? `uniform vec3 uLateEn[${n}], uLateRadios[${n}], uLateEncoge[${n}]; uniform mat3 uLateGira[${n}]; uniform float uLate[${n}];` : ""}
  vec3 mueve(vec3 p) {
    ${n ? `for (int i = 0; i < ${n}; i++) { vec3 q = (p - uLateEn[i]) * uLateGira[i]; float w = exp(-pow(length(q / uLateRadios[i]), 2.4)) * uLate[i]; p -= uLateGira[i] * (q * uLateEncoge[i] * w); }` : ""}
    return p;
  }`;

/** Lo que se ve de cada pieza: entera, o partida con su frente apartándose. */
type Puesta = {
  grupo: THREE.Group;
  eslabones: THREE.Mesh[];
  partes: { de: string; lado: "entera" | "atras" | "frente"; malla: THREE.Mesh }[];
  espectro: THREE.Mesh;
  u: Record<string, THREE.IUniform>;
  /** Lo mismo para sus mitades de delante. */
  otra?: Puesta["u"];
  cuenta: THREE.Mesh[];
  tapas: THREE.Mesh[];
  caja: THREE.Box3;
  corta: boolean;
};

const PANTALLA = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

export class Estudio {
  private r: THREE.WebGLRenderer;
  private escena = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera();
  private piezas = new Map<string, Puesta>();
  private rios = new Map<string, THREE.InstancedMesh>();
  private late: Record<string, THREE.IUniform> = {};
  private glsl: string;
  private lamina: boolean;
  private cristal: boolean;
  private e: Escenario;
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

  constructor(
    canvas: HTMLCanvasElement,
    private objeto: Objeto,
    mallas: Record<string, MallaPieza>,
    private ancho: number,
    private alto: number,
    aspecto: Aspecto,
    escenario: string,
  ) {
    const pedido = ESCENARIOS[escenario];
    // El cristal es de noche: brilla lo de dentro, y el tono del escenario queda en el aire.
    const e: Escenario = aspecto === "cristal" ? { ...pedido, fondo: noche(pedido.fondo[0]), claro: false, refleja: 0, sombra: 0, luz: pedido.luz * 0.8 } : pedido;
    this.e = e;
    this.lamina = aspecto === "lamina";
    this.cristal = aspecto === "cristal";
    const vivos = objeto.late ?? [];
    this.glsl = mueve(vivos.length);
    if (vivos.length) {
      const matriz = (g: V3 = [0, 0, 0]) => {
        const m = por(por(gira("z", g[2]), gira("y", g[1])), gira("x", g[0]));
        return new THREE.Matrix3().set(m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]);
      };
      this.late = {
        uLateEn: { value: vivos.map((l) => new THREE.Vector3(...l.en)) },
        uLateRadios: { value: vivos.map((l) => new THREE.Vector3(...l.radios)) },
        uLateEncoge: { value: vivos.map((l) => new THREE.Vector3(...l.encoge)) },
        uLateGira: { value: vivos.map((l) => matriz(l.gira)) },
        uLate: { value: vivos.map(() => 0) },
      };
    }
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.r = r;
    r.setPixelRatio(1);
    r.setSize(ancho, alto, false);
    r.autoClear = false;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.escena.environment = ambiente(r, e);
    this.escena.environmentIntensity = 0.95 * e.luz;
    this.luz = new THREE.DirectionalLight(e.llave, 2.6 * e.luz);
    this.luz.castShadow = true;
    this.luz.shadow.mapSize.set(2048, 2048);
    this.luz.shadow.radius = 9;
    this.luz.shadow.bias = -0.0004;
    this.luz.shadow.normalBias = 0.015;
    const contra = new THREE.DirectionalLight(e.contra, 1.5 * e.luz);
    contra.position.set(5, 6, -8);
    this.escena.add(this.luz, this.luz.target, contra);

    let orden = 0;
    for (const [id, p] of Object.entries(objeto.piezas)) this.piezas.set(id, this.pieza(p.material, p.color, mallas[id], orden++, p.corta !== false && !p.cadena, p.cadena?.n ?? 0));

    for (const [id, c] of Object.entries(objeto.caminos ?? {})) this.rios.set(id, this.rio(c.que, c.color, c.cuantas ?? 60));

    const medio = (w: number, h: number, mas: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...mas });
    this.rt = medio(ancho, alto, { samples: 4, stencilBuffer: true, depthTexture: this.hondo(ancho, alto) });
    const [w4, h4] = [Math.round(ancho / 2.5), Math.round(alto / 2.5)];
    this.rtEspejo = medio(w4, h4, { stencilBuffer: true, depthTexture: this.hondo(w4, h4) });
    const [w2, h2] = [Math.round(ancho / 2), Math.round(alto / 2)];
    this.rtAo = medio(w2, h2, { depthBuffer: false });
    this.rtAo2 = medio(w2, h2, { depthBuffer: false });

    const [c0, c1] = e.fondo.map((c) => new THREE.Color(c));
    this.pisoU = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      c0: { value: c0 },
      c1: { value: c1 },
      cp: { value: new THREE.Color(e.piso) },
      espejo: { value: this.rtEspejo.texture },
      hondoEspejo: { value: this.rtEspejo.depthTexture },
      pantalla: { value: new THREE.Vector2(ancho, alto) },
      refleja: { value: e.refleja },
      sombra: { value: e.sombra },
      radio: { value: 6 },
      veta: { value: 6 },
      atras: { value: new THREE.Vector2(0, -1) },
      centro: { value: new THREE.Vector3() },
      uRuido: { value: this.ruido },
      suelo: { value: ["liso", "madera", "piedra"].indexOf(e.suelo) },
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
          uniform sampler2D espejo, uRuido;
          uniform int suelo;
          uniform vec2 pantalla;
          uniform float refleja, sombra, radio, veta;
          uniform vec2 atras;
          varying vec3 vP;
          ${FONDO}
          void main() {
            vec2 u = gl_FragCoord.xy / pantalla;
            // Se deshace en el fondo solo hacia atrás: su orilla de delante no se ve nunca.
            float lejos = dot(vP.xz - centro.xz, atras) / radio;
            float cerca = 1.0 - smoothstep(${ORILLA.map((x) => x.toFixed(2)).join(", ")}, lejos);
            if (cerca <= 0.0) discard;
            vec3 f = fondo(u);
            // El piso es el mismo ciclorama, un poco más claro donde cae la luz.
            vec3 tinte = cp;
            float seco = 1.0;
            vec2 q = vP.xz / veta;
            if (suelo == 1) {
              // Tablones: cada uno con su tono, su veta y su junta.
              float fila = floor(q.y * 2.6 + 0.37);
              float corre = fract(sin(fila * 91.7) * 437.5);
              float veta = texture2D(uRuido, vec2(q.x * 0.045 + corre, q.y * 1.1 + corre)).r * 0.6 + texture2D(uRuido, vec2(q.x * 0.16 + corre, q.y * 4.3)).g * 0.4;
              float junta = smoothstep(0.0, 0.018, abs(fract(q.y * 2.6 + 0.37) - 0.5) * -1.0 + 0.5);
              tinte *= (0.55 + 0.75 * veta) * (0.86 + 0.28 * corre) * mix(0.35, 1.0, junta);
              seco = 0.4 + 0.9 * veta;
            } else if (suelo == 2) {
              float g = texture2D(uRuido, q * 0.21).r * 0.55 + texture2D(uRuido, q * 1.3).g * 0.3 + texture2D(uRuido, q * 0.05 + 0.3).r * 0.15;
              tinte *= 0.62 + 0.76 * g;
              seco = 0.3 + 0.8 * g;
            }
            vec3 c = mix(f, f * 0.55 + tinte * 0.75, cerca * (suelo == 0 ? 1.0 : 0.94));
            c *= mix(1.0, getShadowMask(), sombra * cerca);
            vec3 s = vec3(0.0);
            // Piso satinado: el reflejo se deshace cuanto más lejos está lo que refleja.
            float giro = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
            for (int i = 0; i < 9; i++) {
              float a = giro + float(i) * 2.39996;
              s += min(texture2D(espejo, vec2(u.x, 1.0 - u.y) + vec2(cos(a), sin(a) * pantalla.x / pantalla.y) * 0.02 * sqrt((float(i) + 0.5) / 9.0)).rgb, vec3(0.9));
            }
            s /= 9.0;
            float roce = pow(1.0 - clamp(normalize(cameraPosition - vP).y, 0.0, 1.0), 2.5);
            c += s * refleja * seco * (0.35 + roce) * cerca;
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
      uniforms: { ...hondo, t: { value: this.rt.texture }, tAo: { value: this.rtAo2.texture }, c0: { value: c0 }, c1: { value: c1 }, papel: { value: new THREE.Color(PAPEL[escenario]) }, uRuido: { value: this.ruido }, paso: { value: new THREE.Vector2(1 / ancho, 1 / alto) }, claro: { value: e.claro ? 1 : 0 } },
      vertexShader: PANTALLA,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D t, tAo, uRuido; uniform vec3 c0, c1, papel; uniform vec2 paso; uniform float claro;
        ${LEE}
        ${FONDO}
        // La curva de película: las luces altas se doblan en vez de quemarse.
        vec3 pelicula(vec3 x) { x *= 0.92; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        vec3 pantalla(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        ${this.lamina ? LAMINA : ""}
        void main() {
          float z = texture2D(tHondo, vUv).x;
          float ao = texture2D(tAo, vUv).x;
          float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
          ${
            this.lamina
              ? "gl_FragColor = vec4(lamina(z, ao) + g / 200.0, 1.0);"
              : `vec4 v = texture2D(t, vUv);
          vec3 c = z >= 1.0 ? fondo(vUv) * (1.0 - clamp(v.a, 0.0, 1.0) * claro) + v.rgb : v.rgb * mix(0.16, 1.0, ao);
          vec2 d = vUv - 0.5;
          c *= 1.0 - dot(d, d) * mix(0.42, 0.2, claro);
          ${this.cristal ? RESPLANDOR : ""}
          c = pantalla(pelicula(c));
          gl_FragColor = vec4(c + g / 200.0, 1.0);`
          }
        }`,
    });
  }

  private hondo(w: number, h: number) {
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type);
    d.format = THREE.DepthStencilFormat;
    return d;
  }

  private material(m: Material, tapa: boolean): { mat: THREE.MeshStandardMaterial; u: Record<string, THREE.IUniform> } {
    if (this.lamina) m = { ...m, metal: m.metal * 0.15, aspero: 0.75, barniz: 0, grano: m.grano * 0.35, color: m.metal > 0.5 ? new THREE.Color(m.color).lerp(new THREE.Color("#ffffff"), 0.12).getStyle() : m.color };
    const base = { color: new THREE.Color(tapa ? (m.dentro ?? m.color) : m.color), metalness: tapa ? m.metal * 0.55 : m.metal, roughness: tapa ? 0.5 : m.aspero };
    const mat = m.barniz && !tapa ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: m.barniz, clearcoatRoughness: 0.2 }) : new THREE.MeshStandardMaterial(base);
    const u: Record<string, THREE.IUniform> = {
      ...this.planos,
      uRuido: { value: this.ruido },
      uGrano: { value: m.grano },
      uGasto: { value: m.gasto ?? 0 },
      uBrilla: { value: 0 },
      uAcento: { value: new THREE.Color("#ffa11a") },
      uCual: { value: 0 },
      uVe: { value: 1 },
      uBarre: { value: 1e6 },
      uMorfa: { value: 0 },
      ...this.late,
    };
    const acabado = ACABADO[m.acabado];
    mat.customProgramCacheKey = () => `${acabado}-${tapa}-${!!m.barniz}-${!!m.gasto}`;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = `${tapa ? "" : this.glsl} varying vec3 vMundo; varying vec3 vSuyo; varying vec3 vSuNormal;\n${tapa ? s.vertexShader : this.vivo(s.vertexShader)}`.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvSuyo = position; vSuNormal = normal; vMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
      s.fragmentShader = `varying vec3 vMundo; varying vec3 vSuyo; varying vec3 vSuNormal;
        uniform sampler2D uRuido; uniform float uGrano, uGasto, uBrilla, uVe, uBarre; uniform vec3 uAcento; uniform int uCual;
        ${CORTE}
        ${s.fragmentShader}`
        .replace(
          "#include <clipping_planes_fragment>",
          tapa
            ? "if (uPlanos == 2 && dot(uPlano[1 - uCual].xyz, vMundo) - uPlano[1 - uCual].w <= 0.0) discard;"
            : `if (quitado(vMundo)) discard; ${this.lamina ? BARRE : DESHACE}`,
        )
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${tapa ? GRANO_TAPA : GRANO[acabado] + (m.gasto ? GASTO : "")}`)
        .replace("#include <emissivemap_fragment>", "diffuseColor.rgb = mix(diffuseColor.rgb, uAcento, uBrilla * 0.5);\n#include <emissivemap_fragment>\n totalEmissiveRadiance += uAcento * uBrilla * (0.12 + 0.5 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0));");
    };
    return { mat, u };
  }

  /** El sombreador de three con la forma que cambia y el latido puestos. */
  private vivo(s: string) {
    return s.replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(mix(normal, nor2, uMorfa));").replace("#include <begin_vertex>", "vec3 transformed = mueve(mix(position, pos2, uMorfa));");
  }

  private geo(m: Malla): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const [pos, nor] = [new THREE.BufferAttribute(m.pos, 3), new THREE.BufferAttribute(m.nor, 3)];
    g.setAttribute("position", pos);
    g.setAttribute("normal", nor);
    g.setAttribute("pos2", m.pos2 ? new THREE.BufferAttribute(m.pos2, 3) : pos);
    g.setAttribute("nor2", m.nor2 ? new THREE.BufferAttribute(m.nor2, 3) : nor);
    g.setIndex(new THREE.BufferAttribute(m.idx, 1));
    if (m.capa !== undefined) {
      g.addGroup(0, m.capa, 0);
      g.addGroup(m.capa, m.idx.length - m.capa, 1);
    }
    return g;
  }

  /** Lo que corre por un camino: glóbulos (un disco hundido por los dos lados) o gotas. */
  private rio(que: "celula" | "gota", color: string, n: number) {
    const g = que === "gota" ? new THREE.SphereGeometry(1, 16, 12) : new THREE.LatheGeometry([[0, -0.13], [0.35, -0.16], [0.7, -0.3], [0.92, -0.22], [1, 0], [0.92, 0.22], [0.7, 0.3], [0.35, 0.16], [0, 0.13]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
    const m = this.lamina ? new THREE.MeshStandardMaterial({ color, roughness: 0.8 }) : new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25, emissive: new THREE.Color(color).multiplyScalar(0.12) });
    const r = new THREE.InstancedMesh(g, m, n);
    r.castShadow = r.receiveShadow = true;
    r.frustumCulled = false;
    r.visible = false;
    this.escena.add(r);
    return r;
  }

  private pieza(nombre: string, color: string | undefined, malla: MallaPieza, orden: number, corta: boolean, eslabones: number): Puesta {
    const m = { ...(MATERIALES[nombre] ?? MATERIALES.acero), ...(color ? { color, dentro: MATERIALES[nombre]?.dentro } : {}) };
    const g = this.geo(malla);
    // Dos piezas cortadas por la misma superficie dejan sus caras en el mismo sitio: gana siempre la misma.
    const gana = (x: THREE.Material) => Object.assign(x, { polygonOffset: true, polygonOffsetFactor: orden * 0.5, polygonOffsetUnits: orden * 4 });
    const sinCorte = { uPlano: this.planos.uPlano, uPlanos: { value: 0 } };
    const viste = (de?: Puesta["u"]) => {
      const { mat, u } = this.material(m, false);
      if (de) Object.assign(u, { uBrilla: de.uBrilla, uMorfa: de.uMorfa });
      gana(mat);
      if (!corta) Object.assign(u, sinCorte);
      const dentro = gana(this.caraDeTajo(m, u));
      // La sombra también sabe del corte: lo que se quitó no tapa la luz.
      const sombra = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
      sombra.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, corta ? this.planos : sinCorte, this.late, { uMorfa: u.uMorfa, uVe: u.uVe, uBarre: u.uBarre });
        s.vertexShader = `${this.glsl} varying vec3 vMundo;\n${this.vivo(s.vertexShader)}`.replace("#include <project_vertex>", "#include <project_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        s.fragmentShader = `varying vec3 vMundo; uniform float uVe, uBarre;\n${CORTE}\n${s.fragmentShader}`.replace("#include <clipping_planes_fragment>", `if (quitado(vMundo)) discard; ${this.lamina ? BARRE : DESHACE}`);
      };
      return { mat, u, dentro, sombra };
    };
    const { mat, u, dentro, sombra } = viste();
    // La mitad de delante se borra por su cuenta (`delante`): lleva su propio borde.
    const otra = Object.values(malla.cortes ?? {}).some((r) => r.frente) ? viste(u) : undefined;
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
    const partes: Puesta["partes"] = [];
    const pon = (x: Malla, de: string, lado: "entera" | "atras" | "frente") => {
      const suyo = (lado === "frente" && otra) || { mat, dentro, sombra };
      const n = new THREE.Mesh(lado === "entera" ? g : this.geo(x), x.capa === undefined ? suyo.mat : [suyo.mat, suyo.dentro]);
      n.castShadow = n.receiveShadow = true;
      n.customDepthMaterial = suyo.sombra;
      grupo.add(n);
      partes.push({ de, lado, malla: n });
    };
    if (!eslabones) {
      pon(malla, "", "entera");
      for (const [id, r] of Object.entries(malla.cortes)) for (const lado of ["atras", "frente"] as const) if (r[lado]) pon(r[lado], id, lado);
    }
    // Lo mismo, de vidrio: solo se ve su contorno, y deja ver lo que guarda.
    const espectro = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...this.late, uMorfa: u.uMorfa, uK: { value: 0 }, uColor: { value: new THREE.Color(m.color).lerp(new THREE.Color(this.e.claro || this.lamina ? "#33454d" : "#dcefff"), this.cristal ? 0.2 : 0.55) } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: this.e.claro || this.lamina ? THREE.NormalBlending : THREE.AdditiveBlending,
        vertexShader: `${this.glsl} varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix * vec4(mueve(mix(position, pos2, uMorfa)), 1.0); vN = normalMatrix * mix(normal, nor2, uMorfa); vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform float uK; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float r = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uColor, uK * (0.035 + 0.5 * pow(r, 2.6) + ${this.cristal ? "0.9 * pow(r, 7.0)" : "0.0"})); }`,
      }),
    );
    espectro.renderOrder = 4000;
    grupo.add(espectro);
    const cuenta: THREE.Mesh[] = [];
    const tapas: THREE.Mesh[] = [];
    if (corta)
      for (const cual of [0, 1]) {
        const c = new THREE.Mesh(
          g,
          new THREE.ShaderMaterial({
            uniforms: { ...this.planos, ...this.late, uMorfa: u.uMorfa, uCual: { value: cual } },
            side: THREE.DoubleSide,
            colorWrite: false,
            depthWrite: false,
            depthTest: false,
            stencilWrite: true,
            stencilFunc: THREE.AlwaysStencilFunc,
            stencilZPass: THREE.InvertStencilOp,
            stencilZFail: THREE.InvertStencilOp,
            vertexShader: `${this.glsl} varying vec3 vMundo; void main(){ vec4 p = modelMatrix * vec4(mueve(mix(position, pos2, uMorfa)), 1.0); vMundo = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
            fragmentShader: "uniform vec4 uPlano[2]; uniform int uCual; varying vec3 vMundo; void main(){ if (dot(uPlano[uCual].xyz, vMundo) - uPlano[uCual].w > 0.0) discard; gl_FragColor = vec4(1.0); }",
          }),
        );
        c.renderOrder = 10 + orden * 4 + cual * 2;
        const t = this.material(m, true);
        t.u.uCual.value = cual;
        t.u.uBrilla = u.uBrilla;
        t.u.uVe = u.uVe;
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
    return { grupo, eslabones: hilera, partes, espectro, u, otra: otra?.u, cuenta, tapas, caja: new THREE.Box3(new THREE.Vector3(...malla.min), new THREE.Vector3(...malla.max)), corta };
  }

  /** La cara que deja un corte por una superficie: el material de dentro, que se mueve con la pieza. */
  private caraDeTajo(m: Material, u: Record<string, THREE.IUniform>) {
    const c = this.material({ ...m, color: m.dentro ?? m.color, metal: m.metal * 0.55, aspero: 0.5, barniz: 0 }, false);
    Object.assign(c.u, { uBrilla: u.uBrilla, uVe: u.uVe, uBarre: u.uBarre, uMorfa: u.uMorfa });
    return c.mat;
  }

  private pasa(mat: THREE.ShaderMaterial, a: THREE.WebGLRenderTarget | null) {
    this.lienzo.material = mat;
    this.r.setRenderTarget(a);
    this.r.render(this.lienzo, this.pinta);
  }

  dibuja(t: Toma): void {
    const { r, cam } = this;
    (this.objeto.late ?? []).forEach((l, i) => (this.late.uLate.value[i] = vale(l, t.vars)));
    this.planos.uPlanos.value = t.corte.length;
    t.corte.forEach((p, i) => this.planos.uPlano.value[i].set(...p.n, p.d));
    const q = new THREE.Quaternion();
    const altos: Record<string, [number, number]> = {};
    for (const [id, p] of this.piezas) {
      const espectro = this.cristal && this.objeto.piezas[id].cascara && !t.tajo ? 1 : (t.fantasma?.[id] ?? 0);
      const ve = Math.min(t.ve?.[id] ?? 1, 1 - espectro);
      p.grupo.visible = ve > 0.01 || espectro > 0.01;
      p.u.uVe.value = ve;
      if (p.otra) p.otra.uVe.value = ve * delante(t);
      const morfa = this.objeto.piezas[id].morfa;
      p.u.uMorfa.value = morfa ? Math.min(1, Math.max(0, vale(morfa, t.vars))) : 0;
      p.espectro.visible = espectro > 0.01;
      (p.espectro.material as THREE.ShaderMaterial).uniforms.uK.value = espectro;
      const partida = t.tajo && p.partes.some((x) => x.de === t.tajo?.id) ? t.tajo : undefined;
      for (const x of p.partes) {
        x.malla.visible = ve > 0.01 && (partida ? x.de === partida.id && ido(t, id, x.lado) !== null : x.lado === "entera");
        // Lo de delante se va con aceleración, como algo que alguien aparta.
        const va = (partida && ido(t, id, x.lado)) || 0;
        const [a, b, c] = this.objeto.cortes?.[t.tajo?.id ?? ""]?.sale ?? [0, 0, 4];
        x.malla.position.set(a * va ** 2, b * va ** 2, c * va ** 2);
      }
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
      altos[id] = [caja.min.y, caja.max.y];
      if (!p.corta) continue;
      for (const i of [0, 1]) {
        const plano = t.corte[i];
        let toca = false;
        if (plano && ve > 0.5) {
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
    for (const [id, r] of this.rios) {
      const ve = t.caminos?.[id] ?? 0;
      r.visible = ve > 0.01;
      if (!r.visible) continue;
      const c = this.objeto.caminos![id];
      const [m, q1, q2] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Quaternion()];
      for (const [k, g] of corriente(c, t.vars, t.tajo && t.tajo.sale > 0.3 ? t.tajo.id : undefined).entries()) {
        q1.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...g.rumbo));
        const giro = g.azar * 6.28 + (t.vars[c.con] ?? 0) * (0.8 + g.azar) * 2;
        q2.setFromEuler(new THREE.Euler(giro, g.azar * 9, giro * 0.6));
        const s = (c.tam ?? 0.06) * g.ve * ve * (0.85 + 0.3 * g.azar);
        r.setMatrixAt(k, m.compose(new THREE.Vector3(...latido(this.objeto, t.vars, g.p)), q1.multiply(q2), new THREE.Vector3(s, s, s)));
      }
      r.instanceMatrix.needsUpdate = true;
    }
    for (const [id, [min, max]] of Object.entries(juntas(altos))) {
      const p = this.piezas.get(id)!;
      for (const u of [p.u, p.otra]) if (u) u.uBarre.value = u.uVe.value < 0.999 ? barrido(min, max, u.uVe.value) : 1e6;
    }
    const { y: piso, radio, veta } = t.mesa;
    const centro = new THREE.Vector3(...t.mesa.centro);
    this.piso.position.set(centro.x, piso, centro.z);
    this.pisoU.centro.value.copy(centro);
    this.pisoU.radio.value = radio;
    this.pisoU.veta.value = veta;
    this.pisoU.atras.value.set(t.camara.ade[0], t.camara.ade[2]).normalize();

    const c = t.camara;
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...c.der), new THREE.Vector3(...c.arr), new THREE.Vector3(...c.ade).negate());
    cam.fov = c.fov;
    cam.aspect = this.ancho / this.alto;
    const dist = centro.distanceTo(new THREE.Vector3(...c.pos));
    cam.near = cerca(t);
    cam.far = dist + radio * 60;
    cam.position.set(...c.pos);
    cam.quaternion.setFromRotationMatrix(m);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // La luz principal, arriba y a un lado de quien mira: gira con la cámara, como en un estudio donde gira la mesa.
    const de = new THREE.Vector3(...c.der).multiplyScalar(0.62 * this.e.lado).addScaledVector(new THREE.Vector3(...c.ade), -0.62).add(new THREE.Vector3(0, this.e.alta, 0)).normalize();
    this.luz.position.copy(centro).addScaledVector(de, radio * 3);
    this.luz.target.position.copy(centro);
    this.luz.target.updateMatrixWorld();
    const s = this.luz.shadow.camera;
    Object.assign(s, { left: -radio * 1.15, right: radio * 1.15, top: radio * 1.15, bottom: -radio * 1.15, near: radio, far: radio * 6 });
    s.updateProjectionMatrix();
    this.escena.environmentRotation.set(0, Math.atan2(c.ade[0], -c.ade[2]) * -1, 0);

    // El reflejo del piso: la misma escena vista desde debajo.
    const refleja = !this.lamina && this.pisoU.refleja.value > 0 && c.pos[1] > piso;
    if (refleja) {
      this.piso.visible = false;
      const vuelta = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * piso, 0);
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
    if (this.lamina || this.cristal) this.piso.visible = false;
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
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

/** El fondo de noche de un tono: el mismo color, casi sin luz. */
function noche(tono: string): [string, string] {
  const h = { h: 0, s: 0, l: 0 };
  new THREE.Color(tono).getHSL(h, THREE.SRGBColorSpace);
  const de = (l: number) => `#${new THREE.Color().setHSL(h.h, Math.max(0.3, Math.min(0.6, h.s * 1.6)), l, THREE.SRGBColorSpace).getHexString()}`;
  return [de(0.15), de(0.03)];
}

/** La luz que se le escapa a lo que brilla. */
const RESPLANDOR = `{ vec3 s = vec3(0.0); for (int i = 0; i < 40; i++) { float a = g * 6.28 + float(i) * 2.39996; vec2 q = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 40.0) * 38.0 * paso * (min(1.0 / paso.x, 1.0 / paso.y) / 1080.0); s += clamp(texture2D(t, vUv + q).rgb - 0.12, 0.0, 0.7); } c += s / 40.0 * 0.75; }`;

/** Una pieza que aparece o se va se deshace en grano fino. */
const DESHACE = "if (uVe < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= uVe) discard;";
/** En la lámina no: cada grano sería una línea de tinta y la pieza se vería negra. Ahí la descubre un borde que sube. */
const BARRE = "if (vMundo.y > uBarre) discard;";

/**
 * La lámina: el mismo cuadro, en tinta y aguada sobre papel. La línea sale de donde la profundidad se quiebra; la sombra, de
 * un rayado que se cierra cuanto más oscuro.
 */
const LAMINA = /* glsl */ `
  float quiebre(vec2 u, float r) {
    float z = lejos(u);
    vec2 a = vec2(paso.x * r, 0.0), b = vec2(0.0, paso.y * r);
    float s = abs(lejos(u + a) + lejos(u - a) - 2.0 * z) + abs(lejos(u + b) + lejos(u - b) - 2.0 * z);
    return s / z;
  }
  vec3 lamina(float z, float ao) {
    float fibra = texture2D(uRuido, gl_FragCoord.xy / 640.0).r * 0.6 + texture2D(uRuido, gl_FragCoord.xy / 190.0).g * 0.4;
    vec3 hoja = papel * (0.94 + 0.1 * fibra);
    vec2 d = vUv - 0.5;
    hoja *= 1.0 - dot(d, d) * 0.22;
    vec3 tinta = vec3(0.045, 0.05, 0.065);
    vec3 c = hoja;
    if (z >= 1.0) c = mix(hoja, tinta, clamp(texture2D(t, vUv).a * 1.3, 0.0, 0.85));
    else {
      vec3 l = texture2D(t, vUv).rgb;
      float brillo = dot(l, vec3(0.3, 0.55, 0.15));
      vec3 tono = l / max(brillo, 0.02);
      float claroq = clamp(pelicula(vec3(brillo)).x * 1.5, 0.0, 1.0) * mix(0.55, 1.0, ao);
      // Aguada en tres pasos, con el borde blando.
      float paso3 = 0.52 + 0.24 * smoothstep(0.16, 0.24, claroq) + 0.24 * smoothstep(0.42, 0.52, claroq);
      c = hoja * mix(vec3(1.0), clamp(tono, 0.12, 1.7), 0.82) * paso3 * 1.06;
      vec2 p = gl_FragCoord.xy * (1080.0 / min(1.0 / paso.x, 1.0 / paso.y));
      float raya = abs(fract((p.x + p.y) / 9.0) - 0.5) * 2.0;
      float raya2 = abs(fract((p.x - p.y) / 9.0) - 0.5) * 2.0;
      float hondo = clamp((0.34 - claroq) / 0.34, 0.0, 1.0);
      float r = smoothstep(hondo * 0.55 + 0.1, hondo * 0.55 - 0.1, raya) * step(0.03, hondo);
      r = max(r, smoothstep(0.35, 0.15, raya2) * smoothstep(0.55, 0.75, hondo));
      c = mix(c, tinta, r * 0.42);
    }
    float grueso = 1.8 * min(1.0 / paso.x, 1.0 / paso.y) / 1080.0;
    float e = smoothstep(0.006, 0.02, quiebre(vUv, grueso));
    return pantalla(mix(c, tinta, e * 0.9));
  }`;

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
/** Los cantos gastados: donde la cara no mira de frente a ningún eje, con rayas sueltas de llaves y bolsillo. */
const GASTO = `{ vec3 a = abs(normalize(vSuNormal)); float canto = 1.0 - smoothstep(0.9, 0.99, max(a.x, max(a.y, a.z))); float s = smoothstep(0.62, 0.8, texture2D(uRuido, vec2(vSuyo.x * 0.9 + vSuyo.y * 0.7, (vSuyo.x - vSuyo.y) * 0.05)).g) * smoothstep(0.45, 0.65, texture2D(uRuido, vSuyo.xy * 0.13).r); float w = uGasto * max(canto * 0.8, s * 0.35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.6), w * 0.5); roughnessFactor = mix(roughnessFactor, 0.16, w * 0.7); float mugre = smoothstep(0.5, 0.75, texture2D(uRuido, vSuyo.xy * 0.09 + 0.4).r); diffuseColor.rgb *= 1.0 - uGasto * 0.22 * mugre * (1.0 - canto); }`;
/** La cara recién cortada: fresada, con sus marcas en diagonal. */
const GRANO_TAPA = `{ float d = (vMundo.x + vMundo.y - vMundo.z); float g = texture2D(uRuido, vec2(d * 1.7, (vMundo.x - vMundo.y) * 0.06)).g - 0.5; float m = texture2D(uRuido, vMundo.xy * 0.3).r - 0.5; roughnessFactor = clamp(roughnessFactor + g * 0.3, 0.1, 1.0); diffuseColor.rgb *= 1.0 + g * 0.14 + m * 0.1; }`;
