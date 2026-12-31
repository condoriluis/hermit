import React from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { HORIZONTAL } from "./base";
import { caraCortada } from "./cortadas";
import { APAISADO, VERTICAL } from "./cuadro";

/**
 * Estudio Stickman · REVISOR AUTOMÁTICO (v2, 2 dic 2026).
 *
 * Solo se activa al revisar (`npm run revisar`). En cada fotograma mira la escena de verdad y avisa de:
 *  1. un personaje que ATRAVIESA un mueble, una pared o un objeto (cuerpo, cabeza, piernas o brazos);
 *  2. la cámara metida dentro de un mueble o detrás de una pared;
 *  3. la cara del protagonista del plano cortada por el borde, tapada por algo o debajo de los subtítulos;
 *     la de cualquier otro, partida por el borde de arriba o de un lado (cortadas.ts), y más si la frase lo nombra;
 *  4. el objeto protagonista del plano fuera del cuadro o tapado;
 *  5. la imagen quemada (una luz demasiado fuerte o demasiado cerca) o casi negra;
 *  6. una mano que no llega a donde se la manda (`manoD`/`manoI` demasiado lejos del hombro).
 *  7. una pata de un perro o un gato en el aire, hundida o que no llega a donde pisa.
 * Escribe una línea «REVISION {json}» en la consola; tools/stickman/revisar.mjs las junta en un informe.
 *
 * Etiquetas que usa (userData):
 *  - solido: nombre  → muebles y cajas (no se pueden atravesar)
 *  - pared: true     → paredes (la cámara no puede ir detrás)
 *  - objeto: nombre  → cosas que se mueven (fregona, cubo…): no pueden pasar por el cuerpo de nadie
 *  - actor: id (grupo del personaje) y parte: cuerpo | cabeza | pierna | pie | brazo | mano
 *  - planta: true (y falta) → dónde apoya una pata que no se está levantando
 */

const DEPURAR = false;
/** la franja de los subtítulos (en alto de pantalla, de 1 arriba a -1 abajo): el centro de una cara no cae en ella */
const SUBS = (HORIZONTAL ? APAISADO : VERTICAL).subs;
type Aviso = { tipo: string; que: string; cm?: number; pct?: number };

const visible = (o: THREE.Object3D) => {
  for (let x: THREE.Object3D | null = o; x; x = x.parent) if (!x.visible) return false;
  return true;
};
const caja = (m: THREE.Mesh) => {
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  return m.geometry.boundingBox!;
};
/** puntos de una malla en coordenadas del mundo (como mucho n) */
const puntos = (m: THREE.Mesh, n = 48) => {
  const pos = m.geometry.attributes.position;
  const paso = Math.max(1, Math.floor(pos.count / n));
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i += paso) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  return out;
};
/** cuánto se mete un punto dentro de una malla (en metros del mundo; 0 si está fuera).
 *  Esferas y cápsulas con su forma exacta; lo demás, con su caja. */
const dentro = (p: THREE.Vector3, m: THREE.Mesh, inv: THREE.Matrix4, esc: number) => {
  const l = p.clone().applyMatrix4(inv);
  const g = m.geometry as THREE.BufferGeometry & { parameters?: Record<string, number> };
  if (g.type === "SphereGeometry" && g.parameters) return Math.max(0, g.parameters.radius - l.length()) * esc;
  if (g.type === "CapsuleGeometry" && g.parameters) {
    const y = Math.max(-g.parameters.height / 2, Math.min(g.parameters.height / 2, l.y));
    return Math.max(0, g.parameters.radius - Math.hypot(l.x, l.y - y, l.z)) * esc;
  }
  const b = caja(m);
  if (l.x <= b.min.x || l.x >= b.max.x || l.y <= b.min.y || l.y >= b.max.y || l.z <= b.min.z || l.z >= b.max.z) return 0;
  return Math.min(l.x - b.min.x, b.max.x - l.x, l.y - b.min.y, b.max.y - l.y, l.z - b.min.z, b.max.z - l.z) * esc;
};
const deActor = (o: THREE.Object3D) => {
  for (let x: THREE.Object3D | null = o; x; x = x.parent) if (x.userData.actor) return true;
  return false;
};
const escala = (m: THREE.Object3D) => {
  const s = new THREE.Vector3();
  m.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
  return Math.min(s.x, s.y, s.z);
};

