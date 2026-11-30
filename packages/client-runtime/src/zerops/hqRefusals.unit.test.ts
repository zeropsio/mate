import { expect, it } from "vite-plus/test";
import { hqRefusalWords } from "./hq/refusals.ts";

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | client_outdated: "This page → client_old: "This page
it("ZV372: A write HQ refuses as a page's of an older version (client_outdated) says to reload the page, and an invalid write HQ gives no reason for is named by its code; breaks: a person on an old page presses Try again forever, or any invalid write is told to reload", () => {
  expect(hqRefusalWords({ code: "invalid", reason: "client_outdated" })).toBe(
    "This page is from an older version of Mate. Reload it, then try again.",
  );
  expect(hqRefusalWords({ code: "invalid", reason: undefined })).toBe("HQ refused this (invalid).");
});
