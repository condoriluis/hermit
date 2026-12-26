// La persona inventada de las pruebas: un busto modelado aquí mismo, con cuerpo, luz, pelo suelto y dedos. No es nadie ni
// sale de ninguna foto. Se modela con distancias (SDF), se pasa a mallas una vez y se dibuja con WebGL2 cuadro a cuadro.
// Lo usa `taller.html` (el pedido llega de `dibujar.mjs`).

// ---------- Distancias ----------
const L = Math.hypot
const acota = (v, a, b) => Math.min(b, Math.max(a, v))
const mezcla = (a, b, t) => a + (b - a) * t
const une = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
const resta = (a, b, k) => -une(-a, b, k)
const elipse = (x, y, z, cx, cy, cz, a, b, c) => {
  const px = x - cx,
    py = y - cy,
    pz = z - cz
  const k0 = L(px / a, py / b, pz / c),
    k1 = L(px / (a * a), py / (b * b), pz / (c * c))
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1
}
const bola = (x, y, z, cx, cy, cz, r) => L(x - cx, y - cy, z - cz) - r
const tubo = (x, y, z, A, B, ra, rb = ra) => {
  const bx = B[0] - A[0],
    by = B[1] - A[1],
    bz = B[2] - A[2]
  const px = x - A[0],
    py = y - A[1],
    pz = z - A[2]
  const h = acota((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1)
  return L(px - bx * h, py - by * h, pz - bz * h) - mezcla(ra, rb, h)
}

/** El anillo de los labios, alrededor de una boca abierta `ab` (0 a 1). */
function labios(x, y, z, ab, ancho) {
  const cy = -0.55 - ab * 0.05,
    a = ancho * (1 - ab * 0.12),
    b = 0.022 + ab * 0.13
  const px = x,
    py = y - cy
  const t = Math.atan2(py / b, px / a)
  const ex = a * Math.cos(t),
    ey = b * Math.sin(t)
  const curva = 0.905 - 0.55 * ex * ex
  const grueso = (py > 0 ? 0.033 - 0.009 * Math.cos(ex * 16) : 0.044) * (1 - 0.45 * Math.pow(Math.abs(ex) / a, 3))
  return L(px - ex, py - ey, (z - curva) * 0.8) - grueso
}

export function cabeza(p, ab) {
  const baja = ab * 0.13
  return (x, y, z) => {
    const ax = Math.abs(x)
    let d = elipse(x, y, z, 0, 0.36, -0.14, 0.77, 0.83, 0.9)
    d = une(d, elipse(x, y, z, 0, -0.2 - baja * 0.3, 0.13, 0.6 * p.cara, 0.76, 0.66), 0.22)
    d = une(d, elipse(x, y, z, 0, -0.8 - baja, 0.44, 0.24 * p.menton, 0.2, 0.27), 0.3)
    d = une(d, elipse(ax, y, z, 0.47 * p.cara, -0.48 - baja * 0.6, 0.04, 0.16 * p.menton, 0.25, 0.33), 0.28)
    d = une(d, bola(ax, y, z, 0.37, -0.2, 0.46, 0.25), 0.2)
    d = une(d, tubo(ax, y, z, [0.06, 0.2, 0.71], [0.4, 0.2, 0.56], 0.09, 0.07), 0.16)
    d = resta(d, bola(ax, y, z, 0.285, 0.02, 0.9, 0.2), 0.13)
    d = une(d, tubo(x, y, z, [0, 0.16, 0.72], [0, -0.22, 0.95], 0.06, 0.082), 0.09)
    d = une(d, elipse(x, y, z, 0, -0.27, 0.96, 0.105 * p.nariz, 0.09, 0.1), 0.06)
    d = une(d, bola(ax, y, z, 0.1 * p.nariz, -0.3, 0.87, 0.066), 0.05)
    d = resta(d, elipse(ax, y, z, 0.052 * p.nariz, -0.36, 0.95, 0.032, 0.03, 0.05), 0.025)
    d = resta(d, tubo(x, y, z, [0, -0.38, 0.95], [0, -0.47, 0.94], 0.012), 0.05)
    d = une(d, elipse(x, y, z, 0, -0.56 - baja * 0.5, 0.72, 0.3, 0.2 + ab * 0.1, 0.17), 0.14)
    if (ab > 0.02) d = resta(d, elipse(x, y, z, 0, -0.55 - ab * 0.05, 0.86, 0.225, 0.008 + ab * 0.135, 0.3), 0.02)
    d = une(d, labios(x, y, z, ab, 0.225), 0.035)
    let o = elipse(ax, y, z, 0.79, -0.02, -0.08, 0.075, 0.2, 0.13)
    o = resta(o, elipse(ax, y, z, 0.86, 0.0, -0.05, 0.05, 0.13, 0.075), 0.04)
    d = une(d, o, 0.05)
    d = une(d, tubo(x, y, z, [0, -0.55, -0.22], [0, -1.95, -0.34], 0.41 * p.cuello, 0.45 * p.cuello), 0.2)
    d = une(d, tubo(ax, y, z, [0.3, -0.75, -0.2], [0.07, -1.72, 0.14], 0.07, 0.085), 0.14)
    return d
  }
}

export function torso(p) {
  return (x, y, z) => {
    const ax = Math.abs(x)
    let d = elipse(x, y, z, 0, -3.1, -0.35, 1.18 * p.hombros, 1.75, 0.72)
    d = une(d, tubo(ax, y, z, [0.25, -1.72, -0.35], [1.32 * p.hombros, -2.12, -0.38], 0.3, 0.42), 0.35)
    d = une(d, elipse(ax, y, z, 0.46, -2.75, 0.18, 0.52, 0.5, 0.3), 0.4)
    // El cuello del suéter: un rollo de punto.
    const cy = -1.68 + 0.1 * z,
      r = L(x, z + 0.26) - 0.47 * p.cuello
    d = une(d, L(r, (y - cy) * 0.6) - 0.1, 0.05)
    d += 0.012 * Math.sin(x * 5 + y * 3.1) * Math.sin(y * 4.3 + z * 4)
    return d
  }
}

/** Una manga, a lo largo de Y, con sus arrugas. */
export const manga = (largo, ra, rb) => (x, y, z) => {
  const h = acota(-y / largo, 0, 1)
  const arruga = 0.022 * Math.sin(y * 13 + Math.sin(x * 7) * 1.4) * (1 - Math.abs(h - 0.5))
  return tubo(x, y, z, [0, 0, 0], [0, -largo, 0], ra, rb) + arruga
}

/** Una mano abierta: la palma en el origen, los dedos hacia +Y y la palma hacia +Z. `cierra`: de 0 a 1 por dedo. */
export function mano(cierra) {
  const dedos = []
  const base = [
    [-0.155, 0.2, 0.2],
    [-0.052, 0.235, 0.235],
    [0.05, 0.225, 0.215],
    [0.145, 0.18, 0.165]
  ]
  base.forEach(([bx, by, largo], k) => {
    const abre = (k - 1.5) * 0.11
    let q = [bx, by, 0],
      ang = 0.12
    const puntos = [q]
    for (let j = 0; j < 3; j++) {
      ang += cierra[k] * (j ? 0.95 : 0.75) + 0.07
      const l = largo * [0.95, 0.62, 0.5][j]
      q = [
        q[0] + Math.sin(abre) * l * Math.cos(ang),
        q[1] + Math.cos(abre) * l * Math.cos(ang),
        q[2] + Math.sin(ang) * l
      ]
      puntos.push(q)
    }
    dedos.push(puntos)
  })
  const c = cierra[4]
  const pulgar = [
    [0.12, -0.12, 0.04],
    [0.27, 0.02, 0.09 + c * 0.05],
    [0.34 - c * 0.1, 0.17, 0.13 + c * 0.12],
    [0.36 - c * 0.18, 0.29, 0.16 + c * 0.16]
  ]
  return (x, y, z) => {
    let d = elipse(x, y, z, 0, 0.02, 0, 0.21, 0.25, 0.085)
    d = une(d, tubo(x, y, z, [0, -0.15, -0.01], [0, -0.55, -0.02], 0.115, 0.125), 0.12)
    d = une(d, elipse(x, y, z, 0.12, -0.08, 0.05, 0.1, 0.14, 0.07), 0.08)
    for (const d3 of dedos) {
      let f = 9
      for (let j = 0; j < 3; j++)
        f = une(f, tubo(x, y, z, d3[j], d3[j + 1], 0.054 - j * 0.005, 0.049 - j * 0.006), 0.012)
      d = une(d, f, 0.03)
    }
    let g = 9
    for (let j = 0; j < 3; j++)
      g = une(g, tubo(x, y, z, pulgar[j], pulgar[j + 1], 0.066 - j * 0.007, 0.058 - j * 0.006), 0.012)
    return une(d, g, 0.045)
  }
}

// ---------- De distancia a malla (redes de superficie), con la oclusión y la sombra de la luz ya horneadas ----------
export function malla(sdf, caja, h, luz, tinte, ocluye = sdf) {
  const [x0, y0, z0, x1, y1, z1] = caja
  const nx = Math.ceil((x1 - x0) / h) + 1,
    ny = Math.ceil((y1 - y0) / h) + 1,
    nz = Math.ceil((z1 - z0) / h) + 1
  const v = new Float32Array(nx * ny * nz)
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) {
      const o = (k * ny + j) * nx
      for (let i = 0; i < nx; ) {
        const d = sdf(x0 + i * h, y0 + j * h, z0 + k * h)
        // Lejos de la superficie se salta lo que la distancia deja saltar.
        const salta = Math.max(1, Math.floor((Math.abs(d) * 0.55) / h))
        for (let s = 0; s < salta && i < nx; s++) v[o + i++] = d
      }
    }
  const id = new Int32Array(nx * ny * nz).fill(-1)
  const pos = [],
    ind = []
  const e = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
  const aristas = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7]
  ]
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const c = (k * ny + j) * nx + i
        let m = 0
        for (let q = 0; q < 8; q++) if (v[c + e[q]] < 0) m |= 1 << q
        if (!m || m === 255) continue
        let sx = 0,
          sy = 0,
          sz = 0,
          n = 0
        for (const [a, b] of aristas) {
          const va = v[c + e[a]],
            vb = v[c + e[b]]
          if (va < 0 === vb < 0) continue
          const t = va / (va - vb)
          sx += mezcla(a & 1, b & 1, t)
          sy += mezcla((a >> 1) & 1, (b >> 1) & 1, t)
          sz += mezcla(a >> 2, b >> 2, t)
          n++
        }
        id[c] = pos.length / 3
        pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h)
      }
  const cara4 = (a, b, c, d, al) => (al ? ind.push(a, b, c, a, c, d) : ind.push(a, c, b, a, d, c))
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const c = (k * ny + j) * nx + i,
          s = v[c] < 0
        if (s !== v[c + 1] < 0) cara4(id[c], id[c - nx], id[c - nx - nx * ny], id[c - nx * ny], s)
        if (s !== v[c + nx] < 0) cara4(id[c], id[c - nx * ny], id[c - nx * ny - 1], id[c - 1], s)
        if (s !== v[c + nx * ny] < 0) cara4(id[c], id[c - 1], id[c - 1 - nx], id[c - nx], s)
      }
  const N = pos.length / 3,
    dat = new Float32Array(N * 11),
    g = h * 0.7
  for (let n = 0; n < N; n++) {
    const x = pos[n * 3],
      y = pos[n * 3 + 1],
      z = pos[n * 3 + 2]
    let a = sdf(x + g, y, z) - sdf(x - g, y, z),
      b = sdf(x, y + g, z) - sdf(x, y - g, z),
      c = sdf(x, y, z + g) - sdf(x, y, z - g)
    const l = L(a, b, c) || 1
    a /= l
    b /= l
    c /= l
    let oc = 0,
      peso = 1
    for (const r of [0.03, 0.08, 0.17, 0.32]) {
      oc += peso * Math.max(0, r - ocluye(x + a * r, y + b * r, z + c * r))
      peso *= 0.62
    }
    let som = 1,
      t = 0.06
    for (let q = 0; q < 18 && t < 2.4; q++) {
      const d = ocluye(x + a * 0.03 + luz[0] * t, y + b * 0.03 + luz[1] * t, z + c * 0.03 + luz[2] * t)
      som = Math.min(som, 0.5 + (4.5 * d) / t)
      if (som < 0) {
        som = 0
        break
      }
      t += acota(d, 0.05, 0.25)
    }
    dat.set([x, y, z, a, b, c, ...tinte(x, y, z, a, b, c), acota(1 - 2.4 * oc, 0.12, 1), acota(som, 0, 1)], n * 11)
  }
  return { dat, ind: new Uint32Array(ind) }
}

