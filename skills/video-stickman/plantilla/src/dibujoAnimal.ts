import * as THREE from "three";
import { MEDIDAS, type Especie, type Esqueleto, type Ovalo, type Pelaje, type V } from "./animales";
import { crearCarton } from "./dibujoPersonaje";

/**
 * Estudio Stickman · EL ANIMAL DIBUJADO.
 *
 * En cada fotograma, el esqueleto de `animales.ts` se proyecta a un papel que mira a la cámara y aquí se pinta entero de
 * una vez: cada parte (la cola, una pata, el cuerpo, la cabeza, una oreja) es una mancha con su contorno de tinta, más
 * gordo abajo a la derecha, y se apilan de atrás hacia delante. Donde una parte nace de otra, la línea se deshace, como
 * al dibujarla a mano. El pelaje va pegado al hueso: no resbala al andar ni al girar.
 *
 * Escribe su profundidad de verdad, así que se esconde detrás de una mesa o de alguien igual que un mueble.
 */
const HUESOS = 41, PIEZAS = 12, MANCHAS = 6, OVALOS = 12, LINEAS = 28;
/** cuánto se adelanta hacia la cámara, por la línea de mirada: la línea de tinta de las patas no se hunde en el suelo.
 *  Muy cerca, menos: si no, el enfoque de la cámara, que va a su sitio de verdad, lo sacaba borroso */
const ADELANTE = 0.2;

const vecs = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
const color = (hex: string) => new THREE.Color(hex);
const TINTA = "#1e1410";

