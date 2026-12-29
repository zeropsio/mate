import { expect, it } from "vite-plus/test";

import { designMadeHere as decide, type MadeHereInput } from "./designMadeHere";

/** The answer but what stood: the cases before it say what opens. */
const designMadeHere = (input: MadeHereInput) => {
  const { stood: _, ...answer } = decide(input);
  return answer;
};

const kiln = "app/design/kiln-days";
const night = "app/design/night-market";
const harbour = "app/design/harbour";
const theirs = "app/design/guestbook";
const brand = "app/design/brand";
const listed: MadeHereInput["listed"] = [
  { path: kiln },
  { path: night },
  { path: harbour },
  { path: brand, isLibrary: true },
];
const turn = (wrote: ReadonlyArray<string>, read: ReadonlyArray<string> = []) => ({
  wrote,
  named: [...new Set([...wrote, ...read])].toSorted(),
  sentHere: true,
});
const base: MadeHereInput = {
  decided: new Set(),
  listed,
  conversation: "c-juno",
  stood: new Set([kiln, night, harbour, brand]),
  turn: turn([], ["design/night-market"]),
  open: kiln,
  shown: true,
  handsOn: false,
};

// witness: apps/web/src/components/zerops/designs/panel/designMadeHere.ts | const stays = written.some(({ path }) => path === input.open); → const stays = input.listed.some(({ path }) => named(path) && path === input.open);
it("DP-MADEHERE: The design this conversation's turn writes in opens on the canvas at once, made new or standing, over the open one, whatever it reads beside it; the open one stays only where the turn writes in it; a design only read opens only where it is the one the turn reads and it writes nowhere yet; a stranger's never; with the panel closed or the person editing by hand it is left to the chat's row; each is decided once while the turn works in it; breaks: a Mate reads the open design and a library as an example and makes a new one, and its canvas stays on the open one the whole turn", () => {
  // Reads the open one and a library, makes a new one: the new one opens.
  expect(
    designMadeHere({
      ...base,
      open: night,
      turn: turn(["design/harbour"], ["design/night-market", "design/brand"]),
    }),
  ).toEqual({ open: harbour, decided: [harbour] });
  // Joins one that stands, reading the open one as its example: it opens once it writes there.
  const joining = { ...base, open: night };
  expect(
    designMadeHere({ ...joining, turn: turn([], ["design/night-market", "design/harbour"]) }),
  ).toEqual({ open: null, decided: [] });
  expect(
    designMadeHere({ ...joining, turn: turn(["design/harbour"], ["design/night-market"]) }),
  ).toEqual({ open: harbour, decided: [harbour] });
  // Asked about one design: it opens as the turn reads it, and gives way once it writes in another.
  expect(designMadeHere(base)).toEqual({ open: night, decided: [night] });
  expect(
    designMadeHere({
      ...base,
      open: night,
      decided: new Set([night]),
      turn: turn(["design/harbour"], ["design/night-market"]),
    }),
  ).toEqual({ open: harbour, decided: [night, harbour] });
  // Writes in the open one and reads its library: it stays.
  expect(
    designMadeHere({
      ...base,
      open: night,
      turn: turn(["design/night-market"], ["design/brand"]),
    }),
  ).toEqual({ open: null, decided: [] });
  // Somebody else's design: not this turn's, never opened, never decided.
  expect(designMadeHere({ ...base, turn: turn([]), listed: [{ path: theirs }] })).toEqual({
    open: null,
    decided: [],
  });
  // Held back: decided, so it does not open a moment later.
  const writes = { ...base, turn: turn(["design/night-market"]) };
  expect(designMadeHere({ ...writes, handsOn: true })).toEqual({
    open: null,
    decided: [night],
  });
  expect(designMadeHere({ ...writes, shown: false })).toEqual({
    open: null,
    decided: [night],
  });
  // Decided while the turn works in it: the person who went back to Kiln days stays there; once
  // the turn ended, the next turn's ask opens it again.
  expect(designMadeHere({ ...writes, decided: new Set([night]) })).toEqual({
    open: null,
    decided: [night],
  });
  expect(designMadeHere({ ...writes, turn: turn([]), decided: new Set([night]) })).toEqual({
    open: null,
    decided: [],
  });
});

// witness: apps/web/src/components/zerops/designs/panel/designMadeHere.ts |     design.writing?.includes(input.conversation) === true || →     design.writing !== undefined ||
it("DP-FIRSTLETTERS: A design opens from the first letters this conversation's call writes in it, a new one listed before its folder is there, though no call of the turn names it yet; one another conversation writes in never opens here; breaks: Ben's agent starts a page in its own design and Juno's canvas jumps to it", () => {
  const making = "app/design/old-pier";
  const writing = (who: string): MadeHereInput => ({
    ...base,
    turn: turn([]),
    listed: [...listed, { path: making, writing: [who] }],
  });
  expect(designMadeHere(writing("c-juno"))).toEqual({
    open: making,
    decided: [making],
  });
  expect(designMadeHere(writing("c-ben"))).toEqual({ open: null, decided: [] });
});

// witness: apps/web/src/components/zerops/designs/panel/designMadeHere.ts | open: input.shown && !input.handsOn && input.turn.sentHere ? (goes[0]?.path ?? null) : null, → open: input.shown && !input.handsOn ? (goes[0]?.path ?? null) : null,
it("DP-WHERESENT: The design a turn makes opens by itself only in the window that sent the words the turn answers, a queued message or a press's words sent from there too; in any other window with the conversation open nothing opens, not even a tab behind, and the design is decided there all the same, so it never opens later; breaks: a colleague looking on, or the person's second tab, has the design pop open while the person works in another window", () => {
  const writes = { ...base, turn: turn(["design/night-market"]) };
  const elsewhere = { ...writes, turn: { ...writes.turn, sentHere: false } };
  expect([designMadeHere(writes).open, designMadeHere(elsewhere).open]).toEqual([night, null]);
  expect(designMadeHere(elsewhere).decided).toEqual([night]);
});

// witness: apps/web/src/components/zerops/designs/panel/designMadeHere.ts |     (among(input.turn.named)(design.path) && !input.stood.has(design.path)); →     false;
it("DP-NEWNAMED: A design that comes into the list while this conversation's turn works, named by its calls, is the turn's own new design and opens, though nothing says yet that the turn wrote it; one that stood before and is only named does not, nor one that came that no call of the turn names; what stood is the list as it was with no turn at work; breaks: Hazel note is in the list at 4 s and its tab waits for its save at 10 s", () => {
  const hazel = "app/design/hazel-note";
  const working = (
    named: ReadonlyArray<string>,
    listed: MadeHereInput["listed"] = [...base.listed, { path: hazel }],
  ) => decide({ ...base, turn: { wrote: [], named, sentHere: true }, listed });
  expect(working(["design/hazel-note", "design/night-market"]).open).toBe(hazel);
  expect(working(["design/night-market", "design/kiln-days"]).open).toBe(null);
  expect(working(["design/kiln-days", "design/harbour"], base.listed).open).toBe(null);
  // At rest, what is listed is what stood.
  expect([...decide({ ...base, turn: { wrote: [], named: [], sentHere: false } }).stood]).toEqual(
    base.listed.map(({ path }) => path),
  );
});
