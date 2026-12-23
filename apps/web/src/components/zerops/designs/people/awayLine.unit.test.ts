import { expect, it } from "vite-plus/test";

import { awayLine } from "./awayLine";

const ada = { kind: "person", id: "ada", name: "Ada" };
const juno = { kind: "mate", id: "p-juno", name: "Juno" };
const names: Record<string, string> = { "home.html": "Home", "cart.html": "Cart" };

// witness: apps/web/src/components/zerops/designs/people/awayLine.ts | if (save.at <= since || designFileKind(save.file) !== "screen") continue; → if (designFileKind(save.file) !== "screen") continue;
it("PPL-AWAY: On return a person is told once which screens were saved since they last left and by whom, those taken away apart; their own saves, other files and a first visit say nothing", () => {
  const since = "2026-12-23T08:00:00.000Z";
  const nameOf = (file: string) => names[file] ?? null;
  expect(
    awayLine({
      since,
      viewer: "mira",
      nameOf,
      last: [
        { file: "home.html", at: "2026-12-23T09:00:00.000Z", by: [ada, juno] },
        { file: "cart.html", at: "2026-12-23T07:00:00.000Z", by: [ada] },
        { file: "gift.html", at: "2026-12-23T09:30:00.000Z", by: [ada] },
        { file: "design.json", at: "2026-12-23T09:40:00.000Z", by: [ada] },
      ],
    }),
  ).toBe("While you were away: Home changed and gift was taken away by Ada and Juno.");
  expect(
    awayLine({
      since,
      viewer: "ada",
      nameOf,
      last: [{ file: "home.html", at: "2026-12-23T09:00:00.000Z", by: [ada] }],
    }),
  ).toBeNull();
  expect(
    awayLine({
      since: undefined,
      viewer: "mira",
      nameOf,
      last: [{ file: "home.html", at: "2026-12-23T09:00:00.000Z", by: [ada] }],
    }),
  ).toBeNull();
});