export const Revisor: React.FC<{ t: number; sujeto?: string; tipo?: string; subtitulos: boolean; llegando?: boolean; barrido?: boolean; nombrados?: string[]; sostiene?: string; foco?: { p: THREE.Vector3; tam: number; actor: boolean }; efectos?: boolean }> = ({ t, sujeto, tipo, subtitulos, nombrados = [], sostiene, llegando = false, barrido = false, foco, efectos = false }) => {
  const { scene, camera, gl } = useThree();
  const hecho = React.useRef(-1);
  useFrame(() => {
    // con `efectos` la imagen ya la ha pintado <Efectos /> (va antes); si no, se pinta la escena tal cual
    if (!efectos) gl.render(scene, camera);
    if (hecho.current === t) return;
    hecho.current = t;
    scene.updateMatrixWorld(true);
    const solidos: THREE.Mesh[] = [];
    const paredes: THREE.Mesh[] = [];
    const objetos: THREE.Mesh[] = [];
    const partes: { m: THREE.Mesh; actor: string; parte: string; falta: number }[] = [];
    const plantas: { p: THREE.Vector3; actor: string; falta: number }[] = [];
    const pisables: THREE.Mesh[] = [];
    scene.traverse((o) => {
      if (o.userData.planta) plantas.push({ p: o.getWorldPosition(new THREE.Vector3()), actor: o.parent?.userData.actor ?? "?", falta: o.userData.falta ?? 0 });
      if (!(o as THREE.Mesh).isMesh || !visible(o)) return;
      const m = o as THREE.Mesh;
      const u = m.userData;
      if (!u.parte && !(m.material as THREE.Material).transparent) pisables.push(m);
      // la etiqueta puede estar en la malla o en un grupo de encima (un cubo, una peana…)
      let et: THREE.Object3D | null = m;
      while (et && !et.userData.solido && !et.userData.objeto && !et.userData.pared && !et.userData.actor) et = et.parent;
      const eu = et?.userData ?? {};
      if (!u.parte && (eu.solido || eu.objeto || eu.pared) && !(m.material as THREE.Material).transparent) {
        m.userData = { ...u, solido: eu.solido, objeto: eu.objeto, pared: eu.pared };
        if (eu.solido) solidos.push(m);
        if (eu.pared) paredes.push(m);
        if (eu.objeto) objetos.push(m);
      }
      if (u.parte) {
        let a: THREE.Object3D | null = m;
        while (a && !a.userData.actor) a = a.parent;
        partes.push({ m, actor: a?.userData.actor ?? "?", parte: u.parte, falta: u.falta ?? 0 });
      }
    });
    const avisos: Aviso[] = [];
    const peor = new Map<string, Aviso>();
    const anota = (a: Aviso) => {
      const k = `${a.tipo}|${a.que}`;
      const ya = peor.get(k);
      if (!ya || (a.cm ?? a.pct ?? 0) > (ya.cm ?? ya.pct ?? 0)) peor.set(k, a);
    };
    // 0 · caras casi en el mismo plano (z-fighting → parpadeo): dos piezas cuyas caras se tocan
    // a <4 mm en un eje y se solapan en los otros dos. Incluye el decorado (la cama, la frazada,
    // los cojines): es donde más se cuela. Los suelos/paredes/fondos (>15 m) no son muebles.
    const cajas: { b: THREE.Box3; n: string; m: THREE.Mesh }[] = [];
    // planos GRANDES verticales (>15 m en algún eje, finos <15 cm): paredes, pero también
    // dinteles o trapezoides decorativos enormes. Se guardan como referencia: cualquier
    // pieza a ras de ellos es z-fighting. Los suelos (eje fino = y) quedan fuera.
    const grandes: { b: THREE.Box3; eje: "x" | "y" | "z"; planos: number[]; n: string; m: THREE.Mesh }[] = [];
    scene.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh || !visible(o)) return;
      const m = o as THREE.Mesh;
      if ((m.material as THREE.Material).transparent || m.userData.parte) return;
      if (m.geometry.type === "SphereGeometry" || m.userData.curva) return; // una bola o una fruta no tienen caras planas que parpadeen
      // los actores (sus planos de cartón incluidos) no son mobiliario: su choque lo mide
      // la pasada de «atraviesa», no la de caras coplanares
      let actor: THREE.Object3D | null = m;
      while (actor && !actor.userData.actor && !actor.userData.vfx) actor = actor.parent;
      if (actor) return;
      const b = new THREE.Box3().setFromObject(m);
      const s = b.getSize(new THREE.Vector3());
      if (Math.max(s.x, s.y, s.z) > 15) {
        const eje = (["x", "y", "z"] as const).reduce((a, c) => (s[c] < s[a] ? c : a));
        if (eje !== "y" && s[eje] < 0.15) {
          const p0 = b.min[eje], p1 = b.max[eje];
          const planos = p1 - p0 < 0.004 ? [p0] : [p0, p1];
          let et2: THREE.Object3D | null = m;
          while (et2 && !et2.userData.solido && !et2.userData.objeto && !et2.userData.pared) et2 = et2.parent;
          grandes.push({ b, eje, planos, n: (et2?.userData.solido ?? et2?.userData.objeto ?? et2?.userData.pared) || "plano", m });
        }
        return;
      }
      // migajas de VFX (destellos de firma, chispas): no son mobiliario, su cara no parpadea
      if (Math.max(s.x, s.y, s.z) < 0.12) return;
      let et: THREE.Object3D | null = m;
      while (et && !et.userData.solido && !et.userData.objeto && !et.userData.pared) et = et.parent;
      cajas.push({ b, n: (et?.userData.solido ?? et?.userData.objeto) || "pieza", m });
    });
    for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) {
      const A = cajas[i].b, B = cajas[j].b;
      for (const e of ["x", "y", "z"] as const) {
        if (Math.min(Math.abs(A.max[e] - B.min[e]), Math.abs(A.min[e] - B.max[e])) > 0.004) continue;
        const otros = (["x", "y", "z"] as const).filter((a) => a !== e);
        const solapa = otros.every((a) => Math.min(A.max[a], B.max[a]) - Math.max(A.min[a], B.min[a]) > 0.05);
        if (solapa) {
          const ca = A.getCenter(new THREE.Vector3()), cb = B.getCenter(new THREE.Vector3());
          const ruta = (mm: THREE.Mesh) => { const r: string[] = []; let o: THREE.Object3D | null = mm; while (o) { if (o.name) r.unshift(o.name); o = o.parent; } return r.join("/") || "?"; };
          anota({ tipo: "geometria", que: `«${cajas[i].n}» y «${cajas[j].n}» comparten plano @${ca.toArray().map((v) => v.toFixed(2))} / ${cb.toArray().map((v) => v.toFixed(2))} [${ruta(cajas[i].m)} | ${ruta(cajas[j].m)}]` });
        }
      }
    }
    // 0b · piezas a ras de un plano GRANDE (pared, dintel…): el contacto solo cuenta en
    // el eje fino del plano; en los otros dos basta solape de 5 cm
    for (const pa of grandes) {
      const otros = (["x", "y", "z"] as const).filter((a) => a !== pa.eje);
      for (const pl of pa.planos) {
        for (const c of cajas) {
          const toca = Math.min(Math.abs(c.b.min[pa.eje] - pl), Math.abs(c.b.max[pa.eje] - pl)) < 0.004;
          if (!toca) continue;
          const solapa = otros.every((a) => Math.min(c.b.max[a], pa.b.max[a]) - Math.max(c.b.min[a], pa.b.min[a]) > 0.05);
          if (solapa) {
            const ruta = (mm: THREE.Mesh) => { const r: string[] = []; let o: THREE.Object3D | null = mm; while (o) { if (o.name) r.unshift(o.name); o = o.parent; } return r.join("/") || "?"; };
            anota({ tipo: "geometria", que: `«${c.n}» a ras de «${pa.n}» @${c.b.getCenter(new THREE.Vector3()).toArray().map((v) => v.toFixed(2))} [${ruta(c.m)}]` });
          }
        }
      }
    }
    // 0c · plano grande contra plano grande en el MISMO eje (dos paredes sí, un suelo no:
    // el suelo es fino en y y las paredes en x/z, así que nunca comparten eje fino)
    for (let i = 0; i < grandes.length; i++) for (let j = i + 1; j < grandes.length; j++) {
      const A = grandes[i], B = grandes[j];
      if (A.eje !== B.eje) continue;
      const otros = (["x", "y", "z"] as const).filter((a) => a !== A.eje);
      const toca = A.planos.some((pa) => B.planos.some((pb) => Math.abs(pa - pb) < 0.004));
      if (!toca) continue;
      const solapa = otros.every((a) => Math.min(A.b.max[a], B.b.max[a]) - Math.max(A.b.min[a], B.b.min[a]) > 0.05);
      if (solapa)
        anota({ tipo: "geometria", que: `«${A.n}» y «${B.n}» comparten plano grande @${A.b.getCenter(new THREE.Vector3()).toArray().map((v) => v.toFixed(2))}` });
    }
    // 1a · personajes contra muebles (las manos pueden apoyarse: se les deja 4 cm)
    const inv = new Map<THREE.Mesh, THREE.Matrix4>();
    const invDe = (m: THREE.Mesh) => {
      let x = inv.get(m);
      if (!x) { x = m.matrixWorld.clone().invert(); inv.set(m, x); }
      return x;
    };
    for (const pa of partes) {
      const tol = pa.parte === "mano" ? 0.045 : pa.parte === "pie" ? 0.03 : 0.012;
      const pts = puntos(pa.m, pa.parte === "cabeza" || pa.parte === "cuerpo" ? 80 : 16);
      for (const so of solidos) {
        const iv = invDe(so), es = escala(so);
        let max = 0;
        for (const p of pts) max = Math.max(max, dentro(p, so, iv, es));
        if (max > tol) anota({ tipo: "atraviesa", que: `${pa.actor} (${pa.parte}) se mete en «${so.userData.solido}»`, cm: Math.round(max * 100) });
      }
    }
    // 1b · objetos que se mueven contra el cuerpo y la cabeza (no contra las manos que los sujetan)
    const cuerpos = partes.filter((p) => p.parte === "cuerpo" || p.parte === "cabeza");
    for (const ob of objetos) {
      const pts = puntos(ob, 24);
      for (const cu of cuerpos) {
        const iv = invDe(cu.m), es = escala(cu.m);
        let max = 0;
        let donde: THREE.Vector3 | null = null;
        for (const p of pts) { const x = dentro(p, cu.m, iv, es); if (x > max) { max = x; donde = p; } }
        if (max > 0.02) anota({ tipo: "atraviesa", que: `«${ob.userData.objeto}» pasa por el ${cu.parte} de ${cu.actor}` + (DEPURAR && donde ? ` @${donde.toArray().map((v) => v.toFixed(2))} cab@${new THREE.Vector3().setFromMatrixPosition(cu.m.matrixWorld).toArray().map((v) => v.toFixed(2))}` : ""), cm: Math.round(max * 100) });
      }
    }
    // 1c · manos que no llegan a lo que tocan (el brazo mide 0,68 m desde el hombro)
    for (const pa of partes) if (pa.parte === "mano" && pa.falta > 0.06) anota({ tipo: "mano", que: `la mano de ${pa.actor} no llega a donde la mandas`, cm: Math.round(pa.falta * 100) });
    // 1d · las patas: cada una que apoya tiene su suelo (o su cama, o su mueble) justo debajo
    for (const { p, actor, falta } of plantas) {
      if (p.distanceTo(camera.position) > 15) continue; // está en otra sala, que ahora no se dibuja
      if (falta > 0.03) anota({ tipo: "pata", que: `una pata de ${actor} no llega a donde pisa`, cm: Math.round(falta * 100) });
      const abajo = new THREE.Raycaster(p.clone().add(new THREE.Vector3(0, 0.15, 0)), new THREE.Vector3(0, -1, 0), 0, 3);
      const hay = abajo.intersectObjects(pisables, false).find((h) => !deActor(h.object));
      const hueco = hay ? hay.distance - 0.15 : 3;
      if (hueco > 0.035) anota({ tipo: "pata", que: `${actor} tiene una pata en el aire`, cm: Math.round(hueco * 100) });
      else if (hueco < -0.035) anota({ tipo: "pata", que: `${actor} tiene una pata hundida en lo que pisa`, cm: Math.round(-hueco * 100) });
    }
    // 2 · cámara dentro de un mueble o detrás de una pared
    const cam = camera.position.clone();
    for (const so of solidos) if (dentro(cam, so, invDe(so), escala(so)) > 0) anota({ tipo: "camara", que: `la cámara está dentro de «${so.userData.solido}»` });
    for (const pa of barrido ? [] : paredes) {
      const l = cam.clone().applyMatrix4(invDe(pa));
      const b = caja(pa);
      // (l.z > -12: las paredes de OTRAS salas, a 30 m, no cuentan)
      if (l.z < 0 && l.z > -12 && l.x > b.min.x && l.x < b.max.x && l.y > b.min.y && l.y < b.max.y) anota({ tipo: "camara", que: "la cámara está detrás de una pared" });
    }
    // 3 · la cara del sujeto del plano (no mientras la cámara viaja de un plano a otro)
    if (sujeto && !llegando) {
      const cabeza = partes.find((p) => p.actor === sujeto && p.parte === "cabeza");
      if (cabeza) {
        const c = new THREE.Vector3().setFromMatrixPosition(cabeza.m.matrixWorld);
        const r = 0.36 * escala(cabeza.m);
        const ndc = c.clone().project(camera);
        const dist = c.distanceTo(cam);
        const pc = camera as THREE.PerspectiveCamera;
        const ry = r / (dist * Math.tan(((pc.fov / 2) * Math.PI) / 180));
        const rx = ry / pc.aspect;
        if (ndc.z > 1) anota({ tipo: "encuadre", que: `la cámara no ve a ${sujeto} (lo tiene detrás)` });
        else {
          if (Math.abs(ndc.x) + rx > 1.02 || ndc.y + ry > 1.02 || ndc.y - ry < -1.02) anota({ tipo: "encuadre", que: `la cara de ${sujeto} se sale del cuadro` });
          if (subtitulos && ndc.y < SUBS[0] && ndc.y > SUBS[1]) anota({ tipo: "encuadre", que: `los subtítulos tapan la cara de ${sujeto}` });
          if (ry < 0.035 && tipo !== "general" && tipo !== "dron") anota({ tipo: "encuadre", que: `${sujeto} sale demasiado pequeño para un plano ${tipo}` });
          // ¿algo tapa la cara?
          const ray = new THREE.Raycaster(cam, c.clone().sub(cam).normalize(), 0.05, dist - r * 0.9);
          const tapan = [...solidos, ...paredes, ...objetos, ...partes.filter((p) => p.actor !== sujeto).map((p) => p.m)];
          const hit = ray.intersectObjects(tapan, false)[0];
          if (hit) {
            const u = hit.object.userData;
            anota({ tipo: "encuadre", que: `a ${sujeto} le tapa la cara ${u.solido ? `«${u.solido}»` : u.objeto ? `«${u.objeto}»` : u.pared ? "una pared" : "otro personaje"}` });
          }
        }
      }
    }
    // 3b · ninguna otra cabeza partida por el borde: ni la de quien nombra la frase ni la de quien da la cara
    for (const p of llegando ? [] : partes) {
      if (p.parte !== "cabeza" || p.actor === sujeto) continue;
      const c = new THREE.Vector3().setFromMatrixPosition(p.m.matrixWorld);
      const ndc = c.clone().project(camera);
      if (ndc.z > 1) continue;
      const r = 0.36 * escala(p.m), dist = c.distanceTo(cam), pc = camera as THREE.PerspectiveCamera;
      const ry = r / (dist * Math.tan(((pc.fov / 2) * Math.PI) / 180));
      const deFrente = new THREE.Vector3(0, 0, 1).transformDirection(p.m.matrixWorld).dot(cam.clone().sub(c).normalize()) > 0.2;
      const nombrada = nombrados.includes(p.actor);
      const por = caraCortada({ x: ndc.x, y: ndc.y, rx: ry / pc.aspect, ry, nombrada, deFrente, sostiene: p.actor === sostiene });
      if (!por) continue;
      const ray = new THREE.Raycaster(cam, c.clone().sub(cam).normalize(), 0.05, Math.max(0.06, dist - r));
      if (ray.intersectObjects([...solidos, ...paredes], false)[0]) continue;
      anota({ tipo: "encuadre", que: `el borde le corta la cabeza a ${p.actor} (por ${por})${nombrada ? ", justo cuando la frase lo nombra" : ""}` });
    }
    // 4 · si el plano es de un OBJETO: que se vea entero y que nada se ponga delante
    if (sujeto && foco && !foco.actor && !llegando) {
      const ndc = foco.p.clone().project(camera);
      const dist = foco.p.distanceTo(cam);
      if (ndc.z > 1 || Math.abs(ndc.x) > 0.9 || Math.abs(ndc.y) > 0.9) anota({ tipo: "encuadre", que: `«${sujeto}» no sale en el cuadro` });
      else {
        const ray = new THREE.Raycaster(cam, foco.p.clone().sub(cam).normalize(), 0.05, Math.max(0.06, dist - foco.tam * 0.7));
        const hit = ray.intersectObjects([...solidos, ...paredes, ...partes.map((p) => p.m)], false)[0];
        if (hit) {
          const u = hit.object.userData;
          let a: THREE.Object3D | null = hit.object;
          while (a && !a.userData.actor) a = a.parent;
          anota({ tipo: "encuadre", que: `a «${sujeto}» lo tapa ${u.solido ? `«${u.solido}»` : u.pared ? "una pared" : a ? `${a.userData.actor}` : "algo"}` });
        }
      }
    }
    // 5 · la imagen se quema (una luz demasiado fuerte o demasiado cerca) o sale casi negra
    const ctx = gl.getContext();
    const w = ctx.drawingBufferWidth, h = ctx.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4);
    ctx.readPixels(0, 0, w, h, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
    let n = 0, quemados = 0, suma = 0;
    for (let i = 0; i < px.length; i += 4 * 5) {
      const y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      suma += y;
      n++;
      if (y >= 248) quemados++;
    }
    const luz = { quemado: Math.round((quemados / n) * 100), media: Math.round(suma / n) };
    // se quema: mucho blanco puro, o algo de blanco puro en una imagen ya muy clara (calibrado con «La fregona» y «La tableta»)
    if (!llegando && (luz.quemado >= 10 || (luz.quemado >= 5 && luz.media >= 160))) anota({ tipo: "luz", que: "la imagen se quema", pct: luz.quemado });
    if (!llegando && luz.media < 18) anota({ tipo: "luz", que: "la imagen sale casi negra" });
    peor.forEach((a) => avisos.push(a));
    console.log("REVISION " + JSON.stringify({ t: Math.round(t * 100) / 100, sujeto, tipo, avisos, luz }));
  }, 3);
  return null;
};