const FRAG = /* glsl */ `
  uniform vec4 hA[${HUESOS}]; uniform vec4 hB[${HUESOS}]; uniform vec4 hL[${HUESOS}]; uniform vec4 hCa[${HUESOS}]; uniform vec4 hCb[${HUESOS}];
  uniform vec4 pz[${PIEZAS}]; uniform vec4 pzJ[${PIEZAS}]; uniform vec4 pzC[${PIEZAS}]; uniform vec4 pzL[${PIEZAS}]; uniform int nP;
  uniform vec4 mA[${MANCHAS}]; uniform vec3 mC[${MANCHAS}]; uniform int nM;
  uniform vec4 oC[${OVALOS}]; uniform vec4 oI[${OVALOS}]; uniform vec4 oK[${OVALOS}];
  uniform vec4 lA[${LINEAS}]; uniform vec4 lB[${LINEAS}];
  uniform vec3 claro; uniform vec3 raya; uniform vec3 rosa; uniform vec3 collar; uniform float conCollar;
  uniform float linea; uniform float semilla; uniform vec4 filaZ; uniform vec4 filaW; uniform float dist; uniform float prepaso; uniform float brillo; uniform float silueta;
  varying vec2 vP;
  const vec3 TINTA = vec3(.118, .078, .063);
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
  float cro(vec2 a, vec2 b){ return a.x * b.y - a.y * b.x; }
  // distancia a un palo con grosor en cada punta
  float palo(vec2 p, vec2 a, vec2 b, float ra, float rb){
    vec2 ba = b - a, pa = p - a; float h = dot(ba, ba), g = ra - rb;
    if (h <= g * g + 1e-9) return min(length(pa) - ra, length(p - b) - rb);
    vec2 q = vec2(abs(dot(pa, vec2(ba.y, -ba.x))), dot(pa, ba)) / h; vec2 c = vec2(sqrt(h - g * g), g);
    float k = cro(c, q), m = dot(c, q), n = dot(q, q);
    if (k < 0.) return sqrt(h * n) - ra;
    if (k > c.x) return sqrt(h * (n + 1. - 2. * q.y)) - rb;
    return m - ra;
  }
  void main(){
    vec2 p = vP; float px = max(fwidth(p.x), 1e-5);
    float w0 = max(min(linea, dist * .0095), 1.5 * px);   // de cerca, la línea no engorda con el animal
    vec3 c = vec3(0.); float al = 0., z = -1e3, deCuerpo = 1e3, deCabeza = 1e3;
    for (int g = 0; g < nP; g++) {
      vec4 G = pz[g], J = pzJ[g], K = pzC[g];
      if (length(p - K.xy) > K.z) continue;
      // 1 · la mancha: los huesos de la parte se funden en una sola forma
      float d = 1e3, zz = 0., son = 0.; vec3 col = vec3(0.); vec3 nn = vec3(0., 0., 1.);
      for (int i = int(G.x); i < int(G.y); i++) {
        vec4 A = hA[i], B = hB[i], L = hL[i];
        float di = palo(p, A.xy, B.xy, A.w, B.w);
        float h = son < .5 ? 1. : clamp(.5 + .5 * (d - di) / G.z, 0., 1.);
        if (son < .5 || h > 0.) {
          // el punto de la piel que se ve en este píxel: a qué altura del hueso (t) y hacia dónde mira (n)
          vec3 eje = B.xyz - A.xyz; float l3 = max(length(eje), 1e-4); eje /= l3; float l2 = length(B.xy - A.xy);
          float r = mix(A.w, B.w, .5), t;
          vec2 e2 = l2 > 1e-4 ? (B.xy - A.xy) / l2 : vec2(1., 0.);
          vec2 pa = p - A.xy; float lat = clamp(dot(pa, vec2(-e2.y, e2.x)) / r, -1., 1.), sq = sqrt(1. - lat * lat);
          t = clamp((dot(pa, e2) + r * eje.z * sq) / max(l2, l3 * .06), 0., 1.);
          vec3 ce = mix(A.xyz, B.xyz, t); r = mix(A.w, B.w, t);
          vec2 o = (p - ce.xy) / r; float lo = length(o); o *= min(1., .999 / max(lo, 1e-4));
          vec3 n = vec3(o, sqrt(max(0., 1. - dot(o, o))));
          vec3 lado = normalize(cross(L.xyz, eje));
          float lom = dot(n, L.xyz), alLado = dot(n, lado);
          float mueve = ruido(vec2(t * 5. + float(i) * 3.7, atan(alLado, lom) * 2.2 + semilla)) - .5;
          vec4 Ca = hCa[i], Cb = hCb[i];
          vec3 k = mix(Ca.rgb, Cb.rgb, smoothstep(-.09, .09, t - Cb.a + mueve * .28));
          if (L.w > -1.5) k = mix(k, claro, smoothstep(-.09, .09, -lom + max(0., dot(n, eje)) * 1.05 - L.w + mueve * .24));
          if (Ca.a > 9.5 && Ca.a < 19.5) {          // rayas: del lomo hacia los lados, cada una de su largo; en patas y cola, anillos
            float u = t * (Ca.a - 10.) + mueve * .22; float num = floor(u + .5);
            float cae = Ca.a > 13.5 ? 1. : smoothstep(-.42 - .3 * h21(vec2(num, float(i))), .15, lom);
            k = mix(k, raya, smoothstep(.27, .19, abs(u - num) / max(cae, .05)) * step(.02, cae) * .92);
          } else if (Ca.a > 19.5 && Ca.a < 29.5) { // la frente: tres rayas, y una hacia cada mejilla
            float x = dot(n, eje); vec3 fr = cross(eje, L.xyz); float fz = dot(n, fr);
            float tres = smoothstep(.075, .04, abs(abs(x) - .24 * step(.12, abs(x)) - .0)) * smoothstep(.52, .62, lom);
            float mej = smoothstep(.07, .03, abs(lom - .02 + (abs(x) - .8) * .35)) * smoothstep(.72, .82, abs(x));
            k = mix(k, raya, max(tres, mej) * .92);
          } else if (Ca.a > 29.5) k = mix(k, rosa, smoothstep(-.34, -.5, di / r) * smoothstep(.12, .3, L.z) * .8);   // la oreja por dentro
          vec3 q = vec3(ce.xy + n.xy * r, ce.z + n.z * r);
          for (int m = 0; m < nM; m++) k = mix(k, mC[m], smoothstep(.02, -.02, (length(q - mA[m].xyz) / mA[m].w - 1.) + mueve * .35));
          if (conCollar > .5 && Cb.a > 1.5) { float f = abs(t - .5) * l3; k = mix(k, collar, smoothstep(px * .6, -px * .6, f - .0135)); k = mix(k, TINTA, smoothstep(px * .7, -px * .7, abs(f - .0135) - .0028)); }
          // donde dos huesos se pisan, manda la piel que queda más cerca: el hocico se ve también de frente
          float zi = ce.z + n.z * r;
          float hc = son < .5 ? 1. : mix(h, smoothstep(-.5, .5, (zi - zz) / G.z), smoothstep(0., -G.z * .35, max(d, di)));
          col = mix(col, k, hc); nn = mix(nn, n, hc); zz = mix(zz, zi, hc);
          d = son < .5 ? di : mix(d, di, h) - G.z * h * (1. - h); son = 1.;
        }
      }
      if (son < .5) continue;
      nn = normalize(nn);
      // 2 · la luz pintada: clara arriba a la izquierda, sombra blanda abajo a la derecha; lo de atrás, más oscuro
      float luz = dot(nn, vec3(-.46, .66, .59));
      col = mix(col, vec3(.231, .165, .2), .3 * smoothstep(.5, -.7, luz));
      col = mix(col, vec3(1.), .13 * smoothstep(.3, 1., luz));
      col *= pzL[g].y;
      // 3 · la tinta: gorda abajo a la derecha, con el pulso de la mano. Se deshace donde la parte nace de otra (J)
      float papel = pzL[g].z;
      vec2 fuera = normalize(nn.xy + 1e-5);
      float w = w0 * pzL[g].x * (.8 + .42 * ruido(p * 21. / max(.2, linea * 45.) + semilla) + .5 * max(0., -fuera.y * .8 + fuera.x * .4));
      float borde = smoothstep(-w - px * .6, -w + px * .6, d);
      float nace = J.w * (1. - smoothstep(J.z * .7, J.z * 1.25, length(p - J.xy))) * smoothstep(-w * 1.25, -w * 2.4, papel > 2.5 ? deCabeza : deCuerpo);
      col = mix(col, TINTA, borde * (1. - nace));
      float a = smoothstep(px * .6, -px * .6, d - w * .12);
      if (papel < .5) a *= 1. - nace;      // de una pata o la cola, el pelo del cuerpo sigue sin costura
      // una oreja se esconde detrás del cráneo poco a poco, según gira la cabeza
      if (K.w > 0. && al > .5) a *= smoothstep(-.012, .012, zz + K.w - z);
      c = mix(c, col, a); al = a + al * (1. - a);
      if (a > .5) z = zz;
      if (papel > .5 && papel < 1.5) deCuerpo = d; else if (papel > 1.5 && papel < 2.5) deCabeza = d;
      // 4 · los ojos, la nariz y las líneas de la cara
      for (int i = 0; i < ${OVALOS}; i++) {
        if (int(oC[i].w + .5) != g + 1) continue;
        vec2 q = p - oC[i].xy; vec2 e = vec2(dot(q, oI[i].xy), dot(q, oI[i].zw)); float r = length(e);
        float ae = smoothstep(1. + px * length(oI[i].xy + oI[i].zw) * .5, 1. - px * length(oI[i].xy + oI[i].zw) * .5, r) * oC[i].z;
        c = mix(c, oK[i].rgb, ae * max(al, oK[i].a)); al = max(al, ae * oK[i].a);
      }
      for (int i = 0; i < ${LINEAS}; i++) {
        float de = abs(lB[i].w); if (int(de + .5) != g + 1) continue;
        vec4 A = lA[i], B = lB[i]; float gr = lB[i].w < 0. ? .75 * px : 0.; float dl = palo(p, A.xy, B.xy, max(A.z, gr), max(B.z, gr));
        float f = clamp(.5 - dl / px, 0., 1.) * min(1., 2.2 * max(A.z, B.z) / px) * A.w;
        if (lB[i].w > 0.) f *= al; else { if (al < .5 && f > .5) z = max(z, zz); al = max(al, f); }
        c = mix(c, TINTA, f);
      }
    }
    if (al < .02) discard;
    if (silueta > .5) c = vec3(.05);
    float adel = z < -900. ? 0. : z; adel += min(${ADELANTE}, dist * dist * .035);
    float per = (dist - adel) / dist;
    vec4 q = vec4(p * per, adel, 1.);
    gl_FragDepth = clamp(dot(filaZ, q) / dot(filaW, q) * .5 + .5, 0., 1.);
    if (prepaso > .5) { if (al < .5) discard; gl_FragColor = vec4(.5, .5, 1., 0.); return; }
    // del color del papel al de la luz: el mismo final que la ropa y las cabezas (dibujoPersonaje.ts)
    c = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
    gl_FragColor = vec4(pow(c, vec3(1.25)) * brillo, al);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const VERT = /* glsl */ `varying vec2 vP; uniform vec4 marco;
  void main(){ vP = marco.xy + position.xy * marco.zw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

export const materialAnimal = () =>
  crearCarton(
    {
      hA: { value: vecs(HUESOS) }, hB: { value: vecs(HUESOS) }, hL: { value: vecs(HUESOS) }, hCa: { value: vecs(HUESOS) }, hCb: { value: vecs(HUESOS) },
      pz: { value: vecs(PIEZAS) }, pzJ: { value: vecs(PIEZAS) }, pzC: { value: vecs(PIEZAS) }, pzL: { value: vecs(PIEZAS) }, nP: { value: 0 },
      mA: { value: vecs(MANCHAS) }, mC: { value: Array.from({ length: MANCHAS }, () => new THREE.Vector3()) }, nM: { value: 0 },
      oC: { value: vecs(OVALOS) }, oI: { value: vecs(OVALOS) }, oK: { value: vecs(OVALOS) }, lA: { value: vecs(LINEAS) }, lB: { value: vecs(LINEAS) },
      claro: { value: new THREE.Vector3() }, raya: { value: new THREE.Vector3() }, rosa: { value: new THREE.Vector3(0.87, 0.6, 0.58) }, collar: { value: new THREE.Vector3() }, conCollar: { value: 0 }, silueta: { value: 0 },
      linea: { value: 0.015 }, semilla: { value: 0 }, filaZ: { value: new THREE.Vector4() }, filaW: { value: new THREE.Vector4() }, dist: { value: 1 }, marco: { value: new THREE.Vector4() },
    },
    FRAG,
    VERT,
  );

/* ───────────── de tres dimensiones al papel ───────────── */

const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _cam = new THREE.Vector3(), _p = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const rgb = <T extends THREE.Vector4 | THREE.Vector3>(v: T, hex: string): T => { const k = color(hex).convertLinearToSRGB(); v.x = k.r; v.y = k.g; v.z = k.b; return v; };
/** de cuántas formas se dobla cada parte: el cuerpo se funde más que un dedo */
const FUNDE: Record<string, number> = { cuerpo: 0.075, cabeza: 0.03, quijada: 0.01, lengua: 0.004, cola: 0.003, nariz: 0.004, orejaI: 0.012, orejaD: 0.012 };

type U = Record<string, THREE.IUniform>;
/** los colores no cambian de un fotograma a otro: se ponen una vez */
export const vestir = (u: U, especie: Especie, p: Pelaje, collar: string | undefined, semilla: number) => {
  rgb(u.claro.value, p.claro);
  rgb(u.raya.value, p.rayas ?? p.lomo);
  if (collar) rgb(u.collar.value, collar);
  u.conCollar.value = collar ? 1 : 0;
  u.linea.value = MEDIDAS[especie].linea;
  u.semilla.value = semilla;
};
const COLOR_OVALO = (que: Ovalo["que"], p: Pelaje) =>
  ({ ojo: TINTA, iris: p.iris, pupila: "#17100c", brillo: "#ffffff", medalla: "#e0b64a", nariz: p.nariz })[que];
/** el pelaje de un hueso: sus dos colores, dónde cambia uno por otro, lo claro de abajo y sus rayas */
const pinta = (parte: string, p: Pelaje): { a: string; b: string; en: number; panza: number; rayas: number } => {
  const r = p.rayas ? 1 : 0, [cal, sube] = p.calcetin ?? [p.lomo, 0];
  const liso = (c: string, panza = -2, rayas = 0) => ({ a: c, b: c, en: 1.2, panza, rayas: rayas * r });
  if (parte === "cadera") return liso(p.lomo, p.panza + 0.18, 13);
  if (parte === "lomo") return liso(p.lomo, p.panza, 13);
  if (parte === "cuello") return { ...liso(p.lomo, p.panza * 0.45), en: 2 };
  if (parte === "craneo") return liso(p.lomo, -2, 20);
  if (parte === "hocico" || parte === "quijada") return liso(p.hocico);
  if (parte === "nariz") return liso(p.nariz);
  if (parte === "lengua") return liso("#d9727c");
  if (parte === "oreja") return { ...liso(p.oreja), rayas: p.especie === "gato" ? 30 : 0 };
  if (parte.startsWith("cola")) { const i = Number(parte.slice(4)); return p.punta && i >= 9 ? liso(p.punta) : liso(p.lomo, -2, 11.5); }
  if (parte === "mano") return liso(p.calcetin ? cal : p.lomo);
  const tramo = Number(parte.at(-1));
  if (!p.calcetin) return liso(p.lomo, -2, tramo < 3 ? 14 : 0);
  // el calcetín sube desde la mano: hasta 0,35, la caña; hasta 0,8, el segundo hueso
  if (tramo === 3) return sube >= 0.35 ? liso(cal) : { ...liso(p.lomo), b: cal, en: 1 - sube / 0.35 };
  if (tramo === 2) return sube > 0.35 ? { ...liso(p.lomo, -2, 14), b: cal, en: 1 - (sube - 0.35) / 0.45 } : liso(p.lomo, -2, 14);
  return liso(p.lomo, -2, 14);
};

/** Pone el papel delante de la cámara y le pasa el esqueleto ya proyectado. Se llama antes de cada pasada. */
export const orientaAnimal = (o: THREE.Object3D, cam: THREE.Camera, u: U, e: Esqueleto, p: Pelaje, conCollar: boolean) => {
  const grupo = o.parent!.matrixWorld;
  const s = _x.setFromMatrixColumn(grupo, 0).length();
  const de = (parte: string) => e.huesos.find((h) => h.parte === parte)!;
  const pecho = de("lomo"), cadera = de("cadera");
  _c.set(...pecho.b).add(_p.set(...cadera.a)).multiplyScalar(0.5).applyMatrix4(grupo);
  _cam.setFromMatrixPosition(cam.matrixWorld);
  const dist = _z.copy(_cam).sub(_c).length();
  _z.divideScalar(dist);
  _y.setFromMatrixColumn(cam.matrixWorld, 1);
  _x.crossVectors(_y, _z).normalize();
  _y.crossVectors(_z, _x);
  // a coordenadas del papel: x a la derecha, y arriba, z hacia la cámara, con la perspectiva ya hecha
  const P = (v: V): [number, number, number, number] => {
    _p.set(...v).applyMatrix4(grupo).sub(_c);
    const z = _p.dot(_z), f = dist / Math.max(0.1, dist - z);
    return [_p.dot(_x) * f, _p.dot(_y) * f, z, f * s];
  };
  const D = (v: V): V => {
    _p.set(...v).transformDirection(grupo);
    return [_p.dot(_x), _p.dot(_y), _p.dot(_z)];
  };
  // de atrás hacia delante: lo que queda detrás del cuerpo, el cuerpo y lo de delante; cada grupo, por su distancia
  const z = (v: V) => P(v)[2];
  const nombres = [...new Set(e.huesos.map((h) => h.pieza))];
  const craneo = de("craneo"), zCab = (z(craneo.a) + z(craneo.b)) / 2;
  const cabezaDelante = zCab - z(pecho.b) > -0.1 * s;
  // de frente, las dos patas de delante van sobre el pecho; de espaldas, las dos de atrás sobre la grupa
  const deFrente = (z(pecho.b) - z(cadera.a)) / (Math.hypot(...pecho.b.map((v, i) => v - cadera.a[i])) * s);
  /** cuánto queda una pata por delante (+) o por detrás (−) del cuerpo */
  const asoma = (n: string) => {
    const suyos = e.huesos.filter((h) => h.pieza === n), del = n.startsWith("del");
    const a = z(suyos[0].a);
    return (a - z(del ? pecho.b : cadera.a) + (z(suyos[suyos.length - 1].a) - a) * 0.15) / s + Math.max(0, (del ? deFrente : -deFrente) - 0.6) * 0.4;
  };
  const orden = nombres
    .map((n) => {
      const suyos = e.huesos.filter((h) => h.pieza === n), h0 = suyos[0], hn = suyos[suyos.length - 1];
      const zn = (z(h0.a) + z(hn.b)) / 2;
      if (n === "cuerpo") return { n, k: 0 };
      if (n === "cabeza") return { n, k: cabezaDelante ? 50 : -50 };
      if (n === "quijada") return { n, k: cabezaDelante ? 49 : -51 };
      if (n === "lengua") return { n, k: cabezaDelante ? 49.5 : -50.5 }; // entre la mandíbula y el paladar
      if (n === "nariz") return { n, k: (cabezaDelante ? 50 : -50) + (z(h0.a) - zCab > -0.02 * s ? 1 : -2) };
      if (n.startsWith("oreja")) return { n, k: (cabezaDelante ? 50 : -50) + 2 + zn * 0.1 };
      const delante = n === "cola" ? z(suyos[6].b) - z(cadera.a) > 0.06 * s : asoma(n) > 0;
      return { n, k: (delante ? 10 : -10) + zn };
    })
    .sort((a, b) => a.k - b.k);
  let i = 0;
  let x0 = 1e3, x1 = -1e3, y0 = 1e3, y1 = -1e3;
  orden.forEach(({ n }, g) => {
    const suyos = e.huesos.filter((h) => h.pieza === n);
    const ini = i;
    let bx0 = 1e3, bx1 = -1e3, by0 = 1e3, by1 = -1e3;
    for (const h of suyos) {
      const a = P(h.a), b = P(h.b), l = D(h.lomo), c = pinta(h.parte, p);
      u.hA.value[i].set(a[0], a[1], a[2], h.ra * a[3]);
      u.hB.value[i].set(b[0], b[1], b[2], h.rb * b[3]);
      u.hL.value[i].set(l[0], l[1], l[2], c.panza);
      rgb(u.hCa.value[i] as THREE.Vector4, c.a).w = c.rayas;
      rgb(u.hCb.value[i] as THREE.Vector4, c.b).w = c.en;
      for (const [q, r] of [[a, h.ra], [b, h.rb]] as const) {
        const R = r * q[3];
        bx0 = Math.min(bx0, q[0] - R); bx1 = Math.max(bx1, q[0] + R); by0 = Math.min(by0, q[1] - R); by1 = Math.max(by1, q[1] + R);
      }
      i++;
    }
    const orilla = (n === "cabeza" ? 0.09 : 0.03) * s;
    x0 = Math.min(x0, bx0 - orilla); x1 = Math.max(x1, bx1 + orilla); y0 = Math.min(y0, by0 - orilla); y1 = Math.max(y1, by1 + orilla);
    u.pz.value[g].set(ini, i, (FUNDE[n] ?? 0.018) * s * (p.especie === "gato" ? 0.62 : 1), 0);
    u.pzC.value[g].set((bx0 + bx1) / 2, (by0 + by1) / 2, Math.hypot(bx1 - bx0, by1 - by0) / 2 + orilla, n.startsWith("oreja") ? (p.especie === "perro" ? 0.055 : 0.03) * s : 0);
    // dónde nace: ahí la línea se deshace en lo de debajo
    const h0 = suyos[0];
    let jv = h0.a, jr = h0.ra * 1.45, ja = 1;
    if (n === "cuerpo" || n === "quijada" || n === "lengua" || n === "nariz") ja = 0;
    if (n === "cola") jr = h0.ra * 1.9;
    if (n.startsWith("oreja")) jr = h0.ra * (p.especie === "gato" ? 1.4 : 1.2);
    if (n === "cabeza") {
      const nuca = de("cuello");
      // por detrás, que es donde se funde: por delante la barbilla corta el cuello con su línea
      jv = [nuca.b[0] - e.frente[0] * nuca.rb * 0.9, nuca.b[1] - e.frente[1] * nuca.rb * 0.9, nuca.b[2] - e.frente[2] * nuca.rb * 0.9];
      jr = nuca.rb * 1.1;
      // de frente, la barbilla lleva su línea; de lado y de espaldas, la nuca se funde con el cuello
      ja = Math.min(1, Math.max(0, (z(nuca.b) - zCab) / (0.05 * s) + 0.95));
    }
    const j = P(jv);
    u.pzJ.value[g].set(j[0], j[1], jr * j[3], ja);
    const fina = n === "cola" ? 0.76 : n.startsWith("oreja") ? 0.86 : n === "quijada" ? 0.7 : n === "lengua" ? 0.45 : n === "nariz" ? 0.4 : n === "cuerpo" || n === "cabeza" ? 1 : 0.62 + 0.2 * Math.min(1, Math.max(0, asoma(n) / 0.05 + 0.5)); // las patas, más finas, y más aún las del fondo
    // 0 = nace del cuerpo y se funde con él · 1 = el cuerpo · 2 = la cabeza · 3 = nace de la cabeza
    const papel = n === "cuerpo" ? 1 : n === "cabeza" ? 2 : n.startsWith("oreja") || n === "quijada" || n === "lengua" || n === "nariz" ? 3 : 0;
    u.pzL.value[g].set(fina, papel || n === "cola" ? 1 : 0.8 + 0.2 * Math.min(1, Math.max(0, asoma(n) / 0.05 + 0.5)), papel, 0);
  });
  u.nP.value = orden.length;
  const pieza = new Map(orden.map((x, g) => [x.n, g + 1]));

  let m = 0;
  for (const [parte, t, lado, arriba, radio, tono] of p.manchas ?? []) {
    const h = e.huesos.find((x) => x.parte === (parte === "cola" ? "cola0" : parte));
    if (!h || m >= MANCHAS) continue;
    const eje = new THREE.Vector3(...h.b).sub(_p.set(...h.a)).normalize(), lomo = new THREE.Vector3(...h.lomo);
    const costado = lomo.clone().cross(eje).normalize();
    // en el cráneo el hueso va de oreja a oreja: lo que falta es hacia la cara
    const [ex, ez] = parte === "craneo" ? [eje, eje.clone().cross(lomo)] : [costado, new THREE.Vector3()];
    const dir = ex.multiplyScalar(lado).addScaledVector(lomo, arriba).addScaledVector(ez, Math.sqrt(Math.max(0, 1 - lado * lado - arriba * arriba)));
    const r = h.ra + (h.rb - h.ra) * t;
    const c = P([h.a[0] + (h.b[0] - h.a[0]) * t + dir.x * r, h.a[1] + (h.b[1] - h.a[1]) * t + dir.y * r, h.a[2] + (h.b[2] - h.a[2]) * t + dir.z * r]);
    u.mA.value[m].set(c[0], c[1], c[2], radio * c[3]);
    rgb(u.mC.value[m], tono);
    m++;
  }
  u.nM.value = m;

  // de perfil, el ojo se corre un poco hacia la oreja, como lo pone quien dibuja: en su sitio exacto se saldría por el borde
  const lado = Math.sqrt(Math.max(0, 1 - D(e.frente)[2] ** 2));
  const corre = Math.max(0, lado - 0.5) * 2 * e.rCabeza * (p.especie === "gato" ? 0.3 : 0.08);
  const deOjo = (v: V, ojo?: boolean): V => (ojo ? [v[0] - e.frente[0] * corre, v[1] - e.frente[1] * corre, v[2] - e.frente[2] * corre] : v);
  // y mira un poco más hacia quien ve: el óvalo no se queda en una raya
  const gira = Math.max(0, lado - 0.5) * 1.3;
  const cara = (x: Ovalo): Ovalo => {
    if (!x.ojo) return x;
    const n = new THREE.Vector3(...x.n).addScaledVector(_p.set(...e.frente), -gira).normalize();
    const pega = (v: V): V => { const w = new THREE.Vector3(...v), l = w.length(); return w.addScaledVector(n, -w.dot(n)).setLength(l).toArray() as V; };
    return { ...x, n: n.toArray() as V, u: pega(x.u), v: pega(x.v) };
  };
  const ovalos: Ovalo[] = conCollar ? [...e.ovalos, medalla(e)] : e.ovalos;
  for (let k = 0; k < OVALOS; k++) {
    const x = ovalos[k] && cara(ovalos[k]);
    if (!x) { u.oC.value[k].set(0, 0, 0, 0); continue; }
    const o = deOjo(x.c, x.ojo), c = P(o), ex = P([o[0] + x.u[0], o[1] + x.u[1], o[2] + x.u[2]]), ey = P([o[0] + x.v[0], o[1] + x.v[1], o[2] + x.v[2]]);
    const [a, b, cc, d] = [ex[0] - c[0], ey[0] - c[0], ex[1] - c[1], ey[1] - c[1]];
    const det = a * d - b * cc, mira = D(x.n)[2];
    const ve = Math.abs(det) < 1e-9 ? 0 : Math.min(1, Math.max(0, (mira - 0.0) / 0.12));
    u.oC.value[k].set(c[0], c[1], ve, ve > 0 ? pieza.get(x.pieza)! : 0);
    if (ve > 0) u.oI.value[k].set(d / det, -b / det, -cc / det, a / det);
    rgb(u.oK.value[k] as THREE.Vector4, COLOR_OVALO(x.que, p)).w = x.que === "medalla" ? 1 : 0;
  }
  for (let k = 0; k < LINEAS; k++) {
    const x = e.lineas[k];
    if (!x) { u.lB.value[k].set(0, 0, 0, 0); continue; }
    const a = P(deOjo(x.a, x.ojo)), b = P(deOjo(x.b, x.ojo)), mira = D(x.n)[2] - (x.ojo ? gira * D(e.frente)[2] : 0);
    const ve = Math.min(1, Math.max(0, (mira - (x.suelta ? -0.2 : 0.02)) / 0.16));
    u.lA.value[k].set(a[0], a[1], x.ra * a[3], ve);
    u.lB.value[k].set(b[0], b[1], x.rb * b[3], ve > 0 ? pieza.get(x.pieza)! * (x.suelta ? -1 : 1) : 0);
  }

  // el papel, justo del tamaño del animal, y su profundidad: de coordenadas del papel a las de la cámara
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  u.marco.value.set(cx, cy, x1 - x0, y1 - y0);
  u.dist.value = dist;
  o.matrixWorld.makeBasis(_x.clone().multiplyScalar(x1 - x0), _y.clone().multiplyScalar(y1 - y0), _z).setPosition(_p.copy(_c).addScaledVector(_x, cx).addScaledVector(_y, cy));
  _m.makeBasis(_x, _y, _z).setPosition(_c).premultiply(cam.matrixWorldInverse).premultiply(cam.projectionMatrix);
  const t = _m.elements;
  u.filaZ.value.set(t[2], t[6], t[10], t[14]);
  u.filaW.value.set(t[3], t[7], t[11], t[15]);
};
/** la chapa del collar: cuelga por delante del cuello */
const medalla = (e: Esqueleto): Ovalo => {
  const h = e.huesos.find((x) => x.parte === "cuello")!, r = (h.ra + h.rb) / 2;
  const c = h.a.map((v, i) => (v + h.b[i]) / 2 - h.lomo[i] * (r + 0.004)) as V;
  const eje = new THREE.Vector3(...h.b).sub(new THREE.Vector3(...h.a)).normalize();
  const g = r * 0.24;
  return { pieza: "cuerpo", que: "medalla", c, u: [g, 0, 0], v: [-eje.x * g, -eje.y * g, -eje.z * g], n: h.lomo.map((v) => -v) as V };
};
