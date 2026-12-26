// Una persona del taller. Las articulaciones ya vienen resueltas (`esculpir.mjs`); aquí se le pone cuerpo, ropa y cara.
uniform vec3 uJ[16];             // 0 cadera 1 pecho 2 cuello 3 cabeza · 4-6 brazo izq (hombro, codo, muñeca) 7-9 der · 10-12 pierna izq (ingle, rodilla, tobillo) 13-15 der
uniform mat3 uCabeza, uPecho, uCadera, uMano[2], uPie[2];   // del mundo al marco de cada pieza
uniform vec4 uDedos[2];          // cuánto se cierran: índice, los otros tres, pulgar, separación
uniform float uTalla[8];         // 0 cadera 1 hombros 2 barriga 3 pecho 4 grosor 5 cabeza 6 manos 7 pies
uniform float uCara[8];          // 0 boca abierta 1 boca ancha 2 sonrisa 3 párpado 4 ceja alta 5 ceja enojo 6 mirada x 7 mirada y
struct Mat { vec3 color; float suave, brillo, pulido; vec3 luz; };
// materiales: 1 piel 2 pelo 3 ropa de arriba 4 ropa de abajo 5 zapato 6 blanco del ojo 7 metal o montura 8 boca 9 dientes 10 segunda prenda 11 botón 12 suela 13 adorno 14 lengua

