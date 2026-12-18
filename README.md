# 404 Breaker

A brick breaker lost in space, built with [three.js](https://threejs.org). It is made to be the game on your
"page not found" page: the whole thing builds into a single `404.html` file.

![The title screen: a giant 404 floating in space](docs/title.jpg)

Chunky pixels, an 8-bit soundtrack synthesised in the browser, and a camera that drops from a top-down view to
almost ground level as the stages go by.

| | | |
| :-: | :-: | :-: |
| ![Stage 8: multi-ball, lasers and a barrier under a ringed planet](docs/stage-08.jpg) | ![The Emperor, the green final boss, in a storm of balls](docs/boss.jpg) | ![Stage 5, almost at ground level](docs/stage-05.jpg) |
| Multi-ball, lasers and a barrier on stage 8 | The Emperor waits at the end | By stage 5 the camera skims the track |
| ![A countdown before the arena rolls over](docs/countdown.jpg) | ![The arena tilting into a barrel roll, fireballs in flight](docs/barrel-roll.jpg) | ![Stage 1, seen from above](docs/stage-01.jpg) |
| Caught a bad capsule: three seconds to brace… | …then the whole arena does a barrel roll | It all starts with a classic top-down view |

## Play

- **Move**: mouse, touch or arrow keys (`A` `D` `W` `S` work too). The ship follows the pointer sideways and,
  more lazily, up and down the track.
- **Launch**: click, `Space` or `Enter`.
- **Pause**: `P` or `Esc`. **Sound**: `M`. **Change stage**: `N` / `B`, or the arrows next to the stage number.

Break every alien to clear a stage. Catch the capsules they drop: most help (multi-ball, laser, wide ship,
shield…), some do not (the track flips, the ship shrinks, the whole arena does a barrel roll after a countdown).
Running into an alien costs a life. Twelve stages, two bosses.

## Develop

```bash
npm install
npm run dev
```

## Build

```bash
npm run build       # regular build in dist/
npm run build:404   # everything in one file: dist-404/404.html
```

## Use it as your 404 page

`npm run build:404` produces `dist-404/404.html`: scripts, styles and font are inlined, so the page works from
any URL without loading anything else. It weighs about 650 KB (180 KB gzipped).

Drop the file where your host expects the error page:

- **GitHub Pages, Netlify, Cloudflare Pages, Vercel (static)**: put `404.html` at the root of the published folder.
- **nginx**: `error_page 404 /404.html;`
- **Apache**: `ErrorDocument 404 /404.html`

The title, pause and game over screens show a `< BACK TO HOME` link pointing to `/`. Change its `href` in
`index.html` if your home page lives elsewhere.

## Project layout

| File            | What it holds                                                   |
| --------------- | --------------------------------------------------------------- |
| `index.html`    | The page and the HUD markup                                     |
| `src/main.js`   | The game: scene, sprites, physics, bonuses, bosses, camera, loop |
| `src/levels.js` | The twelve stages: layout, camera angle, colours                |
| `src/audio.js`  | The chiptune sequencer and sound effects (Web Audio)            |
| `src/style.css` | The interface                                                   |
| `vite.config.js`| The build, including the single-file `404.html` mode            |

Code comments are in French.

## Credits

- [three.js](https://threejs.org), MIT License
- Font [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) by CodeMan38, SIL Open Font License 1.1
- Colours from the [Sweetie 16](https://lospec.com/palette-list/sweetie-16) palette by GrafxKid

## License

[MIT](LICENSE) © [Jay Salvat](https://jaysalvat.com). Keep the copyright notice when you reuse the code; the
single-file build carries it in its header.
