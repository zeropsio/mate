import { expect, it } from "vite-plus/test";

import { awayLine, type AwaySitting } from "./awayLine";

const ada = { kind: "person", id: "ada", name: "Ada" };
const juno = { kind: "mate", id: "p-juno", name: "Juno" };
const names: Record<string, string> = {
  "home.html": "Home",
  "cart.html": "Cart",
  "guestbook.html": "Guestbook",
};
const since = "2026-12-23T08:00:00.000Z";
const nameOf = (file: string) => names[file] ?? null;
const mates: Record<string, string> = { "p-juno": "Juno", "p-mira": "Mira" };
const mateName = (id: string) => mates[id] ?? null;
const sitting = (at: string, files: ReadonlyArray<string>, by: AwaySitting["by"]): AwaySitting => ({
  at,
  files,
  by,
});

// witness: apps/web/src/components/zerops/designs/people/awayLine.ts | if (Date.parse(sitting.at) <= Date.parse(since) + SAVED_WITHIN_MS) continue; → if (Date.parse(sitting.at) <= Date.parse(since)) continue;
it("PPL-AWAY: On return a person is told once which screens were saved since they last left and by whom, those taken away apart; their own saves, those of what they still watched, other files and a first visit say nothing; breaks: a person who only reloaded the page is told they were away", () => {
  const viewer = { personId: "mira", mateId: "p-mira" };
  expect(
    awayLine({
      since,
      viewer,
      nameOf,
      mateName,
      sittings: [
        sitting("2026-12-23T09:00:00.000Z", ["home.html"], [ada, juno]),
        // Drawn before they left, saved a moment after; its time as another clock's zone writes it.
        sitting("2026-12-23T09:00:12+01:00", ["cart.html"], [ada]),
        {
          ...sitting("2026-12-23T09:30:00.000Z", ["gift.html"], [ada]),
          names: { "gift.html": "Gift card" },
        },
        sitting("2026-12-23T09:40:00.000Z", ["design.json"], [ada]),
      ],
    }),
  ).toBe("While you were away: Home changed and Gift card was taken away, by Ada and Juno.");
  expect(
    awayLine({
      since,
      viewer: { personId: "ada", mateId: null },
      nameOf,
      mateName,
      sittings: [sitting("2026-12-23T09:00:00.000Z", ["home.html"], [ada])],
    }),
  ).toBeNull();
  expect(
    awayLine({
      since: undefined,
      viewer,
      nameOf,
      mateName,
      sittings: [sitting("2026-12-23T09:00:00.000Z", ["home.html"], [ada])],
    }),
  ).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/people/awayLine.ts | changes.set(file, (changes.get(file) ?? 0) + 1); → changes.set(file, 1);
it("PPL-AWAYCOUNT: Many saves of one screen while away are counted on it and name each hand once, a person at two Mates with each Mate and the reader's own other seat as You; breaks: the line names Guestbook six times, or Ana as often as she saved", () => {
  const ana = (mate: string) => ({ kind: "person", id: "ana", name: "Ana", mate });
  const guestbook = Array.from({ length: 6 }, (_, at) =>
    sitting(`2026-12-23T09:0${String(at)}:00.000Z`, ["guestbook.html"], [ana("p-juno")]),
  );
  expect(
    awayLine({
      since,
      viewer: { personId: "mira", mateId: "p-mira" },
      nameOf,
      mateName,
      sittings: guestbook,
    }),
  ).toBe("While you were away: 6 changes on Guestbook, by Ana.");
  expect(
    awayLine({
      since,
      viewer: { personId: "ana", mateId: "p-mira" },
      nameOf,
      mateName,
      sittings: [
        ...guestbook,
        sitting("2026-12-23T09:30:00.000Z", ["home.html"], [ana("p-mira"), ada]),
      ],
    }),
  ).toBe("While you were away: Home changed and 6 changes on Guestbook, by You · Juno and Ada.");
});
