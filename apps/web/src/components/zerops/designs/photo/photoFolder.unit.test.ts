import { expect, it } from "vite-plus/test";

import { photoPlaceOf, standInFor, withoutState } from "./photoFile.logic";
import {
  doneSends,
  nextState,
  readState,
  startingFrom,
  stateIn,
  withState,
  type PhotoState,
} from "./photoFolder.logic";

const hex = (s: string) => Uint8Array.from(s.match(/../gu)!, (b) => parseInt(b, 16));
// A 2 × 1 picture as cwebp writes it, lossy (`VP8 `) and lossless (`VP8L`).
const LOSSY = hex(
  "524946463e000000574542505650382032000000d001009d012a0200010000c01225a00274ba01f80003b000feda26ffeef37ed3d7b4f5fd4cfff8ca9f203fe32a7fc5cc0000",
);
const LOSSLESS = hex(
  "524946461e000000574542505650384c110000002f010000000750b22257a6ff8188e87f0000",
);

const layer = {
  name: "egret cut out",
  visible: true,
  opacity: 1,
  blend: "normal",
  x: 251,
  y: 179,
  w: 1575,
  h: 1039,
  sx: 0.8,
  sy: 0.8,
  turn: 4,
  clip: false,
  maskOff: false,
};
const STATE: PhotoState = {
  w: 1920,
  h: 1280,
  layers: [
    {
      ...layer,
      name: "sky",
      x: 0,
      y: 0,
      w: 1920,
      h: 1280,
      sx: 1,
      sy: 1,
      turn: 0,
      source: "assets/sky.jpg",
      tiles: [{ col: 1, row: 0, file: "assets/sky.photo/t-aa.png" }],
    },
    {
      ...layer,
      tiles: [{ col: 0, row: 0, file: "assets/sky.photo/t-bb.png" }],
      mask: [{ col: 1, row: 1, file: "assets/sky.photo/t-cc.png" }],
    },
    {
      ...layer,
      name: "Curves",
      x: 0,
      y: 0,
      w: 1920,
      h: 1280,
      sx: 1,
      sy: 1,
      turn: 0,
      clip: true,
      adjust: {
        kind: "curves",
        points: [
          [0, 0],
          [0.75, 0.67],
          [1, 1],
        ],
      },
      tiles: [],
    },
  ],
};

