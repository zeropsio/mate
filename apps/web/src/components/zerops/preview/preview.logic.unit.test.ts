import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { previewWindowLocation } from "~/zerops/previewWindowLocation";

import { lookTarget, pictureState } from "./preview.logic";

const production = {
  key: "shop.example",
  host: "shop.example",
  url: "https://shop.example",
  place: "production",
  kind: "production",
  answers: "serves",
  tab: "Live",
  line: ["Live"],
  versionKey: undefined,
} satisfies AppAddress;
const work = { repository: "stores/web", number: 12 };

// witness: apps/web/src/components/zerops/preview/preview.logic.ts | : { host, work: { repository: change.repo, number: change.number } }; → : { host, work: { repository: change.repo, number: change.number + 1 } };
it("PF1: A look keeps the selected host and the change reference when the address belongs to work", () => {
  const live = lookTarget(production);
  expect(live).toEqual({ host: "shop.example" });
  expect(previewWindowLocation("shop", live.host, undefined, live.work)).toEqual({
    to: "/view/$groupId",
    params: { groupId: "shop" },
    search: { from: "application", at: "shop.example" },
  });
  expect(
    lookTarget({ host: "preview.example", change: { repo: "stores/web", number: 12 } }),
  ).toEqual({ host: "preview.example", work });
  expect(lookTarget(work)).toEqual({ work });
});

// witness: apps/web/src/components/zerops/preview/preview.logic.ts | if (open) return { kind: loaded ? "ready" : "loading", address }; → if (open) return { kind: loaded ? "loading" : "ready", address };
it("PF2: The picture follows the address and run verdict and reveals the serving page after it loads", () => {
  const stopped = { ...production, place: "preview", kind: "preview", answers: "stopped" } as const;
  const empty = { ...stopped, answers: "empty" } as const;
  const failure = { kind: "did-not-start", reason: "The build failed.", start: true } as const;
  const cases = [
    { input: [undefined, false], state: { kind: "no-address" } },
    { input: [production, false], state: { kind: "loading", address: production } },
    { input: [production, true], state: { kind: "ready", address: production } },
    {
      input: [undefined, true, { kind: "running", target: production }],
      state: { kind: "ready", address: production },
    },
    { input: [stopped, true], state: { kind: "stopped", address: stopped } },
    { input: [empty, false], state: { kind: "empty", address: empty } },
    {
      input: [stopped, false, { kind: "stopped", start: true }],
      state: { kind: "start-and-open", address: stopped },
    },
    { input: [stopped, false, failure], state: { ...failure, address: stopped } },
    {
      input: [undefined, false, { kind: "stopped", start: true }],
      state: { kind: "start-and-open", address: undefined },
    },
  ] satisfies ReadonlyArray<{
    input: Parameters<typeof pictureState>;
    state: ReturnType<typeof pictureState>;
  }>;
  for (const {
    input: [address, loaded, work],
    state,
  } of cases) {
    expect(pictureState(address, loaded, work)).toEqual(state);
  }
});
