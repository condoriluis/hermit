// Lo que la cámara del explicativo usa de three (camara.ts y encuadra.ts), con las mismas cuentas: para leer la línea de
// tiempo de un proyecto en los tests sin instalar nada. Las matrices van por columnas, como en three.
class Vector3 {
  // Campo a campo y no con `Object.assign`: seguir la cámara de una larga pasa por aquí millones de veces.
  constructor(x = 0, y = 0, z = 0) {
    this.x = x
    this.y = y
    this.z = z
  }
  set(x, y, z) {
    this.x = x
    this.y = y
    this.z = z
    return this
  }
  clone() {
    return new Vector3(this.x, this.y, this.z)
  }
  copy(v) {
    return this.set(v.x, v.y, v.z)
  }
  toArray() {
    return [this.x, this.y, this.z]
  }
  add(v) {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z)
  }
  sub(v) {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z)
  }
  addScaledVector(v, s) {
    return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s)
  }
  multiplyScalar(s) {
    return this.set(this.x * s, this.y * s, this.z * s)
  }
  divideScalar(s) {
    return this.multiplyScalar(1 / s)
  }
  lerp(v, t) {
    return this.set(this.x + (v.x - this.x) * t, this.y + (v.y - this.y) * t, this.z + (v.z - this.z) * t)
  }
  dot(v) {
    return this.x * v.x + this.y * v.y + this.z * v.z
  }
  cross(v) {
    return this.set(this.y * v.z - this.z * v.y, this.z * v.x - this.x * v.z, this.x * v.y - this.y * v.x)
  }
  length() {
    return Math.hypot(this.x, this.y, this.z)
  }
  distanceTo(v) {
    return this.clone().sub(v).length()
  }
  normalize() {
    return this.multiplyScalar(1 / (this.length() || 1))
  }
  applyAxisAngle(eje, a) {
    const cruz = eje.clone().cross(this)
    const largo = eje.dot(this) * (1 - Math.cos(a))
    return this.multiplyScalar(Math.cos(a)).addScaledVector(cruz, Math.sin(a)).addScaledVector(eje, largo)
  }
  setFromMatrixColumn(m, i) {
    return this.set(m[i * 4], m[i * 4 + 1], m[i * 4 + 2])
  }
  applyMatrix4(m) {
    const { x, y, z } = this
    const fila = (i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12]
    const w = fila(3)
    return this.set(fila(0) / w, fila(1) / w, fila(2) / w)
  }
  project(cam) {
    return this.applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix)
  }
}

class PerspectiveCamera {
  constructor(fov, aspect, near, far) {
    Object.assign(this, { fov, aspect, near, far, position: new Vector3(), mira: new Vector3() })
    this.projectionMatrix = this.proyeccion(0, 0)
  }
  lookAt(v) {
    this.mira = v.clone()
  }
  setViewOffset(ancho, alto, x, y) {
    this.projectionMatrix = this.proyeccion(x / ancho, y / alto)
  }
  /** Con el cuadro corrido `dx` y `dy` veces su tamaño. */
  proyeccion(dx, dy) {
    const { near, far } = this
    const alto = 2 * near * Math.tan((this.fov * Math.PI) / 360)
    const ancho = alto * this.aspect
    const p = -(far + near) / (far - near)
    return [
      (2 * near) / ancho,
      0,
      0,
      0,
      0,
      (2 * near) / alto,
      0,
      0,
      2 * dx,
      -2 * dy,
      p,
      -1,
      0,
      0,
      (-2 * far * near) / (far - near),
      0
    ]
  }
  updateMatrixWorld() {
    const z = this.position.clone().sub(this.mira).normalize()
    const x = new Vector3(0, 1, 0).cross(z).normalize()
    const y = z.clone().cross(x)
    const e = this.position
    this.matrixWorld = [x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, e.x, e.y, e.z, 1]
    this.matrixWorldInverse = [x.x, y.x, z.x, 0, x.y, y.y, z.y, 0, x.z, y.z, z.z, 0, -x.dot(e), -y.dot(e), -z.dot(e), 1]
  }
}

module.exports = { Vector3, PerspectiveCamera }
