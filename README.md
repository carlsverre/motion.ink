# Pigment

A blank sheet that behaves like one: watercolor, poured acrylic and alcohol ink, simulated in the browser.
No framework, no build for the page. Serve the folder with `python3 serve.py` or any static server.

Bring the pointer to a corner. On touch, press in the corner, slide to a control and lift; or tap the corner, then tap controls. With a keyboard, press Tab.
Bottom left: colors. Bottom right: tools, size, tilt. Top right: undo, dry, export, dark sheet, new sheet, renderer.

| Key | | Key | |
| --- | --- | --- | --- |
| `1` `2` `3` `4` | brush, pour, ink, air | `d` | dry now |
| `c` | another Sanzo Wada combination | `n` | new sheet |
| `[` `]`, wheel | size | `s` | export PNG |
| arrows, `0` | tilt the sheet, level it | `l` | dark or light sheet |
| `Ctrl Z` | undo, four steps | `r` | hardware or software rendering |

## How it works

- `sim.js` media constants, pigment optics, sheets and undo. `gpu.js` + `shaders.js`: hardware renderer (WebGL 2, 32-bit float).
- `cpu.js` + `soft/`: software renderer, the same equations in Rust, compiled to `soft.wasm` (`./build.sh`). Used when there is no graphics chip.
  A change to the physics has to be made in both `shaders.js` and `soft/src/lib.rs`.
- `cup.js`: the pouring cup. `main.js`: input and controls. `wada.js`: color data, see its header for source and license.

The film is a thin layer of fluid with gravity, tilt, surface tension, viscosity and surface tension gradients (Marangoni flow).
Pigment moves with a conservative, limited finite volume scheme. Watercolor soaks in, dries fastest at its rim, settles into
the tooth and lifts again. Colors are Kubelka-Munk absorption and scattering in three channels, so yellow over blue is green.

Simplifications: paint is one film over one settled layer, not a full 3D fluid; in a pour the lower layer copies the surface with a
delay, so acrylic color is not strictly conserved; changing medium dries what is already on the sheet.

URL options: `?renderer=software|hardware`, `theme=light|dark`, `tool=watercolor|acrylic|ink`, `combo=1..348`, `cells=<grid size>`.

Test bench without a browser: `node test/bench.mjs test/pour.js out.ppm`.
