// Estudio Stickman (YT 36, 2 dic 2026): entrada aparte, no depende del Root.tsx general.
// Render: npm run render
import React from "react";
import { Composition, registerRoot } from "remotion";
import { Video, DUR } from "./Video";
import { FPS, W, H } from "./base";
import { LAMINAS_GENTE, Personajes } from "./Personajes";
import { Animales, LAMINAS } from "./Laminas";

const Root: React.FC = () =>
  React.createElement(
    React.Fragment,
    null,
    React.createElement(Composition, { id: "Video", component: Video, durationInFrames: DUR, fps: FPS, width: W, height: H }),
    // ficha de personajes: npm run ficha (todos por los cuatro lados, las caras y las posturas)
    React.createElement(Composition, { id: "Personajes", component: Personajes, durationInFrames: LAMINAS_GENTE, fps: FPS, width: 1920, height: 1080 }),
    // el perro y el gato: npm run animales (los cuatro lados junto a la gente, pelajes, posturas, caras, siluetas y el paso)
    React.createElement(Composition, { id: "Animales", component: Animales, durationInFrames: LAMINAS, fps: FPS, width: 1920, height: 1080 }),
  );
registerRoot(Root);
