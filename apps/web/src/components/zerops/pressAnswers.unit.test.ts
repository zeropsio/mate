import type { ProjectPress } from "@t3tools/client-runtime/data";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { StageMissing } from "./place/StageMissing";
import { RemovalRow } from "./place/RemovalRow";
import { ProductionRowView } from "./ProductionRow";
import { ProductionPageRowView } from "./project/ProductionPageRow";

const WHY = "The project is being renamed.";
const offered: ProjectPress = { kind: "offered" };
const held: ProjectPress = { kind: "held", why: WHY };
const absent: ProjectPress = { kind: "absent", why: "Only an Owner or Admin can." };
/** What stands in a drawing: its button, grey or not, and its reason. */
const drawn = (markup: string) => ({
  press: /<button[^>]*\sdisabled(=|\s|>)/.test(markup)
    ? "grey"
    : markup.includes("<button")
      ? "offered"
      : "none",
  why: markup.includes(WHY),
});

// witness: apps/web/src/components/zerops/place/StageMissing.tsx | press.kind === "absent" ? null → press.kind !== "offered" ? null
it("WEB-PRESS-STAGE-MISSING: The missing Stage draws Add a Stage as the one press answer says; breaks: the press vanishes while the project is renamed, or stands for a reader who can never use it", () => {
  const seat = (press: ProjectPress) =>
    drawn(renderToStaticMarkup(createElement(StageMissing, { press, onAdd: () => {} })));
  expect(seat(offered)).toEqual({ press: "offered", why: false });
  expect(seat(held)).toEqual({ press: "grey", why: true });
  expect(seat(absent)).toEqual({ press: "none", why: false });
});

// witness: apps/web/src/components/zerops/place/RemovalRow.tsx | if (press.kind === "absent" && stands === undefined && below === undefined) → if (press.kind !== "offered" && stands === undefined && below === undefined)
it("WEB-PRESS-REMOVAL: A Stage's and Production's Remove stands grey with its reason while something passing holds it, is gone where it is never the reader's, and gives its place to the removal once that runs; breaks: Remove vanishes with a dropped stream, or stands pressable on a place being removed", () => {
  const row = (press: ProjectPress, stands?: string) =>
    renderToStaticMarkup(
      createElement(RemovalRow, {
        title: "Remove Stage",
        line: "Its project goes too.",
        onAsk: () => {},
        press,
        stands,
      }),
    );
  expect(drawn(row(offered))).toEqual({ press: "offered", why: false });
  expect(drawn(row(held))).toEqual({ press: "grey", why: true });
  expect(row(absent)).toBe("");
  const going = row(held, "Removing the Stage");
  expect(drawn(going)).toEqual({ press: "none", why: false });
  expect(going).toContain("Removing the Stage");
});

// witness: apps/web/src/components/zerops/ProductionRow.tsx | press(WORDS.putLiveOpen, onOpen, true) → press(WORDS.putLiveOpen, onOpen)
it("WEB-PRESS-PUT-LIVE: Put live and Put live again stay in Production's row, grey with their reason, while something passing holds them; breaks: a person sees an empty row and cannot tell Put live is coming back", () => {
  for (const slot of [{ kind: "offer" } as const, { kind: "again", may: true } as const])
    for (const view of [ProductionRowView, ProductionPageRowView]) {
      const row = (why?: string) =>
        drawn(
          renderToStaticMarkup(
            createElement(view, {
              slot: why === undefined ? slot : { ...slot, held: why },
              onContinue: undefined,
              onOpen: () => {},
              onReview: () => {},
            }),
          ),
        );
      expect(row(WHY), `${slot.kind} ${view.name}`).toEqual({ press: "grey", why: true });
      expect(row(), `${slot.kind} ${view.name}`).toEqual({ press: "offered", why: false });
    }
});
