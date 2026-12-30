import { assert, it } from "@effect/vitest";

import { designFileCount, freeAssetName } from "./designFiles.ts";

// witness: apps/server/src/zerops/design/designFiles.ts | const stem = tail === null ? clean : `${clean}-${tail}`; → const stem = clean;
it("DG-LONGPICTURE: Two pictures of one long name put in at two Mates at once keep two names, each with its Mate's own tail; breaks: the shortened name loses the tail, both Mates write one file, and only one picture stays", () => {
  const long = "a wide photograph of the harbour in the early morning light with boats.png";
  const free = () => false;
  const one = freeAssetName(long, ".png", free, "ab12");
  const other = freeAssetName(long, ".png", free, "cd34");
  assert.notStrictEqual(one, other);
  assert.isTrue(one.endsWith("-ab12.png"));
});

// witness: apps/server/src/zerops/design/designFiles.ts |     (photoFileKind(file) === "tile" || ++count <= DESIGN_FILE_COUNT); →     ++count <= DESIGN_FILE_COUNT;
it("DG-PHOTOTILES: A photo's tiles do not count toward the files a design is read with, its flat pictures and every other file do; breaks: three edited photos push a design's own pages past what it is read with, and the pages stop opening", () => {
  const counts = designFileCount();
  for (let i = 0; i < 500; i++)
    assert.isTrue(counts(`assets/egret.photo/t-${i.toString(16).padStart(16, "0")}.png`));
  const read = Array.from({ length: 401 }, (_, i) =>
    counts(i === 0 ? "assets/egret.photo/egret-1.webp" : `screen-${i}.html`),
  );
  assert.strictEqual(read.filter(Boolean).length, 400);
  assert.isFalse(read.at(-1));
});
