import { assert, it } from "@effect/vitest";

import {
  dueAfterPass,
  nextInPass,
  nextPass,
  overdue,
  type Pace,
  type PassEnd,
  retryWait,
  waitedFor,
  withWrite,
} from "./designPace.ts";

const quiet: Pace = {
  writing: null,
  lookWanted: false,
  watched: true,
  hears: false,
  lookedAt: 100_000,
  againAt: null,
};

// witness: apps/server/src/zerops/design/designPace.ts | const looking = look <= at; → const looking = look <= at && writing === null;
it("DG-PACE: What another person saved is looked for every 15 seconds while anybody has the designs open, however much is drawn here meanwhile, and what is drawn here is saved once it rests for 3 seconds, at the latest after 20; breaks: a person who keeps drawing never sees what the other one saved", () => {
  assert.deepStrictEqual(nextPass(quiet, 101_000), { at: 115_000, looking: true, midway: false });
  assert.strictEqual(nextPass({ ...quiet, watched: false }, 101_000), null);
  // Drawn at without a rest: the look comes when it is due, and takes nothing of the drawing.
  const drawing = { ...quiet, writing: { from: 104_000, last: 114_500, alone: false } };
  assert.deepStrictEqual(nextPass(drawing, 114_600), { at: 115_000, looking: true, midway: true });
  assert.deepStrictEqual(nextPass({ ...drawing, lookedAt: 115_200 }, 115_300), {
    at: 117_500,
    looking: false,
    midway: false,
  });
  const busy = {
    ...quiet,
    lookedAt: 115_200,
    writing: { from: 104_000, last: 123_900, alone: false },
  };
  assert.deepStrictEqual(nextPass(busy, 123_950), { at: 124_000, looking: false, midway: false });
  // Asked for at once, or due again: now, late as it is.
  assert.deepStrictEqual(nextPass({ ...quiet, lookWanted: true }, 101_000), {
    at: 101_000,
    looking: true,
    midway: false,
  });
  assert.deepStrictEqual(nextPass({ ...quiet, againAt: 90_000 }, 101_000), {
    at: 101_000,
    looking: true,
    midway: false,
  });
});

// witness: apps/server/src/zerops/design/designPace.ts | pace.watched && !pace.hears → pace.watched
it("DG-PACEHEARD: While HQ says what moved, nobody asks it on a clock, and once its word is gone it is asked again; breaks: a quiet Mate with its designs open starts git four times a minute, or a design saved while the link is away stays old", () => {
  const heard = { ...quiet, hears: true };
  assert.strictEqual(nextPass(heard, 900_000), null);
  assert.deepStrictEqual(nextPass({ ...heard, lookWanted: true }, 900_000), {
    at: 900_000,
    looking: true,
    midway: false,
  });
  assert.deepStrictEqual(nextPass(quiet, 900_000), { at: 900_000, looking: true, midway: false });
});

// witness: apps/server/src/zerops/design/designPace.ts | (writing === null && (act.before === null || at - act.before >= SETTLES_AFTER_MS)); → (writing === null);
it("DG-PACEALONE: One act after the designs held still for 3 seconds is saved once it rests for 1 second, its own write's echo included, while an act within 3 seconds of the one before, or after another, rests the whole 3; breaks: a person drawing box after box makes a save per box", () => {
  const heard = { ...quiet, hears: true };
  const at = (writing: ReturnType<typeof withWrite>) =>
    nextPass({ ...heard, writing }, writing.last)?.at;
  // A box drawn after a long still: saved a second after its folder's echo.
  const box = withWrite(null, 200_000, { before: 150_000 });
  assert.strictEqual(at(withWrite(box, 200_040, null)), 201_040);
  assert.strictEqual(at(withWrite(null, 200_000, { before: null })), 201_000);
  // The next box comes 2 seconds after it, its save already made: it rests the whole time.
  assert.strictEqual(at(withWrite(null, 202_000, { before: 200_000 })), 205_000);
  // A second act before the first was saved: one save for both, 3 seconds after the last.
  assert.strictEqual(at(withWrite(box, 200_600, { before: 200_000 })), 203_600);
  // An agent's write seen only by the folder's watch rests the whole time.
  assert.strictEqual(at(withWrite(null, 200_000, null)), 203_000);
});

