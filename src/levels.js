// Chaque niveau : 8 colonnes, 6 rangées au plus.
//   1-4  pile d'aliens (hauteur)        #  blindé (indestructible, sauf par une mine)
//   *    mine (souffle les 8 voisins)   g  fantôme (traversable quand il est translucide)
//   .    vide
// elev : angle de la caméra au-dessus de l'horizon (90 = vue de dessus, 9 = rasante).
//        Il varie fort d'un niveau à l'autre : le joueur voit l'horizon dès le niveau 2.
// sway : balancement latéral de la caméra, en degrés
// boss : { hp, color } remplace la formation par un boss (le plan reste vide, il largue ses sbires) ;
//        color est sa teinte avant qu'il n'enrage (il vire alors au rouge)
// colors : top/hor = ciel, f1/f2 = damier du sol, a/b = dégradé des aliens, accent = rails

export const LEVELS = [
  {
    name: 'FIRST CONTACT',
    elev: 62, sway: 0, song: 0, speed: 14,
    colors: { top: 0x29366f, hor: 0x41a6f6, f1: 0x3b5dc9, f2: 0x29366f, a: 0xffcd75, b: 0xef7d57, accent: 0xf4f4f4 },
    map: [
      '........',
      '.111111.',
      '.111111.',
      '..1111..',
    ],
  },
  {
    name: 'DESCENT',
    elev: 30, sway: 3, song: 1, speed: 14.5,
    colors: { top: 0x1a1c2c, hor: 0x257179, f1: 0x257179, f2: 0x1a1c2c, a: 0xa7f070, b: 0x38b764, accent: 0x73eff7 },
    map: [
      '.122221.',
      '.1*11*1.',
      '..1111..',
    ],
  },
  {
    name: 'THE OVERLORD',
    elev: 52, sway: 2, song: 2, speed: 15,
    boss: { hp: 14, color: 0x73eff7 },
    colors: { top: 0x1a1c2c, hor: 0x5d275d, f1: 0x5d275d, f2: 0x1a1c2c, a: 0xa7f070, b: 0x38b764, accent: 0xb13e53 },
    map: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ],
  },
  {
    name: 'PHANTOMS',
    elev: 50, sway: 2, song: 0, speed: 15,
    colors: { top: 0x5d275d, hor: 0xef7d57, f1: 0xb13e53, f2: 0x5d275d, a: 0xffcd75, b: 0xf4f4f4, accent: 0xffcd75 },
    map: [
      'g.gggg.g',
      '.111111.',
      'g1*11*1g',
      '..2222..',
    ],
  },
  {
    name: 'LOW ORBIT',
    elev: 17, sway: 5, song: 2, speed: 15.5,
    colors: { top: 0x1a1c2c, hor: 0x3b5dc9, f1: 0x333c57, f2: 0x1a1c2c, a: 0x73eff7, b: 0x41a6f6, accent: 0xa7f070 },
    map: [
      '2.2222.2',
      '.111111.',
      '.#.**.#.',
      '..1111..',
    ],
  },
  {
    name: 'FORTRESS',
    elev: 44, sway: 3, song: 1, speed: 16,
    colors: { top: 0x29366f, hor: 0xb13e53, f1: 0x5d275d, f2: 0x29366f, a: 0xffcd75, b: 0xb13e53, accent: 0xffcd75 },
    map: [
      '.111111.',
      '12222221',
      '12#..#21',
      '1*3..3*1',
      '12222221',
      '.111111.',
    ],
  },
  {
    name: 'SKYLINE',
    elev: 24, sway: 4, song: 2, speed: 16.5,
    colors: { top: 0x1a1c2c, hor: 0x38b764, f1: 0x257179, f2: 0x1a1c2c, a: 0xf4f4f4, b: 0xa7f070, accent: 0xa7f070 },
    map: [
      '2.4.3.2.',
      '.3.4.2.4',
      '........',
      '11111111',
      '.#....#.',
    ],
  },
  {
    name: 'DIAMOND',
    elev: 13, sway: 5, song: 0, speed: 17,
    colors: { top: 0x1a1c2c, hor: 0x5d275d, f1: 0x5d275d, f2: 0x1a1c2c, a: 0xef7d57, b: 0xb13e53, accent: 0xffcd75 },
    map: [
      '...22...',
      '..2332..',
      '.23**32.',
      '..2332..',
      '...22...',
    ],
  },
  {
    name: 'GHOST WALL',
    elev: 38, sway: 6, song: 1, speed: 17.5,
    colors: { top: 0x333c57, hor: 0x94b0c2, f1: 0x566c86, f2: 0x333c57, a: 0xf4f4f4, b: 0x73eff7, accent: 0x41a6f6 },
    map: [
      'gggggggg',
      '#.#..#.#',
      '22*22*22',
      '........',
      '11111111',
    ],
  },
  {
    name: 'HORIZON',
    elev: 11, sway: 7, song: 2, speed: 18,
    colors: { top: 0x1a1c2c, hor: 0xb13e53, f1: 0xb13e53, f2: 0x1a1c2c, a: 0xffcd75, b: 0xef7d57, accent: 0xf4f4f4 },
    map: [
      '12121212',
      '21212121',
      '#......#',
      '.3*33*3.',
      '1#1##1#1',
    ],
  },
  {
    name: 'FLATLINE',
    elev: 9, sway: 8, song: 2, speed: 18.5,
    colors: { top: 0x000000, hor: 0x29366f, f1: 0x333c57, f2: 0x1a1c2c, a: 0xf4f4f4, b: 0x94b0c2, accent: 0xb13e53 },
    map: [
      '44444444',
      '*......*',
      'gggggggg',
      '.#.##.#.',
      '22*22*22',
      '11111111',
    ],
  },
  {
    name: 'THE EMPEROR',
    elev: 34, sway: 4, song: 2, speed: 17.5,
    boss: { hp: 28, color: 0xa7f070 },
    colors: { top: 0x000000, hor: 0xb13e53, f1: 0xb13e53, f2: 0x1a1c2c, a: 0xffcd75, b: 0xef7d57, accent: 0xffcd75 },
    map: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ],
  },
];
