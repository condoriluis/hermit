#version 300 es
precision highp float;
precision highp int;
// Lo común del taller: formas, luz y cámara. Encima va `mapa(p)`, de una persona o de un objeto.
uniform vec2 uRes;
uniform vec3 uOjo, uMira;
uniform float uLargo;            // lo que mide el alto del cuadro a la altura de uMira
uniform vec3 uCol[16];           // el color de cada material
out vec4 sale;

float gD; int gM; vec3 gQ;       // lo más cercano, su material y su punto en el marco de su pieza (para las telas)
void pon(float d, int m) { if (d < gD) { gD = d; gM = m; } }
void ponq(float d, int m, vec3 q) { if (d < gD) { gD = d; gM = m; gQ = q; } }

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float bola(vec3 p, float r) { return length(p) - r; }
float elip(vec3 p, vec3 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.) / max(b, 1e-4); }
float caja(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float cil(vec3 p, float h, float r, float c) { vec2 d = vec2(length(p.xz) - r, abs(p.y) - h) + c; return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - c; }
float aro(vec3 p, float R, float r) { return length(vec2(length(p.xy) - R, p.z)) - r; }
float cap(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)) - r; }
float cono(vec3 p, vec3 a, vec3 b, float r1, float r2) { vec3 q = p - a, e = b - a; float h = clamp(dot(q, e) / dot(e, e), 0., 1.); return length(q - e * h) - mix(r1, r2, h); }
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ruido(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return ruido(p) * .55 + ruido(p * 2.1) * .28 + ruido(p * 4.3) * .17; }
// Arrugas de tela: crestas largas, no granos.
float pliegue(vec3 p) { float n = ruido(p * vec3(9., 5., 9.) + 2. * ruido(p * 4.)); return abs(n - .5) * 2.; }
