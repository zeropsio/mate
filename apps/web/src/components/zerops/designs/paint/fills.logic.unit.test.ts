import { expect, it } from "vite-plus/test";

import { readFills, writeFills } from "./fills.logic";

// witness: apps/web/src/components/zerops/designs/paint/fills.logic.ts | if (last?.fill.kind === "mesh" && last.blend === blend) { → if (last?.fill.kind === "mesh" && last.blend !== blend) {
it("PNT-FILLMESH: Colour points next to each other read as one mesh fill, a gradient after them as its own layer, and they write back as they were", () => {
  const image = [
    "radial-gradient(at 20% 30%, rgb(255, 0, 0) 0%, rgba(0, 0, 0, 0) 60%)",
    "radial-gradient(at 80% 20%, rgb(0, 0, 255) 0%, rgba(0, 0, 0, 0) 55%)",
    "linear-gradient(90deg, rgb(255, 255, 255) 0%, rgb(0, 0, 0) 100%)",
  ].join(", ");
  const layers = readFills({
    image,
    size: "auto",
    position: "0% 0%",
    repeat: "repeat",
    blend: "normal",
  });
  expect(layers.map((layer) => layer.fill.kind)).toEqual(["mesh", "gradient"]);
  expect(layers[0]?.fill).toEqual({
    kind: "mesh",
    points: [
      { x: 20, y: 30, color: "rgb(255, 0, 0)", reach: 60 },
      { x: 80, y: 20, color: "rgb(0, 0, 255)", reach: 55 },
    ],
  });
  expect(writeFills(layers)["background-image"]).toBe(
    [
      "radial-gradient(at 20% 30%, rgb(255, 0, 0) 0%, transparent 60%)",
      "radial-gradient(at 80% 20%, rgb(0, 0, 255) 0%, transparent 55%)",
      "linear-gradient(90deg, rgb(255, 255, 255) 0%, rgb(0, 0, 0) 100%)",
    ].join(", "),
  );
});

// witness: apps/web/src/components/zerops/designs/paint/fills.logic.ts | : repeat.startsWith("no-repeat") → : !repeat.startsWith("no-repeat")
it("PNT-FILLPICTURE: A picture layer keeps its fit, place and tile from the lists at its own index, and a list of defaults is not written", () => {
  const layers = readFills({
    image: 'linear-gradient(red, red), url("assets/hero.png"), url(assets/dots.png)',
    size: "auto, cover, 24px",
    position: "0% 0%, 30% 70%, 0% 0%",
    repeat: "repeat, no-repeat, repeat",
    blend: "normal, multiply, normal",
  });
  expect(layers.map((layer) => [layer.fill.kind, layer.blend])).toEqual([
    ["solid", "normal"],
    ["picture", "multiply"],
    ["picture", "normal"],
  ]);
  expect(layers[1]?.fill).toMatchObject({ fit: "cover", position: { x: 30, y: 70 } });
  expect(layers[2]?.fill).toMatchObject({ fit: "tile", tile: 24 });
  const plain = writeFills([layers[0]!]);
  expect([plain["background-size"], plain["background-blend-mode"]]).toEqual([null, null]);
});
