import { expect, it } from "vite-plus/test";

import { awayLine } from "./awayLine";

const ada = { kind: "person", id: "ada", name: "Ada" };
const juno = { kind: "mate", id: "p-juno", name: "Juno" };
const names: Record<string, string> = { "home.html": "Home", "cart.html": "Cart" };

// witness: apps/web/src/components/zerops/designs/people/awayLine.ts | Date.parse(save.at) <= Date.parse(since) + SAVED_WITHIN_MS; → Date.parse(save.at) <= Date.parse(since);
it("PPL-AWAY: On return a person is told once which screens were saved since they last left and by whom, those taken away apart; their own saves, those of what they still watched, other files and a first visit say nothing; breaks: a person who only reloaded the page is told they were away", () => {
  const since = "2026-12-23T08:00:00.000Z";
  const nameOf = (file: string) => names[file] ?? null;
  expect(
    awayLine({
      since,
      viewer: "mira",
      nameOf,
      last: [
        { file: "home.html", at: "2026-12-23T09:00:00.000Z", by: [ada, juno] },
        // Drawn before they left, saved a moment after; its time as another clock's zone writes it.
        { file: "cart.html", at: "2026-12-23T09:00:12+01:00", by: [ada] },
        { file: "gift.html", at: "2026-12-23T09:30:00.000Z", by: [ada] },
        { file: "design.json", at: "2026-12-23T09:40:00.000Z", by: [ada] },
      ],
    }),
  ).toBe("While you were away: Home changed and Gift was taken away by Ada and Juno.");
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
