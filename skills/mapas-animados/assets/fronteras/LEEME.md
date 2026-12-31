# Las fronteras de otro tiempo y las zonas en disputa

Las licencias, los commits y lo que se cambió están en `LICENCIA.txt`. Los dos archivos los hace `convertir.py`.

- **`pasado.json.gz`**: 1.644 Estados, de 3400 a. C. a 2024, de
  [Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria) (CC BY 4.0). `{"q", "anillos", "estados"}`: cada
  Estado, sus tramos de años `[desde, hasta, polígonos]`; los polígonos son índices de `anillos`, en enteros que entre `q` son
  grados. Los nombres van en inglés: `python -I -B -X utf8 <skill>/components/pasado.py <palabra>` los busca. El que va entre
  paréntesis junta a varios (un imperio con lo que dependía de él).
- **`disputas.json.gz`**: 26 zonas en disputa hoy, de [Natural Earth](https://www.naturalearthdata.com) (dominio público), con su
  nombre en los dos idiomas.

**Pide atribución.** El estilo escribe el crédito en pantalla («Fronteras aproximadas: Cliopatria (CC BY 4.0)») y en
`FUENTES.md`, con el enlace y los cambios. En el texto de la publicación lo pone quien publica.

**Son aproximadas.** Un Estado antiguo no tenía una línea en el suelo, y los historiadores no coinciden en muchas. Antes de
contar una, compárala con otra fuente; si no cuadra, dibuja la tuya con `forma`.

**La lista de disputas no está completa.** Le faltan zonas (el Esequibo, por ejemplo) y no sigue un frente de guerra en
marcha; Borneo del Norte y el Alto Karabaj se quitaron porque la fuente no dice bien quién reclama o cambió después. Si la
historia pasa por una zona que hoy se pelea, mira una fuente al día y dilo en una `nota`.
