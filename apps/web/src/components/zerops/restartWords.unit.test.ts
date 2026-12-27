import { expect, it } from "vite-plus/test";

import { restartFailureWords } from "./vault/readerRestarts";

// witness: apps/web/src/components/zerops/vault/readerRestarts.ts | restart.state === "unknown" → restart.state === "asking"
it("MN-RESTARTUNSURE: A restart whose end nobody can say is not called failed; breaks: the Vault says an app didn't restart while it did", () => {
  expect(restartFailureWords("app", undefined)).toBeNull();
  expect(
    (["failed", "unknown"] as const).map((state) =>
      restartFailureWords("app", { state, failure: "Zerops did not say how it ended." }),
    ),
  ).toEqual([
    "app didn't restart: Zerops did not say how it ended",
    "app's restart: Zerops did not say how it ended",
  ]);
});
