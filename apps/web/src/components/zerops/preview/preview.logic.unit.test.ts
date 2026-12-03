import type { AppAddress } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";

import { previewAddressSearch, previewWindowLocation } from "~/zerops/previewWindowLocation";
import { previewWidth } from "~/zerops/previewWidth";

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

// witness: apps/web/src/components/zerops/preview/preview.logic.ts | const workPlace = phase === "draft" || phase === "preview" ? phase : undefined; → const workPlace = phase;
it("PF7: The Mate bar marks an open accepted copy Working on with newer work and Checked without it, and keeps the copy in its serving place after merge.", () => {
  const [, accepted] = overviewStandingLiterals.author;
  const merged = overviewStandingLiterals.empty[0]!;
  for (const [change, release, place] of [
    [{ ...accepted, ...standingLiterals.newerWorkReader }, undefined, "draft"],
    [{ ...accepted, ...standingLiterals.mergeableReader }, undefined, "preview"],
    [merged, "merged", "preview"],
    [merged, "live", "preview"],
  ] as const) {
    const copy = { ...preview, change: { repo: change.repo, number: change.number } };
    const mark = placeSwitcherView([copy, stage, production], copy.host, false, {
      change,
      release,
    });
    expect(mark).toMatchObject({
      kind: "segments",
      places: [
        { place, kind: "choice", address: copy, selected: copy },
        { place: "stage", kind: "choice", address: stage, selected: undefined },
        { place: "production", kind: "choice", address: production, selected: undefined },
      ],
    });
  }
});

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
it("PF3: The place switcher keeps the ladder order, shows a label for the only place and checks the address shown even below the reader's own work.", () => {
  const stopped = { ...preview, answers: "stopped" } as const;
  expect(placeSwitcherView([], undefined, false)).toEqual({ kind: "empty" });
  expect(placeSwitcherView([production, stopped], production.host, false)).toMatchObject({
    kind: "label",
    place: "production",
  });
  const cases = [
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
    const view = placeSwitcherView(addresses, host, false);
    expect(view.kind).toBe("segments");
    if (view.kind !== "segments") continue;
    const segments = view.places.map(({ place, kind, rows, selected }) => {
      const segment = [place, kind, selected !== undefined, rows.map(({ host }) => host)];
      return kind === "menu" ? [...segment, selected?.host] : segment;
    });
    expect(segments).toEqual(expected);
  }
});

// witness: apps/web/src/components/zerops/preview/preview.logic.ts | ...previewWindowLocation(groupId, host, search, work, search.w), → ...previewWindowLocation(groupId, host, search, work),
it("PF4: A place switch replaces the preview entry, keeps the width and opening conversation, and takes its work reference from the new place.", () => {
  const origin = {
    from: "conversation",
    mateProjectId: "shop-mate",
    conversationId: "thread-7",
  } as const;
  const search = previewAddressSearch({ ...origin, ...work, at: draft.host, w: "phone" });
  expect(previewPlaceLocation("shop", stage, search)).toMatchObject({
    to: "/view/$groupId",
    params: { groupId: "shop" },
    replace: true,
  });
  expect(previewPlaceLocation("shop", stage, search).search).toEqual({
    ...origin,
    at: stage.host,
    w: "phone",
  });
  expect(previewPlaceLocation("shop", draft, search).search).toEqual({
    ...origin,
    at: draft.host,
    ...work,
    w: "phone",
  });
  expect(
    previewPlaceLocation("shop", stage, previewAddressSearch({ w: "desktop" })).search,
  ).toEqual({
    from: "application",
    at: stage.host,
    w: "desktop",
  });
  expect(previewAddressSearch({ w: "toString" })).toEqual({ from: "application" });
});

// witness: apps/web/src/zerops/previewWidth.ts | const width = PREVIEW_WIDTHS[choice].width ?? room; → const width = Math.min(PREVIEW_WIDTHS[choice].width ?? room, room);
it("PF5: A fixed preview keeps its chosen page width and scales down only when the room is smaller. Fit fills the room.", () => {
  const cases = [
    { choice: "fit", room: 820, width: 820, scale: 1 },
    { choice: "fit", room: 0, width: 0, scale: 1 },
    { choice: "phone", room: 820, width: 390, scale: 1 },
    { choice: "phone", room: 195, width: 390, scale: 0.5 },
    { choice: "tablet", room: 820, width: 820, scale: 1 },
    { choice: "laptop", room: 1600, width: 1280, scale: 1 },
    { choice: "desktop", room: 1440, width: 1920, scale: 0.75 },
    { choice: "desktop", room: 2400, width: 1920, scale: 1 },
  ] as const;
  for (const { choice, room, width, scale } of cases) {
    expect(previewWidth(choice, room)).toEqual({ width, scale });
  }
});

// witness: apps/web/src/components/zerops/preview/preview.logic.ts | current: places.find(({ selected }) => selected !== undefined), → current: places[0],
it("PF6: At sheet widths one list names every available place and identifies the place serving the page.", () => {
  const view = placeSwitcherView([production, draft, preview, otherDraft, stage], stage.host, true);
  expect(view.kind).toBe("list");
  if (view.kind !== "list") return;
  expect(view.current?.selected?.host).toBe(stage.host);
  expect(view.places.flatMap(({ rows }) => rows.map(({ host }) => host))).toEqual([
    draft.host,
    otherDraft.host,
    preview.host,
    stage.host,
    production.host,
  ]);
  expect(placeSwitcherView([production], production.host, true).kind).toBe("label");
});
