// Lo justo de `three` para saber dónde está cada quien sin dibujar: el vector de verdad, y todo lo demás (materiales,
// geometrías, texturas) acepta lo que le hagan y no hace nada. `document` es lo mismo: hay piezas que preparan su lienzo al
// cargarse. Con esto corren el motor y la cámara de un proyecto en Node (`escribir.mjs --camara` y los tests).
const nada = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : nada),
  set: () => true, apply: () => nada, construct: () => nada,
});
globalThis.document ??= nada;
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; this.isVector3 = true; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  clone() { return new Vector3(this.x, this.y, this.z); }
  toArray() { return [this.x, this.y, this.z]; }
  add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
  sub(v) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); }
  multiplyScalar(k) { return this.set(this.x * k, this.y * k, this.z * k); }
  divideScalar(k) { return this.multiplyScalar(1 / k); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) { return this.set(this.y * v.z - this.z * v.y, this.z * v.x - this.x * v.z, this.x * v.y - this.y * v.x); }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { return this.divideScalar(this.length() || 1); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  lerp(v, k) { return this.set(this.x + (v.x - this.x) * k, this.y + (v.y - this.y) * k, this.z + (v.z - this.z) * k); }
  applyAxisAngle(e, a) {
    const c = Math.cos(a), s = Math.sin(a), d = this.dot(e) * (1 - c), k = e.clone().cross(this);
    return this.set(this.x * c + k.x * s + e.x * d, this.y * c + k.y * s + e.y * d, this.z * c + k.z * s + e.z * d);
  }
}
module.exports = Object.create(new Proxy({}, { get: (_, k) => (k === "Vector3" ? Vector3 : k === "__esModule" ? undefined : nada) }));
