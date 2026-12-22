import { ThreadId, type AssetResource } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { stillImage } from "./assetUrls";

const file = (path: string): AssetResource => ({
  _tag: "workspace-file",
  threadId: ThreadId.make("thread-1"),
  path,
});

// witness: apps/web/src/assets/assetUrls.ts | isKeptPicturePath(resource.path) || → false ||
it("IM-SHOT-REREAD: A picture an answer shows by its Mate's id (/var/www/shot-3) is read as the account's pictures are, asked again after a failed read, as one shown by its file is; a name that only looks like an id is not; breaks: one lost request leaves an answer with an empty room where its picture was", () => {
  expect(stillImage(file("/var/www/shot-3"))).toBe(true);
  expect(stillImage(file("/var/www/weatherpool-2/shot-12"))).toBe(true);
  expect(stillImage(file("/var/www/home.png"))).toBe(true);
  expect(stillImage(file("/var/www/shot-03"))).toBe(false);
  expect(stillImage(file("/var/www/shot-3/notes"))).toBe(false);
});
