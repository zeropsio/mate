import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";

import {
  announcedWrite,
  droppedNow,
  EMPTY_RECORD,
  firstSight,
  folderFiles,
  lastSaw,
  shownWholeBefore,
  withLooks,
  makeDesignRecords,
  prunedLog,
  readFrom,
  readSeen,
  readsAfter,
  readsOf,
  writtenOn,
  readVersions,
  sameTextNamed,
  unfinishedWrite,
  sameTextOtherIds,
  stepsKept,
  toldNow,
  writesAnew,
} from "./designRecord.ts";

const HOME = { files: ["home.html"], any: false };

describe("a design's record beside its folder", () => {
  // witness: apps/server/src/zerops/design/designRecord.ts |       yield* takeBack; →       yield* Effect.void;
  it.effect(
    "DG-WRITEWHOLE: Ana's connection drops while her Mate puts her typed words down: the write its record announced still lands, and one that fails is taken back, so record and folder say the same; breaks: the record says the folder holds her words, the folder holds the page before them, and the next look takes that page for the agent's newer write and deletes her words",
    () =>
      Effect.gen(function* () {
        const at = { record: "One", folder: "One" };
        const put = (write: Effect.Effect<boolean, string>) => {
          at.record = "One Two";
          return Effect.andThen(
            write,
            Effect.sync(() => {
              at.folder = "One Two";
              return true;
            }),
          );
        };
        const takeBack = Effect.sync(() => void (at.record = at.folder));
        const begun = yield* Deferred.make<void>();
        const disk = yield* Deferred.make<boolean>();
        const write = yield* announcedWrite(
          Effect.suspend(() =>
            put(Effect.andThen(Deferred.succeed(begun, undefined), Deferred.await(disk))),
          ),
          takeBack,
        ).pipe(Effect.forkChild);
        yield* Deferred.await(begun);
        const dropped = yield* Fiber.interrupt(write).pipe(Effect.forkChild);
        yield* Effect.yieldNow;
        yield* Deferred.succeed(disk, true);
        yield* Fiber.join(dropped);
        assert.deepStrictEqual(at, { record: "One Two", folder: "One Two" });

        at.record = at.folder = "One";
        const refused = yield* announcedWrite(
          Effect.suspend(() => put(Effect.fail("disk full"))),
          takeBack,
        ).pipe(Effect.flip);
        assert.strictEqual(refused, "disk full");
        assert.deepStrictEqual(at, { record: "One", folder: "One" });
      }),
  );

  // witness: apps/server/src/zerops/design/designRecord.ts |     kept.has(stepFileKey(step)) || live.has(stamp(step)) || letGo.has(stepFileKey(step)); →     true;
  it("DG-STEPSSTAY: No write of a design's record drops a step its Mate holds unsaved: one leaves this Mate's own or the others' live steps only into the log, under another file, or let go on purpose (the others' past their while); one that would vanish otherwise stays where it was and is named; breaks: Ben's card goes at HQ and at both Mates because a write from a record of before left his group's insert out of everything", () => {
    const step = (seat: string, clock: number, file = "home.html") => ({
      seat,
      clock,
      file,
      ops: [],
    });
    const by = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const heard = (one: ReturnType<typeof step>) => ({ step: one, at: 0, from: "run", by });
    const insert = step("jade.ben", 239);
    const undo = step("jade.ben", 243);
    const card = step("jade.ben", 240);
    const ana = step("juno.ana", 241);
    const old = step("juno.ana", 1);
    const before = {
      ...EMPTY_RECORD,
      mine: [{ step: insert }, { step: card }, { step: undo }],
      theirs: [heard(ana), heard(old)],
    };
    const after = {
      ...EMPTY_RECORD,
      mine: [{ step: undo }, { step: { ...card, file: "home-2.html" } }],
      theirs: [],
      log: [{ step: ana, at: 0 }],
    };
    const { record, vanished } = stepsKept(before, after, new Set(["juno.ana\n1\nhome.html"]));
    assert.deepStrictEqual(
      [record.mine.map(({ step: one }) => `${one.clock} ${one.file}`), record.theirs, vanished],
      [
        ["243 home.html", "240 home-2.html", "239 home.html"],
        [],
        [{ step: "jade.ben\n239\nhome.html", from: "mine" }],
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |     if (now - at <= AFTER_MS || waiting.has(key.split("\n").slice(0, 3).join("\n"))) kept[key] = at; →     if (now - at <= AFTER_MS) kept[key] = at;
  it("DG-TOLDKEPT: What a Mate told of a design is kept with when it was first told, for its while, and longer while the op it names waits unsaved here; what nothing holds any more goes; breaks: Ana's box that stays unsaved for half an hour is found lost by every fold, and after a restart she is told again that Ben deleted it", () => {
    const step = { seat: "juno.a", clock: 4, file: "home.html", ops: [] };
    const waiting = `juno.a\n4\nhome.html\n0`;
    const told = new Set([
      waiting,
      "mira.b\n2\nhome.html\n0\nboth",
      "home.html\nc:1:2\nu-ana\nmira.b:3\ngone",
    ]);
    const at = 1_000;
    assert.deepStrictEqual(
      [
        toldNow(told, {}, [], at),
        toldNow(told, toldNow(told, {}, [], at), [{ step }], at + 30 * 60_000),
      ],
      [
        {
          [waiting]: at,
          "mira.b\n2\nhome.html\n0\nboth": at,
          "home.html\nc:1:2\nu-ana\nmira.b:3\ngone": at,
        },
        { [waiting]: at },
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |     ({ step, at }) => at + HOLDS_SAID_MS > now && !stays.has(stepFileKey(step)), →     ({ step, at }) => at > now && !stays.has(stepFileKey(step)),
  it("DG-LETGOKEPT: Another Mate's live step this Mate lets go is kept in its record with when, for ten minutes, unless a save holds it after all; breaks: after a restart, or at the next fold, the Mate no longer names a step it let go, and a canvas keeps it for ever", () => {
    const step = (clock: number) => ({ seat: "mira.b", clock, file: "home.html", ops: [] });
    const theirs = (clock: number) => ({
      step: step(clock),
      at: 0,
      from: "mira",
      by: { kind: "person" as const, id: "u-ben", name: "Ben" },
    });
    const before = { ...EMPTY_RECORD, theirs: [theirs(3), theirs(4), theirs(5)] };
    const after = { ...EMPTY_RECORD, theirs: [theirs(5)] };
    const letGo = new Set(["mira.b\n3\nhome.html", "mira.b\n4\nhome.html"]);
    const now = 1_000_000;
    const kept = droppedNow(before, after, letGo, now);
    const stamp = (clock: number) => ({ seat: "mira.b", clock, file: "home.html" });
    assert.deepStrictEqual(kept, [
      { step: stamp(3), at: now },
      { step: stamp(4), at: now },
    ]);
    const later = { ...after, theirs: [], dropped: kept };
    // Nine minutes on, both stand; a save that holds 4 after all ends its; ten minutes on, none.
    assert.deepStrictEqual(droppedNow(later, later, new Set(), now + 9 * 60_000), kept);
    const saved = { ...later, log: [{ step: step(4), at: now }] };
    assert.deepStrictEqual(droppedNow(saved, saved, new Set(), now + 60_000), kept.slice(0, 1));
    assert.deepStrictEqual(droppedNow(later, later, new Set(), now + 10 * 60_000), []);
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |     ...[...before.mine, ...before.theirs, ...before.log].flatMap(({ step }) => →     ...before.theirs.flatMap(({ step }) =>
  it("DG-LETGOGONE: A design taken away names let go every step its record had, its own, heard and saved within the day, and each the save that took it away carries, once; breaks: Ana takes the design away and makes it anew, and Ben's canvas keeps her drops for ever, her new files never shown there", () => {
    const step = (seat: string, clock: number) => ({ seat, clock, file: "home.html", ops: [] });
    const by = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const before = {
      ...EMPTY_RECORD,
      mine: [{ step: step("mira.b", 2) }],
      theirs: [{ step: step("juno.a", 3), at: 0, from: "juno", by }],
      log: [{ step: step("juno.a", 1), at: 0 }],
    };
    const letGo = new Set(["mira.b\n2\nhome.html", "juno.a\n3\nhome.html", "juno.a\n1\nhome.html"]);
    const now = 1_000_000;
    const gone = droppedNow(before, EMPTY_RECORD, letGo, now, [
      step("juno.a", 3),
      step("juno.a", 4),
    ]);
    assert.deepStrictEqual(
      gone.map(({ step: { seat, clock } }) => `${seat} ${String(clock)}`).toSorted(),
      ["juno.a 1", "juno.a 3", "juno.a 4", "mira.b 2"],
    );
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |               if (!named(was, seat, clock)) return true; →               if (!named(was, seat, clock)) return false;
  it("DG-NAMEDTOLD: A file whose text stands while its holds newly name a step, held or let go, is told to the open canvases again, unlike one whose steps were named already, whose holds name fewer, or whose text changed; breaks: a colleague's step this Mate took with a save that changed no byte is never named, and a canvas that heard it lays its old value over the text for good", () => {
    const held = (id: string | null, clocks: string, letGo?: string) => ({
      id,
      ids: [],
      holds: [
        letGo === undefined ? (["mira.b", clocks] as const) : (["mira.b", clocks, letGo] as const),
      ],
    });
    const before = {
      a: held("1", "1-2"),
      b: held("1", "1-2", "3"),
      c: held("1", "1-2"),
      d: held("1", "1-2"),
      e: held("1", "1-3"),
    };
    const after = {
      a: held("1", "1-2", "3"),
      b: held("1", "1-2", "3"),
      c: held("2", "1-3"),
      d: held("1", "1-3"),
      e: held("1", "2-3"),
    };
    assert.deepStrictEqual([...sameTextNamed(before, after)], ["a", "d"]);
  });
  // witness: apps/server/src/zerops/design/designRecord.ts | was?.id === id && !sameIds(was.ids, ids) → was?.id === id && false
  it("DG-SAMETEXT: A page whose text stands while its elements became others is one the open canvases are told of, unlike one whose text changed too or that is new or gone; breaks: Ben's open canvas keeps the old elements of a page Ana made again as it was, and every word he types there goes back", () => {
    const held = (id: string | null, ...ids: ReadonlyArray<string>) => ({ id, ids });
    const before = { a: held("1", "x"), b: held("1", "x"), c: held("1", "x"), d: held("1", "x") };
    const after = {
      a: held("1", "y"),
      b: held("2", "y"),
      c: held(null),
      d: held("1", "x"),
      e: held("1", "y"),
    };
    assert.deepStrictEqual([...sameTextOtherIds(before, after)], ["a"]);
  });
  // witness: apps/server/src/zerops/design/designRecord.ts | unchanged || → false ||
  it("DG-WRITESANEW: An agent's write of a page somebody took away is the page made anew when its call began after it went (nothing changed here since it began, the file did not change since, or the page stood nowhere at its start), and a change of what it saw when its call began while the page stood; breaks: the agent asked to make Home again after Ana deleted it writes it, and its page is taken away with her deletion, gone for everybody", () => {
    const reads = {
      at: 3,
      from: {},
      files: {
        "home.html": [
          { at: 0, id: "h1", ids: ["c:1:0"] },
          { at: 2, id: null, ids: [] },
        ],
      },
    };
    const none = { at: 3, from: {}, files: {} };
    assert.isTrue(writesAnew(none, "home.html", true, [undefined]));
    assert.isTrue(writesAnew(reads, "home.html", true, [2]));
    assert.isFalse(writesAnew(reads, "home.html", true, [1]));
    assert.isTrue(writesAnew(none, "home.html", true, [1]));
    assert.isFalse(writesAnew(reads, "home.html", false, [undefined]));
  });

  // witness: apps/server/src/zerops/design/designRecord.ts |     (starts.length === 0 || →     (false ||
  it("DG-ANEWNOCALL: An agent's write of a page this Mate already shows gone, with no call of it known (it ended naming no design before the folder said it changed), is the page made anew; breaks: Ana takes Booking and its phone page away, the agent writes both anew in one command, and the server removes them from the disk again, gone for everybody (live, 26 Dec)", () => {
    const none = { at: 3, from: {}, files: {} };
    assert.isTrue(writesAnew(none, "booking-phone.html", true, []));
    assert.isFalse(writesAnew(none, "booking-phone.html", false, []));
  });

  // witness: apps/server/src/zerops/design/designRecord.ts |             [...record.mine, ...record.theirs].map(({ step }) => step), →             [],
  it("DG-PRUNEDOPEN: A day later the log lets go only a beginning of each file's steps in the order, never one an unsaved step of this Mate's or another's comes after; breaks: Ana's unsaved undo of her move, a day old, goes back past Ben's saved move of the same heading", () => {
    const day = 24 * 60 * 60_000;
    const step = (seat: string, clock: number) => ({
      seat,
      clock,
      file: "home.html",
      ops: [{ op: "attr" as const, id: "c:1:0", name: "data-x", to: String(clock), from: null }],
    });
    const record = {
      ...EMPTY_RECORD,
      log: [
        { step: step("mira", 1), at: 0 },
        { step: step("mira", 3), at: 0 },
      ],
      mine: [{ step: step("juno.ana", 2) }],
    };
    assert.deepStrictEqual(
      prunedLog(record, 2 * day).log.map(({ step }) => step.clock),
      [3],
    );
    assert.deepStrictEqual(prunedLog({ ...record, mine: [] }, 2 * day).log, []);
  });

  // witness: apps/server/src/zerops/design/designRecord.ts | if (before !== undefined && now === before.id) return { _tag: "unwritten", held: expected }; → if (before !== undefined && now === expected.id) return { _tag: "unwritten", held: expected };
  it("DG-RECORDSTOP: A file whose write the record announced and the folder never got is written again, never taken as a step; one written over since is a step on what the folder held; breaks: a Mate killed between its record and its folder saves the others' live change as its own", () => {
    const record = {
      ...EMPTY_RECORD,
      folder: {
        "home.html": { id: "e2", ids: ["c:1:0", "s:b:4:0"] },
        "plans.html": { id: "p2", ids: ["c:1:0"] },
        "about.html": { id: "a1", ids: [] },
      },
      before: {
        "home.html": { id: "e1", ids: ["c:1:0"] },
        "plans.html": { id: "p1", ids: [] },
      },
    };
    const files = folderFiles(
      record,
      new Map([
        ["home.html", "e1"],
        ["plans.html", "p3"],
        ["about.html", "a1"],
      ]),
    );
    assert.deepStrictEqual(files.get("home.html"), {
      _tag: "unwritten",
      held: { id: "e2", ids: ["c:1:0", "s:b:4:0"] },
    });
    assert.deepStrictEqual(files.get("plans.html"), {
      _tag: "written",
      on: [
        { id: "p2", ids: ["c:1:0"] },
        { id: "p1", ids: [] },
      ],
    });
    assert.deepStrictEqual(files.get("about.html"), { _tag: "same" });
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |   folder: Object.fromEntries(Object.entries(record.project).filter(([file]) => there(file))), →   folder: Object.fromEntries(Object.entries(record.project)),
  it("DG-FIRSTSIGHT: A Mate new to a design whose folder holds nothing yet finds no file of it written there, and one it holds otherwise than the project is its own write; breaks: a new Mate takes every page of every design as deleted by its agent, tells whoever has one open that each file clashed, and counts a step nobody made", () => {
    const record = {
      ...EMPTY_RECORD,
      brought: "c1",
      project: {
        "home.html": { id: "h1", ids: ["c:c1:0"] },
        "theme.css": { id: "t1", ids: [] },
      },
    };
    const empty = new Map<string, string>();
    const written = (folder: ReadonlyMap<string, string>) =>
      [
        ...folderFiles(
          firstSight(record, (file) => folder.has(file)),
          folder,
        ),
      ].flatMap(([file, found]) => (found._tag === "written" ? [file] : []));
    assert.deepStrictEqual(written(empty), []);
    assert.deepStrictEqual(written(new Map([["home.html", "h2"]])), ["home.html"]);
  });
  // witness: apps/server/src/zerops/design/designRecord.ts | return until === Infinity || place === left || readings.some(during) → return true
  it("DG-AGENTREADS: What an agent's write may be made on is what one of its conversation's readings of the turn held: the page as each call that named the file began and ended, a later reading beside an earlier one and never instead of it, the first and the newest seven of a file kept, or any version since a call still running began; the versions they name stay through any number of changes; breaks: the agent copies Home, reads it again, writes it from the first copy, and what Ana deleted between comes back", () => {
    const home = (n: number) => ({ "home.html": { id: `h${n}`, ids: [`c:1:${n}`] } });
    const versions = (reads: ReturnType<typeof readsOf>, open: ReadonlyArray<number> = []) =>
      readVersions(reads, "home.html", open).map(({ id }) => id);
    const change = (reads: ReturnType<typeof readsOf>, n: number) =>
      readsAfter({ reads, before: home(n), after: home(n + 1), opening: [], open: [] });
    // Juno's command begins (it may read anything from there) and Ana draws; its agent reads Home in
    // a call of its own; Ana draws again; it reads Home again.
    let reads = readsAfter({
      reads: readsOf(EMPTY_RECORD),
      before: home(0),
      after: home(1),
      opening: ["juno"],
      open: [0],
    });
    reads = readFrom(reads, "juno", reads.at, HOME, []);
    reads = readFrom(change(reads, 1), "juno", reads.at + 1, HOME, []);
    // Twenty more changes: both copies stay its bases beside the page as it stands, and every
    // version since a call still running began.
    for (let n = 2; n < 22; n++) reads = change(reads, n);
    assert.deepStrictEqual(versions(reads), ["h0", "h1", "h2", "h22"]);
    assert.deepStrictEqual(versions(reads, [reads.at - 1]), ["h0", "h1", "h2", "h21", "h22"]);
    // Mira's agent reads it too: hers stands beside Juno's.
    assert.deepStrictEqual(versions(readFrom(reads, "mira", reads.at, HOME, [])), [
      "h0",
      "h1",
      "h2",
      "h22",
    ]);
    // Read after each of twelve changes: the first and the newest seven.
    let often = reads;
    for (let n = 22; n < 34; n++)
      often = readFrom(change(often, n), "juno", often.at + 1, HOME, []);
    assert.deepStrictEqual(versions(often), [
      "h0",
      "h1",
      ...Array.from({ length: 7 }, (_, n) => `h${n + 28}`),
    ]);
    // Nobody reading: nothing kept.
    assert.deepStrictEqual(
      versions(
        readsAfter({
          reads: readsOf(EMPTY_RECORD),
          before: home(0),
          after: home(1),
          opening: [],
          open: [],
        }),
      ),
      [],
    );
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |     writers.size === 0 ? -1 : Math.min(...[...writers].map((writer) => of(writer, strength))); →     writers.size === 0 ? -1 : Math.max(...[...writers].map((writer) => of(writer, strength)));
  it("DG-LASTSAW: What a writer was shown of a page is what its own conversation was shown, in part or whole, at the counter its look began at; of several that may have written, the least any was; a name in a script that writes, or nobody to name, shows nothing; breaks: a helper shown Home before Ana's box writes it whole while the lead conversation, shown it after, works, and her box is gone", () => {
    let reads = readsOf(EMPTY_RECORD);
    // The helper was shown Home whole at 10; the lead a part of it at 40 and every page whole at 47.
    reads = withLooks(reads, "helper", 10, { whole: ["home.html"], part: ["home.html"] });
    reads = withLooks(reads, "lead", 40, { whole: [], part: ["home.html"] });
    reads = withLooks(reads, "lead", 47, { whole: [""], part: [""] });
    const saw = (...writers: ReadonlyArray<string>) =>
      lastSaw(reads, new Set(writers), "home.html");
    assert.deepStrictEqual(saw("helper"), { part: 10, whole: 10 });
    assert.deepStrictEqual(saw("lead"), { part: 47, whole: 47 });
    // Either may have written it: the least either was shown.
    assert.deepStrictEqual(saw("helper", "lead"), { part: 10, whole: 10 });
    // A part alone is no whole look.
    const part = withLooks(readsOf(EMPTY_RECORD), "lead", 40, { whole: [], part: ["home.html"] });
    assert.deepStrictEqual(lastSaw(part, new Set(["lead"]), "home.html"), { part: 40, whole: -1 });
    // Shown nothing, or nobody to name: nothing.
    assert.deepStrictEqual(saw("writer"), { part: -1, whole: -1 });
    assert.deepStrictEqual(saw(), { part: -1, whole: -1 });
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |         by === agent && ended < time ? [clock] : [], →         ended < time ? [clock] : [],
  it("DG-SHOWNFLOOR: A write is made on nothing older than the newest version its own agent was shown whole by a look that ended before the write began, and that look is no proof it was made on that version; a look by another agent of its conversation, one that ended later, one in part, or a driver that tells no agent sets no floor; breaks: a helper writing Home from its old memory after the main agent looked at it whole takes away the box Ana drew, or a write begun before a look is taken to hold what the look showed", () => {
    let reads = readsOf(EMPTY_RECORD);
    // The main agent ("") was shown Home whole at 10, ending at 100, and at 30, ending at 300; its
    // helper at 20, ending at 200; a part at 40; a look of a driver that tells no agent at 50.
    reads = withLooks(reads, "c", 10, { whole: ["home.html"], part: ["home.html"] }, 100, "");
    reads = withLooks(reads, "c", 20, { whole: ["home.html"], part: ["home.html"] }, 200, "h");
    reads = withLooks(reads, "c", 30, { whole: ["home.html"], part: ["home.html"] }, 300, "");
    reads = withLooks(reads, "c", 40, { whole: [], part: ["home.html"] }, 400, "");
    reads = withLooks(reads, "c", 50, { whole: ["home.html"], part: ["home.html"] }, 500);
    const floor = (agent: string, began: number) =>
      shownWholeBefore(reads, "c", agent, "home.html", began);
    assert.deepStrictEqual(
      [floor("", 250), floor("", 1000), floor("h", 1000), floor("h", 150), floor("x", 1000)],
      [10, 30, 20, -1, -1],
    );
  });
  // witness: apps/server/src/zerops/design/designRecord.ts | return until === Infinity || place === left || readings.some(during) → return until === Infinity || readings.some(during)
  it("DG-OWNBASE: A write by an agent after its own write on a page may be made on the page its own write left, though it read nothing of it; breaks: a helper writes the page whole, Ana marks the heading, the helper writes it whole again from its script and her mark is gone", () => {
    const home = (id: string) => ({ "home.html": { id, ids: [`c:1:${id}`] } });
    // The helper's whole write was taken at counter 5; Ana marked the heading at 6.
    let reads = readsAfter({
      reads: readsOf(EMPTY_RECORD),
      before: home("outline"),
      after: home("written"),
      opening: [],
      open: [0],
      clocks: [4, 5],
    });
    reads = readsAfter({
      reads,
      before: home("written"),
      after: home("marked"),
      opening: [],
      open: [0],
      clocks: [5, 6],
    });
    assert.deepStrictEqual(
      readVersions(reads, "home.html", [], 5).map(({ id }) => id),
      ["written", "marked"],
    );
  });

  // witness: apps/server/src/zerops/design/designRecord.ts |   for (const [was, to] of renamed) moved[was] = [...(moved[was] ?? []), { to, told: at }]; →   for (const [was, to] of renamed) moved[was] = [...(moved[was] ?? []), { to, told: reads.at }];
  it("DG-WRITTENON: An agent's whole write of a page name belongs to the page it read there: one read before its Mate named that page apart (another's page took the name) is the page where it went; one never read, or read after the renaming, is the page the name has now; breaks: Kai's agent reads its new page, the page goes to ord-2 as Nora's takes the name, the agent writes the page whole under the old name and Nora's page is replaced at HQ", () => {
    const page = (id: string) => ({ id, ids: [`c:1:${id}`] });
    const ORD = { files: ["ord.html"], any: false };
    let reads = readsAfter({
      reads: readsOf(EMPTY_RECORD),
      before: {},
      after: { "ord.html": page("kai") },
      opening: [],
      open: [],
    });
    // Kai's agent reads its page; the page is named apart to ord-2 as Nora's takes the name.
    const read = readFrom(reads, "c1", reads.at, ORD, []);
    const apart = (before: ReturnType<typeof readsOf>) =>
      readsAfter({
        reads: before,
        before: { "ord.html": page("kai") },
        after: { "ord.html": page("nora"), "ord-2.html": page("kai") },
        opening: [],
        open: [],
        renamed: new Map([["ord.html", "ord-2.html"]]),
      });
    reads = apart(read);
    assert.strictEqual(writtenOn(reads, "ord.html"), "ord-2.html");
    // Never read: the page the name has now.
    assert.strictEqual(writtenOn(apart(readsOf(EMPTY_RECORD)), "ord.html"), "ord.html");
    // Read again after the renaming: Nora's page is what it read under that name.
    assert.strictEqual(writtenOn(readFrom(reads, "c1", reads.at, ORD, []), "ord.html"), "ord.html");
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |       .toSorted((a, b) => from[a]! - from[b]!) →       .toSorted((a, b) => from[b]! - from[a]!)
  it("DG-READSSTAY: A conversation's reading of a file stands past its turn, as the page stays in its agent's memory, until newer readings of that file push it out: at most eight, of whichever conversations, the earliest ended going first, and the versions only it held go with it; breaks: the reading just made goes before a morning one, and the agent's write from the page it just read is said on an older copy", () => {
    const home = (n: number) => ({ "home.html": { id: `h${n}`, ids: [`c:1:${n}`] } });
    const versions = (reads: ReturnType<typeof readsOf>) =>
      readVersions(reads, "home.html", []).map(({ id }) => id);
    const change = (reads: ReturnType<typeof readsOf>, n: number) =>
      readsAfter({ reads, before: home(n), after: home(n + 1), opening: [], open: [] });
    // Juno's conversation reads Home in the morning; Ana changes it.
    let reads = readFrom(change(readsOf(EMPTY_RECORD), 0), "juno", 1, HOME, []);
    reads = change(reads, 1);
    assert.deepStrictEqual(versions(reads), ["h1", "h2"]);
    // Seven other conversations read it after a change each: Juno's morning reading still stands.
    for (let n = 2; n < 9; n++) reads = readFrom(change(reads, n), `c${n}`, n + 1, HOME, []);
    assert.deepStrictEqual(versions(reads), ["h1", "h3", "h4", "h5", "h6", "h7", "h8", "h9"]);
    // An eighth: the morning reading, ended earliest, goes, and its version with it.
    reads = readFrom(change(reads, 9), "c9", 10, HOME, []);
    assert.deepStrictEqual(versions(reads), ["h3", "h4", "h5", "h6", "h7", "h8", "h9", "h10"]);
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |     from[readKey(conversation, file, at)] = reads.at; →     from[conversation] = at;
  it("DG-READBYFILE: An agent's reading of a file is begun only by a call that named that file, and ends none before it: reading another page of the design, or the design by a listing or a glob, adds none; breaks: the agent reads Home, Ana deletes a box there, the agent reads Plans and writes Home from its first read, and her box comes back", () => {
    const pages = (n: number) => ({
      "home.html": { id: `h${n}`, ids: n === 0 ? ["c:1:0", "c:1:1"] : ["c:1:0"] },
      "plans.html": { id: "p0", ids: [] },
    });
    const ana = (reads: ReturnType<typeof readsOf>) =>
      readsAfter({ reads, before: pages(0), after: pages(1), opening: [], open: [] });
    const first = readFrom(
      readsAfter({
        reads: readsOf(EMPTY_RECORD),
        before: {},
        after: pages(0),
        opening: [],
        open: [],
      }),
      "juno",
      1,
      HOME,
      [],
    );
    const drawn = ana(first);
    for (const named of [
      { files: ["plans.html"], any: false },
      { files: [], any: true },
      { files: ["plans.html"], any: true },
    ]) {
      const later = readFrom(drawn, "juno", drawn.at, named, []);
      // What the agent read of Home is still a base of its write, the box it saw among it.
      assert.deepStrictEqual(
        readVersions(later, "home.html", []).map(({ id }) => id),
        ["h0", "h1"],
      );
      assert.deepStrictEqual([...(readSeen(later, "home.html", []) ?? [])].toSorted(), [
        "c:1:0",
        "c:1:1",
      ]);
    }
    // Read first by a glob, then the design listed again: the first reading stands.
    const globbed = ana(
      readFrom(
        readsAfter({
          reads: readsOf(EMPTY_RECORD),
          before: {},
          after: pages(0),
          opening: [],
          open: [],
        }),
        "mira",
        1,
        { files: [], any: true },
        [],
      ),
    );
    const listed = readFrom(globbed, "mira", globbed.at, { files: [], any: true }, []);
    assert.deepStrictEqual([...(readSeen(listed, "home.html", []) ?? [])].toSorted(), [
      "c:1:0",
      "c:1:1",
    ]);
    // Home itself read again: its new reading stands beside the first.
    const again = readFrom(drawn, "juno", drawn.at, HOME, []);
    assert.deepStrictEqual(
      readVersions(again, "home.html", []).map(({ id }) => id),
      ["h0", "h1"],
    );
  });
});

// witness: apps/server/src/zerops/design/designRecord.ts | idsOf(text, "written").size === 0 → idsOf(text, "written").size < 0
it("DG-UNFINISHED: A page an agent's write left with no element in it, where the record holds one, is an unfinished write, never a wish: an empty file, a newline, a head without a body; a page with any element, a file that is no page, and a page the record holds none of are writes as any; breaks: an agent's script opens the page for writing and dies, the empty file stands, and nothing more the person draws there is ever saved", () => {
  const page = { id: "h1", ids: ["c:1:0", "c:1:1"] };
  const left = (file: string, text: string, held: typeof page | undefined) =>
    unfinishedWrite(file, text, held);
  assert.deepStrictEqual(
    [
      left("home.html", "", page),
      left("home.html", "\n", page),
      left("home.html", "<!doctype html>\n<title>Home</title>\n", page),
      left("home.html", "<!doctype html>\n<body>\n  <p>one</p>\n</body>\n", page),
      left("theme.css", "", page),
      left("home.html", "", { id: "h0", ids: [] }),
      left("home.html", "", undefined),
    ],
    [true, true, true, false, false, false, false],
  );
});

describe("a design's record on disk", () => {
  const style = (seat: string, clock: number) => ({
    seat,
    clock,
    file: "home.html",
    ops: [
      {
        op: "style" as const,
        id: "c:1:0",
        prop: "left",
        to: `${String(clock)}px`,
        from: null,
        add: [`left-[${String(clock)}px]`],
        drop: [],
      },
    ],
  });
  const saved = { step: style("s:mira", 1), at: 1 };
  const unsaved = { step: style("s:ana", 2) };
  // witness: apps/server/src/zerops/design/designRecord.ts |         const log = own.value.filter(({ step }) => !unsaved.has(stepFileKey(step))); →         const log = own.value;
  it.effect(
    "DG-RECORDTWO: A record is kept as its day's saved steps and the rest, the steps written first; a stop between the two leaves no step both saved and unsaved, and a record of one file is read with its log and written as two; breaks: a Mate killed in a save's write holds Ana's step as hers and as saved, and saves it twice",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const state = yield* fs.makeTempDirectoryScoped();
        const folder = `${state}/design-records`;
        // Today's one-file record: its log inside.
        yield* fs.makeDirectory(folder, { recursive: true });
        yield* fs.writeFileString(
          `${folder}/shop.json`,
          JSON.stringify({ ...EMPTY_RECORD, log: [saved], mine: [unsaved] }),
        );
        const first = yield* makeDesignRecords(state);
        const read = yield* first.read("shop");
        assert.strictEqual(read._tag, "record");
        if (read._tag !== "record") return;
        assert.deepStrictEqual(read.record.log, [saved]);
        yield* first.write("shop", read.record);
        assert.include(yield* fs.readFileString(`${folder}/shop+log.json`), '"s:mira"');
        assert.notInclude(yield* fs.readFileString(`${folder}/shop.json`), '"s:mira"');
        // A save's write stopped after the log: Ana's step logged, the rest still holding it unsaved.
        yield* fs.writeFileString(
          `${folder}/shop+log.json`,
          JSON.stringify([saved, { step: unsaved.step, at: 2 }]),
        );
        const again = yield* (yield* makeDesignRecords(state)).read("shop");
        assert.strictEqual(again._tag, "record");
        if (again._tag !== "record") return;
        assert.deepStrictEqual(again.record.log, [saved]);
        assert.deepStrictEqual(again.record.mine, [unsaved]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  // witness: apps/server/src/zerops/design/designRecord.ts | `${encodeURIComponent(name)}+log.json` → `${encodeURIComponent(name)}.log.json`
  it.effect(
    "DG-RECORDNAMES: Designs named Shop, Shop.log and Shop+log each keep their own unsaved and saved steps over a restart, whichever is written last, and one deleted takes nothing of another; breaks: Ana names a design Shop.log, and the unsaved work in Shop is gone at the Mate's next start",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const state = yield* fs.makeTempDirectoryScoped();
        const names = ["shop", "shop.log", "shop+log", "shop.log.log", "shop%2Blog"];
        const recordOf = (at: number) => ({
          ...EMPTY_RECORD,
          log: [{ step: style("s:mira", at + 1), at: 1 }],
          mine: [{ step: style("s:ana", at + 10) }],
        });
        for (const order of [names, names.toReversed()]) {
          const first = yield* makeDesignRecords(state);
          for (const name of order) yield* first.write(name, recordOf(names.indexOf(name)));
          const next = yield* makeDesignRecords(state);
          for (const [at, name] of names.entries())
            assert.deepStrictEqual(yield* next.read(name), {
              _tag: "record",
              record: recordOf(at),
            });
          yield* next.remove("shop.log");
          assert.deepStrictEqual(yield* next.read("shop"), { _tag: "record", record: recordOf(0) });
        }
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  // witness: apps/server/src/zerops/design/designRecord.ts | for (const file of there.filter((each) => each.endsWith(".log.json"))) → for (const file of [])
  it.effect(
    "DG-RECORDMOVED: The saved steps an earlier version kept stay a design's own at the first start and at each after it, with those logged since; breaks: after an update nobody can take back what they saved that day",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const state = yield* fs.makeTempDirectoryScoped();
        const folder = `${state}/design-records`;
        yield* fs.makeDirectory(folder, { recursive: true });
        const earlier = (log: ReadonlyArray<unknown>) =>
          fs.writeFileString(`${folder}/shop.log.json`, JSON.stringify(log));
        const logNow = Effect.gen(function* () {
          const read = yield* (yield* makeDesignRecords(state)).read("shop");
          return read._tag === "record" ? read.record.log : read._tag;
        });
        yield* fs.writeFileString(`${folder}/shop.json`, JSON.stringify(EMPTY_RECORD));
        yield* earlier([saved]);
        assert.deepStrictEqual(yield* logNow, [saved]);
        assert.deepStrictEqual(yield* logNow, [saved]);
        // The earlier version ran again meanwhile and saved: its steps join those kept.
        const later = { step: style("s:mira", 7), at: 3 };
        yield* earlier([saved, later]);
        assert.deepStrictEqual(yield* logNow, [saved, later]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  // witness: apps/server/src/zerops/design/designRecord.ts | return { _tag: "record" as const, record: { ...record.value, log, gone: {} } }; → return { _tag: "record" as const, record: { ...record.value, log } };
  it.effect(
    "DG-RECORDGONE: A record of an earlier version that still holds the deleted store of what folds took away is written again without it; breaks: every change of a design read since that version writes its old store anew, for good",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const state = yield* fs.makeTempDirectoryScoped();
        const folder = `${state}/design-records`;
        yield* fs.makeDirectory(folder, { recursive: true });
        const gone = { "home.html": { "c:1:0": ["<p>one</p>"] } };
        yield* fs.writeFileString(`${folder}/shop.json`, JSON.stringify({ ...EMPTY_RECORD, gone }));
        const records = yield* makeDesignRecords(state);
        const read = yield* records.read("shop");
        assert.strictEqual(read._tag, "record");
        if (read._tag !== "record") return;
        yield* records.write("shop", { ...read.record, clock: 1 });
        assert.deepStrictEqual(
          JSON.parse(yield* fs.readFileString(`${folder}/shop.json`)).gone,
          {},
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  // witness: apps/server/src/zerops/design/designRecord.ts | if (saidLog.get(name) !== record.log && (saidLog.has(name) || record.log.length > 0)) { → if (saidLog.get(name) !== record.log) {
  it.effect(
    "DG-RECORDFIRST: A design's first record stopped before it was written leaves the design new to this Mate, never lost; breaks: a Mate stops in the first write of a design's record, and at its next start what an agent drew in that design's folder is set aside as work whose owner nobody knows",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const state = yield* fs.makeTempDirectoryScoped();
        const folder = `${state}/design-records`;
        yield* fs.makeDirectory(folder, { recursive: true });
        // The record's own file cannot be put down: the write stops there.
        yield* fs.makeDirectory(`${folder}/shop.json.new`);
        const records = yield* makeDesignRecords(state);
        const stopped = yield* Effect.exit(records.write("shop", EMPTY_RECORD));
        assert.isTrue(stopped._tag === "Failure");
        yield* fs.remove(`${folder}/shop.json.new`);
        assert.deepStrictEqual(yield* (yield* makeDesignRecords(state)).read("shop"), {
          _tag: "none",
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  // witness: apps/server/src/zerops/design/designRecord.ts | kept && !steps → kept
  it.effect(
    "DG-RECORDMET: Where an earlier version let two designs' files meet, the one whose record stands keeps its unsaved steps, and the one whose record was written over is told as lost, never as new; breaks: after an update Ana's unsaved work in Shop is dropped because the design Shop.log was drawn in too",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const stateOf = (met: string) =>
          Effect.gen(function* () {
            const state = yield* fs.makeTempDirectoryScoped();
            const folder = `${state}/design-records`;
            yield* fs.makeDirectory(folder, { recursive: true });
            const shop = JSON.stringify({ ...EMPTY_RECORD, mine: [unsaved] });
            yield* fs.writeFileString(`${folder}/shop.json`, shop);
            yield* fs.writeFileString(`${folder}/shop.log.json`, met);
            yield* fs.writeFileString(`${folder}/shop.log.log.json`, JSON.stringify([saved]));
            return yield* makeDesignRecords(state);
          });
        // Shop.log was written last: its record stands, Shop's saved steps are gone.
        const own = JSON.stringify({ ...EMPTY_RECORD, clock: 5 });
        const recordLast = yield* stateOf(own);
        const shop = yield* recordLast.read("shop");
        assert.deepStrictEqual(shop, {
          _tag: "record",
          record: { ...EMPTY_RECORD, mine: [unsaved] },
        });
        assert.deepStrictEqual(yield* recordLast.read("shop.log"), {
          _tag: "record",
          record: { ...EMPTY_RECORD, clock: 5, log: [saved] },
        });
        // Shop's saved steps were written last: the record of Shop.log is gone.
        const logLast = yield* stateOf(JSON.stringify([saved]));
        assert.deepStrictEqual(yield* logLast.read("shop"), {
          _tag: "record",
          record: { ...EMPTY_RECORD, mine: [unsaved], log: [saved] },
        });
        assert.deepStrictEqual(yield* logLast.read("shop.log"), { _tag: "unknown" });
        assert.deepStrictEqual(yield* logLast.read("other"), { _tag: "none" });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