// witness: apps/web/src/components/zerops/designs/photo/photoFile.logic.ts | if (flat) return { folder: flat[1]!, state: Number(flat[3]) }; → if (flat) return { folder: flat[1]!, state: null };
it("PHO-PLACE: A page's picture names the photo it is: a plain picture of the design opens as a new photo in a folder of its own name, a photo's flat picture opens the state its number says, anything else is no photo; breaks: a photo opened again starts from its flat picture and its layers are lost", () => {
  expect(photoPlaceOf("assets/egret.jpg")).toEqual({ folder: "assets/egret.photo", state: null });
  expect(photoPlaceOf("assets/egret.photo/egret-3.webp")).toEqual({
    folder: "assets/egret.photo",
    state: 3,
  });
  expect(photoPlaceOf("assets/egret.photo/t-aa.png")).toBeNull();
  expect(photoPlaceOf("https://example.com/egret.jpg")).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/photo/photoFolder.logic.ts | return top + 1; → return top;
it("PHO-NEXT: A Done writes the state after the highest its photo's folder holds, never a number a state has, and another photo's states do not count; breaks: a second Done overwrites the first, and an undo or History brings back a picture that is no longer the one it showed", () => {
  const files = [
    "assets/egret.photo/egret-1.webp",
    "assets/egret.photo/egret-3.webp",
    "assets/sky.photo/sky-9.webp",
    "assets/egret.jpg",
  ];
  expect(nextState("assets/egret.photo", files)).toBe(4);
  expect(nextState("assets/heron.photo", files)).toBe(1);
});

// witness: apps/web/src/components/zerops/designs/photo/photoFolder.logic.ts | (file) => !had.has(file) && !folderHas(file) → (file) => !folderHas(file)
it("PHO-SENDS: Done sends only the tiles its photo did not hold when it was opened and its folder does not hold, one after another, and its flat picture last; breaks: every Done sends every tile again into the design's history, or the page points at a flat picture whose tiles have not arrived", () => {
  const opened: PhotoState = { ...STATE, layers: STATE.layers.slice(0, 1) };
  const inFolder = new Set(["assets/sky.photo/t-cc.png"]);
  expect(
    doneSends(opened, STATE, "assets/sky.photo/sky-2.webp", (file) => inFolder.has(file)),
  ).toEqual(["assets/sky.photo/t-bb.png", "assets/sky.photo/sky-2.webp"]);
});

// witness: apps/web/src/components/zerops/designs/photo/photoFolder.logic.ts | putU32(out, 4, length - 8); → putU32(out, 4, length);
it("PHO-INSIDE: A flat picture carries its photo's state inside itself and stays a WebP file as the container says (its length counted, its size said), lossy or lossless; a picture without a state reads as none; breaks: browsers refuse the page's picture, or the folder holds a text that travels with the design's pages", () => {
  for (const webp of [LOSSY, LOSSLESS]) {
    const flat = withState(webp, STATE)!;
    const view = new DataView(flat.buffer);
    expect(String.fromCharCode(...flat.subarray(0, 4))).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(flat.length - 8);
    expect(String.fromCharCode(...flat.subarray(12, 16))).toBe("VP8X");
    expect([
      view.getUint8(24) | (view.getUint8(25) << 8),
      view.getUint8(27) | (view.getUint8(28) << 8),
    ]).toEqual([1, 0]);
    expect(stateIn(flat)).toEqual(STATE);
    expect(stateIn(webp)).toBeNull();
  }
});

// witness: apps/web/src/components/zerops/designs/photo/photoFolder.logic.ts | { ...layer, source: names.get(layer.source) ?? layer.source } → layer
it("PHO-BROUGHT: A photo brought to another project starts from its original by the name it got there, its layers and tiles as they were; breaks: the picture shows, and Edit photo opens on nothing: its original is not in this design", () => {
  const named = new Map([[STATE.layers[0]!.source!, "assets/egret-k2.jpg"]]);
  const brought = stateIn(startingFrom(withState(LOSSY, STATE)!, named));
  expect(brought).toEqual({
    ...STATE,
    layers: [{ ...STATE.layers[0], source: "assets/egret-k2.jpg" }, ...STATE.layers.slice(1)],
  });
  expect(startingFrom(LOSSY, named)).toBe(LOSSY);
});

// witness: apps/web/src/components/zerops/designs/photo/photoFolder.logic.ts | if (adjust === null || tiles === null || mask === null) return null; → if (tiles === null || mask === null) return null;
it("PHO-WHOLE: A state that is not whole (a layer of light of a kind the editor does not have, a tile outside its layer, a layer without its size) is refused as a whole, never opened half; breaks: a damaged state opens as a photo missing its layers, and the next Done writes that over the picture", () => {
  const json = JSON.parse(JSON.stringify(STATE)) as { layers: Array<Record<string, unknown>> };
  expect(readState(json)).toEqual(STATE);
  const unknownLight = structuredClone(json);
  unknownLight.layers[2]!["adjust"] = { kind: "vibrance", amount: 0.4 };
  expect(readState(unknownLight)).toBeNull();
  const tileOutside = structuredClone(json);
  tileOutside.layers[1]!["tiles"] = [{ col: 2, row: 0, file: "assets/sky.photo/t-bb.png" }];
  expect(readState(tileOutside)).toBeNull();
  const noSize = structuredClone(json);
  delete noSize.layers[0]!["w"];
  expect(readState(noSize)).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/photo/photoFile.logic.ts | let kept = chunks.filter((c) => c.name !== STATE_CHUNK); → let kept = chunks;
it("PHO-OUT: A photo's flat picture leaves the design (a link, a folder, an export) without its state, byte for byte as its encoder wrote it, lossy or lossless, so every browser draws it as before; another picture leaves as it is; breaks: a public link carries a person's layer names and settings inside its pictures", () => {
  for (const webp of [LOSSY, LOSSLESS]) {
    const out = withoutState(withState(webp, STATE)!);
    expect([...out]).toEqual([...webp]);
    expect(stateIn(out)).toBeNull();
    expect(withoutState(webp)).toBe(webp);
  }
});

// witness: apps/web/src/components/zerops/designs/photo/photoFile.logic.ts | return older?.file ?? source; → return null;
it("PHO-STANDIN: A photo's state a page names before this Mate holds it is drawn as the newest older state of the same photo held, else as the picture it was made of; another photo's states, another file or a photo with nothing here draws nothing; breaks: a colleague's picture goes blank for a minute after another's Done", () => {
  const held = [
    "assets/egret.jpg",
    "assets/egret.photo/egret-1.webp",
    "assets/egret.photo/egret-2.webp",
    "assets/egret.photo/t-00aa.png",
    "assets/heron.photo/heron-5.webp",
  ];
  expect(standInFor("assets/egret.photo/egret-4.webp", held)).toBe(
    "assets/egret.photo/egret-2.webp",
  );
  expect(standInFor("assets/egret.photo/egret-2.webp", held.slice(0, 2))).toBe(
    "assets/egret.photo/egret-1.webp",
  );
  expect(standInFor("assets/egret.photo/egret-1.webp", ["assets/egret.jpg"])).toBe(
    "assets/egret.jpg",
  );
  expect(
    standInFor("assets/egret.photo/egret-1.webp", ["assets/heron.photo/heron-5.webp"]),
  ).toBeNull();
  expect(standInFor("assets/fern.png", held)).toBeNull();
});
