import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { ASPECTO } from "./aspectos";
import { CARTONES } from "./dibujoPersonaje";

/**
 * Estudio Stickman · LOOK DIBUJADO (v3, 2 dic 2026).
 *
 * Convierte la escena 3D en algo que parece dibujado a mano, sin tocar ni un objeto:
 *  1. TRAZO: una línea de tinta marrón oscura alrededor de todo lo 3D (muebles, paredes, objetos),
 *     más gorda cerca de la cámara y con el grosor irregular, como hecha a pincel. NO tiembla.
 *     Los personajes no la llevan: ya vienen dibujados con su propio contorno (dibujoPersonaje.ts).
 *  2. FOCO: el fondo se desenfoca como en una cámara de cine; lo que se mira queda nítido.
 *  3. COLOR: el personaje, con colores vivos y limpios (`figura`), iguales en los seis aspectos; el fondo, más saturado y
 *     cálido, con las sombras abiertas, viñeta suave y grano de papel.
 *  4. PAPEL (solo en los aspectos que no son `cuento`): los tonos y la trama de cada uno, en el último pase.
 * Todo lo pinta <Efectos /> en Video.tsx. La línea, la pincelada y los tonos de cada aspecto salen de aspectos.ts.
 */
export const ESTILO = {
  /** grosor del trazo en píxeles (a 1080 de ancho) para algo a 3 m de la cámara */
  grosor: ASPECTO.grosor,
  /** cuánto se tuerce el trazo (píxeles; es fijo, no tiembla) */
  temblor: 1.2,
  /** tamaño de la pincelada (píxeles; 0 = sin efecto de pintura) */
  pincel: ASPECTO.pincel,
  /** desenfoque del fondo (0 = nada) */
  desenfoque: ASPECTO.desenfoque,
  /** saturación (1 = igual) y calidez (0 = igual) */
  saturacion: 1.3,
  calidez: 0.04,
  /** grano de papel (0 = nada) */
  papel: 0.025,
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
    tinta: { value: new THREE.Vector3(...ASPECTO.tinta) }, toma: { value: ASPECTO.toma },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform sampler2D tNormal; uniform sampler2D tDepth;
    uniform vec2 res; uniform float semilla; uniform float grosor; uniform float temblor; uniform float depurar; uniform vec3 tinta; uniform float toma;
    varying vec2 vUv;
    ${RUIDO}
    ${LINEAL}
    void main(){
      vec2 px = 1. / res;
      float esc = min(res.x, res.y) / 1080.;
      // el trazo se tuerce un poco (siempre igual: no tiembla)
      vec2 q = vUv * res / (38. * esc);
      vec2 uv = vUv + (vec2(ruido(q), ruido(q + 17.3)) - .5) * 2. * temblor * esc * px;
      vec4 c = texture2D(tDiffuse, vUv);
      vec4 nn0 = texture2D(tNormal, uv);
      if (nn0.a < .99) { gl_FragColor = depurar > .5 ? vec4(1.) : c; return; }   // personaje dibujado: ya trae su contorno, y en su borde la normal sale a medias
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
        float bn = nn.a < .99 ? 0. : smoothstep(.22, .4, 1. - dot(n, n0));    // pliegue (no alrededor del dibujo)
        borde = max(borde, max(bd, bn * .9));
      }
      borde = smoothstep(.3, .6, borde);   // borde nítido, sin halo borroso
      gl_FragColor = vec4(mix(c.rgb, mix(tinta, c.rgb * .22, toma), borde), c.a);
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
      float r = radio * min(res.x, res.y) / 1080.;
      vec2 px = 1. / res;
      // el personaje no se pinta, ni el píxel que lo toca: ahí está el suavizado de su línea, y sin él sale con dientes
      float dib = texture2D(tNormal, vUv).a;
      for (int i = 0; i < 4; i++) dib = min(dib, texture2D(tNormal, vUv + vec2(i < 2 ? float(i) * 2. - 1. : 0., i < 2 ? 0. : float(i) * 2. - 5.) * px).a);
      if (r < .5 || dib < .5) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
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
      return min(c, 13.) * min(res.x, res.y) / 1080.; }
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

/**
 * Los tonos y la trama de cada aspecto, sobre el color ya terminado (0-1). `fig` es 1 en el personaje: conserva sus
 * colores y ninguna trama lo pisa. `p` va en píxeles de un cuadro de 1080 de lado corto: sale igual en los dos formatos.
 */