float mano(vec3 p, int k, float lado) {
  // y: hacia los dedos; z: el dorso; x: hacia el pulgar por `lado`.
  float s = uTalla[6]; p /= s; vec4 c = uDedos[k];
  float d = elip(p - vec3(0, .052, 0), vec3(.044, .056, .024));
  d = smin(d, elip(p - vec3(0, .012, 0), vec3(.03, .03, .023)), .03);
  for (int i = 0; i < 4; i++) {
    float x = (float(i) - 1.5) * .0235, cu = (i == 0 ? c.x : c.y) , ab = -(float(i) - 1.5) * c.w * .2;
    vec3 a = vec3(-x * lado * -1., .094 - abs(float(i) - 1.2) * .005, 0);
    a.x = lado * (.035 - float(i) * .0235);
    float l1 = (i == 3 ? .036 : .045), an = cu * 1.5;
    vec3 v = vec3(-ab * -lado, cos(an), -sin(an)); v = normalize(v);
    vec3 b = a + v * l1; float an2 = an + cu * 1.45 + .12;
    vec3 w = normalize(vec3(-ab * -lado * .6, cos(an2), -sin(an2))); vec3 e = b + w * l1 * .82;
    d = smin(d, cono(p, a, b, .0132, .012), .012); d = smin(d, cono(p, b, e, .0122, .0102), .004);
  }
  vec3 a = vec3(lado * .03, .03, -.008), b = a + normalize(vec3(lado * mix(.95, .35, c.z), .62, -.35 * c.z - .1)) * .046;
  vec3 e = b + normalize(vec3(lado * mix(.45, -.5, c.z), .8, -.55 * c.z)) * .036;
  d = smin(d, cono(p, a, b, .019, .0142), .018); d = smin(d, cono(p, b, e, .0142, .011), .005);
  return d * s;
}
float brazoTela(vec3 p, int i, float g) {
  vec3 a = uJ[4 + i * 3], b = uJ[5 + i * 3], c = uJ[6 + i * 3];
  float fin = MANGA;                 // hasta dónde llega la manga en el antebrazo, 0-1
  float d = cono(p, a, b, .066 * g, .053 * g); d = smin(d, cono(p, b, mix(b, c, fin), .055 * g, .05 * g), .03);
  return d;
}
void cabeza(vec3 w) {
  float s = uTalla[5]; vec3 p = uCabeza * (w - uJ[3]) / s;
  float lejos = length(p) - 2.1; if (lejos > .25) { pon(lejos * s, 1); return; }
  vec3 q = vec3(abs(p.x), p.yz);
  float piel = elip(p - vec3(0, .2, -.08), vec3(.84, .92, .92));
  piel = smin(piel, elip(p - vec3(0, -.42, .1), vec3(.6 * QUIJADA, .56, .62)), .38);
  piel = smin(piel, bola(q - vec3(.4, -.24, .52), .24 * CACHETE), .26);
  piel = smin(piel, cap(p, vec3(-.36, .33, .76), vec3(.36, .33, .76), .09), .16);        // el hueso de la ceja
  piel = smax(piel, -elip(q - vec3(.32, .08, .98), vec3(.25, .19, .2)), .14);            // las cuencas
  piel = smin(piel, elip(p - vec3(0, -.84, .52), vec3(.2, .15, .17) * MENTON), .16);
  // la nariz
  vec3 na = vec3(0, .14, .8), nb = vec3(0, -.17 - .06 * NARIZ_L, .93 + .2 * NARIZ_L);
  float nar = cono(p, na, nb, .075, .135 * NARIZ_A); nar = smin(nar, bola(q - vec3(.1 * NARIZ_A, nb.y - .02, nb.z - .1), .085 * NARIZ_A), .06);
  nar = smax(nar, -bola(q - vec3(.055 * NARIZ_A, nb.y - .13 * NARIZ_A, nb.z - .03), .035), .03);
  piel = smin(piel, nar, .09);
  // las orejas
  vec3 o = q - vec3(.86, .02, -.08); o.xz = rot(-.45) * o.xz;
  float or = elip(o, vec3(.09, .24, .16)); or = smax(or, -elip(o - vec3(.07, .02, .03), vec3(.07, .16, .1)), .05);
  piel = smin(piel, or, .05);
  // la boca, con su comisura
  float ab = uCara[0], an = .2 + .13 * uCara[1]; vec3 b = p - vec3(0, -.53, .72); b.y -= (uCara[2] + SONRISA) * (b.x * b.x * 1.6 - .03);
  float afuera = elip(b - vec3(0, 0, .02), vec3(an + .04, .045 + ab * .2 + .02, .16));
  piel = smin(piel, afuera, .1);
  float hoyo = elip(b - vec3(0, -.01, .12), vec3(an, .012 + ab * .19, .34));
  piel = smax(piel, -hoyo, .02);
  // labios: un rodete alrededor del hoyo
  float lab = abs(elip(b - vec3(0, -.005, .1), vec3(an - .02, .024 + ab * .19, .3))) ; 
  float labio = smax(length(vec2(lab, max(0., piel - .012))) - .024 * LABIO * smoothstep(an + .06, an * .3, abs(b.x)), -(b.z + .02), .02);
  piel = smin(piel, labio, .03);
  float cuello = cap(w, uJ[2], uJ[3] - (uJ[3] - uJ[2]) * .15, .062 * CUELLO) / s;
  piel = smin(piel, cuello, .12);
  // párpados: una cáscara sobre el ojo que baja lo que diga uCara[3]
  float par = uCara[3] > .9 ? 1. : uCara[3] * PARPADO;
  vec3 oj = q - vec3(.31, .09, .665 - (OJO - 1.) * .1); oj /= OJO; float ojo = bola(oj, .19) * OJO;
  float cor = oj.y - mix(.12, -.12, par) + oj.z * .12 - (q.x - .31) * PARPADO_CAE; float arr = smax(bola(oj, .208), -cor, .012) * OJO;
  float aba = smax(bola(oj, .204), oj.y + .115 - uCara[2] * .05, .012) * OJO;
  piel = smin(piel, min(arr, aba), .02);
  ponq(piel * s, 1, p); ponq(ojo * s, 6, vec3(p.x > 0. ? oj.x : -oj.x, oj.yz));
  ponq(length(vec2(bola(oj, .207), cor)) * OJO * s - .013 * PESTANA * s, PESTANA > .2 ? 2 : 1, p);
  // dentro de la boca
  if (ab > .05) { ponq(caja(b - vec3(0, -.005 + ab * .115, -.03 - b.x * b.x * .6), vec3(an * .72, .042, .08), .03) * s, 9, p); ponq(elip(b - vec3(0, -.1 - ab * .08, .05), vec3(an * .7, .07, .16)) * s, 14, p); }
  ponq(elip(b - vec3(0, 0, -.02), vec3(an * .96, .03 + ab * .19, .12)) * s, 8, p);
  // las cejas
  float cy = .33 + .1 * uCara[4]; vec3 c1 = vec3(.13, cy - .09 * uCara[5], .87), c2 = vec3(.34, cy + .05, .84), c3 = vec3(.54, cy - .02 + .05 * uCara[5], .67);
  float ce = min(cono(q, c1, c2, .05, .045), cono(q, c2, c3, .045, .018)); ce += .012 * (CEJA - .5) * sin(q.x * 70. + q.y * 40.);
  ponq((ce + (1. - CEJA) * .022) * s * .85, 2, p);
  PELO
}
void mapa(vec3 w) {
  float g = uTalla[4];
  // el torso: cadera, barriga y pecho
  vec3 pc = uPecho * (w - uJ[1]), pp = uCadera * (w - uJ[0]);
  vec3 med = mix(uJ[0], uJ[1], .48); vec3 pb = uPecho * (w - med);
  float to = elip(pc, vec3(.155 * uTalla[1], .17, .112 * uTalla[3]));
  to = smin(to, cap(w, uJ[4], uJ[7], .062 * g), .09);
  to = smin(to, elip(pb - vec3(0, -.015, .03 * uTalla[2]), vec3(.135 * mix(1., uTalla[2], .8), .15, .108 * uTalla[2])), .1);
  float ca = elip(pp - vec3(0, -.01, 0), vec3(.152 * uTalla[0], .115, .118 * mix(uTalla[0], uTalla[2], .5)));
  to = smin(to, elip(pp - vec3(0, .06, 0), vec3(.142 * uTalla[0], .1, .108 * mix(uTalla[0], uTalla[2], .6))), .1);
  float cerca = min(to, ca);
  float pl = cerca < .08 ? (pliegue(pc + .3) - .5) * .009 : 0.;
  // las mangas y las manos
  for (int i = 0; i < 2; i++) {
    float lado = i == 0 ? 1. : -1.; vec3 a = uJ[4 + i * 3], b = uJ[5 + i * 3], c = uJ[6 + i * 3];
    float bt = brazoTela(w, i, g);
    if (bt < .1) { float jun = exp(-dot(w - b, w - b) * 90.); bt -= (pliegue(w * 1.3 + float(i) * 3.) - .5) * (.007 + .011 * jun); }
    vec3 pu = mix(b, c, MANGA), di = normalize(c - b); vec3 r = w - pu; float al = dot(r, di);
    float pun = length(vec2(length(r - di * al) - .05 * g, max(0., abs(al) - .014))) - .0125;    // el puño de la manga
    to = smin(to, bt, .045);
    ponq(pun, MPUNO, w);
    float an = cono(w, mix(b, c, MANGA * .8), c, .044 * g, .031 * g);
    vec3 pm = uMano[i] * (w - c); float lm = length(pm - vec3(0, .06, 0) * uTalla[6]) - .15 * uTalla[6];
    float ma = lm > .06 ? lm : mano(pm, i, lado);
    ponq(smin(an, ma, .02), 1, w);
  }
  ABAJO
  ponq(to + pl, 3, pc);
  ROPA
  cabeza(w);
}
