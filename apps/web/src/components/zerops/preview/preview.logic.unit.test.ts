import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { previewWindowLocation } from "~/zerops/previewWindowLocation";

import { lookTarget, pictureState, placeSwitcherView, previewPlaceLocation } from "./preview.logic";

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
const stage = {
  ...production,
  key: "stage.example",
  host: "stage.example",
  place: "stage",
  kind: "stage",
} as const;
const preview = {
  ...production,
  key: "check.example",
  host: "check.example",
  place: "preview",
  kind: "preview",
} as const;
const draft = {
  ...production,
  key: "mine.example",
  host: "mine.example",
  place: "draft",
  kind: "draft",
  change: { repo: work.repository, number: work.number },
} as const;
const otherDraft = {
  ...draft,
  key: "other.example",
  host: "other.example",
  change: { ...draft.change, number: 18 },
};
const thirdDraft = {
  ...draft,
  key: "team.example",
  host: "team.example",
  change: { ...draft.change, number: 23 },
};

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

// witness: apps/web/src/components/zerops/preview/preview.logic.ts | const selected = rows.find(({ host }) => host === currentHost); → const selected = rows[0];
it("PF+1: The place switcher keeps the ladder order, shows a label for the only place and checks the address shown even below the reader's own work.", () => {
  const stopped = { ...preview, answers: "stopped" } as const;
  const cases = [
    { addresses: [], host: undefined, expected: [] },
    {
      addresses: [production, stopped],
      host: production.host,
      expected: [["production", "label", true, []]],
    },
    {
      addresses: [production, draft, stage, preview],
      host: stage.host,
      expected: [
        ["draft", "choice", false, [draft.host]],
        ["preview", "choice", false, [preview.host]],
        ["stage", "choice", true, [stage.host]],
        ["production", "choice", false, [production.host]],
      ],
    },
    {
      addresses: [draft, otherDraft, thirdDraft, production],
      host: otherDraft.host,
      expected: [
        ["draft", "menu", true, [draft.host, otherDraft.host, thirdDraft.host], otherDraft.host],
        ["production", "choice", false, [production.host]],
      ],
    },
    {
      addresses: [production],
      host: undefined,
      expected: [["production", "choice", false, [production.host]]],
    },
  ];
  for (const { addresses, host, expected } of cases) {
    const segments = placeSwitcherView(addresses, host).map((segment) => {
      const { place, kind, current } = segment;
      if (kind === "menu")
        return [place, kind, current, segment.rows.map(({ host }) => host), segment.selected?.host];
      return [place, kind, current, kind === "choice" ? [segment.address.host] : []];
    });
    expect(segments).toEqual(expected);
  }
});

// witness: apps/web/src/components/zerops/preview/preview.logic.ts | return { ...previewWindowLocation(groupId, host, source, work), replace: true } as const; → return { ...previewWindowLocation(groupId, host, source, work), replace: false } as const;
it("PF+2: A place switch replaces the preview entry, keeps the opening conversation and takes its work reference from the new place.", () => {
  const origin = {
    from: "conversation",
    mateProjectId: "shop-mate",
    conversationId: "thread-7",
  } as const;
  const source = { ...origin, ...work, at: draft.host };
  expect(previewPlaceLocation("shop", stage, source)).toMatchObject({
    to: "/view/$groupId",
    params: { groupId: "shop" },
    replace: true,
  });
  expect(previewPlaceLocation("shop", stage, source).search).toEqual({ ...origin, at: stage.host });
  expect(previewPlaceLocation("shop", draft, source).search).toEqual({
    ...origin,
    at: draft.host,
    ...work,
  });
});
