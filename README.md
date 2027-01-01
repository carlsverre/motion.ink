# Pigment

A blank sheet that behaves like one: watercolor, alcohol ink and cold wax, simulated in the browser.
No framework. Vite builds it, Cloudflare serves it.

```sh
npm install
npm run dev       # on port 8000
npm run build     # into dist
npm run preview   # serves dist, on port 8000
npm test
npm run deploy    # builds and uploads with wrangler; not needed when Cloudflare builds from the repository
```

Cloudflare Workers Builds: build command `npm run build`, deploy command `npx wrangler deploy` (see `wrangler.jsonc`).
The name of the Worker there has to be `motion-ink`, as in that file.

One small toolbar: tools, size, color, gravity and the rest. There is no undo; scrape it off instead. Drag it by its grip, double click the grip to put it back.
Colors made with `+` stay on the palette. The painting is kept in the browser and comes back after a reload as it was, layer by layer and still wet.

| Key | | Key | |
| --- | --- | --- | --- |
| `1` ... `7` | watercolor, ink, clear alcohol, cold wax, scrape, air, tape | `d` | dry now |
| `[` `]`, wheel; `,` `.` | size; flow | `n` | new sheet |
| arrows, `0`, `g` | tilt the sheet, level it, gravity on or off | `s` | export PNG |
| `z` | last sheet back, after `n` | `l` | dark or light sheet |
| `v` | export the time-lapse | `r` | hardware or software rendering |

Gravity: drag the puck to tilt the sheet, click or tap it for off and on. On a phone or tablet, on means the paint follows how the
device is held (needs https; iOS asks for permission).

Cold wax goes on with a knife and stays put. A new color covers the last one. The scraper is a palette knife: it takes off
everything, wet or dry, pass by pass down to the sheet. Water beads on wax; alcohol dissolves it.

Masking tape: paint a strip on, its width is the brush size; a strip that is nearly straight becomes straight. Peel it off with the
button that takes the place of the color, or all at once from the menu (`t`). What is under it does not change at all (`node test/tape.mjs`).

Flow, under size, is kept per tool: water and pigment on the brush, how fast ink or alcohol runs, how long the wax on the knife lasts,
how much the scraper takes off. Clear alcohol has no color of its own: it pushes wet paint away, dissolves dried paint and melts wax.

Layers: fresh paint lies over the last dried coat, that over the one before it, and everything older is one hard ground. The scraper takes
the top one first and only a little of what is below (`test/layers.js`, `test/keep.mjs`).

Time-lapse: every sheet films itself, a frame per half second of moving paint (half as often after each 1200 frames), in the browser
and never uploaded. The menu exports it as an MP4. It needs WebCodecs with H.264; without that the menu does not offer it.

## How it works

Everything below is in `src/`, apart from the Rust in `soft/`.

- `sim.js` media constants, pigment optics, sheets. `gpu.js` + `shaders.js`: hardware renderer (WebGL 2, 32-bit float).
- `film.js`, `mp4.js`: the time-lapse, encoded as it happens and stored beside the painting, and the file around it.
- `cpu.js` + `soft/`: software renderer, the same equations in Rust, compiled to `soft.wasm` (`npm run wasm`), which is committed. Used when there is no graphics chip.
  A change to the physics has to be made in both `shaders.js` and `soft/src/lib.rs`.
- `main.js`: input, toolbar, loop. `tape.js`: masking tape. `store.js`: the kept painting (IndexedDB).
- If a renderer fails or the system takes its graphics context away, `main.js` starts a new one from the newest copy.

The film is a thin layer of fluid with gravity, tilt, surface tension, viscosity and surface tension gradients (Marangoni flow).
Pigment moves with a conservative, limited finite volume scheme. Watercolor soaks in, dries fastest at its rim, settles into
the tooth and lifts again. Colors are Kubelka-Munk absorption and scattering in three channels, so yellow over blue is green.

Simplifications: paint is one film over one settled layer, not a full 3D fluid; changing medium dries what is already on the sheet,
and so does a new wax color.

URL options: `?renderer=software|hardware`, `theme=light|dark`, `tool=watercolor|ink|wax`, `cells=<grid size>`, `fresh` (ignore the kept painting), `debug`.

Test bench without a browser: `node test/bench.mjs test/wax.js out.ppm`. Random abuse of the software renderer: `node test/fuzz.mjs`.
