import { expect, it } from "vite-plus/test";

import { firstAddress } from "./addressFirst.ts";
import { reviewAddresses } from "./draftAddress.ts";
import { isOpen } from "../data/projections/place/addressAnswers.ts";
import type { AddressPlace, Answers, AppAddress } from "./placeAddresses.ts";

/** An address of `place`; a Stage's or Production's is the one its people open (`frontDoor`). */
function address(host: string, place: AddressPlace, answers: Answers = "serves"): AppAddress {
  return {
    ...(place === "stage" || place === "production" ? { frontDoor: true as const } : {}),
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

// witness: packages/client-runtime/src/zerops/addressFirst.ts | doors.find(({ place }) => place === "stage") ?? → doors.find(({ place }) => place === "production") ??
it("ZV451: Opening Versions for an application prefers offered Stage, then Production, and opens no Mate's preview or Draft in their place.", () => {
  const from = { kind: "application" } as const;
  const production = address("sprig.example", "production", "unknown");
  const stage = address("stage.sprig.example", "stage");
  const emptyStage = address("empty.sprig.example", "stage", "empty");
  const preview = address("preview.sprig.example", "preview");
  const draft = address("draft.sprig.example", "draft");
  expect(firstAddress([production, emptyStage, stage, preview], from)?.host).toBe(stage.host);
  expect(firstAddress([production, emptyStage, preview], from)?.host).toBe(production.host);
  expect(firstAddress([preview, draft], from)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | place !== "stage" && place !== "production" && mate?.projectId === from.mateProjectId, → place !== "production" && mate?.projectId === from.mateProjectId,
it("ZV452: Opening Versions selects no address when nothing is offered.", () => {
  const from = { kind: "application" } as const;
  const empty = address("empty.sprig.example", "stage", "empty");
  const stopped = address("sprig.example", "production", "stopped");
  expect(firstAddress([empty, stopped], from)).toBeUndefined();
  expect(firstAddress([], from)).toBeUndefined();
  const mate = { projectId: "sprig-mate", name: "Sprig" };
  const conversation = { kind: "conversation", mateProjectId: mate.projectId } as const;
  const { frontDoor: _unmarked, ...api } = { ...address("api.sprig.example", "stage"), mate };
  expect(firstAddress([api], conversation)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | place !== "stage" && place !== "production" && mate?.projectId === from.mateProjectId, → place !== "stage" && place !== "production",
it("ZV-OWNMATE: With no Stage or Production to open, a conversation opens its own Mate's address and never a colleague's preview or Draft, and an application opens none; breaks: the Browser opens a colleague's Draft as the application's site", () => {
  const mate = { projectId: "sprig-mate", name: "Sprig" };
  const colleague = { projectId: "neighbor-mate", name: "Neighbor" };
  const theirs = { ...address("draft.neighbor.example", "draft"), mate: colleague };
  const theirPreview = { ...address("preview.neighbor.example", "preview"), mate: colleague };
  const own = { ...address("draft.sprig.example", "draft"), mate };
  const conversation = { kind: "conversation", mateProjectId: mate.projectId } as const;
  expect(firstAddress([theirs, theirPreview, own], conversation)?.host).toBe(own.host);
  expect(firstAddress([theirs, theirPreview], conversation)).toBeUndefined();
  expect(firstAddress([theirs, own], { kind: "application" })).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | const doors = openAddresses.filter(({ frontDoor }) => frontDoor === true); → const doors = openAddresses;
it("ZV-FRONTDOOR: An application opens at a Stage's or Production's address marked as where its people open it, and at no other part's: not while that address does not answer yet, and not where the place names no part; breaks: Stage's line and the Browser open the API while the shop builds", () => {
  const from = { kind: "application" } as const;
  const shop = address("shop.example", "production");
  const { frontDoor: _shop, ...api } = address("api.shop.example", "production");
  const building = { ...shop, state: "pending" as const, open: false, listed: false };
  expect(firstAddress([api, shop], from)?.host).toBe(shop.host);
  expect(firstAddress([api, building], from)).toBeUndefined();
  expect(firstAddress([api], from)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | live: openFrontDoor(addresses.filter(({ place }) => place === "production")), → live: addresses.find(({ open, place }) => open && place === "production"),
it("ZV-REVIEWLIVE: A change's review, once its work is live, opens Production at the address marked as where people open it, once it answers, and never at another part's; breaks: the change card's Open site opens the API server while the shop restarts", () => {
  const change = { mateProjectId: "shop-mate", number: 54 };
  const look = { draft: false };
  const shop = address("shop.example", "production");
  const { frontDoor: _unmarked, ...api } = address("api.shop.example", "production");
  const restarting = { ...shop, answers: "stopped" as const, open: false, listed: false };
  expect(reviewAddresses([api, shop], change, look).live?.host).toBe(shop.host);
  expect(reviewAddresses([api, restarting], change, look).live).toBeUndefined();
});
