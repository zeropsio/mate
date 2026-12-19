import { expect, it } from "@effect/vitest";

import { downloadContentDisposition } from "./assets/downloadDisposition.ts";

// witness: apps/server/src/assets/downloadDisposition.ts | const asciiFallback = sanitized.replace(/[^\u0020-\u007e]|%(?=[0-9a-f]{2})/gi, "_"); → const asciiFallback = sanitized.replace(/[^\u0020-\u007e]/g, "_");
it("AW-PERCENTNAME: A downloaded file whose name holds a percent escape such as `%20` is saved under its exact name: the plain fallback name holds no escape a browser would decode, and the exact name goes in `filename*`; a `%` before no escape stays as it is; breaks: `build%20notes.txt` downloads as `build notes.txt`", () => {
  expect(downloadContentDisposition("build%20notes.txt")).toBe(
    "attachment; filename=\"build_20notes.txt\"; filename*=UTF-8''build%2520notes.txt",
  );
  expect(downloadContentDisposition("50% complete.txt")).toBe(
    'attachment; filename="50% complete.txt"',
  );
});
