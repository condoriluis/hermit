import type { V3 } from "../base";

/** Los 12 pupitres del aula, en 3 filas de 4 (la primera, la de delante): dónde se sienta quien lo usa, mirando a la pizarra
 *  (giro 3,14), y dónde se deja algo encima. Para llenar la clase: `PUPITRES.map((p, i) => ({ id: `nino${i}`, … }))`. */
export const PUPITRES: { asiento: V3; tablero: V3 }[] = [-4.4, -2.9, -1.4].flatMap((z) =>
  [-2.55, -0.85, 0.85, 2.55].map((x) => ({ asiento: [x, 0.06, z + 0.86] as V3, tablero: [x, 0.72, z - 0.1] as V3 })),
);
