import { expect, it } from "vite-plus/test";

import { firstAddress, placeAddress } from "./addressFirst.ts";
import { isOpen } from "../data/projections/place/addressAnswers.ts";
import type { AddressPlace, Answers, AppAddress } from "./placeAddresses.ts";

function address(host: string, place: AddressPlace, answers: Answers = "serves"): AppAddress {
  return {
    key: host,
    host,
    url: `https://${host}`,
    place,
    kind: place,
    state: "live",
    answers,
    open: isOpen({ place, state: "live", answers }),
    listed: isOpen({ place, state: "live", answers }),
    tab: host,
    line: [host],
    versionKey: undefined,
  };
}

// witness: packages/client-runtime/src/zerops/addressFirst.ts | if (from.kind === "panel") return addressAt(openAddresses, from.host); → if (from.kind === "panel") return openAddresses[0];
it("ZV449: Opening Versions from the side panel opens only the offered address shown there.", () => {
  const production = address("sprig.example", "production");
  const panel = address("dev.sprig.example", "draft");
  const empty = address("empty.sprig.example", "preview", "empty");
  const list = [production, panel, empty];
  expect(firstAddress(list, { kind: "panel", host: panel.host })?.host).toBe(panel.host);
  expect(firstAddress(list, { kind: "panel", host: empty.host })).toBeUndefined();
  expect(firstAddress(list, { kind: "panel", host: "missing.sprig.example" })).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | (address) => address.kind === "preview" && address.mate?.projectId === mateProjectId, → (address) => address.kind === "preview",
it("ZV450: Opening Versions in a conversation prefers its Draft, then its Mate's Preview before the application default.", () => {
  const mate = { projectId: "sprig-mate", name: "Sprig" };
  const production = address("sprig.example", "production");
  const otherPreview = {
    ...address("preview.neighbor.example", "preview"),
    mate: { projectId: "neighbor-mate", name: "Neighbor" },
  };
  const preview = { ...address("preview.sprig.example", "preview"), mate };
  const otherDraft = { ...address("other-draft.sprig.example", "draft"), mate };
  const draft = { ...address("draft.sprig.example", "draft"), mate };
  const conversation = { kind: "conversation", mateProjectId: mate.projectId } as const;
  const work = { ...conversation, draftHost: draft.host };
  const shared = [production, otherPreview];

  expect(firstAddress([...shared, preview, otherDraft, draft], work)?.host).toBe(draft.host);
  expect(
    firstAddress(
      [...shared, preview, otherDraft, { ...draft, answers: "empty", open: false }],
      work,
    )?.host,
  ).toBe(preview.host);
  expect(
    firstAddress([...shared, preview, otherDraft], {
      ...conversation,
      draftHost: otherPreview.host,
    })?.host,
  ).toBe(preview.host);
  expect(
    firstAddress(
      [...shared, { ...preview, answers: "stopped", open: false }, otherDraft],
      conversation,
    )?.host,
  ).toBe(production.host);
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | placeAddress(list.filter((address) => address.place === "stage")) ?? → placeAddress(list.filter((address) => address.place === "production")) ??
it("ZV451: Opening Versions for an application prefers offered Stage, then Production, then the first offered address in bar order.", () => {
  const from = { kind: "application" } as const;
  const production = address("sprig.example", "production", "unknown");
  const stage = address("stage.sprig.example", "stage");
  const emptyStage = address("empty.sprig.example", "stage", "empty");
  const preview = address("preview.sprig.example", "preview");
  const draft = address("draft.sprig.example", "draft");
  expect(firstAddress([production, emptyStage, stage, preview], from)?.host).toBe(stage.host);
  expect(firstAddress([production, emptyStage, preview], from)?.host).toBe(production.host);
  expect(firstAddress([preview, draft], from)?.host).toBe(preview.host);
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | openAddresses[0] → list[0]
it("ZV452: Opening Versions selects no address when nothing is offered.", () => {
  const from = { kind: "application" } as const;
  const empty = address("empty.sprig.example", "stage", "empty");
  const stopped = address("sprig.example", "production", "stopped");
  expect(firstAddress([empty, stopped], from)).toBeUndefined();
  expect(firstAddress([], from)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts |   return list.find(({ open }) => open); →   return list.findLast(({ open }) => open);
it("ZV-PLACE-ADDRESS: A place is named at its first open address in its project's order, the one Open site opens and a release's Live step names, never the part that opened last; breaks: the release sheet's Live step names one address and Open site another, or the name follows whichever part finished last", () => {
  // In its order, as `applicationPlaces` lists it; api's not open yet, mailpit opened last.
  const list = [
    address("api-9000.fernwood.example", "production", "empty"),
    address("app.fernwood.example", "production"),
    address("mailpit.fernwood.example", "production"),
  ];
  const live = placeAddress(list);
  expect(live?.host).toBe("app.fernwood.example");
  expect(firstAddress(list, { kind: "application" })).toBe(live);
});
