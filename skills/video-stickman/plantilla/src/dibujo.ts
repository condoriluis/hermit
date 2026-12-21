import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { CARTONES } from "./dibujoPersonaje";

/**
 * Estudio Stickman · LOOK DIBUJADO (v3, 2 dic 2026).
 *
 * Convierte la escena 3D en algo que parece dibujado a mano, sin tocar ni un objeto:
 *  1. TRAZO: una línea de tinta marrón oscura alrededor de todo lo 3D (muebles, paredes, objetos),
 *     más gorda cerca de la cámara y con el grosor irregular, como hecha a pincel. NO tiembla.
 *     Los personajes no la llevan: ya vienen dibujados con su propio contorno (dibujoPersonaje.ts).
 *  2. FOCO: el fondo se desenfoca como en una cámara de cine; lo que se mira queda nítido.
 *  3. COLOR: más saturado y cálido, viñeta suave y grano de papel.
 * Todo lo pinta <Efectos /> en Fregona.tsx. Para tocar el estilo, cambia ESTILO (abajo).
 */
export const ESTILO = {
  /** grosor del trazo en píxeles (a 1080 de ancho) para algo a 3 m de la cámara */
  grosor: 3.5,
  /** cuánto se tuerce el trazo (píxeles; es fijo, no tiembla) */
  temblor: 1.2,
  /** tamaño de la pincelada (píxeles; 0 = sin efecto de pintura) */
  pincel: 4,
  /** desenfoque del fondo (0 = nada) */
  desenfoque: 1,
  /** saturación (1 = igual) y calidez (0 = igual) */
  saturacion: 1.15,
  calidez: 0.04,
  /** grano de papel (0 = nada) */
  papel: 0.035,
  /** 1 = pinta solo las líneas (para ajustar), 2 = las normales */
  depurar: 0,
};

const RUIDO = /* glsl */ `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
`;
const LINEAL = /* glsl */ `
  uniform float near; uniform float far;
  float lin(float z){ float n = z * 2. - 1.; return 2. * near * far / (far + near - n * (far - near)); }
`;
const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

const trazoShader = {
  uniforms: {
    tDiffuse: { value: null }, tNormal: { value: null }, tDepth: { value: null },
    res: { value: new THREE.Vector2() }, near: { value: 0.25 }, far: { value: 120 },
    semilla: { value: 0 }, grosor: { value: ESTILO.grosor }, temblor: { value: ESTILO.temblor }, depurar: { value: ESTILO.depurar },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform sampler2D tNormal; uniform sampler2D tDepth;
    uniform vec2 res; uniform float semilla; uniform float grosor; uniform float temblor; uniform float depurar;
    varying vec2 vUv;
    ${RUIDO}
    ${LINEAL}
    void main(){
      vec2 px = 1. / res;
      float esc = res.x / 1080.;
      // el trazo se tuerce un poco (siempre igual: no tiembla)
      vec2 q = vUv * res / (38. * esc);
      vec2 uv = vUv + (vec2(ruido(q), ruido(q + 17.3)) - .5) * 2. * temblor * esc * px;
      vec4 c = texture2D(tDiffuse, vUv);
      vec4 nn0 = texture2D(tNormal, uv);
      if (nn0.a < .5) { gl_FragColor = depurar > .5 ? vec4(1.) : c; return; }   // personaje dibujado: ya trae su contorno
      float d0 = lin(texture2D(tDepth, uv).x);
      vec3 n0 = nn0.xyz * 2. - 1.;
      // grosor: más gordo cerca de la cámara y con el pulso irregular a lo largo de la línea
      float g = grosor * esc * clamp(3. / d0, .8, 1.8) * (.7 + .6 * ruido(vUv * res / (70. * esc)));
      float borde = 0.;
      for (int k = 1; k <= 2; k++) for (int i = 0; i < 12; i++) {
        float a = float(i) * .5236 + float(k) * .26;
        vec2 o = vec2(cos(a), sin(a)) * g * float(k) * .5 * px;
        float d = lin(texture2D(tDepth, uv + o).x);
        vec4 nn = texture2D(tNormal, uv + o);
        vec3 n = nn.xyz * 2. - 1.;
        float bd = smoothstep(.012, .035, (d - d0) / d0);  // silueta: el vecino está más lejos
        float bn = nn.a < .5 ? 0. : smoothstep(.22, .4, 1. - dot(n, n0));    // pliegue (no alrededor del dibujo)
        borde = max(borde, max(bd, bn * .9));
      }
      borde = smoothstep(.3, .6, borde);   // borde nítido, sin halo borroso
      vec3 tinta = mix(vec3(.055, .035, .028), c.rgb * .22, .3);
      gl_FragColor = vec4(mix(c.rgb, tinta, borde), c.a);
      if (depurar > 1.5) gl_FragColor = vec4(n0 * .5 + .5, 1.); else if (depurar > .5) gl_FragColor = vec4(vec3(1. - borde), 1.);
    }`,
};

// PINTURA: filtro de Kuwahara (4 cuadrantes). Se queda con el color del trozo más liso que rodea a cada
// píxel: las superficies lisas del 3D pasan a parecer manchas de pintura y los bordes siguen nítidos.
const pinturaShader = {
  uniforms: { tDiffuse: { value: null }, tNormal: { value: null }, res: { value: new THREE.Vector2() }, radio: { value: ESTILO.pincel } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform sampler2D tNormal; uniform vec2 res; uniform float radio;
    varying vec2 vUv;
    void main(){
      float r = radio * res.x / 1080.;
      if (r < .5 || texture2D(tNormal, vUv).a < .5) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
      vec2 px = 1. / res;
      vec3 m[4]; vec3 s[4];
      for (int q = 0; q < 4; q++) { m[q] = vec3(0.); s[q] = vec3(0.); }
      // 5x5 muestras por cuadrante, separadas según el radio
      for (int j = 0; j <= 4; j++) for (int i = 0; i <= 4; i++) {
        vec2 o = vec2(float(i), float(j)) / 4. * r;
        vec3 c0 = texture2D(tDiffuse, vUv + vec2(-o.x, -o.y) * px).rgb;
        vec3 c1 = texture2D(tDiffuse, vUv + vec2( o.x, -o.y) * px).rgb;
        vec3 c2 = texture2D(tDiffuse, vUv + vec2( o.x,  o.y) * px).rgb;
        vec3 c3 = texture2D(tDiffuse, vUv + vec2(-o.x,  o.y) * px).rgb;
        m[0] += c0; s[0] += c0 * c0; m[1] += c1; s[1] += c1 * c1;
        m[2] += c2; s[2] += c2 * c2; m[3] += c3; s[3] += c3 * c3;
      }
      float mejor = 1e9; vec3 col = vec3(0.);
      for (int q = 0; q < 4; q++) {
        vec3 mm = m[q] / 25.; vec3 v = abs(s[q] / 25. - mm * mm);
        float sv = v.r + v.g + v.b;
        if (sv < mejor) { mejor = sv; col = mm; }
      }
      gl_FragColor = vec4(col, texture2D(tDiffuse, vUv).a);
    }`,
};

const focoShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2() },
    near: { value: 0.25 }, far: { value: 120 }, foco: { value: 3 }, fuerza: { value: ESTILO.desenfoque },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform vec2 res; uniform float foco; uniform float fuerza;
    varying vec2 vUv;
    ${LINEAL}
    float coc(vec2 uv){ float d = lin(texture2D(tDepth, uv).x);
      float c = abs(1. / foco - 1. / d) * 42. * fuerza;           // como una lente: el fondo lejano se emborrona más
      if (d < foco) c *= .6;                                       // lo de delante, algo menos
      return min(c, 13.) * res.x / 1080.; }
    void main(){
      float c0 = coc(vUv);
      vec4 suma = texture2D(tDiffuse, vUv); float peso = 1.;
      if (c0 > .6) {
        for (int i = 0; i < 24; i++) {
          float a = float(i) * 2.39996; float r = sqrt((float(i) + .5) / 24.) * c0;
          vec2 uv = vUv + vec2(cos(a), sin(a)) * r / res;
          float w = clamp(coc(uv) / c0, .15, 1.);                  // lo nítido de delante no se derrama sobre el fondo
          suma += texture2D(tDiffuse, uv) * w; peso += w;
        }
      }
      gl_FragColor = suma / peso;
    }`,
};

const colorShader = {
  uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2() }, semilla: { value: 0 },
    saturacion: { value: ESTILO.saturacion }, calidez: { value: ESTILO.calidez }, papel: { value: ESTILO.papel } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 res; uniform float semilla; uniform float saturacion; uniform float calidez; uniform float papel;
    varying vec2 vUv;
    ${RUIDO}
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(vec3(l), c, saturacion);
      c += vec3(calidez, calidez * .35, -calidez * .6);
      // papel: grano fino fijo + fibras grandes, muy suave
      vec2 p = vUv * res;
      float g = (h21(p) - .5) * .6 + (ruido(p / 3.) - .5) + (ruido(p / 60.) - .5) * .8;
      c *= 1. + g * papel;
      // viñeta suave
      vec2 v = vUv - .5; c *= 1. - dot(v, v) * .45;
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`,
};