const PAPEL = /* glsl */ `
  vec2 gira(vec2 p, float a){ float s = sin(a), k = cos(a); return vec2(k * p.x - s * p.y, s * p.x + k * p.y); }
  // raya de grosor \`g\` (0-1) cada \`paso\` píxeles, con el pulso de la mano
  float raya(vec2 p, float a, float paso, float g){ vec2 q = gira(p, a); q.y += (ruido(q / vec2(90., 26.)) - .5) * paso * .9;
    float d = abs(fract(q.y / paso) - .5) * 2.; return smoothstep(1. - g - .16, 1. - g + .16, d); }
  vec3 satura(vec3 c, float k){ return mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, k); }
  // los colores del personaje: vivos y limpios, los mismos en todos los aspectos; su blanco es el del papel
  vec3 figura(vec3 c){ return min(max(satura(c, 1.24), 0.) * 1.06, vec3(.965, .95, .9)); }
  vec3 papelDe(vec3 c, vec2 p, vec2 uv, float fig){
    float l = dot(c, vec3(.2126, .7152, .0722));
    float grano = (h21(floor(p)) - .5) * .5 + (ruido(p / 2.6) - .5) + (ruido(p / 40.) - .5) * .8;
  #if ASPECTO == 1
    // tinta china: cuatro aguadas de borde irregular, y el rojo se salva
    float s = clamp((sqrt(l) - .16) / .62, 0., 1.) + (ruido(p / 34.) - .5) * .1 + (ruido(p / 3.) - .5) * .07;
    float n = smoothstep(.13, .19, s) * .22 + smoothstep(.34, .4, s) * .26 + smoothstep(.58, .64, s) * .27 + smoothstep(.82, .88, s) * .25;
    vec3 k = mix(vec3(.035, .042, .07), vec3(.93, .915, .87), n);
    float rojo = smoothstep(.16, .34, c.r - max(c.g, c.b)) * smoothstep(.12, .3, c.r);
    // lo dorado (el pan, una moneda) no es rojo: tiene bastante más verde que azul. Lleva una aguada cálida, muy leve
    float dorado = smoothstep(.95, 1.25, (c.g - c.b) / max(c.r - c.g, .02));
    rojo *= 1. - dorado;
    k *= mix(vec3(1.), vec3(1.02, .92, .74), dorado * smoothstep(.35, .55, (c.r - c.b) / max(c.r, .02)));
    k = mix(k, vec3(.79, .12, .1) * (.5 + .75 * n), rojo * .95);
    return mix(k * (1. + grano * .05), figura(c), fig);
  #elif ASPECTO == 2
    // aguada: el pigmento se posa en el grano del papel y se pierde hacia los bordes
    float d = (ruido(p / 75.) * .5 + ruido(p / 21.) * .3 + ruido(p / 6.) * .2);
    vec3 a = pow(max(satura(c, 1.35), 0.), vec3(.6)) * 1.04 + .035;
    vec3 blanco = vec3(.985, .965, .92);
    a = mix(blanco, a * mix(vec3(1.), blanco, .4), clamp(.66 + .42 * d - .2 * smoothstep(.55, .95, sqrt(l)), 0., 1.));
    a -= vec3(.05, .06, .045) * smoothstep(.06, 0., abs(d - .5)) * .8;      // la marca que deja el agua al secar
    vec2 b = min(uv, 1. - uv) * vec2(res.x, res.y) / min(res.x, res.y) * 1080.;
    float orilla = min(b.x, b.y) + (ruido(p / 60.) - .5) * 70. + (ruido(p / 17.) - .5) * 20. + (ruido(p / 5.) - .5) * 8.;
    a = mix(blanco, a, smoothstep(12., 46., orilla));
    vec3 f = mix(blanco, pow(figura(c), vec3(.92)), smoothstep(12., 46., orilla));
    return mix(a, f, fig) * (1. + grano * .045);
  #elif ASPECTO == 3
    // imprenta: color plano, y la sombra hecha con puntos
    vec3 v = satura(c, 1.5); float m = max(max(v.r, v.g), max(v.b, .001));
    float nivel = sqrt(m); float plano = floor(nivel * 5. + .5) / 5.;
    vec3 k = v / m * mix(pow(plano, 1.55), 1., .06);
    vec2 q = gira(p, .52) / 11.; float punto = length(fract(q) - .5);
    float som = smoothstep(.62, .16, sqrt(l));
    k = mix(k * 1.04 + .01, k * vec3(.4, .36, .56), smoothstep(-.05, .05, som * .66 - punto) * step(.02, som));
    float luz = smoothstep(.86, 1.02, sqrt(l)); k = mix(k, vec3(1., .985, .93), smoothstep(-.05, .05, luz * .55 - punto));
    return min(mix(k, figura(c), fig), vec3(.965, .95, .9));     // el blanco es el del papel, no el de la pantalla
  #elif ASPECTO == 4
    // cuaderno: el papel de cuadros se ve entre los trazos del lápiz de color, y la línea es de bolígrafo azul
    vec3 hoja = vec3(.985, .98, .955); vec2 r = abs(fract(p / 54.) - .5) * 54.;
    hoja = mix(hoja, vec3(.6, .75, .9), smoothstep(25.2, 26.4, max(r.x, r.y)) * .6);
    float s = sqrt(l); float m = max(max(c.r, c.g), max(c.b, .02));
    vec3 lapiz = clamp(satura(c / m, 1.45), 0., 1.) * mix(.62, 1., smoothstep(.1, .62, s));
    float cera = ruido(gira(p, -.7) / vec2(34., 2.6)) * .65 + ruido(p / 2.1) * .35;      // el trazo del lápiz, en diagonal
    float carga = smoothstep(1.02, .34, s);
    vec3 k = mix(hoja, min(hoja, lapiz), smoothstep(.62 - carga * .75, .74 - carga * .42, cera) * .92);
    vec3 azul = vec3(.07, .11, .4);
    k = mix(k, azul, raya(p, -.72, 10., smoothstep(.42, .12, s) * .5) * .8 * step(.03, smoothstep(.42, .12, s)));
    k = mix(k, azul, smoothstep(.27, .17, s));
    return mix(k, figura(c), fig) * (1. + grano * .03);
  #elif ASPECTO == 5
    // buril: la raya engorda con la sombra, sobre papel viejo con un tinte del color
    float s = clamp(sqrt(l) * 1.12 + (ruido(p / 30.) - .5) * .05, 0., 1.);
    vec3 hoja = vec3(.93, .86, .7) * (1. - .1 * ruido(p / 130.)); vec3 tinte = clamp(satura(c / max(l, .03) * .5, .8), 0., 1.);
    vec3 k = mix(hoja, hoja * (.42 + tinte), .62);
    vec3 neg = vec3(.15, .085, .05); float o = 1. - s;
    k = mix(k, neg, raya(p, .1, 8.5, clamp((o - .12) * 1.2, 0., .84)) * step(.13, o));
    k = mix(k, neg, raya(p, -.95, 9.5, clamp((o - .5) * 1.25, 0., .7)) * step(.51, o));
    k = mix(k, neg, smoothstep(.27, .17, sqrt(l)));      // la línea del dibujo no se corta
    return mix(k, figura(c) * vec3(1., .97, .88), fig) * (1. + grano * .05);
  #else
    return c;
  #endif
  }
`;

