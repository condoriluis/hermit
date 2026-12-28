float dist(vec3 p) { gD = 1e5; gM = 0; mapa(p); return gD; }
vec3 normal(vec3 p, float e) {
  vec2 k = vec2(1., -1.);
  return normalize(k.xyy * dist(p + k.xyy * e) + k.yyx * dist(p + k.yyx * e) + k.yxy * dist(p + k.yxy * e) + k.xxx * dist(p + k.xxx * e));
}
float sombra(vec3 o, vec3 d, float e) {
  float r = 1., t = e * 6.;
  for (int i = 0; i < 40; i++) { float h = dist(o + d * t); r = min(r, 9. * h / t); t += clamp(h, e * 3., .12); if (r < .02 || t > 2.6) break; }
  return smoothstep(0., 1., clamp(r, 0., 1.));
}
float hueco(vec3 p, vec3 n, float e) {
  float o = 0., s = 1.;
  for (int i = 1; i <= 5; i++) { float h = e * 4. + .035 * float(i * i) * .45; o += (h - dist(p + n * h)) * s; s *= .72; }
  return clamp(1. - 2.6 * o, 0., 1.);
}
void main() {
  vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
  vec3 f = normalize(uMira - uOjo), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f);
  float lejos = length(uMira - uOjo);
  vec3 d = normalize(f * lejos + (uv.x * r + uv.y * u) * uLargo);
  float e = uLargo / uRes.y;
  float t = max(0., lejos - 3.2); bool toca = false;
  for (int i = 0; i < 170; i++) { float h = dist(uOjo + d * t); if (h < e * .5) { toca = true; break; } t += h * .8; if (t > lejos + 3.2) break; }
  if (!toca) { sale = vec4(0); return; }
  vec3 p = uOjo + d * t;
  dist(p); int m = gM; vec3 q = gQ;
  vec3 n = normal(p, e * 1.2);
  Mat a = material(m, q, p, n);
  vec3 l = normalize(-.62 * r + .72 * u - .62 * f), l2 = normalize(.9 * r + .15 * u - .1 * f), l3 = normalize(.35 * r + .75 * u + .75 * f);
  float so = sombra(p + n * e * 2., l, e), ao = hueco(p, n, e);
  float dif = max(0., (dot(n, l) + a.suave) / (1. + a.suave)) * mix(so, 1., .1);
  float cielo = .5 + .5 * dot(n, u);
  vec3 h = normalize(l - d);
  float bri = pow(max(0., dot(n, h)), a.pulido) * a.brillo * so;
  float borde = pow(clamp(1. + dot(n, d), 0., 1.), 3.);
  vec3 c = a.color * (1.22 * dif + (.2 + .2 * cielo) * ao + .28 * max(0., dot(n, l2)) * ao) + bri + a.color * borde * max(0., dot(n, l3)) * .9 * ao + a.luz;
  c = mix(c, c * c * (3. - 2. * c), .25);
  sale = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.);
}