/** Crea los pases del look dibujado. Hay que llamar a `antes(t, focoDist)` en cada fotograma, antes de componer. */
export const crearDibujo = (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number) => {
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
  rt.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType);
  const matNormal = new THREE.MeshNormalMaterial();
  const pintura = new ShaderPass(pinturaShader);
  const trazo = new ShaderPass(trazoShader);
  const foco = new ShaderPass(focoShader);
  const color = new ShaderPass(colorShader);
  for (const p of [pintura, trazo, foco, color]) p.uniforms.res.value.set(w, h);
  trazo.uniforms.tNormal.value = rt.texture;
  pintura.uniforms.tNormal.value = rt.texture;
  trazo.uniforms.tDepth.value = rt.depthTexture;
  foco.uniforms.tDepth.value = rt.depthTexture;
  const cc = new THREE.Color();
  const antes = (t: number, focoDist: number) => {
    const pc = camera as THREE.PerspectiveCamera;
    for (const p of [trazo, foco]) { p.uniforms.near.value = pc.near; p.uniforms.far.value = pc.far; }
    void t;
    foco.uniforms.foco.value = Math.max(0.5, focoDist);
    // normales y profundidad de la escena (de aquí salen las líneas y el desenfoque)
    const fondo = scene.background, mat = scene.overrideMaterial, sombras = gl.shadowMap.autoUpdate;
    gl.getClearColor(cc); const ca = gl.getClearAlpha();
    scene.background = null; scene.overrideMaterial = matNormal; gl.shadowMap.autoUpdate = false;
    // los personajes dibujados escriben su profundidad (para el desenfoque) con alfa 0 (para que no lleven trazo)
    for (const m of CARTONES) { m.uniforms.prepaso.value = 1; m.blending = THREE.NoBlending; }
    gl.setRenderTarget(rt); gl.setClearColor(0x8080ff, 1); gl.clear(); gl.render(scene, camera);
    gl.setRenderTarget(null); gl.setClearColor(cc, ca);
    for (const m of CARTONES) { m.uniforms.prepaso.value = 0; m.blending = THREE.NormalBlending; }
    scene.background = fondo; scene.overrideMaterial = mat; gl.shadowMap.autoUpdate = sombras;
  };
  return { pintura, trazo, foco, color, antes };
};