const colorShader = {
  defines: { ASPECTO: ASPECTO.id },
  uniforms: { tDiffuse: { value: null }, tNormal: { value: null }, res: { value: new THREE.Vector2() }, semilla: { value: 0 },
    saturacion: { value: ESTILO.saturacion }, calidez: { value: ESTILO.calidez }, papel: { value: ESTILO.papel } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform sampler2D tNormal; uniform vec2 res; uniform float semilla; uniform float saturacion; uniform float calidez; uniform float papel;
    varying vec2 vUv;
    ${RUIDO}
    ${PAPEL}
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float fig = 1. - smoothstep(.3, .7, texture2D(tNormal, vUv).a);
    #if ASPECTO > 0
      gl_FragColor = vec4(clamp(papelDe(c, vUv * res / min(res.x, res.y) * 1080., vUv, fig), 0., 1.), 1.); return;
    #endif
      vec3 f = figura(c);
      // la sombra del fondo se abre: que en un teléfono se vea lo que hay detrás
      c = satura(pow(max(c, 0.), vec3(.8)), saturacion);
      c += vec3(calidez, calidez * .35, -calidez * .6);
      // papel: grano fino fijo + fibras grandes, muy suave
      vec2 p = vUv * res;
      float g = (h21(p) - .5) * .6 + (ruido(p / 3.) - .5) + (ruido(p / 60.) - .5) * .8;
      c *= 1. + g * papel;
      // viñeta suave
      vec2 v = vUv - .5; c *= 1. - dot(v, v) * .25;
      c = mix(c, f, fig);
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
  color.uniforms.tNormal.value = rt.texture;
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
    // lo de la capa 1 (el vapor, la luz en el suelo) se ve, pero no lleva línea
    camera.layers.disable(1);
    gl.setRenderTarget(rt); gl.setClearColor(0x8080ff, 1); gl.clear(); gl.render(scene, camera);
    camera.layers.enable(1);
    gl.setRenderTarget(null); gl.setClearColor(cc, ca);
    for (const m of CARTONES) { m.uniforms.prepaso.value = 0; m.blending = THREE.NormalBlending; }
    scene.background = fondo; scene.overrideMaterial = mat; gl.shadowMap.autoUpdate = sombras;
  };
  return { pintura, trazo, foco, color, antes };
};