// witness: apps/server/src/zerops/design/designPace.ts |     from: Math.min(writing?.from ?? at, since ?? at), →     from: writing?.from ?? at,
it("DG-PACESINCE: A design somebody keeps drawing in is saved at the latest 20 seconds after its oldest step the save can take, counted from that step's own time: a Mate started again 15 seconds after the step saves it 5 seconds into the new drawing, and once it waited that long, drawing since the pass began no longer puts it off; breaks: a Mate that restarts every few seconds, or whose save a person's drawing keeps putting off, holds a step unsaved for a minute, and another Mate's step that waits on it with it", () => {
  const heard = { ...quiet, hears: true };
  // The step was taken at 100 s; the Mate started again, and drawing goes on from 115 s.
  let writing = withWrite(null, 115_000, { before: null }, 100_000);
  for (let at = 115_500; at < 125_000; at += 500)
    writing = withWrite(writing, at, { before: at - 500 }, 100_000);
  assert.strictEqual(nextPass({ ...heard, writing }, 115_600)?.at, 120_000);
  assert.deepStrictEqual(
    [overdue(100_000, 120_000), overdue(100_000, 119_999), overdue(null, 900_000)],
    [true, false, false],
  );
});

// witness: apps/server/src/zerops/design/designPace.ts | : act.begins === true || → : act.begins === false ||
it("DG-PACEBIRTH: A person's act that begins a design is saved once it rests for 1 second, though its folder's watch or another act came just before it, and what follows it at once (a duplicate's pictures) joins the same save 3 seconds after the last; breaks: a new design stands in the others' lists only 3 seconds later than it could, or a duplicate is saved without its pictures", () => {
  const heard = { ...quiet, hears: true };
  const at = (writing: ReturnType<typeof withWrite>) =>
    nextPass({ ...heard, writing }, writing.last)?.at;
  // The designs' folder saw the new folder first, then the person's act took it.
  const born = withWrite(withWrite(null, 300_000, null), 300_020, { before: null, begins: true });
  assert.strictEqual(at(born), 301_020);
  assert.strictEqual(at(withWrite(born, 300_040, null)), 301_040);
  // Begun a second after a box elsewhere: still the short rest.
  const box = withWrite(null, 299_000, { before: null });
  assert.strictEqual(at(withWrite(box, 300_000, { before: 299_000, begins: true })), 301_000);
  // The duplicate's pictures put in after its texts: one save, after the last of them.
  assert.strictEqual(at(withWrite(born, 300_400, { before: 300_020 })), 303_400);
});

// witness: apps/server/src/zerops/design/designPace.ts | if (first === undefined || (restTaken && owed())) return null; → if (first === undefined || owed()) return null;
it("DG-PACEGIVEWAY: A pass settles first whatever somebody waits for, chosen anew at each turn, and gives way to whatever else is owed only once it took one of the rest; breaks: after a start the design a person has open waits behind the whole project, or in a busy project the rest is never settled", () => {
  const waits = new Set(["open"]);
  const owed = () => true;
  assert.deepStrictEqual(
    nextInPass(["one", "two", "open"], (name) => waits.has(name), false, owed),
    { name: "open", rest: false },
  );
  // Owed elsewhere from the start, the pass still takes one of the rest, then gives way.
  assert.deepStrictEqual(
    nextInPass(["one", "two"], (name) => waits.has(name), false, owed),
    {
      name: "one",
      rest: true,
    },
  );
  assert.strictEqual(
    nextInPass(["two"], (name) => waits.has(name), true, owed),
    null,
  );
  assert.deepStrictEqual(
    nextInPass(
      ["two"],
      (name) => waits.has(name),
      true,
      () => false,
    ),
    {
      name: "two",
      rest: true,
    },
  );
  assert.strictEqual(
    nextInPass([], () => true, false, owed),
    null,
  );
});

