import { assert, it } from "@effect/vitest";

import { freeAssetName } from "./designFiles.ts";

// witness: apps/server/src/zerops/design/designFiles.ts | const stem = tail === null ? clean : `${clean}-${tail}`; → const stem = clean;
it("DG-LONGPICTURE: Two pictures of one long name put in at two Mates at once keep two names, each with its Mate's own tail; breaks: the shortened name loses the tail, both Mates write one file, and only one picture stays", () => {
  const long = "a wide photograph of the harbour in the early morning light with boats.png";
  const free = () => false;
  const one = freeAssetName(long, ".png", free, "ab12");
  const other = freeAssetName(long, ".png", free, "cd34");
  assert.notStrictEqual(one, other);
  assert.isTrue(one.endsWith("-ab12.png"));
});
