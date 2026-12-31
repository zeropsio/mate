import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import type { OpStep } from "@t3tools/shared/design/ops";

import {
  announcedWrite,
  droppedNow,
  EMPTY_RECORD,
  firstSight,
  folderFiles,
  makeDesignRecords,
  prunedLog,
  sameTextNamed,
  unfinishedWrite,
  savedWebPage,
  sameTextOtherIds,
  stepsKept,
  toldNow,
} from "./designRecord.ts";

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

  // witness: apps/server/src/zerops/design/designRecord.ts |     kept.has(stepFileKey(step)) || →     true ||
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
  // witness: apps/server/src/zerops/design/designRecord.ts |     logged(step); →     false;
  it("DG-HEARDAPARTKEPT: Mira's page heard here under n-4.html that her save logged under n-5.html, its make and her step on it, leaves the live steps into the log under its new name and is not kept back as vanishing; her step on it the save did not hold stays live; breaks: the page heard under the old name is kept back by the record's own guard, stands under Juno's page's name for 45 s and is said as a step about to vanish", () => {
    const text = "<!doctype html>\n<html><body><p>Mira's</p></body></html>\n";
    const by = { kind: "mate" as const, id: "id-Mira", name: "Mira" };
    const make = (file: string): OpStep => ({
      seat: "id-Mira",
      clock: 50,
      file,
      ops: [{ op: "make" as const, file, text }],
    });
    const edit = (file: string, clock: number): OpStep => ({
      seat: "id-Mira",
      clock,
      file,
      ops: [],
    });
    const heard = (step: OpStep) => ({ step, at: 0, from: "run", by });
    const waits = heard(edit("n-4.html", 53));
    const before = {
      ...EMPTY_RECORD,
      theirs: [heard(make("n-4.html")), heard(edit("n-4.html", 52)), waits],
    };
    const after = {
      ...EMPTY_RECORD,
      theirs: [waits],
      log: [
        { step: make("n-5.html"), at: 0 },
        { step: edit("n-5.html", 52), at: 0 },
      ],
    };
    const { record, vanished } = stepsKept(before, after, new Set());
    assert.deepStrictEqual(
      [record.theirs.map(({ step }) => `${String(step.clock)} ${step.file}`), vanished],
      [["53 n-4.html"], []],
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
  // witness: apps/server/src/zerops/design/designRecord.ts |       runsOf(held).some((run) => !covered(runsOf(known?.[1]), run)) || →       runsOf(held).some((run) => covered(runsOf(known?.[1]), run)) ||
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
});

// witness: apps/server/src/zerops/design/designRecord.ts |     ? !/<body[\s>]/iu.test(text) →     ? false
it("DG-UNFINISHED: A page an agent's write left with no element in it, where the record holds one with elements or holds none of it (a new page), is an unfinished write, never a wish: an empty file, a newline, a head without a body; a page with any element, a file that is no page, a page the record holds with no element, a new page with a body and nothing in it (a blank page) and a new component, which has no body, once its template ends are writes as any; breaks: an agent's script opens the page for writing and dies, the empty file stands, and nothing more the person draws there is ever saved; or a new page's empty file is made a page whose later text folds to nothing", () => {
  const page = { id: "h1", ids: ["c:1:0", "c:1:1"] };
  const left = (
    file: string,
    text: string,
    held: { readonly id: string | null; readonly ids: ReadonlyArray<string> } | undefined,
  ) => unfinishedWrite(file, text, held);
  assert.deepStrictEqual(
    [
      left("home.html", "", page),
      left("home.html", "\n", page),
      left("home.html", "<!doctype html>\n<title>Home</title>\n", page),
      left("home.html", "<!doctype html>\n<body>\n  <p>one</p>\n</body>\n", page),
      left("theme.css", "", page),
      left("home.html", "", { id: "h0", ids: [] }),
      left("home.html", "", undefined),
      left("home.html", "", { id: null, ids: [] }),
      left("home.html", "<!doctype html>\n<title>Home</title>\n", undefined),
      left("home.html", "<!doctype html>\n<body>\n  <p>one</p>\n</body>\n", undefined),
      left(
        "home.html",
        '<!doctype html>\n<html>\n<body class="relative">\n</body>\n</html>\n',
        undefined,
      ),
      left("parts/day-pass.html", "", undefined),
      left("parts/day-pass.html", '<template name="Day pass">\n  <p>One day</p>\n', undefined),
      left("parts/day-pass.html", "<template>\n  <p>One day</p>\n</template>\n", undefined),
      left("parts/day-pass.html", "<p>One day</p>\n", undefined),
    ],
    [
      ...[true, true, true, false, false, false, true, true, true, false, false],
      ...[true, true, false, false],
    ],
  );
});

// witness: apps/server/src/zerops/design/designRecord.ts |   (cutOpen(text) || →   (false ||
it("DG-CUTOPEN: A page an agent's script wrote in part and flushed, ending inside a tag, a comment or a script's or style's own text, is a write underway, for a new page and one the record holds: never saved so; one cut between two elements or in the middle of a word is a page, and so is one whose quoted attribute holds a `>` or whose words hold a `<`; breaks: the page is saved with a tag cut open, `<h1 class=\"absolut<h1 class=…`, and the agent's own copy is written over with it", () => {
  const page = { id: "h1", ids: ["c:1:0", "c:1:1"] };
  const head =
    '<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative">\n';
  const cut = [
    `${head}  <h1 class="absolut`,
    `${head}  <h1`,
    `${head}  <!-- a note`,
    `${head}  <script>let a = 1;`,
    `${head}  <style>h1 { color: red }`,
    `${head}  <p title="a > b`,
  ];
  const pages = [
    `${head}  <h1 class="absolute">Half</h1>\n`,
    `${head}  <h1 class="absolute">Hal`,
    `${head}  <p title="a > b">one</p>\n`,
    `${head}  <p>a < b</p>\n`,
    `${head}  <script>let a = "<b>";</script>\n  <p>x</p>\n`,
  ];
  assert.deepStrictEqual(
    [
      cut.map((text) => unfinishedWrite("home.html", text, page)),
      cut.map((text) => unfinishedWrite("home.html", text, undefined)),
      pages.map((text) => unfinishedWrite("home.html", text, page)),
      unfinishedWrite("theme.css", "h1 { color:", page),
    ],
    [cut.map(() => true), cut.map(() => true), pages.map(() => false), false],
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

// witness: apps/server/src/zerops/design/designRecord.ts |   if (links.some((tag) => /\brel\s*=\s*["']?canonical\b/iu.test(tag))) return "a canonical address"; →   if (false) return "a canonical address";
it("DG-WEBPAGEMARK: A page whose head names another site is a web page saved from elsewhere: a script or a stylesheet from another address, a canonical or base address, sharing tags; a page of a design is none, nor is one whose words say canonical, nor one with a script or a stylesheet of its own; breaks: five web pages an agent's script downloaded into the folder its shell stood in become pages of the design on the person's canvas", () => {
  const ours = (head: string, body = '<main data-name="Hero"><h1>Plans</h1></main>') =>
    `<!doctype html>\n<title>Plans</title>\n<meta name="viewport" content="width=1440" />\n${head}<body class="bg-page">\n${body}\n</body>\n`;
  assert.deepStrictEqual(
    [
      ours(""),
      ours("", "<p>Set a canonical link in your head tag.</p>"),
      ours('<script src="scripts/menu.js"></script>\n<link rel="stylesheet" href="theme.css" />\n'),
      ours('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter" />\n'),
      ours('<script async src="//cdn.example.com/a.js"></script>\n'),
      ours('<link rel="canonical" href="https://example.com/" />\n'),
      ours('<base href="https://example.com/" />\n'),
      ours('<meta property="og:title" content="Example" />\n'),
      ours('<meta name="twitter:card" content="summary" />\n'),
    ].map(savedWebPage),
    [
      null,
      null,
      null,
      "a stylesheet from elsewhere",
      "a script from elsewhere",
      "a canonical address",
      "a base address",
      "sharing tags of a web page",
      "sharing tags of a web page",
    ],
  );
});
