// Quien viaja por una ruta, en trazos sobre una caja de 24 (los dibuja `pinta.ts` en su chapa). Todos miran a la derecha:
// si va hacia el otro lado, se le da la vuelta. Este archivo no importa nada.
export const ICONOS: Record<string, string[]> = {
  barco: ["M3 15.5h18l-2.6 4.5H6z", "M11.5 15.5V3.5", "M11.5 4.5c4.5 1.5 6 4.5 6 8h-6", "M11.5 6.5c-2.8 1.2-4.2 3.2-4.6 6h4.6"],
  avion: ["M3 12.8l5.4-1.2L13.6 4h2.2l-2.2 7 4.6-.6 2-1.9h1.6l-1.3 3.5 1.3 3.5h-1.6l-2-1.9-4.6-.6 2.2 7h-2.2l-5.2-7.6z"],
  tren: ["M3 16.5V6h8v4.5h6.5c2 0 3.5 1.6 3.5 3.5v2.5z", "M14 10.5V6.5h3", "M5.5 9h3", "M7 19.2a1.6 1.6 0 1 0 0-.1z", "M14.5 19.2a1.6 1.6 0 1 0 0-.1z"],
  camion: ["M2.5 16.5V6.5h11v10z", "M13.5 9.5h4l4 4v3h-8z", "M6 18.8a1.7 1.7 0 1 0 0-.1z", "M15.5 18.8a1.7 1.7 0 1 0 0-.1z"],
  caballo: ["M4 20v-6.5c0-2 1.4-3.5 3.5-3.5h5l3.2-5.5.6 1.8 4.2 2.7-1 2.2-3.2-.4-1.3 4.2V20", "M8 20v-4.5h4.5V20", "M4 13c-1.2.6-1.6 1.8-1.5 3.5"],
  caravana: ["M4 20v-6c0-1.6 1-2.6 2.4-2.8C7 8.6 8 7.5 9.2 7.5s2 1.2 2.6 3.2h1.4c1.5 0 2.3-1 2.3-2.5V6c0-1 .7-1.7 1.7-1.7h3.3v2.2h-2v3.7c0 2.6-1.4 4.3-3.5 4.6V20", "M8 20v-4.5h3.5V20"],
  pie: ["M12.5 5.2a1.6 1.6 0 1 0 0-.1z", "M12 9l-1.2 5 3.4 2.6V21", "M10.8 14l-3.3 7", "M12 9l-3.8 2.2-.7 3", "M12.2 9.2l2.4 2.6 3 .6"],
};
