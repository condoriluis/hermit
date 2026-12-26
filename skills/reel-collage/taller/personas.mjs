// Las cuatro personas del estilo, inventadas para él: su talla, su ropa, su pelo y sus colores. El cuerpo es el de
// `personas.glsl`; lo de cada una entra en sus huecos (PELO, ABAJO, ROPA) y en sus medidas de la cara.
const PANTALON = (ancho = 1, bota = 0.054) => `
  { float dp = ca;
    for (int i = 0; i < 2; i++) { vec3 a = uJ[10 + i * 3], k = uJ[11 + i * 3], t = uJ[12 + i * 3];
      float x = cono(w, a, k, ${(0.09 * ancho).toFixed(4)} * g, ${(0.068 * ancho).toFixed(4)} * g);
      x = smin(x, cono(w, k, t + (k - t) * .06, ${(0.066 * ancho).toFixed(4)} * g, ${bota.toFixed(4)} * g), .05);
      if (x < .1) { float j = exp(-dot(w - k, w - k) * 70.) + exp(-dot(w - t, w - t) * 110.); x -= (pliegue(w * vec3(1., 1.5, 1.) + float(i) * 5.) - .5) * (.007 + .015 * j); }
      dp = i == 0 ? smin(dp, x, .06) : smin(dp, x, .035); }
    ponq(dp, 4, w); }`
const ZAPATO = (tenis = 0) => `
  for (int i = 0; i < 2; i++) { vec3 z = uPie[i] * (w - uJ[12 + i * 3]) / uTalla[7];
    float d = elip(z - vec3(0, -.03, .062), vec3(.05, .046, .128)); d = smin(d, cap(z, vec3(0, .03, -.012), vec3(0, -.03, -.01), .044), .04);
    d = smax(d, -(z.y + .062), .01); ponq(d * uTalla[7], 5, z);
    vec2 e = vec2(length(vec2(z.x, max(0., abs(z.z - .052) - .085))) - ${tenis ? '.054' : '.05'}, abs(z.y + .066) - ${tenis ? '.017' : '.009'}); ponq((min(max(e.x, e.y), 0.) + length(max(e, 0.)) - .004) * uTalla[7], ${tenis ? 9 : 12}, z);
    ${tenis ? 'for (int j = 0; j < 4; j++) { float f = float(j) * .027; ponq((cap(z, vec3(-.026, .012 - f * .33, .04 + f), vec3(.026, .012 - f * .33, .04 + f), .0062)) * uTalla[7], 9, z); }' : ''} }`
/** Un aro de botones por delante del pecho. */
const BOTONES = (n, y0, paso, z, r = 0.011) => `for (int j = 0; j < ${n}; j++) { vec3 b = pc - vec3(0, ${y0} - float(j) * ${paso}, 0); b.z -= ${z} * uTalla[2] ; ponq(length(vec3(b.xy, b.z * .55)) - ${r}, 11, pc); }`

