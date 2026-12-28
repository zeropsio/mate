# Third-Party Notices

## Ghostty / libghostty-vt

The web terminal vendors a WebAssembly build of upstream `libghostty-vt` and uses its C ABI.

- Upstream project: <https://github.com/ghostty-org/ghostty>
- Vendored revision: the one in `native/libghostty-vt/VERSION`
- License: MIT, its full text in `native/libghostty-vt/LICENSE`

## vscode-icons

The custom file icon symbols in `src/pierre-icons.ts` are adapted from the
[`vscode-icons`](https://github.com/vscode-icons/vscode-icons) project.

Copyright (c) 2016 Roberto Huertas

Licensed under the MIT License. The full license text is available in the
upstream repository: <https://github.com/vscode-icons/vscode-icons/blob/master/LICENSE>.

## PathBool.js

Joined shapes on the design canvas compute their outline with the npm package
[`path-bool`](https://github.com/r-flash/PathBool.js), which carries its own copy of
[`gl-matrix`](https://github.com/toji/gl-matrix).

Copyright (c) 2024 Adam Platkevič (path-bool); Copyright (c) 2015-2025 Brandon Jones, Colin
MacKenzie IV (gl-matrix)

Both licensed under the MIT License; the full texts ship with each package.

## Doom engine

The game in `public/doom` runs on a WebAssembly build of doomgeneric with Chocolate Doom's music
player. It is a program of its own: separate files, fetched only once a person starts the game, in a
sandboxed frame that trades messages with Mate's page.

- Upstream projects: <https://github.com/ozkl/doomgeneric>, <https://github.com/chocolate-doom/chocolate-doom>
- Built revisions: the ones in `native/doom/VERSION`, by `scripts/build-doom.sh`
- License: GPL-2.0, its full text in `public/doom/LICENSE.txt`
- Changed here: `native/doom/engine.patch` (a finer picture, frames drawn between tics, the AI mode of
  `native/doom/ai.c`)
- Source of the shipped build: `public/doom/engine-source.bin`, a tar.gz served beside it

## Freedoom

The game's data, `public/doom/freedoom.bin`, is the first episode of Freedoom: Phase 1, cut from
the release named in `native/doom/VERSION`. It is changed: one door of the first level is a plain
wall (`native/doom/trim-wad.py`), the face in the bar below is drawn anew when the game starts, and
`native/doom/dress-wad.py` adds signs on the walls, the AI mode's characters and where they stand,
and the sounds of two of them from Freedoom: Phase 2 of the same release.

- Upstream project: <https://freedoom.github.io/>
- License: BSD-3-Clause, its full text in `public/doom/FREEDOOM-LICENSE.txt`; its authors in
  `public/doom/FREEDOOM-CREDITS.txt`
