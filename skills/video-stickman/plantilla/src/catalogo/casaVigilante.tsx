import React from "react";
import { V3 } from "../base";
import { Dormitorio, DestelloResuelto } from "./dormitorio";
import { Cristal, Figurita, Vasija } from "./antiguedades";

/**
 * Catálogo · casa del ladrón: el dormitorio de noche (mismas medidas verificadas) con el botín
 * escondido en el suelo, a la derecha de la cama, sobre una manta oscura.
 *   BOTIN.centro = [3.2, 0, -5.3] (la manta, radio 1,2) · BOTIN.cristal = [3.0, 0.018, -4.55]
 * La cama ocupa x -2,25…1,45, z -7,55…-5,25: el botín queda libre de ella.
 * Momentos (ficha.momentos): `registro` = el cristal brilla desde ahí (antes, apagado).
 */

export const BOTIN = {
  centro: [3.2, 0, -5.3] as V3,
  cristal: [3.0, 0.018, -4.55] as V3,
};

export const CasaVigilante: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos, momentos = {} }) => {
  const registro = momentos.registro ?? -1;
  const y = 0.018; // lo que apoya en la manta va hundido 4 mm en ella
  return (
    <group>
      <Dormitorio t={t} destellos={destellos} />
      {/* la manta del botín, separada 2 cm del suelo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[BOTIN.centro[0], 0.022, BOTIN.centro[2]]} receiveShadow>
        <circleGeometry args={[1.2, 28]} />
        <meshStandardMaterial color={0x3a2a3a} roughness={0.95} />
      </mesh>
      <Vasija p={[2.55, y, -5.75]} alto={0.6} forma={0} rot={0.4} color={0xb8673e} />
      <Vasija p={[3.3, y, -5.95]} alto={0.5} forma={1} rot={1.2} color={0xa85a34} />
      <Vasija p={[3.95, y, -5.4]} alto={0.42} forma={0} rot={2.1} color={0xc0703f} />
      <Vasija p={[2.75, y, -4.95]} alto={0.3} forma={2} rot={0.3} color={0x9a5530} />
      <Figurita p={[3.55, y, -4.75]} alto={0.3} rot={-0.3} />
      <Figurita p={[3.85, y, -4.9]} alto={0.26} rot={0.2} />
      <Figurita p={[3.35, y, -4.55]} alto={0.22} rot={0.5} />
      <Cristal p={BOTIN.cristal} ver={1.3} luz={t >= registro} />
    </group>
  );
};