export const PERSONAS = {
  maika: {
    // Mecánica: overol, mangas a medio brazo, coleta alta y lentes de taller sobre la frente.
    talla: [1.0, 0.95, 0.94, 1.0, 0.95, 0.182, 0.98, 1.05],
    largo: { torso: 0.31, muslo: 0.4, pierna: 0.38, brazo: 0.255, ante: 0.225 },
    def: { SONRISA: '.16', PARPADO: '.45', OJO: '1.2', PESTANA: '1.5', MANGA: '.12', MPUNO: '10', QUIJADA: '.88', CACHETE: '.98', MENTON: '.8', NARIZ_L: '0.', NARIZ_A: '.68', LABIO: '1.', CUELLO: '.88', PARPADO_CAE: '-.12', CEJA: '.55' },
    PELO: `{ float d = elip(p - vec3(0, .27, -.16), vec3(.98, .98, 1.0)); d += sin(atan(p.x, .9 - p.y) * 34. + p.z * 3.) * .009;
        float fre = elip(p - vec3(-.12, -.28, .82), vec3(.84, .86, .8)); d = smax(d, -fre, .07); d = smax(d, -(p.y + .42 + p.z * .7), .08);
        d = smin(d, cono(p, vec3(-.3, .82, .66), vec3(.5, .56, .72), .13, .05), .08); d = smin(d, cono(p, vec3(-.3, .82, .66), vec3(-.66, .4, .58), .12, .05), .08);
        d = smin(d, cono(q, vec3(.8, .2, .12), vec3(.8, -.34, .24), .1, .03), .08);
        vec3 c0 = vec3(0, .98, -.72), c1 = vec3(.1, 1.36, -1.12), c2 = vec3(.2, .86, -1.62), c3 = vec3(.16, .1, -1.66); float t = cono(p, c0, c1, .17, .3); t = smin(t, cono(p, c1, c2, .3, .3), .16); t = smin(t, cono(p, c2, c3, .3, .06), .16);
        t += .022 * sin(p.x * 26. + p.y * 5. + p.z * 6.); d = min(d, t); ponq(d * s * .8, 2, p); ponq(cap(p, vec3(0, 1.02, -.76), vec3(.03, 1.1, -.84), .205) * s, 13, p); }
      { vec3 g = p - vec3(0, .84, .72); g.yz = rot(-.62) * g.yz; vec3 k = vec3(abs(g.x) - .27, g.yz); float d = length(vec2(length(k.xy / vec2(1.1, .92)) - .205, k.z * .8)) - .062; ponq(d * s * .85, 7, g); ponq(elip(k, vec3(.21, .18, .055)) * s, 11, k); ponq(cap(g, vec3(-.09, 0, .02), vec3(.09, 0, .02), .045) * s, 7, g);
        vec3 h = p - vec3(0, .55, -.12); h.yz = rot(-.36) * h.yz; float r = length(h.xz / vec2(1.0, 1.0)) - .955; ponq((length(max(vec2(abs(r) - .015, abs(h.y) - .055), 0.)) - .02) * s * .85, 12, h); }`,
    ABAJO: PANTALON(1.12, 0.066) + ZAPATO(1),
    ROPA: `{ vec3 b = pc; float cu = length(vec2(length(b.xy - vec2(0, .152)) * 0. + length((b - vec3(0, .15, .012)).xz / vec2(1., .9)) - .078, b.y - .15 - b.z * -.35)) - .017; ponq(cu, 3, pc);
        for (int j = 0; j < 2; j++) { vec3 q = pc - vec3(j == 0 ? .074 : -.074, .03, .108); q.xz = rot(j == 0 ? .35 : -.35) * q.xz; ponq(caja(q, vec3(.036, .036, .012), .008), 3, q); ponq(caja(q - vec3(0, .028, .008), vec3(.039, .011, .009), .006), 3, q); }
        ponq(max(abs(pc.x) - .0055, abs(to + pl - .004) - .004) + step(pc.z, 0.), 7, pc);
        vec3 z = pp - vec3(0, .06, 0); ponq(max(abs(pp.y - .06) - .02, abs(min(to, ca) + pl - .005) - .007), 12, z); ponq(max(max(abs(z.x) - .028, abs(z.y) - .026), abs(min(to, ca) - .012) - .008) + step(z.z, 0.), 7, z); }`,
    // piel, pelo, arriba, abajo, zapato, ojo, metal, boca, dientes, segunda, botón, suela, adorno, lengua
    col: ['#000000', '#d39a72', '#3a231b', '#3f6f7d', '#3f6f7d', '#c8452f', '#f6f1e6', '#d8cdb6', '#4a1512', '#fbf6ea', '#7b4a2a', '#8fb9b4', '#5a3a26', '#d8402c', '#c25a50', '#2b1712'],
    tela: 0
  },
  baltasar: {
    // Relojero: alto, flaco, calvo con dos mechones, bigote de cepillo ancho, chaleco y moño.
    talla: [0.86, 0.9, 0.82, 0.88, 0.8, 0.178, 1.0, 1.12],
    largo: { torso: 0.36, muslo: 0.46, pierna: 0.44, brazo: 0.29, ante: 0.26 },
    def: { SONRISA: '0.', PARPADO: '1.', OJO: '1.', PESTANA: '.1', MANGA: '.3', MPUNO: '10', QUIJADA: '.84', CACHETE: '.72', MENTON: '1.15', NARIZ_L: '1.25', NARIZ_A: '1.0', LABIO: '.8', CUELLO: '.8', PARPADO_CAE: '.34', CEJA: '1.5' },
    PELO: `{ vec3 h = q - vec3(.8, .22, -.32); float d = elip(h, vec3(.24, .36, .46)); d += .05 * sin(h.y * 24. + h.z * 9.) * .5 + .03 * (ruido(p * 9.) - .5); d = smin(d, elip(q - vec3(.98, .42, -.4), vec3(.16, .16, .22)), .12); ponq(d * s * .8, 2, p); }
      { vec3 b = p - vec3(0, -.36, .92); b.y += abs(b.x) * abs(b.x) * .75; float d = elip(vec3(abs(b.x) - .22, b.yz), vec3(.3, .105, .15)); d += .022 * sin(p.x * 60. + p.y * 9.); ponq(d * s * .8, 2, p); }`,
    ABAJO: PANTALON(0.94, 0.058) + ZAPATO(0),
    ROPA: `{ float ch = elip(pc - vec3(0, -.02, 0), vec3(.158 * uTalla[1], .2, .122 * uTalla[3])); ch = smin(ch, elip(pb - vec3(0, -.02, .02), vec3(.142, .16, .112)), .08); ch -= .012;
        ch = max(ch, abs(pc.x) - .118 - pc.y * -.12); ch = smax(ch, -(.21 - length(pc.xy * vec2(1.5, .8) - vec2(0, .24))) * -1. * 1. , .01);
        float ve = smax(ch, (pc.y - .06 - abs(pc.x) * 1.7) * step(0., pc.z) * .5 , .008); ponq(ve + pl, 10, pc);
        ${BOTONES(4, '.02', '.052', '.118', 0.0095)}
        vec3 m = pc - vec3(0, .158, .092); float mo = min(elip(vec3(abs(m.x) - .045, m.yz), vec3(.042, .032, .018)), elip(m, vec3(.016, .018, .02))); ponq(mo, 13, m);
        for (int j = 0; j < 2; j++) { vec3 k = pc - vec3(j == 0 ? .036 : -.036, .168, .07); k.xy = rot(j == 0 ? .5 : -.5) * k.xy; ponq(caja(k, vec3(.034, .022, .012), .005), 3, k); }
        ponq(length(vec2(length(pc.xz - vec2(0, .0)) - .066, pc.y - .165)) - .016, 3, pc);
        vec3 c = pc - vec3(.055, -.075, .118); ponq(length(vec2(length(c.xy + vec2(.0, -.02)) - .045, c.z)) - .0045, 7, c); }`,
    col: ['#000000', '#e3ab86', '#8f8d88', '#efe7d4', '#4b4a55', '#2e2320', '#f6f1e6', '#c9a24a', '#4a1512', '#fbf6ea', '#8c2f3d', '#e8c878', '#1b1614', '#d9a42e', '#b9544c', '#3a2a20'],
    tela: 1
  },
  remedios: {
    // La de la ferretería: baja, ancha, moño gris alto, lentes redondos, suéter y falda.
    talla: [1.24, 1.02, 1.26, 1.22, 1.14, 0.186, 0.95, 0.96],
    largo: { torso: 0.3, muslo: 0.34, pierna: 0.32, brazo: 0.235, ante: 0.205 },
    def: { SONRISA: '.08', PARPADO: '.8', OJO: '1.06', PESTANA: '1.', MANGA: '.62', MPUNO: '3', QUIJADA: '1.12', CACHETE: '1.3', MENTON: '.95', NARIZ_L: '.45', NARIZ_A: '1.2', LABIO: '1.05', CUELLO: '1.12', PARPADO_CAE: '.22', CEJA: '.95' },
    PELO: `{ float d = elip(p - vec3(0, .3, -.16), vec3(.99, .98, .99)); float st = sin(atan(p.x, p.y - .9) * 30.) * .012; d += st;
        d = smax(d, -(elip(p - vec3(0, -.3, .82), vec3(.86, .98, .82))), .08); d = smax(d, -(p.y + .3 + p.z * .5), .1);
        vec3 b = p - vec3(0, 1.38, -.28); float m = elip(b, vec3(.44, .4, .42)) + sin(atan(b.x, b.z) * 7. + b.y * 13.) * .024; d = smin(d, m, .1); ponq(d * s * .8, 2, p);
        ponq(cap(p, vec3(-.62, 1.52, -.2), vec3(.62, 1.2, -.34), .035) * s, 13, p); ponq(bola(p - vec3(-.64, 1.53, -.2), .075) * s, 13, p); }
      { vec3 g = q - vec3(.335, .06, .985); g.xz = rot(-.16) * g.xz; ponq(aro(g, .255, .032) * s, 7, p); ponq(cap(p, vec3(-.09, .1, 1.02), vec3(.09, .1, 1.02), .028) * s, 7, p); ponq(cap(q, vec3(.59, .1, .92), vec3(.9, .12, 0.), .022) * s, 7, p); }
      ponq(bola(q - vec3(.9, -.3, -.02), .075) * s, 13, p);`,
    ABAJO: `{ float dp = 1e3; for (int i = 0; i < 2; i++) { vec3 a = uJ[10 + i * 3], k = uJ[11 + i * 3], t = uJ[12 + i * 3]; vec3 fi = mix(k, t, .34);
        float x = cono(w, a, fi, .125 * g, .115 * g); dp = i == 0 ? x : smin(dp, x, .22);
        ponq(cono(w, k, t, .055 * g, .04 * g), 13, w); }
        dp = smin(dp, ca - .006, .08); vec3 mk = mix(uJ[11] + uJ[14], uJ[12] + uJ[15], .3) * .5; vec3 ej = normalize(uJ[0] - mk); float baj = -dot(w - mk, ej);
        dp += (sin(atan(pp.x, pp.z) * 11.) * .009) * smoothstep(.0, .3, -pp.y) - (pliegue(w) - .5) * .006; ponq(smax(dp, baj, .012) , 4, w); }` + ZAPATO(0),
    ROPA: `{ float v = length(vec2(length((pc - vec3(0, .15, .02)).xz / vec2(1.1, 1.)) - .078, (pc.y - .163 + pc.z * .22))) - .024; ponq(v, 10, pc);
        ${BOTONES(5, '.07', '.055', '.137', 0.0125)}
        vec3 z = pp; ponq(max(abs(pp.y - .075) - .016, abs(min(to, ca) + pl - .005) - .007), 10, z); }`,
    col: ['#000000', '#d99a72', '#a9a6a2', '#b5472f', '#3c4a63', '#3a241c', '#f6f1e6', '#27221f', '#4a1512', '#fbf6ea', '#d98b3c', '#f2e2b6', '#1b1614', '#e0b04a', '#b9544c', '#4a3020'],
    tela: 2
  },
  rulo: {
    // El de las mudanzas: ancho, barba, gorro de lana corto, suéter a rayas y tirantes.
    talla: [1.16, 1.24, 1.34, 1.26, 1.24, 0.186, 1.14, 1.16],
    largo: { torso: 0.35, muslo: 0.36, pierna: 0.36, brazo: 0.27, ante: 0.235 },
    def: { SONRISA: '0.', PARPADO: '1.', OJO: '1.', PESTANA: '.1', MANGA: '.35', MPUNO: '3', QUIJADA: '1.18', CACHETE: '1.05', MENTON: '1.1', NARIZ_L: '.5', NARIZ_A: '1.42', LABIO: '1.0', CUELLO: '1.3', PARPADO_CAE: '.16', CEJA: '1.7' },
    PELO: `{ float d = elip(p - vec3(0, -.52, .22), vec3(.83, .66, .74)); d = smin(d, elip(q - vec3(.72, -.12, .06), vec3(.18, .4, .3)), .16); d += .05 * (ruido(p * vec3(8., 5., 8.)) - .5) + .016 * sin(p.x * 42. + 3. * ruido(p * 5.));
        d = smax(d, -elip(p - vec3(0, -.02, .9), vec3(.6, .38, .6)), .1); d = smax(d, -elip(p - vec3(0, -.53, .98), vec3(.27 + .1 * uCara[1], .085 + .17 * uCara[0], .5)), .05); ponq(d * s * .8, 2, p);
        vec3 b = p - vec3(0, -.33, .93); b.y += b.x * b.x * .7; ponq((elip(vec3(abs(b.x) - .17, b.yz), vec3(.24, .075, .12)) + .015 * sin(p.x * 55.)) * s * .8, 2, p); }
      { vec3 h = p - vec3(0, .42, -.12); h.yz = rot(.16) * h.yz; float d = elip(h, vec3(1.0, .98, 1.0)); d = smax(d, -(h.y - .02), .03); d += .016 * sin(atan(h.x, h.z) * 34.); ponq(d * s * .85, 13, h);
        float r = length(h.xz) - .985; float f = length(max(vec2(abs(r) - .03, abs(h.y - .09) - .12), 0.)) - .05 + .012 * sin(atan(h.x, h.z) * 34.); ponq(f * s * .85, 13, h); }`,
    ABAJO: PANTALON(1.16, 0.072) + ZAPATO(0),
    ROPA: `{ for (int j = 0; j < 2; j++) { float x = j == 0 ? .078 : -.078; vec3 z = pc - vec3(x - pc.y * x * .9, 0, 0); float f = max(abs(z.x) - .019, abs(to + pl - .006) - .006); f = max(f, -(pc.y + .3)); ponq(f, 10, pc); }
        vec3 z = pp; ponq(max(abs(pp.y - .07) - .026, abs(min(to, ca) + pl - .005) - .007), 4, z);
        ponq(length(vec2(length((pc - vec3(0, .155, .01)).xz) - .1, pc.y - .155 + pc.z * .2)) - .026, 3, pc); }`,
    col: ['#000000', '#cf8f69', '#5a2f1c', '#efe3c8', '#5b4a36', '#6d3b22', '#f6f1e6', '#b9b2a2', '#4a1512', '#fbf6ea', '#2f5a4a', '#e8c878', '#1b1614', '#c98a1f', '#b9544c', '#3a5a4a'],
    tela: 3
  }
}

