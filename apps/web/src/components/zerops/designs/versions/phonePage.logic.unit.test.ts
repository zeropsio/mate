import { expect, it } from "vite-plus/test";

import { ownChangeOf, phonePageOf, type PhonePage } from "./phonePage.logic";

const SCREENS = ["home.html", "home-phone.html", "order.html", "sign-in.html"];

// witness: apps/web/src/components/zerops/designs/versions/phonePage.logic.ts | if (input.part || input.width === null || → if (input.width === null ||
it("VER-PHONE-PAGE: A screen with a phone page beside it can have that page follow it, a wide screen with none can get one drawn when it is selected whole, and a phone page itself, a narrow screen or nothing in hand is offered neither.", () => {
  const table: ReadonlyArray<readonly [string | null, boolean, number | null, PhonePage | null]> = [
    ["home.html", false, 1440, { kind: "follow", screen: "home.html", pages: ["home-phone.html"] }],
    ["home.html", true, 1440, { kind: "follow", screen: "home.html", pages: ["home-phone.html"] }],
    ["home-phone.html", false, 390, null],
    ["order.html", false, 1440, { kind: "draw", screen: "order.html" }],
    ["order.html", true, 1440, null],
    ["sign-in.html", false, 390, null],
    ["order.html", false, null, null],
    [null, false, null, null],
  ];
  for (const [screen, part, width, page] of table) {
    expect(phonePageOf({ screen, part, width, screens: SCREENS, pages: new Set(SCREENS) })).toEqual(
      page,
    );
  }
});

// witness: apps/web/src/components/zerops/designs/versions/phonePage.logic.ts | (change) => change.by === "You" && change.files.some( → (change) => change.files.some(
it("VER-PHONE-CHANGED: The bar's offer goes by the person's own newest change of that screen: a Mate's change, or one of another screen, is not theirs to bring over.", () => {
  const changes = [
    { id: 1, by: "You", files: [{ file: "home.html" }] },
    { id: 2, by: "You", files: [{ file: "order.html" }] },
    { id: 3, by: "Juno", files: [{ file: "home.html" }] },
  ];
  expect(ownChangeOf(changes, "home.html")).toBe(1);
  expect(ownChangeOf(changes, "order.html")).toBe(2);
  expect(ownChangeOf(changes, "sign-in.html")).toBeNull();
});
