#version 300 es
// Las «fotos» de los proyectos de prueba de «Video con tu material»: lugares y objetos que no existen, trazados con luz.
// `E` (la escena) lo pone `material.mjs` delante de este archivo; `T` son los segundos de un clip.
precision highp float;
uniform vec2 R;
uniform float T;
uniform int MUESTRAS;
out vec4 sale;

float h11(float p) { p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p, int n) { float a = .5, s = 0.; mat2 m = mat2(.8, .6, -.6, .8); for (int i = 0; i < n; i++) { s += a * ruido(p); p = m * p * 2.03; a *= .5; } return s; }
float cresta(vec2 p, int n) { float a = .5, s = 0., w = 1.; mat2 m = mat2(.8, .6, -.6, .8); for (int i = 0; i < n; i++) { float v = 1. - abs(ruido(p) * 2. - 1.); v *= v; s += a * v * w; w = clamp(v * 1.6, 0., 1.); p = m * p * 2.1; a *= .5; } return s; }
float caja(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float cil(vec3 p, float r, float h, float e) { vec2 d = vec2(length(p.xz) - r + e, abs(p.y) - h + e); return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - e; }
float usuave(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
mat2 gira(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
uint semilla;
float azar() { semilla = semilla * 747796405u + 2891336453u; uint w = ((semilla >> ((semilla >> 28u) + 4u)) ^ semilla) * 277803737u; return float((w >> 22u) ^ w) / 4294967295.; }

#if E < 20
// ---------- El viaje: un valle, su lago, su pueblo y su noche ----------
#if E == 1 || E == 8
const vec3 SOL = normalize(vec3(.80, .30, -.30));
#elif E == 7
const vec3 SOL = normalize(vec3(-.12, .075, 1.));
#elif E == 3
const vec3 SOL = normalize(vec3(-.8, .22, -.25));
#elif E == 5
const vec3 SOL = normalize(vec3(.5, .5, -.5));
#else
const vec3 SOL = normalize(vec3(-.55, .48, -.35));
#endif

#if E == 7
const vec3 NIEBLA = vec3(.86, .62, .60);
#elif E == 3
const vec3 NIEBLA = vec3(.72, .70, .80);
#else
const vec3 NIEBLA = vec3(.86, .88, .92);
#endif
float suelo(vec2 p, int n) {
#if E == 1 || E == 4 || E == 8
  float orilla = smoothstep(6., 26., p.y + 5. * sin(p.x * .09) + 4. * ruido(p * .12));
  float lados = smoothstep(9., 30., abs(p.x + 2.));
  float m = cresta(p * .021 + 3.7, n) * 30. + fbm(p * .16, n) * 2.2;
  return -1.6 + max(orilla, lados * .35) * (m * smoothstep(8., 70., p.y) + 2.2 * fbm(p * .2, 4) + 1.4);
#elif E == 2
  float v = abs(p.x - 5. * sin(p.y * .045));
  return -2. + v * v * .012 + fbm(p * .09, n) * 5. * smoothstep(1.5, 14., v) + cresta(p * .02, n) * 34. * smoothstep(26., 110., p.y);
#elif E == 3
  return 2.2 * fbm(p * .05, 3) + max(0., p.y - 6.) * .30 + cresta(p * .022 + 9., n) * 34. * smoothstep(40., 120., p.y);
#elif E == 5
  return fbm(p * .1, n) * 1.4 + cresta(p * .024 + 1.3, n) * 26. * smoothstep(18., 80., p.y);
#else
  float c = 0.; 
  return cresta(vec2(p.x * .022 + floor(p.y / 26.) * 7.3, p.y * .02), n) * (13. + p.y * .06) - 9. + c;
#endif
}
vec3 cielo(vec3 d, float disco) {
  float y = max(d.y, 0.);
  float s = max(dot(d, SOL), 0.);
#if E == 5
  vec3 c = mix(vec3(.055, .075, .15), vec3(.008, .012, .035), pow(y, .45));
  vec2 q = vec2(atan(d.x, d.z), d.y) * 150.;
  for (int k = 0; k < 3; k++) { vec2 i = floor(q), o = h22(i + float(k) * 17.); float b = h21(i * 1.7 + float(k)); float r = length(fract(q) - .2 - .6 * o); c += vec3(.8, .88, 1.) * smoothstep(.13, .0, r) * pow(b, 16.) * 2.2 * disco; q = q * 1.9 + 7.; }
  float v = d.x * .55 + d.y * .85 - .42 + .10 * (fbm(d.xy * 5., 5) - .5);
  float via = exp(-v * v * 22.) * (.3 + 1.2 * fbm(d.xy * 7. + 2., 6)) * smoothstep(.0, .25, d.y);
  c += via * vec3(.17, .16, .22) + via * via * vec3(.24, .15, .10);
  return c + vec3(.12, .10, .07) * exp(-y * 9.);
#elif E == 1 || E == 8
  vec3 c = mix(vec3(.98, .70, .48), vec3(.30, .46, .68), pow(y, .42));
  c += vec3(1., .55, .25) * pow(s, 9.) * .55 + vec3(1., .85, .6) * pow(s, 350.) * 2. * disco;
#elif E == 7
  vec3 c = mix(vec3(1., .52, .24), vec3(.22, .25, .47), pow(y, .55));
  c += vec3(1., .42, .12) * pow(s, 6.) * .5 + vec3(1.3, 1.05, .7) * smoothstep(.9989, .9994, s) * 2. * disco;
#elif E == 3
  vec3 c = mix(vec3(.93, .62, .50), vec3(.20, .27, .47), pow(y, .5));
#else
  vec3 c = mix(vec3(.74, .84, .92), vec3(.20, .42, .74), pow(y, .5));
  c += vec3(1., .9, .7) * pow(s, 30.) * .25;
#endif
  if (d.y > .01) {
    vec2 q = d.xz / (d.y + .12) * .9 + T * .012;
    float n = fbm(q * 1.3 + vec2(2.3, 8.1), 6);
    float k = smoothstep(.50, .80, n) * smoothstep(.01, .22, d.y);
#if E == 7
    c = mix(c, vec3(1., .47, .32) * (.55 + .8 * pow(s, 2.)), k * .8);
#elif E == 1 || E == 8 || E == 3
    c = mix(c, vec3(1., .74, .62) * (.75 + .35 * n), k * .75);
#else
    c = mix(c, vec3(.97), k * .82);
#endif
  }
  return c;
}
// Lo que no es suelo: árboles, casas, la barca y la tienda. x: distancia, y: de qué es.
vec2 cosas(vec3 p) {
  vec2 r = vec2(1e3, 0.);
#if E == 2 || E == 1 || E == 4 || E == 8 || E == 3 || E == 5
  float alto = p.y - suelo(p.xz, 3) - (E == 3 ? 9. : 7.5);
  bool cerca = alto < 0.;
  if (!cerca) r.x = alto * .6 + .6;
#endif
#if E == 2 || E == 1 || E == 4 || E == 8 || E == 5
  if (cerca) {
#if E == 2
    float paso = 3.2;
#else
    float paso = 2.6;
#endif
    vec2 c = floor(p.xz / paso);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 k = c + vec2(i, j), o = (h22(k) - .5) * .7;
      vec2 b = (k + .5 + o) * paso;
      float g = suelo(b, 4), a = h21(k + 4.2);
#if E == 2
      float v = abs(b.x - 5. * sin(b.y * .045));
      if (v < 6. || a < .28 || g > 13.) continue;
#elif E == 5
      if (a < .30 || b.y < 17. || b.y > 48.) continue;
#else
      if (g < -.15 || a < .34 || g > 9. || b.y < 8.) continue;
#endif
      float al = (1.9 + 2.1 * h21(k + 9.1)) * (E == 2 ? 1.5 : 1.);
      vec3 q = p - vec3(b.x, g, b.y);
      float y = clamp(q.y / al, 0., 1.);
      float capa = fract(y * 6.);
      float rad = al * .24 * (1. - y) * (1.15 - .45 * capa) + .02;
      float ang = atan(q.z, q.x);
      float d = (length(q.xz) - rad * (1. + .16 * sin(ang * 9. + y * 40.))) * .55;
      d = max(d, max(q.y - al, -q.y));
      if (d < r.x) r = vec2(d, 2. + a);
    }
  }
#endif
#if E == 3
  if (cerca) {
    vec2 paso = vec2(5.4, 6.2), c = floor(p.xz / paso);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 k = c + vec2(i, j); float a = h21(k + 1.7);
      vec2 b = (k + .5 + (h22(k) - .5) * .32) * paso;
      if (a < .12 || b.y < 4. || b.y > 62.) continue;
      vec3 q = p - vec3(b.x, suelo(b, 3) - .3, b.y);
      q.xz = gira((h21(k + 3.) - .5) * .5) * q.xz;
      vec3 t = vec3(1.35 + .7 * a, 1.5 + 1.2 * h21(k + 5.), 1.5);
      float muro = caja(q - vec3(0, t.y, 0), t, .03);
      vec3 u = q - vec3(0, t.y * 2., 0);
      float techo = max(abs(u.z) * .62 + u.y - 1.15, max(-u.y - .08, abs(u.x) - t.x - .22));
      techo = max(techo, abs(u.z) - t.z - .28) * .8;
      float chim = caja(q - vec3(t.x * .5, t.y * 2. + .9, .4), vec3(.18, .5, .18), .02);
      if (muro < r.x) r = vec2(muro, 10. + a);
      if (techo < r.x) r = vec2(techo, 12. + a);
      if (chim < r.x) r = vec2(chim, 14.);
    }
  }
#endif
#if E == 4
  {
    vec3 q = p - vec3(-1.1, -.42 + .03 * sin(T * 1.4), 6.2); q.xz = gira(.72) * q.xz; q.xy = gira(.03 * sin(T * 1.1)) * q.xy;
    vec3 e = vec3(2.15, .62, .72);
    float f = (length(q / e) - 1.) * .6;
    float casco = max(max(f, q.y - .16 - .10 * q.x * q.x * .3), -(length((q - vec3(0, .1, 0)) / (e - .09)) - 1.) * .6);
    float banco = min(caja(q - vec3(-.7, .02, 0), vec3(.16, .03, .6), .01), caja(q - vec3(.65, .02, 0), vec3(.16, .03, .6), .01));
    banco = max(banco, f);
    vec3 z = q - vec3(.1, .24, .1); z.xz = gira(.35) * z.xz; z.xy = gira(.05) * z.xy;
    float remo = min(length(max(abs(z) - vec3(1.7, .0, .0), 0.)) - .028, caja(z - vec3(1.8, 0, 0), vec3(.32, .012, .1), .01));
    if (casco < r.x) r = vec2(casco * .8, 20.);
    if (banco < r.x) r = vec2(banco, 21.);
    if (remo < r.x) r = vec2(remo, 22.);
    // El muelle, a la derecha.
    vec3 m = p - vec3(3.3, -.15, 4.); m.xz = gira(-.18) * m.xz;
    float tab = caja(vec3(m.x, m.y, mod(m.z + .16, .32) - .16), vec3(1.0, .045, .145), .01); tab = max(tab, abs(m.z) - 4.8);
    float pil = length(vec2(abs(m.x) - .86, mod(m.z + 1., 2.) - 1.)) - .085; pil = max(pil, max(m.y - .55, abs(m.z) - 4.8));
    if (tab < r.x) r = vec2(tab, 23.);
    if (pil < r.x) r = vec2(pil, 24.);
  }
#endif
#if E == 5
  {
    vec3 q = p - vec3(-1.4, suelo(vec2(-1.4, 8.), 6) + .02, 8.); q.xz = gira(-.55) * q.xz;
    // Una tienda redonda: la tela tensa entre dos varas cruzadas, y la puerta abierta hacia acá.
    vec3 e = q / vec3(1.75, 1.28, 1.5);
    float vara = min(abs(e.x - e.z), abs(e.x + e.z));
    float tela = (length(e) - 1. + .055 * smoothstep(0., .55, vara)) * .95;
    float puerta = max(abs(q.x) * 1.15 + q.y * .72 - .72, q.z + .35);
    float t = max(max(tela, -tela - .05), max(-q.y, -puerta));
    if (t < r.x) r = vec2(t, 30.);
    float palo = max(abs(length(e) - 1.02) * 1.2, vara * 1.2) - .018; palo = max(palo * .7, -q.y);
    if (palo < r.x) r = vec2(palo, 32.);
    // Sus vientos y sus estacas.
    for (int i = 0; i < 4; i++) {
      vec3 a = vec3(i < 2 ? -1.15 : 1.15, .72, i % 2 == 0 ? -.98 : .98), b = vec3(a.x * 1.95, .02, a.z * 1.75);
      vec3 ab = b - a; float h = clamp(dot(q - a, ab) / dot(ab, ab), 0., 1.);
      float c = length(q - a - ab * h) - .004; if (c < r.x) r = vec2(c, 33.);
    }
    // Lo de adentro: una colchoneta enrollada y la luz.
    float saco = caja(q - vec3(.1, .13, .35), vec3(.62, .11, .3), .1); if (saco < r.x) r = vec2(saco, 34.);
    vec3 l = p - vec3(.75, suelo(vec2(.75, 6.9), 6) + .16, 6.9);
    float f = cil(l, .085, .15, .02);
    if (f < r.x) r = vec2(f, 31.);
  }
#endif
  return r;
}
vec2 mapa(vec3 p, int n) { vec2 c = cosas(p); float g = (p.y - suelo(p.xz, n)) * .62; return g < c.x ? vec2(g, 1.) : c; }
float traza(vec3 o, vec3 d, float tm, out float m) {
  float t = .02; m = 0.;
  for (int i = 0; i < 190; i++) { vec2 h = mapa(o + d * t, 5); if (h.x < .0009 * t + .0006) { m = h.y; return t; } t += h.x; if (t > tm) break; }
#if E == 5
  if (t < tm) { m = 1.; return t; }  // al ras del suelo se acaban los pasos: es suelo, no cielo
#endif
  return -1.;
}
float sombra(vec3 o, vec3 d) { float r = 1., t = .06; for (int i = 0; i < 44; i++) { float h = mapa(o + d * t, 4).x; r = min(r, 9. * h / t); t += clamp(h, .05, 2.5); if (r < .01 || t > 60.) break; } return clamp(r, 0., 1.); }
vec3 normal(vec3 p, float t) { vec2 e = vec2(.0012 * t + .002, 0); return normalize(vec3(mapa(p + e.xyy, 8).x - mapa(p - e.xyy, 8).x, mapa(p + e.yxy, 8).x - mapa(p - e.yxy, 8).x, mapa(p + e.yyx, 8).x - mapa(p - e.yyx, 8).x)); }
vec3 bruma(vec3 c, float t, vec3 d) {
#if E == 7
  float k = 1. - exp(-t * .0085);
#elif E == 5
  float k = 1. - exp(-t * .006);
#else
  float k = 1. - exp(-t * t * .000022 - t * .0008);
#endif
  return mix(c, cielo(normalize(vec3(d.x, .035, d.z)), 0.) * NIEBLA, k);
}
vec3 pinta(vec3 o, vec3 d, float t, float m) {
  vec3 p = o + d * t, n = normal(p, t), c;
  float g = fbm(p.xz * 1.7, 5), extra = 0.;
  if (m < 1.5) {
    float pen = n.y;
    vec3 pasto = mix(vec3(.11, .17, .045), vec3(.27, .27, .10), g), roca = mix(vec3(.20, .185, .18), vec3(.36, .33, .30), fbm(p.xy * .7 + p.z * .4, 5));
    c = mix(roca, pasto, smoothstep(.70, .86, pen + (g - .5) * .2) * smoothstep(17., 8., p.y));
#if E != 3 && E != 7
    c = mix(c, vec3(.88, .91, .96), smoothstep(10., 15., p.y + 4. * (g - .5)) * smoothstep(.45, .72, pen));
#endif
#if E == 2
    float v = abs(p.x - 5. * sin(p.z * .045)); c = mix(c, mix(vec3(.42, .33, .22), vec3(.60, .50, .37), g), smoothstep(1.15, .75, v + .5 * (g - .5)));
    float flor = h21(floor(p.xz * 5.)); if (flor > .965 && v > 1.4 && t < 40.) c = mix(vec3(.95, .80, .25), vec3(.93, .92, .95), step(.983, flor));
#endif
#if E == 5
    c *= .30 + 1.5 * fbm(gira(.4 * ruido(p.xz * .8)) * p.xz * vec2(34., 13.), 6) * (.65 + .7 * fbm(p.xz * 3., 3));
#endif
#if E == 1 || E == 4 || E == 8
    c = mix(vec3(.30, .27, .22) * (.6 + .8 * h21(floor(p.xz * 9.))), c, smoothstep(-.35, .55, p.y));
#endif
  } else if (m < 4.) c = mix(vec3(.030, .062, .028), vec3(.085, .125, .045), fract(m)) * (.7 + .6 * ruido(p.xz * 14.));
  else if (m < 12.) {
    float a = fract(m);
    c = a < .3 ? vec3(.78, .70, .58) : a < .5 ? vec3(.72, .46, .32) : a < .7 ? vec3(.80, .76, .70) : a < .85 ? vec3(.46, .56, .60) : vec3(.80, .60, .36);
    c *= .86 + .22 * g;
    vec2 u = abs(n.x) > .6 ? p.zy : p.xy; vec2 f = fract(u * vec2(.95, .62)) - .5, k = floor(u * vec2(.95, .62));
    if (abs(n.y) < .3 && abs(f.x) < .17 && abs(f.y) < .22) { float l = step(.45, h21(k + floor(p.xz * .2))); c = mix(vec3(.05, .07, .10), vec3(.3, .2, .1), l); extra = l * 1.5 * (.7 + .3 * step(.02, abs(f.x)) * step(.02, abs(f.y))); }
  } else if (m < 14.) c = mix(vec3(.40, .16, .10), vec3(.24, .13, .11), fract(m)) * (.72 + .5 * step(.22, fract(p.y * 5.)));
  else if (m < 15.) c = vec3(.35, .24, .2);
  else if (m < 20.5) c = p.y > -.36 ? vec3(.74, .70, .62) : vec3(.10, .26, .30);
  else if (m < 22.5) c = vec3(.45, .28, .14) * (.7 + .5 * ruido(p.xz * vec2(4., 30.)));
  else if (m < 25.) c = vec3(.36, .30, .25) * (.6 + .6 * ruido(p.xz * vec2(24., 3.))) * (.8 + .4 * h11(floor(p.z / .32)));
#if E == 5
  else if (m < 30.5) {
    vec3 q = p - vec3(-1.4, suelo(vec2(-1.4, 8.), 6) + .02, 8.); q.xz = gira(-.55) * q.xz;
    vec3 e = q / vec3(1.75, 1.28, 1.5);
    // La luz está adentro, abajo: la tela brilla más cerca de ella, y se apaga hacia el techo y los costados.
    float adentro = 1. - smoothstep(.93, .985, length(e));
    float brillo = .10 + 1.05 * exp(-dot(q - vec3(.1, .35, -.2), q - vec3(.1, .35, -.2)) * .85);
    float costura = smoothstep(.012, .03, abs(fract(atan(e.x, e.z) * 1.273 + .5) - .5)) * smoothstep(.006, .02, abs(q.y - .52));
    c = mix(vec3(.78, .30, .08), vec3(.62, .17, .06), smoothstep(.45, .95, e.y)) * (.86 + .2 * ruido(q.xy * 26.)) * mix(.55, 1., costura);
    extra = brillo * (1. + 1.6 * adentro);
  }
  else if (m < 31.5) {
    float y = p.y - suelo(vec2(.75, 6.9), 6) - .16;  // la linterna: su tapa, su base y el vidrio
    bool vidrio = abs(y) < .085; c = vidrio ? vec3(.95, .72, .38) : vec3(.07, .08, .09); extra = vidrio ? 1.9 : .05;
  }
  else if (m < 32.5) { c = vec3(.10, .07, .05); extra = .1; }
  else if (m < 33.5) { c = vec3(.55, .5, .42); extra = .12; }
  else { c = vec3(.18, .30, .34); extra = .9; }
#else
  else { c = vec3(.9, .7, .4); extra = 3.2; }
#endif
  float s = sombra(p + n * .02 * (1. + t * .02), SOL), dif = max(dot(n, SOL), 0.);
#if E == 1 || E == 8
  vec3 ls = vec3(2.5, 1.55, .95), la = vec3(.34, .42, .58);
#elif E == 3
  vec3 ls = vec3(1.5, .92, .66), la = vec3(.36, .38, .52);
#elif E == 5
  vec3 ls = vec3(.05, .065, .10), la = vec3(.018, .024, .045);
#elif E == 7
  vec3 ls = vec3(.8, .34, .16), la = vec3(.10, .095, .17);
#else
  vec3 ls = vec3(2.3, 2.05, 1.65), la = vec3(.36, .48, .62);
#endif
  vec3 l = ls * dif * s + la * (.55 + .45 * n.y) + ls * .10 * max(dot(n, normalize(vec3(-SOL.x, .1, -SOL.z))), 0.);
  vec3 r = c * l + c * extra * (m < 12. ? vec3(4.2, 2.6, 1.1) : vec3(1.5, 1.0, .62));
#if E == 5
  float dt = length(p - vec3(-.6, .6, 7.)); r += c * vec3(1.5, .75, .28) * 1.9 / (1. + dt * dt * .55);
  float dl = length(p - vec3(.75, .5, 6.7)); r += c * vec3(1.5, .9, .4) * .9 / (1. + dl * dl * 2.6);
#endif
  return r;
}
vec3 mundo(vec3 o, vec3 d) {
  float m, t = traza(o, d, 230., m);
#if E == 1 || E == 4 || E == 8
  float agua = -.45;
  if (d.y < 0.) {
    float ta = (agua - o.y) / d.y;
    if (ta > 0. && (t < 0. || ta < t)) {
      vec3 p = o + d * ta;
      float k = 1. / (1. + ta * .10);
      vec2 q = p.xz * vec2(1.6, 3.4);
      float e = .06, f0 = fbm(q + vec2(T * .5, T * .8), 4) + .5 * fbm(q * 2.7 - vec2(T * .7, T * .3), 3), fx = fbm(q + vec2(e, 0) + vec2(T * .5, T * .8), 4) + .5 * fbm((q + vec2(e, 0)) * 2.7 - vec2(T * .7, T * .3), 3), fz = fbm(q + vec2(0, e) + vec2(T * .5, T * .8), 4) + .5 * fbm((q + vec2(0, e)) * 2.7 - vec2(T * .7, T * .3), 3);
      float amp = E == 1 ? .028 : .06;
      vec3 n = normalize(vec3((f0 - fx) / e * amp * k, 1., (f0 - fz) / e * amp * k));
      vec3 r = reflect(d, n); r.y = abs(r.y) + .002; float m2, t2 = traza(p + n * .03, r, 200., m2);
      vec3 refl = t2 > 0. ? bruma(pinta(p, r, t2, m2), t2, r) : cielo(r, 1.);
      float fr = .05 + .95 * pow(1. - max(dot(-d, n), 0.), 4.);
      float hondo = clamp((agua - suelo(p.xz, 5)) * .5, 0., 1.);
      vec3 base = mix(vec3(.30, .32, .24), vec3(.025, .085, .105), hondo);
      vec3 c = mix(base * .7, refl, clamp(fr + .12, 0., 1.));
      c += vec3(1., .8, .55) * pow(max(dot(r, SOL), 0.), 260.) * 1.2;
      return bruma(c, ta, d);
    }
  }
#endif
  return t < 0. ? cielo(d, 1.) : bruma(pinta(o, d, t, m), t, d);
}
void camara(out vec3 o, out vec3 mira, out float foco) {
#if E == 1
  o = vec3(1.5, 1.4, -9.); mira = vec3(-1., 4.6, 40.); foco = 1.25;
#elif E == 8
  o = vec3(3. - T * .22, .55, -6.); mira = vec3(-2. - T * .12, 2.4, 30.); foco = 1.35;
#elif E == 2
  o = vec3(-.2, 1.2, -6.); mira = vec3(3.2, 4.4, 30.); foco = 1.1;
#elif E == 3
  o = vec3(-6., 11.5, -16.); mira = vec3(4., 9., 24.); foco = 1.5;
#elif E == 4
  o = vec3(.6, 1.25, -1.6); mira = vec3(-1.0, .25, 7.); foco = 1.2;
#elif E == 5
  o = vec3(.6, 1.15, .6); mira = vec3(-.9, 2.5, 12.); foco = 1.15;
#else
  o = vec3(0., 9., -10.); mira = vec3(-3., 10.4, 60.); foco = 1.35;
#endif
}
vec3 revela(vec3 c) {
#if E == 3 || E == 7
  return c * .80;
#elif E == 1 || E == 8
  return c * 1.12;
#else
  return c * .92;
#endif
}
const int TOPE = 9;
#else
// ---------- La lámpara y la mesa: interior, con luz rebotada ----------
#if E == 20
#define PRENDE smoothstep(1.2, 2.0, T)
#elif E == 21 || E == 24 || E == 27
#define PRENDE 0.
#else
#define PRENDE 1.
#endif
float lampara(vec3 p, out float m) {
  m = 1.;
  float r = cil(p - vec3(0, .06, 0), .46, .06, .03);
  float tallo = length(p.xz) - mix(.115, .075, smoothstep(.1, 1.2, p.y)); tallo = max(tallo, max(-p.y, p.y - 1.45));
  r = usuave(r, tallo, .16);
  vec3 q = p - vec3(0, 1.42, 0);
  float dom = length(q * vec3(1., 1.28, 1.)) - .80; dom = max(dom, -q.y - .0);
  dom = max(dom, -(length((q + vec3(0, .03, 0)) * vec3(1., 1.28, 1.)) - .765)) * .8;
  if (dom < r) { r = dom; m = 2.; }
  float bulbo = length(p - vec3(0, 1.50, 0)) - .17; if (bulbo < r) { r = bulbo; m = 3.; }
  float per = cil((p - vec3(0, .19, -.33)), .075, .055, .012); per += .003 * sin(atan(p.x, p.z + .33) * 40.); if (per < r) { r = per; m = 4.; }
  return r;
}
vec2 mapa(vec3 p) {
  float m, r; vec2 s = vec2(p.y, 10.);
#if E == 24
  r = lampara(p - vec3(-.72, 0, .1), m); s = r < s.x ? vec2(r, m) : s;
  r = lampara(p - vec3(.86, 0, -.25), m); s = r < s.x ? vec2(r, m == 2. || m == 1. ? m + 4. : m) : s;
#elif E < 26
  r = lampara(p, m); s = r < s.x ? vec2(r, m) : s;
#endif
#if E == 20 || E == 21 || E == 24 || E == 22
  // Un ciclorama: el suelo sube en curva y es la pared.
  float z = p.z - 2.6; float w = length(vec2(max(z + 1.4, 0.), max(1.4 - p.y, 0.))); s.x = min(s.x, z + 1.4 > 0. && p.y < 1.4 ? 1.4 - w : max(-z, -1e3)); s.x = min(s.x, p.y); if (s.x == p.y || s.x < 1e3) s.y = s.x < r ? 10. : s.y;
#endif
#if E == 23 || E == 25
  float pared = 1.25 - p.z; if (pared < s.x) s = vec2(pared, 11.);
  float l1 = caja(p - vec3(1.15, .09, .05), vec3(.55, .09, .38), .015), l2 = caja((p - vec3(1.12, .25, .08)) * vec3(1), vec3(.50, .07, .35), .015);
  if (l1 < s.x) s = vec2(l1, 12.); if (l2 < s.x) s = vec2(l2, 13.);
  vec3 q = p - vec3(-1.25, .3, -.1); float taza = max(cil(q, .24, .30, .03), -cil(q - vec3(0, .06, 0), .205, .30, .03));
  float asa = length(vec2(length(q.xy - vec2(-.26, 0)) - .13, q.z)) - .03; taza = min(taza, max(asa, -(length(q.xz) - .22)));
  float cafe = cil(q - vec3(0, .17, 0), .21, .01, .0); if (taza < s.x) s = vec2(taza, 14.); if (cafe < s.x) s = vec2(cafe, 15.);
#endif
#if E == 26 || E == 27
  vec3 q = p - vec3(-.1, 0, 0); float cu = length((q - vec3(0, .62, 0)) * vec3(1, 1.15, 1)) - .78; cu = max(cu, q.y - .56); cu = max(cu, -(length((q - vec3(0, .64, 0)) * vec3(1, 1.15, 1)) - .72)); cu = min(cu, cil(q - vec3(0, .04, 0), .3, .05, .02)); cu *= .8;
  if (cu < s.x) s = vec2(cu, 14.);
  float so = max(length((q - vec3(0, .62, 0)) * vec3(1, 1.15, 1)) - .725, q.y - .40 - .008 * sin(q.x * 9.) * sin(q.z * 8.)); if (so < s.x) s = vec2(so * .8, 16.);
  for (int i = 0; i < 7; i++) { float a = float(i) * 2.4; vec3 u = q - vec3(cos(a) * (.10 + .055 * float(i)), .415, sin(a) * (.10 + .055 * float(i))); u.xz = gira(a) * u.xz; float hoja = (length(u * vec3(1., 5., 2.1)) - .10) * .22; if (hoja < s.x) s = vec2(hoja, i % 3 == 0 ? 17. : 18.); }
  vec3 b = p - vec3(1.42, .2, .35); b.xz = gira(.5) * b.xz; float pan = length(b * vec3(.62, 1.35, 1.)) - .36; pan += .012 * ruido(b.xz * 9.) - .02 * smoothstep(.05, .0, abs(fract(b.x * 2.6 + b.z * .8) - .5)) * step(0., b.y); if (pan < s.x) s = vec2(pan * .6, 19.);
  vec3 c = p - vec3(-1.35, .03, -.35); c.xz = gira(1.25) * c.xz; float cuch = min(length(max(abs(c - vec3(.45, 0, 0)) - vec3(.55, .0, .012), 0.)) - .018, (length((c + vec3(.22, 0, 0)) * vec3(1., 3.4, 1.6)) - .2) * .3); if (cuch < s.x) s = vec2(cuch, 20.);
#endif
  return s;
}
vec3 normal(vec3 p) { vec2 e = vec2(.0007, 0); return normalize(vec3(mapa(p + e.xyy).x - mapa(p - e.xyy).x, mapa(p + e.yxy).x - mapa(p - e.yxy).x, mapa(p + e.yyx).x - mapa(p - e.yyx).x)); }
float traza(vec3 o, vec3 d, out float m) { float t = .003; m = 0.; for (int i = 0; i < 130; i++) { vec2 h = mapa(o + d * t); if (h.x < .0004 + .0002 * t) { m = h.y; return t; } t += h.x * .92; if (t > 22.) break; } return -1.; }
vec3 madera(vec3 p, vec3 a, vec3 b) { float v = ruido(vec2(p.x * 1.1, p.z * 17.)) * .6 + ruido(vec2(p.x * 5., p.z * 70.)) * .4; float junta = smoothstep(.0, .012, abs(fract(p.z * .75) - .5) - .0); return mix(a, b, v) * (.80 + .25 * h11(floor(p.z * .75 + .5))) * mix(.35, 1., junta); }
void mate(float m, vec3 p, vec3 n, out vec3 c, out vec3 e, out float brillo) {
  e = vec3(0); brillo = 0.; c = vec3(.7);
  if (m < 1.5) { c = vec3(.80, .75, .68) * (.94 + .1 * ruido(p.xy * 60.)); brillo = .10; }
  else if (m < 2.5) { c = vec3(.86, .81, .73); e = vec3(1.0, .60, .27) * PRENDE * (.55 + .8 * smoothstep(2.05, 1.42, p.y)); brillo = .08; }
  else if (m < 3.5) { c = vec3(.9); e = vec3(1., .72, .42) * 7. * PRENDE; }
  else if (m < 4.5) { c = vec3(.72, .50, .22); brillo = .55; }
  else if (m < 6.5) { c = vec3(.16, .24, .23); brillo = .12; }
  else if (m < 10.5) {
#if E == 23 || E == 25
    c = madera(p, vec3(.24, .13, .07), vec3(.42, .25, .14)); brillo = .06;
#elif E == 26 || E == 27
    c = madera(p, vec3(.20, .12, .07), vec3(.40, .26, .16)); brillo = .05;
#else
    c = vec3(.40, .33, .27);
#endif
  }
  else if (m < 11.5) c = vec3(.34, .40, .38) * (.96 + .08 * ruido(p.xy * 40.));
  else if (m < 12.5) c = abs(n.y) < .5 && abs(p.x - 1.15) < .53 && n.z < 0. ? vec3(.55, .24, .17) : vec3(.55, .24, .17);
  else if (m < 13.5) c = vec3(.76, .70, .58);
  else if (m < 14.5) { c = mix(vec3(.74, .70, .63), vec3(.20, .30, .34), smoothstep(.02, -.02, p.y - .34 - .02 * ruido(p.xz * 9.))); brillo = .12; }
  else if (m < 15.5) { c = vec3(.09, .045, .02); brillo = .12; }
  else if (m < 16.5) { c = mix(vec3(.80, .36, .07), vec3(.92, .55, .16), fbm(p.xz * 6., 4)); brillo = .10; }
  else if (m < 17.5) c = vec3(.90, .84, .70);
  else if (m < 18.5) c = vec3(.13, .27, .07);
  else if (m < 19.5) c = mix(vec3(.45, .22, .08), vec3(.78, .52, .26), fbm(p.xz * 5. + 3., 5));
  else { c = vec3(.75, .73, .70); brillo = .6; }
}
vec3 ambiente(vec3 d) {
#if E == 23 || E == 25
  float v = smoothstep(.75, .95, dot(d, normalize(vec3(-.9, .45, -.6)))); return vec3(.030, .036, .055) + vec3(.35, .45, .70) * v * .8;
#elif E == 26 || E == 27
  float v = smoothstep(.80, .93, dot(d, normalize(vec3(-.8, .55, .45)))); return vec3(.16, .17, .19) + vec3(1., .93, .82) * v * 9.;
#else
  float v = smoothstep(.70, .90, dot(d, normalize(vec3(-.7, .75, -.45)))), w = smoothstep(.82, .92, dot(d, normalize(vec3(.95, .3, -.3)))); float k = 1. - .72 * PRENDE; return (vec3(.13, .135, .15) + vec3(1., .95, .88) * v * 4.2 + vec3(.75, .85, 1.) * w * 1.1) * k;
#endif
}
vec3 mundo(vec3 o, vec3 d) {
  vec3 luz = vec3(0), va = vec3(1);
  for (int b = 0; b < 4; b++) {
    float m, t = traza(o, d, m);
    if (t < 0.) { luz += va * ambiente(d); break; }
    vec3 p = o + d * t, n = normal(p), c, e; float br; mate(m, p, n, c, e, br);
    luz += va * e;
    float fr = br * (.35 + .65 * pow(1. - max(dot(-d, n), 0.), 4.)) + (br > .5 ? .35 : 0.);
    if (azar() < fr) { vec3 g = vec3(azar(), azar(), azar()) - .5; d = normalize(reflect(d, n) + g * (br > .5 ? .22 : .10)); if (br > .5) va *= c * 1.2; }
    else { float a = 6.2832 * azar(), z = azar() * 2. - 1., q = sqrt(1. - z * z); d = normalize(n + .999 * vec3(q * cos(a), q * sin(a), z)); va *= c; }
    if (dot(d, n) < 0.) d = reflect(d, n);
    o = p + n * .002;
  }
  return min(luz, vec3(9.));
}
void camara(out vec3 o, out vec3 mira, out float foco) {
#if E == 20
  float a = -.1; o = vec3(sin(a) * 5.6, 1.75, -cos(a) * 5.6); mira = vec3(0, 1.05, 0); foco = 1.9;
#elif E == 21
  o = vec3(-1.6, 1.7, -5.8); mira = vec3(0, 1.02, 0); foco = 1.95;
#elif E == 22
  o = vec3(.55, .62, -1.75); mira = vec3(-.03, .24, -.2); foco = 1.75;
#elif E == 23
  o = vec3(-.5, 1.55, -5.); mira = vec3(.05, .95, 0); foco = 1.6;
#elif E == 24
  o = vec3(.4, 1.9, -6.6); mira = vec3(.06, .98, 0); foco = 1.8;
#elif E == 25
  o = vec3(1.9, .85, -3.1); mira = vec3(.35, .82, 0); foco = 1.5;
#elif E == 26
  o = vec3(.1, 3.1, -2.6); mira = vec3(.12, .22, .02); foco = 1.65;
#else
  o = vec3(-1.4, 1.35, -2.5); mira = vec3(.1, .35, 0); foco = 1.5;
#endif
}
vec3 revela(vec3 c) { return c * 1.05; }
const int TOPE = 400;
#endif

void main() {
  vec3 suma = vec3(0), o, mira; float foco; camara(o, mira, foco);
  vec3 f = normalize(mira - o), l = normalize(cross(vec3(0, 1, 0), f)), u = cross(f, l);
  semilla = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u + uint(T * 30. + .5) * 26699u + 1u;
  for (int i = 0; i < min(MUESTRAS, TOPE); i++) {
    vec2 q = (gl_FragCoord.xy + vec2(azar(), azar()) - .5 * R) / min(R.x, R.y) * 1.;
    suma += revela(mundo(o, normalize(q.x * l + q.y * u + foco * f)));
  }
  vec3 c = suma / float(min(MUESTRAS, TOPE));
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  vec2 v = gl_FragCoord.xy / R - .5;
  c *= 1. - .35 * dot(v, v);
  c += (azar() - .5) * .018;
  sale = vec4(c, 1.);
}