/** El color de cada material, con su tela: pana, raya, punto. `q` es el punto en el marco de su pieza. */
export const TELAS = `
Mat material(int m, vec3 q, vec3 p, vec3 n) {
  Mat a = Mat(uCol[m], .12, .05, 24., vec3(0));
  if (m == 1) { a.suave = .32; a.brillo = .16; a.pulido = 26.; float r = 0.;
    if (length(q) < 1.8) { r = exp(-dot(vec3(abs(q.x) - .46, q.y + .2, q.z - .7), vec3(abs(q.x) - .46, q.y + .2, q.z - .7)) * 9.) * .75 + exp(-dot(q - vec3(0, -.15, 1.1), q - vec3(0, -.15, 1.1)) * 14.) * .6; float la = exp(-pow((q.y + .53 - q.x * q.x * uCara[2] * 1.5) * 9., 2.)) * smoothstep(.36 , .24, abs(q.x)) * smoothstep(.6, .8, q.z); r = max(r, la * LABIO * .95); }
    a.color = mix(a.color, a.color * vec3(1.02, .62, .56), clamp(r, 0., 1.)); a.color *= .94 + .12 * fbm(p * 30.); }
  else if (m == 2) { a.brillo = .22; a.pulido = 14.; a.color *= .72 + .56 * ruido(q * vec3(16., 5., 16.)); }
  else if (m == 6) { a.brillo = .9; a.pulido = 90.; vec2 g = vec2(uCara[6], uCara[7]) * .085; float r = length(q.xy - g) ; a.color = q.z > 0. ? mix(uCol[15] * 1.5, a.color, smoothstep(.088, .1, r)) : a.color; if (q.z > 0. && r < .045) a.color = vec3(.02); a.color *= smoothstep(.2, .1, q.y) * .45 + .55; if (q.z > 0. && length(q.xy - g - vec2(-.035, .04)) < .02) a.luz = vec3(.95); }
  else if (m == 7) { a.brillo = .8; a.pulido = 50.; }
  else if (m == 9 && length(q) < 1.8 && q.y < -.2) { a.brillo = .4; a.pulido = 40.; a.color *= .85 + .15 * smoothstep(.0, .012, abs(fract(q.x * 8.) - .5) * .12); }
  else if (m == 14) { a.brillo = .3; }
  else if (m == 5) { a.brillo = .35; a.pulido = 30.; }
  else if (m == 11) { a.brillo = .5; a.pulido = 40.; }
  TELA
  return a;
}`
export const TELA = [
  // mezclilla, con su costura
  `if (m == 3 || m == 4) { a.color *= .84 + .2 * ruido(p * vec3(160., 60., 160.)) + .16 * ruido(p * 9.); a.suave = .05; } if (m == 11) { a.brillo = .9; a.pulido = 60.; a.color *= .7 + .5 * smoothstep(-.1, .15, q.x + q.y); }`,
  // raya fina en el pantalón, chaleco de espiga
  `if (m == 4) { float r = abs(fract(atan(p.x, p.z + .4) * 14.) - .5); a.color = mix(a.color * 2., a.color, smoothstep(.02, .06, r)); } if (m == 10) { float z = abs(fract(q.y * 28.) - .5); a.color *= .78 + .34 * step(.5, fract(q.x * 42. + z * 1.4)); } if (m == 13) { vec2 u = fract(q.xy * 55.) - .5; if (length(u) < .22) a.color = uCol[3]; }`,
  // suéter de punto y falda a cuadros
  `if (m == 3) { float z = abs(fract(q.x * 46.) - .5); a.color *= .68 + .5 * smoothstep(.1, .5, .5 + .5 * sin(q.y * 330. + z * 7.)) ; a.suave = .2; } if (m == 4) { vec2 u = abs(fract(vec2(atan(p.x, p.z + .5) * 5., p.y * 8.)) - .5); a.color = mix(a.color, a.color * 1.9, step(.36, u.x) * .5 + step(.36, u.y) * .5); if (min(abs(u.x - .2), abs(u.y - .2)) < .02) a.color = uCol[13]; }`,
  // rayas de marinero y gorro de punto
  `if (m == 3) { float al = length(q) < .42 ? q.y : p.y; if (fract(al * 13.) < .45) a.color = uCol[15]; a.color *= .84 + .2 * sin(al * 420.) * .5 + .1; a.suave = .2; } if (m == 13) { a.color *= .72 + .4 * smoothstep(-.4, 1., sin(atan(q.x, q.z) * 34.)); a.suave = .2; } if (m == 4) a.color *= .8 + .35 * ruido(p * vec3(120., 40., 120.));`
]