// witness: apps/server/src/zerops/design/designPace.ts |   waiting.acted.has(name); →   false;
it("DG-PACEWAITED: A design is waited for, its moved branch brought in and itself settled before the others, when it is read for the first time, pressed, open, heard from another Mate before its first settle here, or acted on (a step to save, an agent's write, another's save), and for nothing else; breaks: after a start an agent's write on a design whose branch moved, or the canvas of one already settled while HQ was silent, waits behind every other design of the project", () => {
  const waiting = {
    firstRead: new Set(["first"]),
    pressed: new Set(["press"]),
    open: new Set(["open"]),
    heard: new Set(["heard"]),
    acted: new Set(["agent"]),
  };
  assert.deepStrictEqual(
    ["first", "press", "open", "heard", "agent", "quiet"].map((name) => waitedFor(waiting, name)),
    [true, true, true, true, true, false],
  );
});

// witness: apps/server/src/zerops/design/designPace.ts |   waiting && waited ? Math.min(last * 2, RETRY_LONGEST_MS) : RETRY_FIRST_MS; →   waiting ? Math.min(last * 2, RETRY_LONGEST_MS) : RETRY_FIRST_MS;
it("DG-RETRYFIRST: A save HQ refuses once is tried again 30 seconds later, then after a minute, two, four, and at most every five minutes, and a save that goes through starts the waits anew; breaks: one refusal while HQ restarts leaves a person's work unsaved for a minute before it is tried at all", () => {
  assert.deepStrictEqual(
    [
      retryWait(true, false, 30_000),
      retryWait(true, true, 30_000),
      retryWait(true, true, 60_000),
      retryWait(true, true, 240_000),
      retryWait(false, true, 300_000),
    ],
    [30_000, 60_000, 120_000, 300_000, 30_000],
  );
});

// witness: apps/server/src/zerops/design/designPace.ts |           (writing.picture ?? Infinity) + ALONE_SETTLES_AFTER_MS, →           (writing.picture ?? Infinity) + SETTLES_AFTER_MS,
it("DG-PACEPICTURE: A new picture or font is saved a second after it came, whatever is drawn on after it, as a colleague's page waits for its file, which only a save brings; pictures put one right after another go in one save a second after the last; breaks: a colleague sees a person's new photo 24 seconds late, the person drawing on meanwhile", () => {
  const acts = (writes: ReadonlyArray<readonly [number, boolean]>) =>
    writes.reduce<Pace["writing"]>(
      (writing, [at, picture]) => withWrite(writing, at, { before: at - 500 }, null, picture),
      null,
    );
  const due = (writing: Pace["writing"], now: number) =>
    nextPass({ ...quiet, lookedAt: now, writing }, now)?.at ?? null;
  assert.deepStrictEqual(
    [
      due(
        acts([
          [100_000, true],
          [100_500, false],
          [101_200, false],
          [101_900, false],
        ]),
        100_100,
      ),
      due(
        acts([
          [100_000, true],
          [100_400, true],
          [100_800, true],
        ]),
        100_900,
      ),
      due(
        acts([
          [100_000, false],
          [100_500, false],
        ]),
        100_600,
      ),
    ],
    [101_000, 101_800, 103_500],
  );
});

// witness: apps/server/src/zerops/design/designPace.ts |         ? ranOutBefore →         ? true
it("DG-PASSDUE: A pass that leaves what is drawn here unsaved leaves it due in its own time: somebody drawing, or every try lost to a race, once, the save then due a few seconds on, not after the half-minute retry; a second pass that runs out of tries, and HQ refusing or not answering, wait for the retry; steps waiting on another Mate's, a save, or nothing to save leave nothing due; breaks: a step whose save lost a race to another's push waits half a minute, saying saving", () => {
  const ends: ReadonlyArray<readonly [PassEnd, boolean]> = [
    ["drawing", false],
    ["again", false],
    ["again", true],
    ["waiting", false],
    ["saving", false],
    ["saved", false],
    ["nothing", false],
  ];
  // Owed again after every try was lost at 100 s, its oldest step taken at 95 s.
  const owed = withWrite(null, 100_000, null, 95_000);
  assert.deepStrictEqual(
    [
      ends.map(([end, ranOut]) => dueAfterPass(end, ranOut)),
      nextPass({ ...quiet, lookedAt: 100_000, writing: owed }, 100_000)?.at,
    ],
    [["own", "own", "retry", "retry", "none", "none", "none"], 103_000],
  );
});