// ---------- El pelo: miles de hebras como cintas finas ----------
export function pelo(p, semilla) {
  let s = semilla
  const azar = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  const dat = [],
    ind = []
  const casco = (x, y, z) => elipse(x, y, z, 0, 0.36, -0.14, 0.8, 0.87, 0.93)
  const hebra = (raiz, dir, largo, tramos, grueso, rizo, cae, tono, pega) => {
    const lado = Math.sign(raiz[0] + p.raya) || 1
    let [x, y, z] = raiz,
      [dx, dy, dz] = dir
    const f1 = azar() * 6.28,
      f2 = azar() * 6.28,
      gira = rizo * (0.6 + azar() * 0.8)
    const base = dat.length / 11,
      paso = largo / tramos
    for (let i = 0; i <= tramos; i++) {
      const u = i / tramos,
        r = rizo * 0.055 * Math.min(1, u * 2.2)
      const ox = Math.cos(f1 + u * gira * 9) * r,
        oy = Math.sin(f1 + u * gira * 9) * r * 0.7,
        oz = Math.sin(f2 + u * gira * 8) * r
      const g = grueso * (1 - 0.75 * u * u)
      const n = L(x, y - 0.2, z + 0.14) || 1
      for (const lado of [-1, 1])
        dat.push(
          x + ox,
          y + oy,
          z + oz,
          dx,
          dy,
          dz,
          tono,
          u,
          lado * g,
          acota(0.45 + 0.6 * ((y + 1) / 2) + 0.15 * (x / n), 0.25, 1),
          (z + oz) / n
        )
      if (i < tramos) {
        const b = base + i * 2
        ind.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
      }
      dy -= cae * paso * (0.5 + u)
      const l = L(dx, dy, dz) || 1
      dx /= l
      dy /= l
      dz /= l
      x += dx * paso
      y += dy * paso
      z += dz * paso
      // La melena se aparta de la cara.
      if (!p.corto && tramos > 5 && z > 0 && y < 0.95 && Math.abs(x) < 0.74) {
        x += lado * (0.74 - Math.abs(x)) * 0.5
        z -= 0.02
      }
      const d = casco(x, y, z) - pega * (0.02 + 0.1 * u)
      if (d < 0) {
        const m = L(x, y - 0.36, z + 0.14) || 1
        x -= (x / m) * d
        y -= ((y - 0.36) / m) * d
        z -= ((z + 0.14) / m) * d
      }
    }
  }
  for (let n = 0; n < p.hebras; n++) {
    // Un punto del cuero cabelludo: la mitad de arriba y atrás, con la línea de la frente.
    const a = azar() * 6.283,
      cy = azar() * 1.55 - 0.55
    const r = Math.sqrt(Math.max(0, 1 - cy * cy)),
      nx = Math.cos(a) * r,
      nz = Math.sin(a) * r
    if (nz > 0.05 && cy < p.frente + 0.32 * Math.abs(nx) * -1 + 0.25 * (nz - 0.5) + 0.03 * Math.sin(nx * 30)) continue
    if (cy < -0.05 && nz > -0.2) continue
    const raiz = [nx * 0.79, 0.36 + cy * 0.855, -0.14 + nz * 0.92]
    const lado = Math.sign(nx + p.raya) || 1
    // Recogido: todo hacia atrás, pegado a la cabeza, con su raya.
    const dir = p.recogido
      ? [
          nx * 0.55 + lado * 0.45 * Math.max(0, nz) + (azar() - 0.5) * 0.12,
          0.42 * Math.max(0, nz) + 0.12 + (azar() - 0.5) * 0.12,
          -1
        ]
      : p.corto
        ? [
            nx * 0.45 + lado * 0.75 + (azar() - 0.5) * 0.4,
            cy * 0.3 + 0.3 - 0.5 * Math.abs(nx) + (azar() - 0.5) * 0.35,
            nz * 0.35 + (azar() - 0.5) * 0.4
          ]
        : [
            nx * 0.5 + lado * 0.9 + (azar() - 0.5) * 0.2,
            0.25 - 0.5 * Math.abs(nx) + (azar() - 0.5) * 0.15,
            nz * 0.25 - 0.3 + (azar() - 0.5) * 0.25
          ]
    const l = L(...dir),
      largo = p.largo * (0.75 + 0.5 * azar())
    hebra(
      raiz,
      dir.map((v) => v / l),
      largo,
      p.corto ? 5 : 16,
      0.0075,
      p.rizo,
      p.cae,
      azar(),
      p.volumen * (0.4 + azar())
    )
  }
  // El moño: mechones que dan la vuelta a una bola, arriba y atrás.
  if (p.recogido)
    for (let n = 0; n < 2600; n++) {
      const a = azar() * 6.283,
        b = Math.acos(2 * azar() - 1),
        q = 0.3 + 0.05 * azar(),
        d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]
      const giro = [d[1] + 0.35 * (azar() - 0.5), -d[0] + 0.35 * (azar() - 0.5), 0.25 * (azar() - 0.5)],
        l = L(...giro) || 1
      hebra(
        [d[0] * q + 0.04, 1.36 + d[1] * q * 0.88, -0.42 + d[2] * q],
        giro.map((v) => v / l),
        0.26,
        5,
        0.0085,
        0.25,
        2.2,
        azar(),
        -9
      )
    }
  // Las hebras sueltas que se salen de la melena: lo que un recorte tiene que resolver.
  for (let n = 0; n < p.sueltas; n++) {
    const a = azar() * Math.PI,
      r = 0.9 + azar() * 0.1,
      nx = Math.cos(a) * r,
      cy = Math.sin(a) * r
    const z = (azar() - 0.6) * 0.6,
      l = L(nx, cy, 0.4)
    hebra(
      [nx * 0.78, 0.36 + cy * 0.84, z],
      [nx / l + (azar() - 0.5) * 0.5, cy / l + 0.15, (azar() - 0.5) * 0.5],
      p.corto ? 0.24 + azar() * 0.14 : 0.3 + azar() * 0.5,
      12,
      0.0042,
      p.rizo * 1.5,
      p.cae * 0.8,
      azar(),
      p.volumen
    )
  }
  // Las cejas y, si lleva, la barba.
  const pelitos = (cuantos, sitio) => {
    for (let n = 0; n < cuantos; n++) {
      const q = sitio(azar)
      if (q) hebra(q.raiz, q.dir, q.largo, 3, q.g || 0.0055, 0.2, 0, azar(), -9)
    }
  }
  for (const l of [-1, 1])
    pelitos(150, (r) => {
      const u = r()
      return {
        raiz: [
          l * (0.13 + 0.33 * u),
          0.235 + 0.055 * Math.sin(u * 2.4) + (r() - 0.5) * 0.045 * (1.2 - u),
          0.845 - 0.36 * u * u - 0.04 * u
        ],
        dir: [l * 0.9, 0.35 - u * 0.6, 0.12],
        largo: 0.085,
        g: 0.007
      }
    })
  return { dat: new Float32Array(dat), ind: new Uint32Array(ind) }
}
