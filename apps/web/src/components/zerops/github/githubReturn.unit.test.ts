import { originAskQuestion } from "@t3tools/shared/askWords";
import { expect, it } from "vite-plus/test";

import { namesOriginReturn, takeOriginReturn } from "./githubReturn";

// witness: apps/web/src/components/zerops/github/githubReturn.ts | return !originShown && origin !== null → return origin !== null
it("GHR-ORIGINRETURNROW: Back from GitHub, the row that asks about the repository the trip was for opens by itself, once; breaks: the person returns to a closed row and starts the trip again, or the row reopens after its sheet was shut", () => {
  const page = globalThis as { window?: unknown };
  const before = page.window;
  page.window = {
    location: {
      href: "https://mate.test/zerops?keep-on-github=github.com/acme/tea&github=connected",
    },
    history: { state: null, replaceState: () => {} },
  };
  const asked = originAskQuestion("https://github.com/Acme/Tea");
  expect([
    namesOriginReturn(originAskQuestion("https://github.com/acme/coffee")),
    namesOriginReturn(asked),
  ]).toEqual([false, true]);
  expect(takeOriginReturn("github.com/acme/tea")).toEqual({ github: "connected" });
  expect(namesOriginReturn(asked)).toBe(false);
  page.window = before;
});
