import type { Sala, V3 } from "../base";

/**
 * Catálogo · los DATOS de cada lugar, sin dibujar nada: su sala, los puntos a los que la cámara puede mirar y sus
 * letreros. Lo leen el motor, el Editor (los letreros se cambian ahí) y la comprobación del plan (`plan.py` de la skill).
 * La tabla para elegir, con la luz de cada uno y dónde se pone la gente, está en `LUGARES.md` de la skill.
 *
 * Un `punto` se usa como `sujeto` de un plano sin declararlo en la ficha; si la ficha declara uno con el mismo nombre,
 * manda el suyo. `tam` son los metros que se quieren ver.
 */
export type DatosLugar = {
  sala: Sala;
  puntos: Record<string, { p: V3; tam?: number; mira?: number }>;
  /** los letreros, en los dos idiomas: la ficha los cambia con `rotulos`, y el usuario, en el Editor */
  rotulos: Record<string, { es: string; en: string }>;
};

export const DATOS: Record<string, DatosLugar> = {
  dormitorio: { sala: "dormitorio", puntos: { cuarto: { p: [-0.6, 1.7, -5], tam: 5.5 }, ventana: { p: [-8.8, 3.1, -4.5], tam: 3, mira: 1.57 }, camita: { p: [-2.55, 0.15, -4.35], tam: 1.25 } }, rotulos: {} },
  oficina: { sala: "oficina", puntos: { cuarto: { p: [0.6, 1.7, -6], tam: 5.5 }, cuadro: { p: [-4.4, 2.5, -8.5], tam: 2.6 } }, rotulos: {} },
  barraca: { sala: "barraca", puntos: { cuarto: { p: [0, 1.7, -5], tam: 5.5 } }, rotulos: {} },
  almacen: { sala: "almacen", puntos: { cuarto: { p: [0, 1.7, -5.5], tam: 5.5 } }, rotulos: {} },
  costa: { sala: "calle", puntos: { cuarto: { p: [0, 1.7, -5.5], tam: 6 }, coche: { p: [0, 1, -5.5], tam: 5 } }, rotulos: {} },
  casaVigilante: {
    sala: "casaVigilante",
    puntos: { cuarto: { p: [0, 1.9, -6], tam: 5.6 }, botin: { p: [3.25, 0.35, -5.3], tam: 2.4 }, catre: { p: [-2.6, 0.8, -7.4], tam: 3.2 }, tele: { p: [-6.1, 1.2, -5.3], tam: 1.7, mira: 0.75 }, uniforme: { p: [0.6, 2.4, -8.3], tam: 2.2 }, llaves: { p: [5, 2.5, -8.4], tam: 2 } },
    rotulos: { placa: { es: "SEGURIDAD", en: "SECURITY" } },
  },
  avenida: {
    sala: "avenida",
    puntos: { calle: { p: [-2.5, 2.3, -6.4], tam: 6 }, cafe: { p: [-3.1, 2.1, -7.6], tam: 4 }, quiosco: { p: [4.5, 2, -7.6], tam: 3.8 }, semaforo: { p: [3.4, 3.1, -3.4], tam: 1.5 }, banco: { p: [-5.2, 0.8, -5.2], tam: 2.6 }, portal: { p: [1, 1.6, -8], tam: 3 } },
    rotulos: { cafe: { es: "CAFÉ CENTRAL", en: "CENTRAL CAFÉ" }, quiosco: { es: "PERIÓDICOS", en: "NEWSSTAND" } },
  },
  juzgado: {
    sala: "juzgado",
    puntos: { sala: { p: [0, 2.3, -6.6], tam: 6 }, estrado: { p: [0, 2, -6.9], tam: 4.4 }, mazo: { p: [0.85, 1.75, -6.8], tam: 0.8 }, emblema: { p: [0, 4.7, -8.4], tam: 2.6 }, tribuna: { p: [4.6, 1.2, -6.1], tam: 2.6 }, papeles: { p: [-2.9, 0.86, -3.95], tam: 1 } },
    rotulos: { sala: { es: "SALA PRIMERA", en: "COURTROOM ONE" } },
  },
  hospital: {
    sala: "hospital",
    puntos: { cuarto: { p: [0, 1.9, -6.6], tam: 5.8 }, cama: { p: [-1.6, 1.1, -6.7], tam: 3.2 }, monitor: { p: [0.05, 1.9, -7.9], tam: 1.3 }, gotero: { p: [-3.1, 2, -7.3], tam: 1.5 }, puerta: { p: [5.2, 2.1, -8.3], tam: 3.6 }, flores: { p: [1.3, 1.25, -7.9], tam: 1 } },
    rotulos: { puerta: { es: "URGENCIAS", en: "EMERGENCY" }, cama: { es: "12", en: "12" } },
  },
  cocina: {
    sala: "cocina",
    puntos: { cuarto: { p: [-0.6, 1.9, -6.4], tam: 5.8 }, mesa: { p: [-2.6, 0.95, -4.6], tam: 2.6 }, fogon: { p: [1.4, 1.3, -7.8], tam: 1.8 }, ventana: { p: [-1.6, 2.7, -8.3], tam: 3 }, nevera: { p: [4.3, 1.6, -7.5], tam: 3 }, pizarra: { p: [6.6, 2.7, -8.4], tam: 2.2 } },
    rotulos: { pizarra: { es: "COMPRAR\npan y leche", en: "TO BUY\nbread and milk" } },
  },
  escuela: {
    sala: "escuela",
    puntos: { aula: { p: [0, 1.9, -6], tam: 6 }, pizarra: { p: [0, 2.7, -8.3], tam: 5 }, pupitres: { p: [0, 0.8, -2.8], tam: 6.8 }, globo: { p: [-4, 1.15, -6.5], tam: 0.9 }, reloj: { p: [0, 4.95, -8.4], tam: 1.3 }, dibujos: { p: [5.8, 3, -8.4], tam: 2.8 } },
    rotulos: { pizarra: { es: "Hoy: examen", en: "Today: exam" } },
  },
  despacho: {
    sala: "despacho",
    puntos: { oficina: { p: [0.4, 1.9, -6.4], tam: 6 }, ventanal: { p: [-3.6, 3, -8.4], tam: 5 }, mesa: { p: [-1.2, 1.1, -6.4], tam: 2.6 }, pizarra: { p: [5.6, 2.9, -8.3], tam: 3.2 }, pantallas: { p: [4.2, 1.25, -5], tam: 2.4 }, cafe: { p: [-2.05, 0.95, -6.3], tam: 0.6 } },
    rotulos: { pizarra: { es: "Plan del mes", en: "Plan of the month" } },
  },
  tienda: {
    sala: "tienda",
    puntos: { tienda: { p: [-1.4, 1.9, -6.2], tam: 6 }, estantes: { p: [-2.9, 2, -8], tam: 3.8 }, mostrador: { p: [2.6, 1.1, -5], tam: 2.8 }, caja: { p: [3.4, 1.35, -5.1], tam: 1.1 }, fruta: { p: [-4.1, 0.9, -5.4], tam: 2.8 }, bebidas: { p: [5.3, 1.8, -7.7], tam: 3.2 } },
    rotulos: { oferta: { es: "OFERTA", en: "SALE" }, bebidas: { es: "BEBIDAS", en: "DRINKS" }, fruta: { es: "FRUTA", en: "FRUIT" } },
  },
  carretera: {
    sala: "carretera",
    puntos: { carretera: { p: [0, 2.2, -7], tam: 6 }, coche: { p: [1.75, 1, -6], tam: 3 }, faros: { p: [1.75, 0.8, -5.3], tam: 1.8 }, luna: { p: [-3.4, 7, -30], tam: 9 }, senal: { p: [-4.3, 2.2, -5.5], tam: 2.4 }, lejos: { p: [0, 2.4, -16], tam: 7 } },
    rotulos: { senal: { es: "VALLE ALTO\n2 km", en: "HIGH VALLEY\n2 miles" } },
  },
};
