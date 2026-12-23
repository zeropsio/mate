import { expect, it } from "vite-plus/test";

import { missingValues, stageLacksOf, stageLacksState } from "./stageLacks.ts";

const gap = (key: string, readers: ReadonlyArray<string>) => ({
  id: `shared:${key}`,
  key,
  scope: "shared",
  holder: null,
  readers,
});

// witness: packages/client-runtime/src/zerops/stageLacks.ts | keys.length > 2 → keys.length > 9
it("STAGE-LACKS-WORDS: What a Stage lacks names each key and every service that reads it, once each; past two keys the first and how many more; none missing is nothing to say; breaks: a row's line runs past its place, or a Stage with every value reads as missing one", () => {
  expect(missingValues([gap("SMTP_KEY", ["web"])])).toBe("SMTP_KEY, read by web");
  expect(missingValues([gap("A", ["web"]), gap("B", ["web", "api"])])).toBe(
    "A and B, read by web and api",
  );
  expect(missingValues([gap("A", ["web"]), gap("B", ["web"]), gap("C", ["web"])])).toBe(
    "A and 2 more, read by web",
  );
  expect(stageLacksOf([], true)).toBeUndefined();
  expect(
    [1, 2].map((count) =>
      stageLacksState({
        missing: [gap("A", []), gap("B", [])].slice(0, count),
        restarting: false,
      }),
    ),
  ).toEqual(["Missing a value", "Missing values"]);
});
