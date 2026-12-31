import { assert, describe, it } from "@effect/vitest";
import type { DesignBy } from "@t3tools/contracts";
import {
  applyOps,
  fileNow,
  fileOps,
  idsOf,
  type IdText,
  keptAfter,
  madeIds,
  type Op,
  type OpStep,
  pageMade,
} from "@t3tools/shared/design/ops";

import { MANIFEST_FILE } from "@t3tools/shared/design/format";
import type { HoldsSaid } from "@t3tools/shared/design/holds";
import { heardSteps } from "./designLive.ts";
import { EMPTY_RECORD, idListOf, idsToSay, type Mine, prunedLog } from "./designRecord.ts";
import { idsLineOf, readSave, saveMessage } from "./designSave.ts";
import {
  type CameStep,
  changedAfter,
  madeGone,
  keptByCome,
  type LostHere,
  lossesToTellNow,
  untoldLost,
  fewestChanges,
  idsAfter,
  lostName,
  lostNotes,
  nameIn,
  drawnOn,
  bookOf,
  emptiedAgain,
  namedApart,
  onTheirPages,
  putTogether,
  seatTail,
  staleWrite,
  stepFileKey,
  theirsStand,
  takenBy,
  takeSave,
  undoneAgain,
  versionWithOwn,
  wishOf,
  keptLeftOut,
  writtenAgain,
  refusalSaid,
  nameNow,
  pageKeyOf,
  takeAwayGoes,
  judgedSteps,
  copyAsRecorded,
  backSaid,
  whoseStep,
  keptJoin,
  keptLines,
  agentLost,
  agentLostLine,
  askersOf,
  basesNamed,
  anewHeard,
  anewOver,
  OWN_CONVERSATION,
  folderWriterOf,
} from "./designSteps.ts";

const HOME = "home.html";
const page = (...cards: ReadonlyArray<string>) =>
  `<!doctype html>\n<html>\n<body>\n  <h1>Guestbook</h1>\n${cards.map((card) => `  <div class="card">${card}</div>\n`).join("")}</body>\n</html>\n`;
const K1 = "1".repeat(40);
const K2 = "2".repeat(40);

describe("a design's steps and saves, as ops on element ids", () => {
  /** A page folded at Juno's Mate: Mira's saves, Juno's own steps (one waiting, one an undo), Ben's live insert, Ann's let go. */
  const heldPage = () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const [, card] = [...ids.values()];
    const shade = (seat: string, clock: number, file = HOME) => ({
      seat,
      clock,
      file,
      ops: [{ op: "class" as const, id: card!, name: `s${String(clock)}`, to: true, from: false }],
    });
    const ben = `s:ben.b:7:0`;
    const put = putTogether({
      seat: "juno.j",
      project: new Map([[HOME, { text, ids }]]),
      mine: [
        { step: shade("juno.j", 5) },
        {
          step: {
            seat: "juno.j",
            clock: 6,
            file: HOME,
            ops: [{ op: "undo" as const, of: { seat: "juno.j", clock: 5 } }],
          },
        },
        { step: shade("juno.j", 8) },
        // Waits on Ben's unsaved insert.
        {
          step: {
            seat: "juno.j",
            clock: 9,
            file: HOME,
            ops: [{ op: "class" as const, id: ben, name: "s9", to: true, from: false }],
          },
        },
      ],
      theirs: [
        {
          step: {
            seat: "ben.b",
            clock: 7,
            file: HOME,
            ops: [
              { op: "insert" as const, id: ben, parent: card!, after: null, html: "<b>Ben</b>" },
            ],
          },
          at: 90_000,
          from: "ben\nrun\nshop",
          by: { kind: "person" as const, id: "u-ben", name: "Ben" },
        },
        {
          step: shade("ann.a", 4),
          at: 1_000,
          from: "ann\nrun\nshop",
          by: { kind: "person" as const, id: "u-ann", name: "Ann" },
        },
      ],
      log: [
        shade("mira.m", 1),
        shade("mira.m", 2),
        shade("mira.m", 3),
        shade("mira.m", 4, "plans.html"),
      ],
      now: 100_000,
      within: 45_000,
    });
    return put;
  };

  // witness: apps/server/src/zerops/design/designSteps.ts |       const gone = by === undefined ? madeByDropped(op) : undefined; →       const gone = undefined;
  it("DG-NOTSAVEDBY: Ana's recolour of a box Ben drew at another Mate, let go here unsaved after his Mate stopped, is told to her as not saved, by Ben's hand; breaks: she is told the box could not be put in place, nobody named", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const box = "s:mira.b:7:0";
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const drew = {
      step: {
        seat: "mira.b",
        clock: 7,
        file: HOME,
        ops: [
          { op: "insert" as const, id: box, html: "<div>Box</div>", parent: "body", after: null },
        ],
      },
      at: 1_000,
      from: "mira\nrun\nshop",
      by: ben,
    };
    const recolour: Mine = {
      step: {
        seat: "juno.a",
        clock: 8,
        file: HOME,
        ops: [{ op: "class", id: box, name: "rounded", to: true, from: false }],
      },
      by: ana,
    };
    const put = putTogether({
      seat: "juno.a",
      project: new Map([[HOME, { text, ids }]]),
      mine: [recolour],
      theirs: [drew],
      log: [],
      now: 100_000,
      within: 45_000,
    });
    const notes = lostNotes(
      put.lost,
      () => undefined,
      () => null,
      () => false,
      {
        kind: "mate",
        id: "juno",
        name: "Juno",
      },
    );
    assert.deepStrictEqual(
      notes.map(({ kind, who, unsaved }) => [kind, who, unsaved]),
      [["unplaced", [ben], true]],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |       one.by !== undefined && →       false &&
  it("DG-AGENTNOPLACE: What of an agent's own steps does not stand is said to its conversation once a page, at its next words, by whatever road it went: cfb.html's heading put into a body the page has no place in (a <title> before <html>) found no place; on home.html two of its things Ana deleted before seeing them are one line; a thing Ana deleted after its step (she had seen it) tells nobody; a person's own goes to her canvas, not here; breaks: an agent's part goes and nobody, not the agent, is told", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const step = (file: string, clock: number, ops: OpStep["ops"], seat = "juno") => ({
      seat,
      clock,
      file,
      ops,
    });
    const heading = {
      op: "insert" as const,
      id: "s:juno:5:0",
      html: '<h1 class="hero">Its b</h1>',
      parent: "body",
      after: null,
    };
    const words = {
      op: "text" as const,
      id: "s:juno.tab:2:0",
      to: "Body Mira1",
      from: "Autumn menu",
    };
    const look = {
      op: "class" as const,
      id: "s:juno.tab:3:0",
      name: "rounded",
      to: true,
      from: false,
    };
    const seenLook = { ...look, id: "s:juno.tab:4:0" };
    const deletedEarlier = { seat: "juno.tab", clock: 6 };
    const deletedLater = { seat: "juno.tab", clock: 9 };
    const lost: ReadonlyArray<LostHere> = [
      { mine: { step: step("cfb.html", 5, [heading]), conversation: "cA" }, op: heading },
      { mine: { step: step(HOME, 7, [words]), conversation: "cA" }, op: words, by: deletedEarlier },
      { mine: { step: step(HOME, 7, [look]), conversation: "cA" }, op: look, by: deletedEarlier },
      {
        mine: { step: step(HOME, 8, [seenLook]), conversation: "cA" },
        op: seenLook,
        by: deletedLater,
      },
      { mine: { step: step(HOME, 8, [look], "juno.tab"), by: ana }, op: look, by: deletedEarlier },
    ];
    const words2 = agentLost(
      lost,
      (one) =>
        one.op.op === "insert"
          ? { label: "Its b", tag: "h1" }
          : one.op === words
            ? { label: "Body Mira1", tag: "p" }
            : { label: "Card", tag: "div" },
      () => "Ana",
      () => "deleted",
    );
    const files = words2.get("cA")!;
    assert.deepStrictEqual(
      [
        agentLostLine("cfb.html", files.get("cfb.html")!),
        agentLostLine(HOME, files.get(HOME)!),
        words2.size,
      ],
      [
        "On cfb.html, your “Its b” found no place. Read the page again before you say what it holds.",
        "On home.html, Ana deleted the paragraph your “Body Mira1” stood in and the text your change was on, before seeing them. Read the page again before you say what it holds.",
        1,
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       (heard !== undefined →       (false
  it("DG-AGENTHEARD: An agent's thing another agent's write took is told to it where that write's page lacked its step (`heard`), whatever their order: written within a second, the later write that never heard the step tells it; one whose page held it took it knowingly and tells nothing; where a write says nothing of its page, the order decides as before; breaks: two agents write one page within a second, one of them whole into the folder, and the other's lines go without a word to it", () => {
    const step = (clock: number, ops: OpStep["ops"]) => ({ seat: "juno", clock, file: HOME, ops });
    const line = (id: string) => ({ op: "text" as const, id, to: "Its line", from: "Line" });
    const lacked = line("s:juno:3:0");
    const held = line("s:juno:4:0");
    const unsaid = line("s:juno:5:0");
    const lost: ReadonlyArray<LostHere> = [
      {
        mine: { step: step(7, [lacked]), conversation: "cA" },
        op: lacked,
        by: { seat: "mira", clock: 9 },
      },
      {
        mine: { step: step(7, [held]), conversation: "cA" },
        op: held,
        by: { seat: "mira", clock: 10 },
      },
      {
        mine: { step: step(7, [unsaid]), conversation: "cA" },
        op: unsaid,
        by: { seat: "mira", clock: 11 },
      },
    ];
    const heardOf = (one: LostHere): HoldsSaid | undefined =>
      one.by?.clock === 9
        ? [["juno", "1-6"]]
        : one.by?.clock === 10
          ? [["juno", "1-7"]]
          : undefined;
    const told = agentLost(
      lost,
      () => ({ label: "Its line", tag: "p" }),
      () => "Mira's agent",
      () => "changed",
      heardOf,
    );
    const losses = told.get("cA")?.get(HOME) ?? [];
    assert.deepStrictEqual(
      [agentLostLine(HOME, losses), losses.length],
      [
        "On home.html, Mira's agent changed the paragraph your “Its line” stood in, before seeing it, and that stands. Read the page again before you say what it holds.",
        1,
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     .filter((one) => !marked(one)) →     .filter(() => true)
  it("DG-MARKBESIDEWORDS: Ana took a mark out of Home's heading and set its words plain; Juno's agent put both back: what she is told names the heading's words alone, never the mark beside them, which a line could only name by its page; a mark put back in another line is told as before; breaks: Ana reads that Juno changed the words of Home's heading and Home after she did", () => {
    const ana = { kind: "person" as const, id: "u-Ana", name: "Ana", mate: "id-Juno" };
    const H1 = "c:847a:0";
    const MARK = "c:847a:1";
    const hers = {
      seat: "id-Juno.tab",
      clock: 3,
      file: HOME,
      ops: [
        {
          op: "delete" as const,
          id: MARK,
          was: "<i>to swap</i>",
          ids: [MARK],
          parent: H1,
          after: null,
        },
        {
          op: "runs" as const,
          id: H1,
          to: ["Plants to swap near you"],
          from: ["Plants ", { node: MARK, runs: ["to swap"] }, " near you"],
        },
      ],
    } as OpStep;
    const elsewhere = {
      ...hers.ops[0]!,
      id: "c:847a:5",
      ids: ["c:847a:5"],
      parent: "c:847a:4",
    } as OpStep["ops"][number];
    const by = { seat: "id-Juno", clock: 4 };
    const notes = lostNotes(
      [
        { mine: { step: hers, by: ana }, op: hers.ops[0]!, by, after: "both" },
        { mine: { step: hers, by: ana }, op: hers.ops[1]!, by, after: "both" },
        { mine: { step: hers, by: ana }, op: elsewhere, by, after: "both" },
      ] as never,
      () => ({ kind: "mate", id: "id-Juno", name: "Juno" }),
      (one) =>
        one.op.op === "runs"
          ? { label: "Plants to swap near you", tag: "h1" }
          : { label: "", tag: "i" },
      () => false,
      { kind: "mate", id: "id-Juno", name: "Juno" },
    );
    assert.deepStrictEqual(
      notes.map(({ of, id }) => [of, id]),
      [
        ["words", H1],
        ["all", "c:847a:5"],
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |         hands.set(hand.conversation, at > 0); →         if (at === 0) hands.set(hand.conversation, false);
  it("DG-RENAMERTOLD: c1 made dawn.html, c2 renamed it to dusk.html, and another Mate's agent takes dusk.html away: both are told, the maker as the page it made, the renamer as the page it named so; the one that takes it away is never told its own act; breaks: an agent renames a page and another removes or renames it, and the renamer is told nothing", () => {
    const TEXT = page("<h1>Dawn</h1>\n");
    const make = {
      seat: "id-Juno",
      clock: 1,
      file: "dawn.html",
      ops: [{ op: "make" as const, file: "dawn.html", text: TEXT }],
    };
    const away = {
      seat: "id-Juno",
      clock: 2,
      file: "dawn.html",
      ops: [{ op: "drop" as const, file: "dawn.html", was: TEXT }],
    };
    const into = {
      seat: "id-Juno",
      clock: 2,
      file: "dusk.html",
      ops: [{ op: "make" as const, file: "dusk.html", text: TEXT }],
    };
    const gone = {
      seat: "id-Mira",
      clock: 3,
      file: "dusk.html",
      ops: [{ op: "drop" as const, file: "dusk.html", was: TEXT }],
    };
    const agent = { kind: "mate" as const, id: "id-Juno", name: "Juno" };
    const steps = [
      { step: make, by: agent, conversation: "c1" },
      { step: away, by: agent, conversation: "c2" },
      { step: into, by: agent, conversation: "c2" },
      { step: gone, by: { kind: "mate" as const, id: "id-Mira", name: "Mira" } },
    ];
    const told = madeGone(
      [{ step: gone, at: 1000 }],
      steps,
      new Map(),
      "id-Juno",
      () => "Mira's agent",
      () => false,
      new Set(),
      1000,
    );
    assert.deepStrictEqual(
      told.map(({ conversation, word }) => [
        conversation,
        word.how,
        word.page,
        word.named === true,
      ]),
      [
        ["c1", "deleted", "dusk.html", false],
        ["c2", "deleted", "dusk.html", true],
      ],
    );
    assert.deepStrictEqual(
      keptLines(
        { k: { who: [], cut: false, removal: false, made: told[1]!.word } },
        () => "dusk.html",
      ),
      ["Mira's agent deleted dusk.html, which you named so."],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | return id === undefined ? [] : [id]; → return [];
  it("DG-ASKEDBY: Who asked a conversation's turn is each person whose words it answers: her own words, or her steer into another's turn, name her; a crew's words, and a turn whose words are not known (begun before a start), name nobody; breaks: a page Ana asked to have written anew is told to her as taken, or one Ben asked for is never told to her", () => {
    const her = { kind: "person" as const, subject: "zerops-user:u-ana" };
    const ben = { kind: "person" as const, subject: "zerops-user:u-ben" };
    const crew = { kind: "crew" as const, startedBy: "zerops-user:u-ana" };
    assert.deepStrictEqual(
      [
        askersOf([her]),
        askersOf([ben, her]),
        askersOf([crew]),
        askersOf([undefined]),
        askersOf([]),
      ],
      [["u-ana"], ["u-ben", "u-ana"], [], [], []],
    );
  });

  /** Steps on the pages of DG-ANEWOVER and DG-PAGEANEW: Ana's p0, c1's p1, Ben's q0 with Ana's words in it. */
  const anewPages = () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "id-Juno" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "id-Juno" };
    const made = (seat: string, clock: number, file: string) => ({
      seat,
      clock,
      file,
      ops: [{ op: "make" as const, file, text: "" }],
    });
    const gone = (id: string) => ({
      op: "delete" as const,
      id,
      was: "",
      ids: [],
      parent: "body",
      after: null,
    });
    const known = [
      { step: made("id-Juno", 2, "p1.html"), conversation: "c1" },
      { step: made("id-Juno", 3, "q0.html"), by: ben },
      {
        step: {
          seat: "id-Juno.tab",
          clock: 4,
          file: "q0.html",
          ops: [{ op: "text" as const, id: "s:id-Juno:3:0", to: "Hers", from: "" }],
        },
        by: ana,
      },
    ];
    // Ana made p0 days ago: no step known here holds it, the design's saves do.
    const saved = [{ step: made("id-Juno", 1, "p0.html"), by: ana }];
    return { ana, ben, gone, known, saved };
  };

  // witness: apps/server/src/zerops/design/designSteps.ts |   wroteOver(file, ops, steps, own).persons.filter((one) => !asked.includes(one.id)); →   wroteOver(file, ops, steps, own).persons;
  it("DG-ANEWOVER: Who an agent's write of a page its conversation never read is told to is worked out where it is written: each person whose things on it the write deletes or sets otherwise, by the steps known here and those the design's saves carry, but whoever asked its turn; nobody for a page of nobody's; breaks: Ana's page made days ago is replaced and she is never told, or she is told of a page she asked for", () => {
    const { ana, ben, gone, known, saved } = anewPages();
    const over = (file: string, id: string, asked: ReadonlyArray<string>, carried = saved) =>
      anewOver(file, [gone(id)], [...known, ...carried], "c2", asked).map(({ name }) => name);
    assert.deepStrictEqual(
      [
        over("p0.html", "s:id-Juno:1:0", []),
        over("p0.html", "s:id-Juno:1:0", [], []),
        over("p0.html", "s:id-Juno:1:0", [ana.id]),
        over("q0.html", "s:id-Juno:3:0", [ben.id]),
        over("q0.html", "s:id-Juno:3:0", []),
        over("p1.html", "s:id-Juno:2:0", []),
        over("r0.html", "s:id-Juno:9:0", []),
      ],
      [["Ana"], [], [], ["Ana"], ["Ben", "Ana"], [], []],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |         once(person.id) ? [{ file: step.file, who, whole, person }] : [], →         [],
  it("DG-PAGEANEW: An agent's write of a page its conversation never read, heard at this Mate or at another, is told once to each person its mark names, by the writer, and to each other conversation here whose page it was; never for a person's own step, or one taken in longer than its while ago; breaks: Ana's saved page is replaced by Juno's agent and she is never told", () => {
    const { ana, gone, known } = anewPages();
    const juno = { kind: "mate" as const, id: "id-Juno", name: "Juno" };
    const mira = { kind: "mate" as const, id: "id-Mira", name: "Mira" };
    const now = 60 * 60_000;
    const wrote = (
      seat: string,
      clock: number,
      file: string,
      taken: string,
      over: ReadonlyArray<DesignBy>,
      more: { readonly by?: DesignBy; readonly conversation?: string; readonly at?: number } = {},
    ) => ({
      step: { seat, clock, file, ops: [gone(taken)], unread: { over } },
      at: more.at ?? now,
      ...(more.by === undefined ? {} : { by: more.by }),
      ...(more.conversation === undefined ? {} : { conversation: more.conversation }),
    });
    const first = wrote("id-Juno", 10, "p0.html", "s:id-Juno:1:0", [ana], { conversation: "c2" });
    const heard = anewHeard(
      [
        // Here, by c2.
        first,
        // At Mira.
        wrote("id-Mira", 11, "q0.html", "s:id-Juno:3:0", [ana], { by: mira }),
        // Heard again.
        first,
        // c1's page, by c4: nobody's of a person.
        wrote("id-Juno", 13, "p1.html", "s:id-Juno:2:0", [], { conversation: "c4" }),
        // A person's step.
        wrote("id-Juno.tab", 15, "p0.html", "s:id-Juno:1:0", [ana], { by: ana }),
        // Long ago.
        wrote("id-Juno", 16, "p0.html", "s:id-Juno:1:0", [ana], { conversation: "c2", at: 0 }),
      ],
      known,
      (one) => one.by ?? juno,
      new Set<string>(),
      now,
    );
    assert.deepStrictEqual(heard, [
      { file: "p0.html", who: juno, whole: true, person: ana },
      { file: "q0.html", who: mira, whole: true, person: ana },
      { file: "p1.html", who: juno, whole: true, conversation: "c1" },
    ]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |     (agent !== null && step.unread !== undefined) || → false ||
  it("DG-ANEWNOTDELETED: What another Mate's agent took of Ana's in a write of a page its conversation never read is not also told as deleted after her: the page written anew is said instead; breaks: Ana reads both that Mira deleted her box and that Mira wrote her page anew", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
    const mira = { kind: "mate" as const, id: "mira", name: "Mira" };
    const box = "c:1:2";
    const gone = { op: "delete" as const, id: box, was: "", ids: [], parent: "body", after: null };
    const hers = {
      step: {
        seat: "juno.a",
        clock: 1,
        file: HOME,
        ops: [
          {
            op: "style" as const,
            id: box,
            prop: "left",
            to: "10px",
            from: null,
            add: ["left-[10px]"],
            drop: [],
          },
        ],
      },
      by: ana,
      at: 0,
    };
    const told = (unread?: { readonly over: ReadonlyArray<DesignBy> }) =>
      changedAfter(
        new Map(),
        [
          hers,
          {
            step: {
              seat: "mira",
              clock: 2,
              file: HOME,
              ops: [gone],
              ...(unread ? { unread } : {}),
            },
            by: mira,
            at: 0,
          },
        ],
        "juno",
        new Set(),
        0,
      ).length;
    assert.deepStrictEqual([told(), told({ over: [ana] })], [1, 0]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |   return diffIds(before, after, stamp); →   return applyOps(file, put.text, put.ids, diffOps(put, after, { ...stamp, seat: `${stamp.seat}~` })).ids;
  it("DG-IDSOWN: A thing of an agent's write that its step's ops did not put on the page (an insert that found no place) is called by the id its own step makes, never by one no step makes; what stood keeps its id; breaks: the next write of that page names that id, waits for good for a step that never comes, and its Mate says saving until it stops", () => {
    const page = (body: string) => `<!doctype html><html><body>${body}</body></html>`;
    const before = { text: page("<h1>One</h1>"), ids: new Map([[0, "s:id-Juno:9:0"]]) };
    const step = { seat: "id-Juno", clock: 23 };
    const ids = idsAfter("n9.html", before, [], page("<h1>One</h1><p>Two</p>"), step);
    assert.deepStrictEqual([...ids.values()], ["s:id-Juno:9:0", "s:id-Juno:23:0"]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |   bases.map((one) => (one === null || namesAll(file, one) ? one : standing)); →   bases;
  it("DG-BASESHORT: An agent's whole write of a page whose last reading is short of ids (made empty and filled before, in a record from then) is said on the page as the design holds it: every op names its thing, each element of the write stands exactly once, and Ana's box, drawn after its reading, stands; breaks: the write's step holds ops with no id, it cannot be kept, and from then on its Mate saves nothing", () => {
    const P = "n0.html";
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "id-Juno" };
    const html = (body: string) =>
      `<!doctype html>\n<html>\n<head><title>N</title></head>\n<body class="relative">\n${body}</body>\n</html>\n`;
    const two = (words: string) =>
      `  <h1 class="absolute">New ${words}</h1>\n  <p class="absolute">Words ${words}</p>\n`;
    const made = {
      step: {
        seat: "id-Mira",
        clock: 28,
        file: P,
        ops: [{ op: "make" as const, file: P, text: html(two("Mira")) }],
      },
    };
    const box = {
      seat: "id-Juno.tab",
      clock: 30,
      file: P,
      ops: [
        {
          op: "insert" as const,
          id: "s:id-Juno.tab:30:0",
          html: '<div class="absolute" data-name="Box">Ana box</div>',
          parent: "body",
          after: "s:id-Mira:28:1",
        },
      ],
    };
    const steps = [made, { step: box, by: ana }];
    const standing = fileNow(
      P,
      null,
      steps.map(({ step }) => step),
    ).file!;
    const reading = { text: html(two("Juno2")), ids: new Map<number, string>() };
    const after = html(two("Juno12"));
    const stamp = { seat: "id-Juno", clock: 60 };
    const said = fewestChanges(P, basesNamed(P, [reading], standing), after, stamp).ops;
    const ops = theirsStand({
      file: P,
      page: standing,
      steps,
      after,
      said,
      saw: 29,
      during: new Map([[stepFileKey(box), true]]),
    });
    const page = fileNow(P, null, [
      ...steps.map(({ step }) => step),
      { ...stamp, file: P, ops },
    ]).file!;
    const once = (words: string) => page.text.split(words).length - 1;
    assert.deepStrictEqual(
      [
        ops.every((op) => !("id" in op) || typeof op.id === "string"),
        once("New Juno12"),
        once("Words Juno12"),
        once("Ana box"),
        new Set(page.ids.values()).size === page.ids.size,
      ],
      [true, 1, 1, 1, true],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |       const live = [...input.mine, ...theirs].flatMap(({ step }) => → const live = [...input.mine, ...input.theirs].flatMap(({ step }) =>
  it("DG-HOLDSFOLDED: A page's text says it holds what the project's saves hold of it up to their counter and every live step folded into it, a waiting one and an undo too, and never another Mate's step let go past its while; breaks: a canvas folds a let-go step again over a text that never held it", () => {
    const put = heldPage();
    assert.strictEqual(put.dropped.length, 1);
    assert.deepStrictEqual(put.holds.get(HOME), [
      ["ann.a", "", "4"],
      ["ben.b", "7"],
      ["juno.j", "5-6,8-9"],
      ["mira.m", "1-3"],
    ]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |       const gone = [...(input.letGo ?? []), ...dropped.map(({ step }) => step)].filter( →       const gone = [...dropped.map(({ step }) => step)].filter(
  it("DG-LETGONAMED: A text names let go every step of another Mate's this Mate let go on its file, now or in an earlier fold, after a restart too, never one of another file; breaks: a canvas at rest keeps a colleague's heard step Juno let go a fold ago, and shows its old value for ever", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const put = putTogether({
      seat: "juno.j",
      project: new Map([[HOME, { text, ids }]]),
      mine: [],
      theirs: [],
      log: [],
      letGo: [
        { seat: "cid.c", clock: 3, file: HOME },
        { seat: "cid.c", clock: 4, file: HOME },
        { seat: "cid.c", clock: 5, file: "plans.html" },
      ],
      now: 100_000,
      within: 45_000,
    });
    assert.deepStrictEqual(put.holds.get(HOME), [["cid.c", "", "3-4"]]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |     one.file === file || (file === MANIFEST_FILE && !put.see.has(one.file)); →     one.file === file;
  it("DG-NOTEXT: Steps of a page that shows no text here, made and taken back before any text of it, are named in design.json's text, held or let go, as every step heard is named in some text; breaks: a canvas that heard the page's make and lost the word of its undo shows the page for good, nobody naming its make", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const copy = "page-copy.html";
    const theirs = (clock: number, ops: ReadonlyArray<Op>) => ({
      step: { seat: "mira.m", clock, file: copy, ops },
      at: 90_000,
      from: "mira\nrun\nshop",
      by: { kind: "person" as const, id: "u-ana", name: "Ana" },
    });
    const put = putTogether({
      seat: "juno.j",
      project: new Map([
        [HOME, { text, ids }],
        [MANIFEST_FILE, { text: "{}\n", ids: new Map() }],
      ]),
      mine: [],
      theirs: [
        theirs(1, [{ op: "make", file: copy, text: page("copy") }]),
        theirs(3, [{ op: "undo", of: { seat: "mira.m", clock: 1 } }]),
      ],
      log: [],
      letGo: [{ seat: "cid.c", clock: 5, file: "gone.html" }],
      now: 100_000,
      within: 45_000,
    });
    assert.strictEqual(put.see.has(copy), false);
    assert.deepStrictEqual(put.holds.get(MANIFEST_FILE), [
      ["cid.c", "", "5"],
      ["mira.m", "1,3"],
    ]);
    assert.deepStrictEqual(put.holds.get(HOME), []);
  });

  // witness: apps/server/src/zerops/design/designLive.ts | step.seat === change.mate || step.seat.startsWith(`${change.mate}.`) → (step.seat === change.mate || step.seat.startsWith(`${change.mate}.`)) && step.ops.length > 0
  it("DG-HEARDEMPTY: A step heard from another Mate with no ops (an undo that Mate refused, kept as nothing) is held here and named at once in its file's text; breaks: a canvas that heard the undo whole over the room shows it taken until a save of that Mate reaches this one", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const heard = heardSteps({ mate: "mira" }, HOME, [
      {
        seat: "mira.m",
        clock: 41,
        ops: [
          {
            op: "style",
            id: card,
            prop: "left",
            to: "225px",
            from: null,
            add: ["left-[225px]"],
            drop: [],
          },
        ],
      },
      { seat: "mira.m", clock: 42, ops: [] },
    ]).map((step) => ({
      step,
      at: 90_000,
      from: "mira\nrun\nshop",
      by: { kind: "person" as const, id: "u-ana", name: "Ana" },
    }));
    const put = putTogether({
      seat: "juno.j",
      project: new Map([[HOME, { text, ids }]]),
      mine: [],
      theirs: heard,
      log: [],
      now: 100_000,
      within: 45_000,
    });
    assert.deepStrictEqual(put.holds.get(HOME), [["mira.m", "41-42"]]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |       if ((op.op === "runs" || op.op === "text") && typedOn.has(`${step.file}\n${op.id}`)) →       if (false)
  it("DG-TYPEDUNDOTOLD: Ana's undo of her typing, saved before Ben's typing over her words comes in his save, is told not taken back once, by his first step, as it is taken in: Ben in one step or in three, at another Mate or at hers; breaks: her heading stays Ben's and nobody tells her why her words did not come back (D9's 71242)", () => {
    const H = "c:p0:0";
    const pageOf = (line: string) => `<title>Home</title>\n<body>\n  <h1>${line}</h1>\n</body>\n`;
    const typed = (seat: string, clock: number, from: string, to: string): OpStep => ({
      seat,
      clock,
      file: HOME,
      ops: [{ op: "runs", id: H, from: [from], to: [to] }],
    });
    const ana = typed("juno.ana", 3, "Whole Mira8", "Ana40 anaheadline40");
    const undo: OpStep = {
      seat: "juno.ana",
      clock: 9,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "juno.ana", clock: 3 } }],
    };
    const told = (seat: string, steps: number) => {
      const ben = [
        typed(seat, 5, "Ana40 anaheadline40", steps === 1 ? "Ben43 benheadline43" : "Ben4"),
        ...(steps === 1
          ? []
          : [typed(seat, 6, "Ben4", "Ben43"), typed(seat, 7, "Ben43", "Ben43 benheadline43")]),
      ];
      const all = [ana, undo, ...ben];
      const page = { text: pageOf("Ben43 benheadline43"), ids: idsOf(pageOf("Whole Mira8"), "p0") };
      return keptByCome(
        ben,
        [ana, undo, ...(seat.startsWith("juno") ? ben : [])].map((step) => ({ step })),
        (file) => fileNow(file, page, all, { holds: (step) => all.includes(step) }).lost,
      ).map(
        ({ mine, by }) =>
          `${mine.step.seat}:${String(mine.step.clock)}←${by?.seat}:${String(by?.clock)}`,
      );
    };
    assert.deepStrictEqual(
      [told("mira.ben", 1), told("mira.ben", 3), told("juno.ben", 1), told("juno.ben", 3)],
      [
        ["juno.ana:9←mira.ben:5"],
        ["juno.ana:9←mira.ben:5"],
        ["juno.ana:9←juno.ben:5"],
        ["juno.ana:9←juno.ben:5"],
      ],
    );
  });

  // witness: packages/shared/src/design/ops.ts | kept === undefined ? by === undefined || !later(by, step) : kept === "saved"; → kept === undefined ? by === undefined || !later(by, step) : true;
  it("DG-HELDUNDO: Her undo of a card she drew, saved, is told not taken back only once the saves hold the other seat's earlier-stamped work that keeps the card; work not saved yet (a move made on a view that had not heard her undo, which its own Mate may still drop) tells nothing, and work its maker took back again tells nothing; breaks: the card stands again and nobody says why, or a line says the card was changed after her undo and at rest it is gone", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const made = "s:mira.m:337:0";
    const draw: OpStep = {
      seat: "mira.m",
      clock: 337,
      file: HOME,
      ops: [
        {
          op: "insert",
          id: made,
          parent: "body",
          after: null,
          html: '<div class="absolute left-[40px]">k448</div>',
        },
      ],
    };
    const undo: OpStep = {
      seat: "mira.m",
      clock: 346,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "mira.m", clock: 337 } }],
    };
    const align: OpStep = {
      seat: "juno.j",
      clock: 344,
      file: HOME,
      ops: [
        {
          op: "style",
          id: made,
          prop: "left",
          to: "588px",
          from: null,
          add: ["left-[588px]"],
          drop: ["left-[40px]"],
        },
      ],
    };
    const alignBack: OpStep = {
      seat: "juno.j",
      clock: 350,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "juno.j", clock: 344 } }],
    };
    // Anything live on the page (a colleague's recolour of the old card): the page is folded again.
    const card = [...ids.values()][1]!;
    const recolour: OpStep = {
      seat: "juno.k",
      clock: 360,
      file: HOME,
      ops: [
        {
          op: "style",
          id: card,
          prop: "color",
          to: "red",
          from: null,
          add: ["text-red"],
          drop: [],
        },
      ],
    };
    const told = (log: ReadonlyArray<OpStep>, live: ReadonlyArray<OpStep>) =>
      putTogether({
        seat: "mira",
        project: new Map([[HOME, { text, ids }]]),
        mine: [],
        theirs: [...live, recolour].map((step) => ({
          step,
          at: 90_000,
          from: "juno\nrun\nshop",
          by: { kind: "person" as const, id: "u-ana", name: "Ana" },
        })),
        log,
        now: 100_000,
        within: 45_000,
      }).lost.map(({ mine, op, by, kept }) => [mine.step.clock, op.op, by?.clock, kept]);
    assert.deepStrictEqual(
      [
        // k448: the holder saved.
        told([draw, align, undo], []),
        // k42: the holder heard live, not saved yet.
        told([draw, undo], [align]),
        // The holder saved, then taken back by its maker.
        told([draw, align, undo, alignBack], []),
      ],
      [[[346, "undo", 344, "saved"]], [], []],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |     return Math.max(undoAt, holderAt) + AFTER_MS > now; →     return undoAt + AFTER_MS > now;
  it("DG-HELDLATE: An undo whose holder a save takes eleven minutes after the undo was taken in is told when that save comes; one whose undo and holder are both older than its while tells nothing (a told loss stays told only that long, so it is told once); breaks: her undo stays standing for good and is never said, because the holder's Mate saved late", () => {
    const undo: OpStep = {
      seat: "mira.m",
      clock: 346,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "mira.m", clock: 337 } }],
    };
    const lost: LostHere = {
      mine: { step: undo },
      op: undo.ops[0]!,
      by: { seat: "juno.j", clock: 344 },
      kept: "saved",
    };
    const now = 30 * 60_000;
    const holder = stepFileKey({ seat: "juno.j", clock: 344, file: HOME });
    const taken = (undoAgo: number, holderAgo: number) =>
      new Map([
        [stepFileKey(undo), now - undoAgo * 60_000],
        [holder, now - holderAgo * 60_000],
      ]);
    assert.deepStrictEqual(
      [
        lossesToTellNow([lost], taken(11, 0), now).length,
        lossesToTellNow([lost], taken(21, 11), now).length,
      ],
      [1, 0],
    );
  });

  // witness: packages/shared/src/design/ops.ts | kept === undefined ? by === undefined || !later(by, step) : kept === "saved"; → true;
  it("DG-UNDOTAKEN: Her earlier tab's undo of a deletion, saved, that brought a box back is never told as not taken back when her later tab deletes the box again: it was taken back, and only what another's later work keeps is so told; breaks: one person alone reads that something was changed after her undo, which worked", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const was = '<div class="card">one</div>';
    const del = (seat: string, clock: number): OpStep => ({
      seat,
      clock,
      file: HOME,
      ops: [{ op: "delete", id: card, was, ids: [card], parent: "body", after: null }],
    });
    const undo = (seat: string, clock: number, of: number): OpStep => ({
      seat,
      clock,
      file: HOME,
      ops: [{ op: "undo", of: { seat, clock: of } }],
    });
    const put = putTogether({
      seat: "mira",
      project: new Map([[HOME, { text, ids }]]),
      mine: [
        { step: del("mira.b", 51), by: { kind: "person" as const, id: "u-ana", name: "Ana" } },
      ],
      theirs: [],
      log: [del("mira.a", 20), undo("mira.a", 21, 20)],
      now: 100_000,
      within: 45_000,
    });
    assert.ok(![...(put.see.get(HOME)?.ids.values() ?? [])].includes(card));
    assert.deepStrictEqual(
      put.lost.map(({ mine, op }) => [mine.step.seat, mine.step.clock, op.op]),
      [],
    );
  });

  // witness: packages/shared/src/design/ops.ts | kept === undefined ? by === undefined || !later(by, step) : kept === "saved"; → true;
  it("DG-UNDOTAKENUNSAVED: Her tab's undo of a deletion that brought a box back, not saved yet, is never told as not taken back when her other tab deletes the box again: an undo is said not taken back only where another's later work keeps its thing, saved or not; breaks: one person alone reads that something was changed after her undo, which worked", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const was = '<div class="card">one</div>';
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const del = (seat: string, clock: number): OpStep => ({
      seat,
      clock,
      file: HOME,
      ops: [{ op: "delete", id: card, was, ids: [card], parent: "body", after: null }],
    });
    const undo: OpStep = {
      seat: "mira.a",
      clock: 21,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "mira.a", clock: 20 } }],
    };
    const put = putTogether({
      seat: "mira",
      project: new Map([[HOME, { text, ids }]]),
      mine: [
        { step: del("mira.a", 20), by: ana },
        { step: undo, by: ana },
        { step: del("mira.b", 51), by: ana },
      ],
      theirs: [],
      log: [],
      now: 100_000,
      within: 45_000,
    });
    assert.ok(![...(put.see.get(HOME)?.ids.values() ?? [])].includes(card));
    assert.deepStrictEqual(
      put.lost.map(({ mine, op }) => [mine.step.seat, mine.step.clock, op.op]),
      [],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |   const ids = fileNow(step.file, page, all, { placed }).file?.ids ?? new Map<number, Id>(); →   const ids = page?.ids ?? new Map<number, Id>();
  it("DG-UNDOFOLD: Ana's undo of her resize of a button is judged on all her Mate knows of the page, as it folds: her other tab's deletion of the button, taken but not yet put down in the folder, has taken it away, so her undo is kept as sent and she is told; breaks: the folder, last given the page with the button, says it stands, and her undo is taken as done without a word while the button is gone", () => {
    const text = `<!doctype html>\n<html>\n<body>\n  <x-button class="w-20">Go</x-button>\n  <p>Open</p>\n</body>\n</html>\n`;
    const ids = idsOf(text, K1);
    const [button] = [...ids.values()];
    const at = (seat: string, clock: number, ops: OpStep["ops"]): OpStep => ({
      seat,
      clock,
      file: HOME,
      ops,
    });
    const resized = at("juno.a", 46, [
      { op: "class", id: button!, name: "w-40", to: true, from: false },
    ]);
    const deleted = at("juno.b", 63, [
      {
        op: "delete",
        id: button!,
        was: '<x-button class="w-20 w-40">Go</x-button>',
        ids: [button!],
        parent: "body",
        after: null,
      },
    ]);
    const undo = at("juno.a", 70, [{ op: "undo", of: { seat: "juno.a", clock: 46 } }]);
    const again = undoneAgain(undo, [resized, deleted], { text, ids });
    assert.deepStrictEqual(
      [again.told.length, again.step.ops],
      [1, [{ op: "undo", of: { seat: "juno.a", clock: 46 } }]],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |     standing.has(one.op.id); →     true;
  it("DG-NOTYETHERE: Her undo of her typing in a box another's step made, taken before her Mate has heard that step, says nothing and is kept as sent, to take her typing back when the box comes; a box somebody deleted after her typing is still told as no longer there; breaks: she reads that something was changed after an undo that stood everywhere, because she typed into a colleague's new box seen over the room before her Mate had it", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const box = "s:juno.b:135:0";
    const typed: OpStep = {
      seat: "hull.f",
      clock: 139,
      file: HOME,
      ops: [{ op: "runs", id: box, to: ["t148xx"], from: ["k85"] }],
    };
    const undo: OpStep = {
      seat: "hull.f",
      clock: 141,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "hull.f", clock: 139 } }],
    };
    const notYet = undoneAgain(undo, [typed], { text, ids });
    const gone = undoneAgain(
      undo,
      [
        typed,
        {
          seat: "juno.b",
          clock: 140,
          file: HOME,
          ops: [
            {
              op: "delete",
              id: box,
              was: "<div>k85</div>",
              ids: [box],
              parent: "body",
              after: null,
            },
          ],
        },
      ],
      { text, ids },
    );
    assert.deepStrictEqual(
      [notYet.told.length, notYet.step.ops.length, gone.told.length],
      [0, 1, 1],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | const said = (seat: string) => liveSeats.has(seat) || (input.saidOf?.(seat, file) ?? true); → const said = (seat: string) => liveSeats.has(seat) || true;
  it("DG-HOLDSLATELY: What a text holds names the saves of a seat only where that seat drew on the file lately, or has a live step on it, never every seat that ever drew; breaks: a design worked on for weeks sends hundreds of seats with every page", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const [, card] = [...ids.values()];
    const shade = (seat: string, clock: number) => ({
      seat,
      clock,
      file: HOME,
      ops: [{ op: "class" as const, id: card!, name: `s${String(clock)}`, to: true, from: false }],
    });
    const put = putTogether({
      seat: "juno.j",
      project: new Map([[HOME, { text, ids }]]),
      mine: [{ step: shade("juno.j", 9) }],
      theirs: [],
      log: [shade("old.o", 1), shade("juno.j", 2), shade("ben.b", 3)],
      now: 0,
      within: 45_000,
      saidOf: (seat) => seat === "ben.b",
    });
    assert.deepStrictEqual(put.holds.get(HOME), [
      ["ben.b", "1-3"],
      ["juno.j", "1-2,9"],
    ]);
  });

  // witness: packages/shared/src/design/holds.ts |     if (last !== undefined && from <= last[1] + 1) last[1] = Math.max(last[1], end); →     if (last !== undefined && from <= last[1]) last[1] = Math.max(last[1], end);
  it("DG-HOLDSRANGES: What a text holds is said per seat in ranges, a step right after the saves' counter or the step before joining its range; breaks: a canvas reads a held step as one apart and folds it again", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const [, card] = [...ids.values()];
    const shade = (clock: number) => ({
      seat: "juno.j",
      clock,
      file: HOME,
      ops: [{ op: "class" as const, id: card!, name: `s${String(clock)}`, to: true, from: false }],
    });
    const put = putTogether({
      seat: "juno.j",
      project: new Map([[HOME, { text, ids }]]),
      mine: [6, 7, 9].map((clock) => ({ step: shade(clock) })),
      theirs: [],
      log: [1, 2, 3, 4, 5].map(shade),
      now: 0,
      within: 45_000,
    });
    assert.deepStrictEqual(put.holds.get(HOME), [["juno.j", "1-7,9"]]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |     if (step.clock > (first.get(key(step)) ?? Infinity)) { →     if (step.clock > Infinity) {
  it("DG-HELDBYSTAMP: A step of this Mate's that waits stays unsaved though a save holds a later step of the same seat in that page, and goes once what it waits for is saved; the page's text says it holds that later step and the waiting one, never the steps between them; breaks: a deletion waiting on another's box is counted as saved because a later edit was, and it never goes", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const [, card] = [...ids.values()];
    const box = "s:mira.m:104:0";
    const make: OpStep = {
      seat: "mira.m",
      clock: 104,
      file: HOME,
      ops: [{ op: "insert", id: box, parent: "body", after: card!, html: "<p>box</p>" }],
    };
    const gone: OpStep = {
      seat: "juno.j",
      clock: 113,
      file: HOME,
      ops: [{ op: "delete", id: box, was: "<p>box</p>", ids: [box], parent: "body", after: card! }],
    };
    const back: OpStep = {
      seat: "juno.j",
      clock: 164,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "juno.j", clock: 113 } }],
    };
    const words: OpStep = {
      seat: "juno.j",
      clock: 170,
      file: HOME,
      ops: [{ op: "class", id: card!, name: "s170", to: true, from: false }],
    };
    const ask = (log: ReadonlyArray<OpStep>) => {
      const saved = fileNow(HOME, { text, ids }, log).file!;
      return putTogether({
        seat: "juno.j",
        project: new Map([[HOME, saved]]),
        mine: [{ step: gone }, { step: back }],
        theirs: [],
        log,
        now: 100_000,
        within: 45_000,
      });
    };
    // Juno's save holds the later step; Mira's make is not saved: the two wait.
    const before = ask([words]);
    assert.deepStrictEqual(before.ready, []);
    assert.deepStrictEqual(before.holds.get(HOME), [["juno.j", "113,164,170"]]);
    // Mira's save holds her box: Juno's two go, laid on it.
    const after = ask([make, words]);
    assert.deepStrictEqual(
      after.ready.map(({ step }) => step.clock),
      [113, 164],
    );
    assert.strictEqual(after.save.get(HOME)!.text.split("<p>box</p>").length, 2);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |   if (sent.ops.length > 0) return null; →   if (sent.ops.length >= 0) return null;
  it("DG-EMPTIEDAGAIN: A canvas's step said again with no ops, while no save holds it, is kept emptied: its canvas took it back, the thing it waited on gone with its maker; said again with its ops after a lost answer, it stays as taken; breaks: a deletion waiting on a box whose maker left waits forever, or a step sent again is lost", () => {
    const box = "s:mira.m:104:0";
    const gone: OpStep = {
      seat: "juno.j",
      clock: 113,
      file: HOME,
      ops: [{ op: "delete", id: box, was: "<p>box</p>", ids: [box], parent: "body", after: null }],
    };
    const words: OpStep = {
      seat: "juno.j",
      clock: 170,
      file: HOME,
      ops: [{ op: "attr", id: box, name: "title", to: "x", from: null }],
    };
    const mine = [{ step: gone }, { step: words }];
    const emptied = emptiedAgain(mine, { ...gone, ops: [] });
    assert.deepStrictEqual(emptied, [{ step: { ...gone, ops: [] } }, { step: words }]);
    assert.strictEqual(emptiedAgain(mine, gone), null);
    assert.strictEqual(emptiedAgain(mine, { ...gone, file: "plans.html", ops: [] }), null);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | const late = (one: Theirs) => lastAt.get(key(one.step))! + input.within <= input.now; → const late = (one: Theirs) => one.at + input.within <= input.now;
  it("DG-OPSLATE: Another Mate's live steps in a file go back here together once its own save has not followed the last of them in time, and not before; breaks: a colleague's first shapes vanish while they still draw", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const by = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const theirs = [1_000, 30_000].map((at, n) => ({
      step: {
        seat: "mira",
        clock: n + 1,
        file: HOME,
        ops: [
          { op: "class" as const, id: card, name: `shade-${String(n)}`, to: true, from: false },
        ],
      },
      at,
      from: "mira\nrun\nshop",
      by,
    }));
    const at = (now: number) =>
      putTogether({
        seat: "juno",
        project: new Map([[HOME, { text, ids }]]),
        mine: [],
        theirs,
        log: [],
        now,
        within: 45_000,
      });
    assert.strictEqual(at(50_000).dropped.length, 0);
    assert.match(at(50_000).see.get(HOME)!.text, /shade-0 shade-1/u);
    assert.strictEqual(at(80_000).dropped.length, 2);
    assert.strictEqual(at(80_000).see.get(HOME)!.text, text);
  });

  // witness: packages/shared/src/design/ops.ts |         ...(knownHere(op.parent) && !holdsIn(op.id, op.parent) →         ...(knownHere(op.parent)
  it("DG-DELETEWAITSGONE: My deletion that waits for another Mate's unsaved move of its thing saves once that Mate has been silent past its while, and the save loses nothing it did not name; breaks: Ben's Mate goes for good after he drags h3 into h4, and Ana's ungroup of h3, saved after the let-go, takes h4 with it", () => {
    const text =
      '<!doctype html>\n<html>\n<body>\n  <div class="k">Box</div>\n  <div class="h3"><div class="h4">Four</div></div>\n</body>\n</html>\n';
    const ids = idsOf(text, K1);
    const [k, h3, h4] = [...ids.values()];
    const own = (clock: number, op: OpStep["ops"][number]) => ({
      step: { seat: "juno.a", clock, file: HOME, ops: [op] },
    });
    const drag = own(1, {
      op: "move",
      id: h4!,
      parent: k!,
      after: null,
      from: { parent: h3!, after: null },
    });
    const ungroup = own(3, {
      op: "delete",
      id: h3!,
      was: '<div class="h3"></div>',
      ids: [h3!],
      parent: h4!,
      after: null,
    });
    const bens = {
      step: {
        seat: "mira.b",
        clock: 2,
        file: HOME,
        ops: [
          {
            op: "move" as const,
            id: h3!,
            parent: h4!,
            after: null,
            from: { parent: "body", after: k! },
          },
        ],
      },
      at: 1_000,
      from: "mira\nrun\nshop",
      by: { kind: "person" as const, id: "u-ben", name: "Ben" },
    };
    const at = (now: number) =>
      putTogether({
        seat: "juno",
        project: new Map([[HOME, { text, ids }]]),
        mine: [drag, ungroup],
        theirs: [bens],
        log: [],
        now,
        within: 45_000,
      });
    assert.deepStrictEqual(
      at(30_000).ready.map(({ step }) => step.clock),
      [1],
    );
    const gone = at(50_000);
    assert.deepStrictEqual(
      gone.ready.map(({ step }) => step.clock),
      [1, 3],
    );
    assert.match(
      gone.save.get(HOME)!.text,
      /<div class="k">Box<div class="h4">Four<\/div><\/div>/u,
    );
    assert.notMatch(gone.save.get(HOME)!.text, /h3/u);
  });

  // witness: apps/server/src/zerops/design/designSave.ts | for (let n = Number(read[3]); n <= Number(read[4] ?? read[3]); n++) → for (let n = Number(read[3]); n < Number(read[4] ?? read[3]); n++)
  it("DG-SAVEIDS: A save names the ids of every page it changes, whole and in order, and reads them back as written, in runs; breaks: a Mate that missed a frame calls a shape otherwise and a colleague's later change to it is lost there", () => {
    const ids = [
      `c:${K1}:0`,
      `c:${K1}:1`,
      `c:${K1}:2`,
      "s:juno.k3f9:41:0",
      "s:juno.k3f9:41:1",
      `c:${K1}:3`,
      "s:juno:7:0",
    ];
    const message = saveMessage({
      design: "Shop",
      name: "shop",
      screens: ["Home"],
      record: { by: [], files: [HOME], mate: "juno", ids: { [HOME]: ids } },
    });
    assert.deepStrictEqual(readSave(message).ids, { [HOME]: ids });
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | const stands = save.changed.has(file) ? undefined : project.get(file); → const stands = undefined as IdText | undefined;
  it("DG-REMADEIDS: A page taken away and made again as it was, saved with a change of another page, is known by its new elements at every Mate; breaks: Ana makes Home again as it was, and her next change there finds nothing at Ben's Mate, which still knows the elements of the page before", () => {
    const text = page("one");
    const cart = page("two");
    const before = { text, ids: idsOf(text, K1) };
    const project = new Map([
      [HOME, before],
      ["cart.html", { text: cart, ids: idsOf(cart, K1) }],
    ]);
    const anew: OpStep = {
      seat: "juno.k3f9",
      clock: 3,
      file: HOME,
      ops: [
        { op: "drop", file: HOME, was: text },
        { op: "make", file: HOME, text },
      ],
    };
    const remade = { text, ids: madeIds(text, anew) };
    const changed = { text: page("three"), ids: idsOf(cart, K1) };
    const held = Object.fromEntries(
      [...project].map(([file, { ids }]) => [file, { ids: idListOf(ids) }]),
    );
    const ids = idsToSay(
      new Map([
        [HOME, remade],
        ["cart.html", changed],
        ["same.html", before],
      ]),
      ["cart.html"],
      { ...held, "same.html": held[HOME]! },
    );
    assert.deepStrictEqual(Object.keys(ids), [HOME, "cart.html"]);
    const said = readSave(
      saveMessage({
        design: "Shop",
        name: "shop",
        screens: [],
        record: { by: [], files: ["cart.html"], ids },
      }),
    );
    const read = takeSave({
      project,
      save: {
        sha: K2,
        mate: "juno",
        ids: said.ids,
        changed: new Map([["cart.html", changed.text]]),
        steps: [anew],
      },
      steps: [],
      log: [],
      clock: 1,
    });
    assert.deepStrictEqual(read.project.get(HOME), remade);
  });

  // witness: apps/server/src/zerops/design/designSave.ts | `^${IDS}[^ ]* ${ → `^${IDS}.*${
  it("DG-IDSLINE: The last save that names a page's ids is found by that page's own line, never by a line of another page whose name ends alike; breaks: a design with a long history opened at a new Mate calls an old page's elements by other names, and a colleague's change there is lost on the way", () => {
    const lines = saveMessage({
      design: "Shop",
      name: "shop",
      screens: [],
      record: { by: [], files: [], ids: { "my home.html": ["c:1:0"], homexhtml: ["c:1:1"] } },
    }).split("\n");
    const finds = (file: string) =>
      lines.some((line) => new RegExp(idsLineOf(file), "u").test(line));
    assert.deepStrictEqual(["my home.html", "homexhtml", HOME].map(finds), [true, true, false]);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | return files.includes(file) ? file : files[0]; → return file;
  it("DG-RESENTNAME: A page's steps sent again after a lost answer go to the page this Mate took them to under a free name, with design.json's word of it, as its log or an old save says; another's page of the first name keeps its own; breaks: Ben's new page, named apart from Ana's and sent again as his Mate starts anew, stands in the design twice", () => {
    const CART = "cart.html";
    const APART = "cart-2.html";
    const step = (clock: number, file: string, op: Op): OpStep => ({
      seat: "mira.ben",
      clock,
      file,
      ops: [op],
    });
    const make = step(3, CART, { op: "make", file: CART, text: page("mine") });
    const red = (id: string): Op => ({ op: "class", id, name: "red", to: true, from: false });
    // As a canvas sends them: by file, design.json's before the page's.
    const sent = [
      step(4, "design.json", { op: "entry", id: `screens/${CART}/x`, to: 1, from: null } as Op),
      make,
      step(5, CART, red("s:mira.ben:3:0")),
      step(6, CART, red("s:juno.ana:1:0")),
      step(7, CART, { op: "undo", of: { seat: "mira.ben", clock: 5 } }),
    ];
    const taken = { ...make, file: APART, ops: [{ ...make.ops[0]!, file: APART } as Op] };
    const files = (list: ReadonlyArray<OpStep>) => list.map(({ file }) => file);
    const at = ["design.json", APART, APART, CART, APART];
    const again = onTheirPages(sent, [taken]);
    assert.deepStrictEqual(files(again), at);
    assert.deepStrictEqual(again[1], taken);
    assert.strictEqual((again[0]!.ops[0] as { id: string }).id, `screens/${APART}/x`);
    // Older than the day's log: the ids of the save that holds the page say it.
    assert.deepStrictEqual(files(onTheirPages(sent, [], [{ [APART]: ["s:mira.ben:3:0"] }])), at);
    assert.deepStrictEqual(files(onTheirPages(sent, [make])), files(sent));
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | return named(put.ids, (id) => id.startsWith(`s:${seat}:0:`)); → return named(put.ids, () => true);
  it("DG-SAVECARRY: A commit that names no ids keeps the names of what it holds again and names only what it made, by its own commit, so an op on the way still finds its element; breaks: somebody's git commit between two saves loses every change on its way", () => {
    const first = page("one");
    const named = takeSave({
      project: new Map(),
      save: { sha: K1, changed: new Map([[HOME, first]]) },
      steps: [],
      log: [],
      clock: 1,
    }).project;
    const card = [...named.get(HOME)!.ids.values()][1]!;
    // Somebody's git adds a card and names nothing.
    const second = page("one", "two");
    const carried = takeSave({
      project: named,
      save: { sha: K2, changed: new Map([[HOME, second]]) },
      steps: [],
      log: [],
      clock: 2,
    }).project.get(HOME)!;
    assert.deepStrictEqual([...carried.ids.values()], [`c:${K1}:0`, card, `c:${K2}:2`]);
    const recolour = [{ op: "class" as const, id: card, name: "red", to: true, from: false }];
    assert.match(applyOps(HOME, second, carried.ids, recolour).text, /class="card red">one/u);
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | (typeof op.after === "string" ? { after: rename(op.after) } : {}) → {}
  it("DG-SAVEOUTER: A style a save brings right after an element it brings too is said to stand after that element by the name the save gives it; breaks: an agent's new card comes to the other Mates with its style, and the style is lost on the way because it names the card otherwise", () => {
    const first = page("one");
    const second = page("one", "two").replace(
      "</body>",
      "<style>.two { color: red }</style></body>",
    );
    const named = [...idsOf(second, "x").keys()].map((at) => `mira:${String(at)}`);
    const { logged, project } = takeSave({
      project: new Map([[HOME, { text: first, ids: idsOf(first, K1) }]]),
      save: { sha: K2, changed: new Map([[HOME, second]]), ids: { [HOME]: named } },
      steps: [],
      log: [],
      clock: 2,
    });
    const parts = logged.flatMap(({ ops }) => ops).filter((op) => op.op === "outer");
    const known = new Set<string>([...project.get(HOME)!.ids.values(), "body"]);
    assert.deepStrictEqual(
      parts.map(({ parent, after }) => [parent, after].map((id) => known.has(id ?? "body"))),
      [[true, true]],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |     if (there !== undefined) movedTo.set(`${step.seat}\n${step.file}`, there.file); →     if (false) movedTo.set(`${step.seat}\n${step.file}`, there.file);
  it("DG-HEARDAPART: Mira's new page heard here live under a name Juno's page holds, which Mira named apart before her save, is the page her save carries under its new name: her make and her step on it heard under the old name are held by that save and logged under the new one; her step on it the save does not carry, and Juno's own page there, stay; breaks: Juno shows Mira's page under Juno's page's name for 45 s while it says saved, until her live steps go back by time", () => {
    const OLD = "n-4.html";
    const NEW = "n-5.html";
    const theirs = page("Mira's");
    const make = (file: string, text: string, seat: string, clock: number): OpStep => ({
      seat,
      clock,
      file,
      ops: [{ op: "make", file, text }],
    });
    const card = [...idsOf(theirs, "s:id-Mira:50").values()][1]!;
    const red = (file: string, clock: number, name: string): OpStep => ({
      seat: "id-Mira",
      clock,
      file,
      ops: [{ op: "class", id: card, name, to: true, from: false }],
    });
    const heard = [make(OLD, theirs, "id-Mira", 50), red(OLD, 52, "red")];
    const waits = red(OLD, 53, "blue");
    const juno = make(OLD, page("Juno's"), "id-Juno", 47);
    const carried = [make(NEW, theirs, "id-Mira", 50), red(NEW, 52, "red")];
    const after = fileNow(NEW, null, carried).file!.text;
    const took = takeSave({
      project: new Map(),
      save: { sha: K1, mate: "id-Mira", changed: new Map([[NEW, after]]), steps: carried },
      steps: [juno, ...heard, waits],
      log: [],
      clock: 53,
    });
    assert.deepStrictEqual(
      [
        took.held.map((step) => `${step.seat}:${String(step.clock)}:${step.file}`),
        took.logged.map((step) => `${step.seat}:${String(step.clock)}:${step.file}`).toSorted(),
      ],
      [
        [`id-Mira:50:${OLD}`, `id-Mira:52:${OLD}`],
        [`id-Mira:50:${NEW}`, `id-Mira:52:${NEW}`],
      ],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts | .some((one) => one.step.file === step.file && one.step.ops.some((op) => op.op === "drop")); → .some((one) => one.step.file === step.file && one.step.ops.some((op) => op.op === "make"));
  it("DG-NAMEAPART: A page made here under a name another's save took meanwhile goes, with every step on it, to a free name, so both pages stand; one taken away here first and made again keeps its name; breaks: two people add a page at once and one of them is lost", () => {
    const text = page("one");
    const project = new Map([["page-2.html", { text, ids: idsOf(text, K1) }]]);
    const step = (clock: number, file: string, op: "make" | "drop" | "class") => ({
      step: {
        seat: "juno.k3f9",
        clock,
        file,
        ops: [
          op === "make"
            ? { op, file, text: page("mine") }
            : op === "drop"
              ? { op, file, was: text }
              : { op, id: "s:juno.k3f9:4:1", name: "red", to: true, from: false },
        ],
      },
    });
    const made = namedApart(
      project,
      [step(4, "page-2.html", "make"), step(5, "page-2.html", "class")],
      new Set(["page-2.html", "page-3.html"]),
    );
    assert.deepStrictEqual(made.renamed, new Map([["page-2.html", "page-4.html"]]));
    assert.deepStrictEqual(
      made.mine.map(({ step }) => step.file),
      ["page-4.html", "page-4.html"],
    );
    const again = namedApart(
      project,
      [step(4, "page-2.html", "drop"), step(5, "page-2.html", "make")],
      new Set(["page-2.html"]),
    );
    assert.strictEqual(again.renamed.size, 0);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |           ? earlier(step, make) →           ? false
  it("DG-NAMEAPARTUNDO: What was done here before a make of the name named apart, an undo or a drawing, stays on the old name, whatever make of it stands; breaks: Ana makes c23 (saved) and takes it back, Juno's agent writes c23 anew, the page goes to c23-2, and her undo goes with it, so her page never goes and the agent's waits", () => {
    const file = "c23.html";
    const ana = page("Ana");
    const made = {
      seat: "juno.ana",
      clock: 1,
      file,
      ops: [{ op: "make" as const, file, text: ana }],
    };
    const project = new Map([[file, { text: ana, ids: madeIds(ana, made) }]]);
    const draw = {
      step: {
        seat: "juno.ana",
        clock: 2,
        file,
        ops: [
          {
            op: "insert" as const,
            id: "s:juno.ana:2:0",
            parent: "body",
            after: null,
            html: '<div class="card">k</div>',
          },
        ],
      },
    };
    const back = {
      step: {
        seat: "juno.ana",
        clock: 3,
        file,
        ops: [{ op: "undo" as const, of: { seat: "juno.ana", clock: 1 } }],
      },
    };
    const agent = {
      step: {
        seat: "juno",
        clock: 4,
        file,
        ops: [{ op: "make" as const, file, text: page("Agent") }],
      },
    };
    const apart = namedApart(project, [draw, back, agent], new Set([file]), [], [made]);
    assert.deepStrictEqual(apart.renamed, new Map([[file, "c23-2.html"]]));
    assert.deepStrictEqual(
      apart.mine.map(({ step }) => step.file),
      [file, file, "c23-2.html"],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     if (step.clock >= (left.get(step.seat) ?? Infinity)) continue; →     if (false) continue;
  it("DG-BOOKCARRIES: A save's book claims no step of a seat it does not carry, in any file: Mira's undo, moved to her page named apart and not saved yet, is under every counter the save names for her; breaks: Mira's save says it holds her steps in s4.html up to 13, her undo 8 heard there is dropped by every other Mate, and no save ever carries it", () => {
    const at = (clock: number, file: string) => ({
      step: {
        seat: "mira.t1",
        clock,
        file,
        ops: [{ op: "undo" as const, of: { seat: "mira.t1", clock: 1 } }],
      },
    });
    const ready = [at(9, "s4.html"), at(13, "s4.html"), at(5, "s4.html")];
    const book = bookOf(ready, [...ready, at(8, "s4-2.html")]);
    assert.deepStrictEqual(book, { "mira.t1": { "s4.html": 5 } });
    assert.deepStrictEqual(bookOf(ready, ready), { "mira.t1": { "s4.html": 13 } });
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     const anew = [...log, ...theirs].some( →     const anew = log.some(
  it("DG-HEARDNAME: A page made here after another's drop of its name heard here, not saved yet, keeps the name, as after a saved one; breaks: Mira's agent writes booking-phone.html again two seconds after Ana deleted it, and Mira saves it as booking-phone-2.html, the page gone from its name and its row", () => {
    const text = page("one");
    const project = new Map([["plans.html", { text, ids: idsOf(text, K1) }]]);
    const drop: OpStep = {
      seat: "juno.ana",
      clock: 5,
      file: "plans.html",
      ops: [{ op: "drop", file: "plans.html", was: text }],
    };
    const make = {
      step: {
        seat: "mira",
        clock: 6,
        file: "plans.html",
        ops: [{ op: "make" as const, file: "plans.html", text: page("anew") }],
      },
    };
    assert.strictEqual(
      namedApart(project, [make], new Set(["plans.html"]), [drop]).renamed.size,
      0,
    );
    // A drop later than the make frees nothing: the page there stands, the make goes apart.
    const late = { ...drop, clock: 7 };
    assert.strictEqual(
      namedApart(project, [make], new Set(["plans.html"]), [late]).renamed.size,
      1,
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |         one.file === step.file && earlier(one, step) && one.ops.some((op) => op.op === "drop"), →         one.file === step.file && earlier(step, one) && one.ops.some((op) => op.op === "drop"),
  it("DG-ANEWNAME: A page made here after a saved drop of its name keeps the name, also where the project holds the page again because the drop was taken back, so every Mate folds the make against that undo alike; breaks: the agent's page written anew while Ana takes her deletion back goes to another name at one Mate and stands under the old name at the other", () => {
    const text = page("one");
    const project = new Map([["plans.html", { text, ids: idsOf(text, K1) }]]);
    const drop: OpStep = {
      seat: "juno.ana",
      clock: 5,
      file: "plans.html",
      ops: [{ op: "drop", file: "plans.html", was: text }],
    };
    const make = {
      step: {
        seat: "mira",
        clock: 6,
        file: "plans.html",
        ops: [{ op: "make" as const, file: "plans.html", text: page("anew") }],
      },
    };
    const kept = namedApart(project, [make], new Set(["plans.html"]), [], [drop]);
    assert.strictEqual(kept.renamed.size, 0);
  });
  // witness: apps/server/src/zerops/design/designLive.ts | ? [{ ...step, file }] → ? [{ ...step, seat: change.mate, file }]
  it("DG-HEARDSTEPS: A step heard live keeps the seat and counter its canvas made it with: a change here on a card another canvas made and its Mate has not saved waits for that save, and an undo heard live takes the card back here; breaks: a save drops a change on a colleague's new card while it says it holds it, and their undo stands undone here", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const heard = (clock: number, ops: Parameters<typeof applyOps>[3]) =>
      heardSteps({ mate: "jade" }, HOME, [{ seat: "jade.b", clock, ops }]).map((step) => ({
        step,
        at: 1_000,
        from: "jade\nrun\nshop",
        by: ben,
      }));
    const made = `s:jade.b:41:0`;
    const insert = heard(41, [
      { op: "insert", id: made, parent: "body", after: card, html: '<div class="card">two</div>' },
    ]);
    const mine = [
      {
        step: {
          seat: "juno.a",
          clock: 42,
          file: HOME,
          ops: [{ op: "class" as const, id: made, name: "red", to: true, from: false }],
        },
      },
    ];
    const at = (theirs: typeof insert, own: typeof mine = mine) =>
      putTogether({
        seat: "juno",
        project: new Map([[HOME, { text, ids }]]),
        mine: own,
        theirs,
        log: [],
        now: 2_000,
        within: 45_000,
      });
    const waits = at(insert);
    assert.strictEqual(waits.ready.length, 0);
    assert.strictEqual(waits.save.get(HOME)!.text, text);
    assert.match(waits.see.get(HOME)!.text, /class="card red">two/u);
    // Taken back where nobody here changed it since (a change since would keep it: DG-THINGSTAYS).
    const undone = at(
      [...insert, ...heard(43, [{ op: "undo", of: { seat: "jade.b", clock: 41 } }])],
      [],
    );
    assert.notMatch(undone.see.get(HOME)!.text, /two/u);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | for (const op of step.ops) { → for (const op of step.ops.slice(0, 1)) {
  it("DG-UNDOMANY: One press that takes back a change made of several steps (three aligned, two grouped, three pasted) takes back every one of them, a redo brings them all back and a second undo takes them away again; what a colleague changed on one of them meanwhile stands while the others go back; breaks: after one Cmd+Z of an align or a paste only one thing goes back and the rest stays, saved as the person never meant", () => {
    const text = page("a", "b", "c");
    const ids = idsOf(text, K1);
    const [, a, b, c] = [...ids.values()];
    const seat = "juno.a";
    const at = (clock: number, ops: OpStep["ops"], who = seat): OpStep => ({
      seat: who,
      clock,
      file: HOME,
      ops,
    });
    const undo = (clock: number, ...of: ReadonlyArray<number>) =>
      at(
        clock,
        of.map((one) => ({ op: "undo" as const, of: { seat, clock: one } })),
      );
    const x = (id: string, to: string | null, from: string | null) => ({
      op: "attr" as const,
      id,
      name: "data-x",
      to,
      from,
    });
    const shown = (steps: ReadonlyArray<OpStep>) => fileNow(HOME, { text, ids }, steps).file!.text;
    // As the Mate makes it again: on every step it knows, and the page's ids as it shows them.
    const again = (step: OpStep, known: ReadonlyArray<OpStep>) =>
      undoneAgain(step, known, { text, ids }).step;
    const xs = (t: string) => [...t.matchAll(/data-x="(\d+)"/gu)].map((m) => m[1]).join(",");
    // Ana aligns three: one Cmd+Z, Shift+Cmd+Z, Cmd+Z again.
    const aligned = [
      at(41, [x(a!, "10", null)]),
      at(42, [x(b!, "10", null)]),
      at(43, [x(c!, "10", null)]),
    ];
    const back = again(undo(44, 43, 42, 41), aligned);
    assert.strictEqual(xs(shown([...aligned, back])), "");
    const redo = again(undo(45, 44), [...aligned, back]);
    assert.strictEqual(xs(shown([...aligned, back, redo])), "10,10,10");
    const backAgain = again(undo(46, 45), [...aligned, back, redo]);
    assert.strictEqual(xs(shown([...aligned, back, redo, backAgain])), "");
    // Ben moves b meanwhile: his stands, the other two go back.
    const ben = at(44, [x(b!, "99", "10")], "mira.b");
    const backWithBen = again(undo(47, 43, 42, 41), [...aligned, ben]);
    assert.strictEqual(xs(shown([...aligned, ben, backWithBen])), "99");
    // Ana groups two: the group goes and both come out of it again.
    const group = "s:juno.a:50:0";
    const grouped = [
      at(50, [
        {
          op: "insert",
          id: group,
          parent: "body",
          after: c!,
          html: '<section class="group"></section>',
        },
      ]),
      at(51, [
        {
          op: "move",
          id: a!,
          parent: group,
          after: null,
          from: { parent: "body", after: ids.get(0)! },
        },
      ]),
      at(52, [
        { op: "move", id: b!, parent: group, after: a!, from: { parent: "body", after: a! } },
      ]),
    ];
    const ungrouped = shown([...grouped, again(undo(53, 52, 51, 50), grouped)]);
    assert.notMatch(ungrouped, /group/u);
    assert.match(ungrouped, /card">a<\/div>\s*<div class="card">b<\/div>\s*<div class="card">c</u);
    // Ana pastes three; Ben recolours the second meanwhile: it stays with his colour, the others go.
    const pasted = [60, 61, 62].map((clock, n) =>
      at(clock, [
        {
          op: "insert",
          id: `s:juno.a:${String(clock)}:0`,
          parent: "body",
          after: c!,
          html: `<div class="card">p${String(n)}</div>`,
        },
      ]),
    );
    const recolour = at(
      63,
      [{ op: "class", id: "s:juno.a:61:0", name: "red", to: true, from: false }],
      "mira.b",
    );
    const unpasted = shown([
      ...pasted,
      recolour,
      again(undo(64, 62, 61, 60), [...pasted, recolour]),
    ]);
    assert.notMatch(unpasted, /p0|p2/u);
    assert.match(unpasted, /card red">p1/u);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | who: who === undefined ? [] : [who], → who: [mate],
  it("DG-LOSTWHO: A change that found no place says what happened to it and names the thing: deleted by the person whose step took it, named; not taken back because somebody changed it since; or could not be put in place, nobody named; breaks: a note says a colleague who did nothing deleted Ana's work, or that Ana deleted what Ben changed when Ben deleted hers", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const mate = { kind: "mate" as const, id: "juno", name: "Juno" };
    const step = {
      seat: "juno.a",
      clock: 30,
      file: HOME,
      ops: [{ op: "class" as const, id: "x", name: "red", to: true, from: false }],
    };
    const lost = { mine: { step, by: ana }, op: step.ops[0]! };
    const handOf = (stamp: { readonly seat: string; readonly clock: number }) =>
      stamp.seat === "mira.b" ? ben : undefined;
    const card = page("Price card");
    const nameOf = () =>
      nameIn(card, [...idsOf(card, K1).values()], [...idsOf(card, K1).values()][1]!);
    const told = (one: typeof lost & { by?: { seat: string; clock: number } }, builtOn = false) => {
      const [note] = lostNotes([one], handOf, nameOf, (it) => it.by?.clock === 31, mate, builtOn);
      return [note!.kind, note!.who, note!.lost, note!.label !== ""];
    };
    assert.deepStrictEqual(told({ ...lost, by: { seat: "mira.b", clock: 31 } }), [
      "undone",
      [ben],
      [ana],
      true,
    ]);
    assert.deepStrictEqual(told({ ...lost, by: { seat: "mira.b", clock: 29 } }), [
      "gone",
      [ben],
      [ana],
      true,
    ]);
    assert.deepStrictEqual(told(lost), ["unplaced", [], [ana], true]);
    assert.deepStrictEqual(told(lost, true), ["since", [], [ana], true]);
  });
  /** This Mate's time as the latest of the steps came: nothing heard is older than its while. */
  const latest = (steps: ReadonlyArray<{ readonly at: number }>) =>
    Math.max(0, ...steps.map(({ at }) => at));
  // witness: packages/shared/src/design/ops.ts | new Set(["make", "drop", "undo", "delete"]) → new Set(["make", "drop", "undo"])
  it("DG-PAGEBACKDELETED: Ana makes a page with a box, Ben deletes the box, Ana takes her page back, her undo heard first: she is told nothing of the box, her page and what was on it gone by her own hand; breaks: she reads that Ben deleted what she made on a page she took back herself", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
    const P = "two.html";
    const text = `<!doctype html>\n<html>\n<head><title>Two</title></head>\n<body class="relative">\n  <div data-k="k141" class="absolute left-[10px]">Box</div>\n</body>\n</html>\n`;
    const make = {
      seat: "juno.a",
      clock: 146,
      file: P,
      ops: [{ op: "make" as const, file: P, text }],
    };
    const box = `s:juno.a:146:0`;
    const del = {
      seat: "mira.b",
      clock: 151,
      file: P,
      ops: [
        {
          op: "delete" as const,
          id: box,
          was: '<div data-k="k141" class="absolute left-[10px]">Box</div>',
          ids: [box],
          parent: "body",
          after: null,
        },
      ],
    };
    const back = {
      seat: "juno.a",
      clock: 155,
      file: P,
      ops: [{ op: "undo" as const, of: { seat: "juno.a", clock: 146 } }],
    };
    const last = new Map();
    const told = new Set<string>();
    const notes = [
      { step: make, by: ana, at: 0 },
      { step: back, by: ana, at: 1 },
      { step: del, by: ben, at: 2 },
    ].flatMap((one) => changedAfter(last, [one], "juno", told, 2));
    assert.deepStrictEqual(notes, []);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |   thing.last.set(one.does, back ? { ...hers, carried: one } : one); →   thing.last.set(one.does, one);
  it("DG-CARRIEDBACK: Ben's words that another Mate's agent's write sets back exactly, after it changed them, are his again: its next change of them tells him once more; words he replaced since are not his to be told of, of two persons' same words the later's are, and words as short as OK are nobody's; breaks: an agent's later whole write takes Ben's paragraph again and he hears nothing, since a write once carried it", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
    const words = (to: string): OpStep["ops"][number] => ({
      op: "text",
      id: "c:1:1",
      to,
      from: "",
    });
    const by = (seat: string, clock: number, to: string, who?: DesignBy) => ({
      step: { seat, clock, file: HOME, ops: [words(to)] },
      ...(who === undefined ? {} : { by: who }),
      at: clock,
    });
    // Each step heard alone, in turn: whom each tells, of whose words.
    const told = (...steps: ReadonlyArray<ReturnType<typeof by>>) => {
      const last = new Map();
      const said = new Set<string>();
      return steps.map((one) =>
        changedAfter(last, [one], "juno", said, one.at).map(
          (lost) => `${lost.mine.by?.name}<-${lost.by?.seat}:${lost.by?.clock}`,
        ),
      );
    };
    assert.deepStrictEqual(
      [
        told(
          by("mira.b", 1, "Ben6 benpara6", ben),
          by("fern", 2, "Body Fern4"),
          by("fern", 3, "Ben6 benpara6"),
          by("fern", 4, "Rest Fern12"),
        ),
        told(
          by("mira.b", 1, "Ben6 benpara6", ben),
          by("mira.b", 2, "Ben newer words", ben),
          by("fern", 3, "Ben6 benpara6"),
          by("fern", 4, "Rest Fern12"),
        ),
        told(
          by("juno.a", 1, "Same words here", ana),
          by("mira.b", 2, "Same words here", ben),
          by("fern", 3, "Body Fern4"),
          by("fern", 4, "Same words here"),
          by("fern", 5, "Rest Fern12"),
        ).slice(2),
        told(
          by("mira.b", 1, "OK", ben),
          by("fern", 2, "No"),
          by("fern", 3, "OK"),
          by("fern", 4, "Yes"),
        ),
      ],
      [
        [[], ["Ben<-fern:2"], [], ["Ben<-fern:4"]],
        [[], [], ["Ben<-fern:3"], []],
        [["Ben<-fern:3"], [], ["Ben<-fern:5"]],
        [[], ["Ben<-fern:2"], [], []],
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       ? who.id === hers.id →       ? false
  it("DG-CHANGEDAFTER: What of Ana's another person changes or deletes after her, saved or not, is told to her once a thing, by the step that did it; never her own from another tab, nor her own change at another Mate, her own Mate's agent's, a thing she only copied from; another Mate's agent is told by that Mate, what her own undo took back, what is older than its while, or what stood before a start; breaks: Ana's saved box deleted by Ben is told to nobody, or Ana is told Ben changed what her other tab did", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
    const box = "c:1:2";
    const left = (to: string, id = box) => ({
      op: "style" as const,
      id,
      prop: "left",
      to,
      from: null,
      add: [`left-[${to}]`],
      drop: [],
    });
    const came = (seat: string, clock: number, ops: OpStep["ops"], by?: DesignBy, at = 0) => ({
      step: { seat, clock, file: HOME, ops },
      ...(by === undefined ? {} : { by }),
      at,
    });
    const hers = came("juno.a", 1, [left("10px")], ana);
    const told = (...steps: ReadonlyArray<ReturnType<typeof came>>) =>
      changedAfter(new Map(), [hers, ...steps], "juno", new Set(), latest(steps)).map((one) => [
        one.after,
        one.by?.seat,
      ]);
    const gone = { op: "delete" as const, id: box, was: "", ids: [], parent: "body", after: null };
    assert.deepStrictEqual(
      [
        told(came("mira.b", 2, [left("90px")], ben)),
        told(came("mira.b", 2, [gone], ben)),
        // Her own other tab; her Mate's agent; Ben a while later; Ben's step before hers, which
        // is his told to him, hers after it.
        told(came("juno.c", 2, [left("90px")], { ...ana, mate: "juno" })),
        told(came("juno", 2, [left("90px")])),
        // Ben's Mate's agent deletes it: told, by that Mate.
        told(came("mira", 2, [gone], { kind: "mate", id: "mira", name: "Mira" })),
        told(came("mira.b", 2, [left("90px")], ben, 11 * 60_000)),
        told(came("mira.b", 0, [left("90px")], ben)),
        // Ben's deletion made on less than he had seen of hers, coming after it.
        (() => {
          const last = new Map();
          const toldHere = new Set<string>();
          changedAfter(last, [hers], "juno", toldHere, 0);
          return changedAfter(last, [came("mira.b", 0, [gone], ben)], "juno", toldHere, 0).map(
            (one) => [one.after, one.by?.seat],
          );
        })(),
        // She only copied the box: Ben deletes the original.
        changedAfter(
          new Map(),
          [
            came(
              "juno.a",
              1,
              [
                {
                  op: "insert" as const,
                  id: "c:1:9",
                  html: "<div></div>",
                  parent: "body",
                  after: box,
                },
              ],
              ana,
            ),
            came("mira.b", 2, [gone], ben),
          ],
          "juno",
          new Set(),
          0,
        ).length,
        // Her later look taken back by her own undo: her first stands hers, and Ben's after it is told.
        told(
          came("juno.a", 2, [left("20px")], ana),
          came("juno.a", 3, [{ op: "undo" as const, of: { seat: "juno.a", clock: 2 } }], ana),
          came("mira.b", 4, [left("90px")], ben),
        ),
        // Her look taken back and brought back again (undo, redo): Ben's deletion is told.
        told(
          came("juno.a", 2, [{ op: "undo" as const, of: { seat: "juno.a", clock: 1 } }], ana),
          came("juno.a", 3, [{ op: "undo" as const, of: { seat: "juno.a", clock: 2 } }], ana),
          came("mira.b", 4, [gone], ben),
        ),
        // Her own undo took hers back.
        told(
          came("juno.a", 2, [{ op: "undo" as const, of: { seat: "juno.a", clock: 1 } }], ana),
          came("mira.b", 3, [left("90px")], ben),
        ),
        // What was taken in longer than its while ago is put in order only, also after a start.
        changedAfter(
          new Map(),
          [hers, came("mira.b", 2, [left("90px")], ben, 60_000)],
          "juno",
          new Set(),
          11 * 60_000 + 60_001,
        ).length,
      ],
      [
        [["both", "mira.b"]],
        [["gone", "mira.b"]],
        [],
        [],
        [["gone", "mira"]],
        [],
        [["both", "juno.a"]],
        [["gone", "mira.b"]],
        0,
        [["both", "mira.b"]],
        [["gone", "mira.b"]],
        [],
        0,
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       ? who.id === hers.id && (after === "both" || who.mate === hers.mate) →       ? who.id === hers.id
  it("DG-OWNSEATGONE: Ana's deletion through another Mate of what she made or changed at this one is told to her here, as by anybody else, whether her step there was saved or not; her own change there of it is not; breaks: Ana pastes a card with Juno, deletes it in her tab with Mira, and her Juno tab is never told the card went", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
    const box = "c:1:2";
    const pasted = {
      step: {
        seat: "juno.a",
        clock: 1,
        file: HOME,
        ops: [{ op: "insert" as const, id: box, html: "<div></div>", parent: "body", after: null }],
      },
      by: ana,
      at: 0,
    };
    const atMira = (ops: OpStep["ops"]) => ({
      step: { seat: "mira.c", clock: 2, file: HOME, ops },
      by: { ...ana, mate: "mira" },
      at: 0,
    });
    const told = (ops: OpStep["ops"]) =>
      changedAfter(new Map(), [pasted, atMira(ops)], "juno", new Set(), 0).map((one) => [
        one.after,
        one.by?.seat,
      ]);
    assert.deepStrictEqual(
      [
        told([{ op: "delete", id: box, was: "", ids: [], parent: "body", after: null }]),
        told([
          {
            op: "style",
            id: box,
            prop: "left",
            to: "9px",
            from: null,
            add: ["left-[9px]"],
            drop: [],
          },
        ]),
      ],
      [[["gone", "mira.c"]], []],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |         return Number.isFinite(made.clock) && !heard(made); →         return false;
  it("DG-UNPLACEDUNHEARD: Ana's drag into a box Ben drew at another Mate, not saved, finds no place at her Mate started anew before Ben's steps are heard again, and she is not told so; once his step is heard and it still finds none she is told, once; a drag into what nobody made is told at once; breaks: Ana reads her drag could not be put in place, and a moment later it stands", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
    const into = (parent: string) => {
      const step = {
        seat: "juno.a",
        clock: 9,
        file: HOME,
        ops: [
          {
            op: "move" as const,
            id: "c:1:3",
            parent,
            after: null,
            from: { parent: "body", after: null },
          },
        ],
      };
      return { mine: { step, by: ana }, op: step.ops[0]! };
    };
    const told = new Set<string>();
    const bens = into("s:mira.b:4:0");
    assert.deepStrictEqual(
      [
        untoldLost([bens], told, () => false).length,
        untoldLost([bens], told, (stamp) => stamp.seat === "mira.b").length,
        untoldLost([bens], told, () => true).length,
        untoldLost([into("c:1:7")], new Set(), () => false).length,
      ],
      [0, 1, 0, 1],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       namedBy(op).some((id) => { →       namedBy(op).slice(0, 2).some((id) => {
  it("DG-UNPLACEDAFTER: Ben's box drawn after a box of Ana's that his canvas saw over the room, on her new page his Mate has not heard made yet, finds no place there and he is not told so; once her step is heard and it still finds none he is told, once; breaks: Ben reads that his box could not be put in place, and it stands a moment later", () => {
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
    const step = {
      seat: "mira.b",
      clock: 5,
      file: "page-1.html",
      ops: [
        {
          op: "insert" as const,
          id: "s:mira.b:5:0",
          html: '<div data-k="k3">k3</div>',
          parent: "body",
          after: "s:juno.a:3:0",
        },
      ],
    };
    const bens = { mine: { step, by: ben }, op: step.ops[0]! };
    const told = new Set<string>();
    assert.deepStrictEqual(
      [
        untoldLost([bens], told, (stamp) => stamp.seat === "mira.b").length,
        untoldLost([bens], told, () => true).length,
        untoldLost([bens], told, () => true).length,
      ],
      [0, 1, 0],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     thing.notes.set(seat, { →     thing.notes.set(hers.id, {
  it("DG-SEATNOTES: Ben's deletion of a box Ana made at Juno and moved at Mira is a loss at each of her Mates, each with her step there, so each Mate's canvas tells its own; breaks: her move at Mira takes the place of her making at Juno, Juno's canvas drops it as her other seat's, and she is never told there", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const box = "s:juno.a:1:0";
    const step = (seat: string, clock: number, ops: OpStep["ops"], by: DesignBy) => ({
      step: { seat, clock, file: HOME, ops },
      by,
      at: 0,
    });
    const steps = [
      step(
        "juno.a",
        1,
        [{ op: "insert", id: box, html: "<div></div>", parent: "body", after: null }],
        { ...ana, mate: "juno" },
      ),
      step(
        "mira.c",
        2,
        [
          {
            op: "style",
            id: box,
            prop: "left",
            to: "9px",
            from: null,
            add: ["left-[9px]"],
            drop: [],
          },
        ],
        { ...ana, mate: "mira" },
      ),
      step(
        "hull.b",
        3,
        [{ op: "delete", id: box, was: "", ids: [], parent: "body", after: null }],
        {
          ...ben,
          mate: "hull",
        },
      ),
    ];
    assert.deepStrictEqual(
      changedAfter(new Map(), steps, "juno", new Set(), 0)
        .map((one) => one.mine.step.seat)
        .toSorted(),
      ["juno.a", "mira.c"],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | if (op.op === "class" && !op.to) → if (op.op === "class" && op.to && !op.to)
  it("DG-LOOKTOLD: Ana is told when Ben's Mate's agent writes the page with her box placed otherwise, as a class or beside it as an inline value, and not when somebody sets the box at another width; breaks: the agent moves her box back and nobody says so, or she is told of a change of a value she never set", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
    const mira = { kind: "mate" as const, id: "mira", name: "Mira" };
    const box = "c:1:2";
    const look = (to: string, token: string) => ({
      op: "style" as const,
      id: box,
      prop: "left",
      to,
      from: null,
      add: [token],
      drop: [],
    });
    const named = (name: string, to: boolean) =>
      ({ op: "class", id: box, name, to, from: !to }) as const;
    const told = (...ops: OpStep["ops"]) =>
      changedAfter(
        new Map(),
        [
          {
            step: { seat: "juno.a", clock: 1, file: HOME, ops: [look("90px", "left-[90px]")] },
            by: ana,
            at: 0,
          },
          { step: { seat: "mira", clock: 2, file: HOME, ops }, by: mira, at: 0 },
        ],
        "juno",
        new Set(),
        0,
      ).map((one) => one.after);
    assert.deepStrictEqual(
      [
        told(named("left-[150px]", true), named("left-[90px]", false)),
        told({ op: "attr", id: box, name: "style:left", to: "150px", from: null }),
        told(look("150px", "md:left-[150px]")),
        told(named("top-6", false)),
      ],
      [["both"], ["both"], [], []],
    );
  });

  /** Ben at Mira and Ana at Juno, each step heard alone, in the order given. */
  const heardAlone = (steps: ReadonlyArray<CameStep>, mate: string) => {
    const last = new Map();
    const toldHere = new Set<string>();
    return steps.map((one) =>
      changedAfter(last, [one], mate, toldHere, one.at).map(
        (told) => [told.after, told.by?.seat] as const,
      ),
    );
  };
  const benAt = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
  const anaAt = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const heardStep = (
    seat: string,
    clock: number,
    ops: OpStep["ops"],
    by: DesignBy,
    at = 0,
  ): CameStep => ({ step: { seat, clock, file: HOME, ops }, by, at });
  const deleted = (id: string) => ({
    op: "delete" as const,
    id,
    was: "",
    ids: [],
    parent: "body",
    after: null,
  });
  const undoOf = (seat: string, clock: number) => ({ op: "undo" as const, of: { seat, clock } });
  const words = (id: string, to: string) => ({ op: "text" as const, id, to, from: "" });
  // witness: apps/server/src/zerops/design/designSteps.ts | for (const one of all) if (!takenBack(file, one.mine.step, one.place)) play(thing, one, hearing); → for (const one of all) if (one.does === "gone" || !takenBack(file, one.mine.step, one.place)) play(thing, one, hearing);
  it("DG-DELETEUNDONE: A deletion its maker took back leaves what stood before it: Ben's pasted heading, deleted with others and taken back at once, is still his, so Ana's deletion of it 22 s later is told to him; breaks: the undone deletion erases that Ben made it and nobody is told", () => {
    const heading = "s:mira.b:1:0";
    assert.deepStrictEqual(
      heardAlone(
        [
          heardStep(
            "mira.b",
            1,
            [{ op: "insert", id: heading, html: "<h1>Hi</h1>", parent: "body", after: null }],
            benAt,
          ),
          heardStep("mira.b", 2, [deleted(heading), deleted("c:1:4"), deleted("c:1:5")], benAt),
          heardStep("mira.b", 3, [undoOf("mira.b", 2)], benAt),
          heardStep("juno.a", 4, [deleted(heading)], anaAt, 22_000),
        ],
        "mira",
      ),
      [[], [], [], [["gone", "juno.a"]]],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |         `${lossKey(set.mine.step, set.place, after === "both")}${own ? "" : `\n${told}`}`, →         `${lossKey(set.mine.step, set.place, false)}${own ? "" : `\n${told}`}`,
  it("DG-LATEUNDO: An undo heard after a deletion it comes before in the order counts before it: Ben's words, set back by Ana's other tab and taken back, then her deletion of the box, tell Ben of the deletion when the undo comes late, after he was told of the setback; breaks: the late undo finds nothing, or the setback told keeps the deletion untold", () => {
    const box = "c:1:2";
    const ana2 = { ...anaAt };
    const last = new Map();
    const toldHere = new Set<string>();
    const told = (steps: ReadonlyArray<CameStep>) =>
      changedAfter(last, steps, "mira", toldHere, latest(steps)).map((one) => [
        one.after,
        one.by?.seat,
      ]);
    assert.deepStrictEqual(
      [
        told([
          heardStep("mira.b", 239, [words(box, "w372")], benAt, 1),
          heardStep("juno.c", 250, [words(box, "w346")], ana2, 2),
          heardStep("juno.a", 271, [deleted(box)], anaAt, 3),
        ]),
        // Juno started again: its undo comes 0.3 s after the deletion.
        told([heardStep("juno.c", 255, [undoOf("juno.c", 250)], ana2, 4)]),
      ],
      [[["both", "juno.c"]], [["gone", "juno.a"]]],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |           ? insertedIds(op) →           ? [op.id]
  it("DG-MADEINSIDE: Everything Ana's insert, page or restore brings in is hers by it: Ben's deletion of a heading inside her pasted card, or of a box of her page, is told to her naming what he deleted, each deletion once, and his deletion of her whole card once, not once a child; breaks: Ben deletes the heading of the card Ana duplicated and she is never told", () => {
    const card = "s:juno.a:1:0";
    const heading = "s:juno.a:1:1";
    const line = "s:juno.a:1:2";
    const pasted = heardStep(
      "juno.a",
      1,
      [
        {
          op: "insert",
          id: card,
          html: "<div><h2>Hi</h2><p>x</p></div>",
          parent: "body",
          after: null,
        },
      ],
      anaAt,
    );
    const page = heardStep(
      "juno.a",
      1,
      [
        {
          op: "make",
          file: HOME,
          text: '<!doctype html>\n<title>Home</title>\n<body>\n  <div class="b">Box</div>\n</body>\n',
        },
      ],
      anaAt,
    );
    const restored = heardStep(
      "juno.a",
      1,
      [
        {
          op: "restore",
          id: card,
          was: "<div><h2>Hi</h2></div>",
          ids: [card, heading],
          parent: "body",
          after: null,
        },
      ],
      anaAt,
    );
    const told = (steps: ReadonlyArray<CameStep>) =>
      changedAfter(new Map(), steps, "juno", new Set(), 0).map((one) => [
        one.after,
        one.by?.seat,
        one.id ?? ("id" in one.op ? one.op.id : ""),
      ]);
    assert.deepStrictEqual(
      [
        told([pasted, heardStep("mira.b", 2, [deleted(heading)], benAt)]),
        told([
          pasted,
          heardStep("mira.b", 2, [deleted(heading)], benAt),
          heardStep("mira.b", 3, [deleted(line)], benAt),
        ]),
        told([
          pasted,
          heardStep(
            "mira.b",
            2,
            [
              {
                ...deleted(card),
                was: "<div><h2>Hi</h2><p>x</p></div>",
                ids: [card, heading, line],
              },
            ],
            benAt,
          ),
        ]),
        told([page, heardStep("mira.b", 2, [deleted("s:juno.a:1:0")], benAt)]),
        told([restored, heardStep("mira.b", 2, [deleted(heading)], benAt)]),
      ],
      [
        [["gone", "mira.b", heading]],
        [
          ["gone", "mira.b", heading],
          ["gone", "mira.b", line],
        ],
        [["gone", "mira.b", card]],
        [["gone", "mira.b", "s:juno.a:1:0"]],
        [["gone", "mira.b", heading]],
      ],
    );
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |   if (!file.undos.has(stepKey(step))) return false; →   if (!file.undos.has(stepKey(step))) return false; return true;
  it("DG-MAKEHELDTOLD: An undo the fold does not let stand takes nothing back here either: Ana copies a page, Ben works on it, Ana takes her copy back, which does not stand by his work, and Ben's deletion of two of its things is told to her, in every order the steps come in, as without her undo; breaks: her page stands without the two and she is never told (pages 90106075)", () => {
    const text =
      '<!doctype html>\n<title>C2</title>\n<body>\n  <div class="a">k2_0</div>\n  <div class="b">k2_1</div>\n  <div class="c">k2_2</div>\n</body>\n';
    const steps = [
      heardStep("juno.a", 1, [{ op: "make", file: HOME, text }], anaAt),
      heardStep(
        "mira.b",
        2,
        [{ op: "attr", id: "s:juno.a:1:1", name: "data-b", to: "1", from: null }],
        benAt,
      ),
      heardStep("juno.a", 3, [undoOf("juno.a", 1)], anaAt),
      heardStep("mira.b", 4, [deleted("s:juno.a:1:2"), deleted("s:juno.a:1:0")], benAt),
    ];
    const told = (came: ReadonlyArray<CameStep>) => {
      const last = new Map();
      const said = new Set<string>();
      return came
        .flatMap((one) => changedAfter(last, [one], "juno", said, 0))
        .map((one) => [one.after, one.by?.seat, one.id ?? ("id" in one.op ? one.op.id : "")])
        .toSorted((a, b) => String(a[2]).localeCompare(String(b[2])));
    };
    const want = [
      ["gone", "mira.b", "s:juno.a:1:0"],
      ["gone", "mira.b", "s:juno.a:1:2"],
    ];
    assert.deepStrictEqual(told(steps.filter((_, at) => at !== 2)), want);
    const orders = (rest: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<number>> =>
      rest.length === 0
        ? [[]]
        : rest.flatMap((one) =>
            orders(rest.filter((other) => other !== one)).map((tail) => [one, ...tail]),
          );
    for (const order of orders([0, 1, 2, 3]))
      assert.deepStrictEqual(told(order.map((at) => steps[at]!)), want);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |         thingLossKey(was.mine.step.file, thing.id, seat, doer.mine.step, after), →         thingLossKey(was.mine.step.file, String(doer.place), seat, doer.mine.step, after),
  it("DG-GONEMANY: One deletion that takes several things of Ana's is one note naming each of them, the outermost only: Ben groups her copy of the heading with k24, whose look she set, and deletes the group, and she is told of both, never of what is inside her card besides the card; breaks: she is told of k24 and never of her copy", () => {
    const copy = "s:juno.a:1:0";
    const k24 = "c:1:5";
    const group = "s:mira.b:3:0";
    const card = "s:juno.a:1:0";
    const look = {
      op: "style" as const,
      id: k24,
      prop: "left",
      to: "10px",
      from: null,
      add: ["left-[10px]"],
      drop: [],
    };
    const copied = heardStep(
      "juno.a",
      1,
      [{ op: "insert", id: copy, html: "<h1>Hello</h1>", parent: "body", after: null }],
      anaAt,
    );
    const pasted = heardStep(
      "juno.a",
      1,
      [{ op: "insert", id: card, html: "<div><h2>Hi</h2></div>", parent: "body", after: null }],
      anaAt,
    );
    const styled = heardStep("juno.c", 2, [look], { ...anaAt });
    const grouped = (ids: ReadonlyArray<string>, was: string) => [
      heardStep(
        "mira.b",
        3,
        [
          { op: "insert", id: group, html: "<div></div>", parent: "body", after: null },
          ...ids.map((id) => ({
            op: "move" as const,
            id,
            from: { parent: "body", after: null },
            parent: group,
            after: null,
          })),
        ],
        benAt,
      ),
      heardStep("mira.b", 4, [{ ...deleted(group), was, ids: [group, ...ids] }], benAt),
    ];
    const told = (steps: ReadonlyArray<CameStep>) =>
      changedAfter(new Map(), steps, "juno", new Set(), 0)
        .map(
          (one) =>
            `${one.after} by ${one.by?.seat}: ${one.id ?? ("id" in one.op ? one.op.id : "")}`,
        )
        .toSorted();
    assert.deepStrictEqual(
      [
        told([copied, styled, ...grouped([copy, k24], "<div><h1>Hello</h1><div>k24</div></div>")]),
        told([
          pasted,
          styled,
          ...grouped(
            [card, "s:juno.a:1:1", k24],
            "<div><div><h2>Hi</h2></div><div>k24</div></div>",
          ),
        ]),
      ],
      [
        [`gone by mira.b: ${k24}`, `gone by mira.b: ${copy}`],
        [`gone by mira.b: ${k24}`, `gone by mira.b: ${card}`],
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |           (end === undefined || inOrder(end, heard) < 0) && →           true &&
  it("DG-ANYORDER: What a set of steps tells is the set's, in whatever order its steps are heard: every note the whole set gives (a change after hers, a deletion of her thing after her change or before it in the order) is told in every order, one step a hearing, and nothing twice; breaks: a step heard after a later one is played on what that one left, and a note goes untold in some orders", () => {
    const box = "c:1:2";
    const card = "c:1:3";
    const title = "c:1:4";
    const set = [
      heardStep("mira.b", 1, [words(box, "w1")], benAt),
      heardStep("juno.a", 4, [deleted(box)], anaAt),
      // Ben deletes the card before Ana's change of it in the order: hers goes with it.
      heardStep("mira.b", 5, [deleted(card)], benAt),
      heardStep("juno.a", 6, [words(card, "w6")], anaAt),
      heardStep("juno.a", 7, [words(title, "w7")], anaAt),
      heardStep("mira.b", 8, [words(title, "w8")], benAt),
    ];
    const orders = (rest: ReadonlyArray<CameStep>): ReadonlyArray<ReadonlyArray<CameStep>> =>
      rest.length === 0
        ? [[]]
        : rest.flatMap((one, at) => orders(rest.toSpliced(at, 1)).map((order) => [one, ...order]));
    const notes = [
      `${box} to u-ben gone by juno.a:4`,
      `${card} to u-ana gone by mira.b:5`,
      `${title} to u-ana both by mira.b:8`,
    ];
    const told = (order: ReadonlyArray<CameStep>) => {
      const last = new Map();
      const toldHere = new Set<string>();
      const all = order
        .flatMap((one) => changedAfter(last, [one], "juno", toldHere, 0))
        .map(
          (one) =>
            `${"id" in one.op ? one.op.id : ""} to ${one.mine.by?.id} ${one.after} by ${one.by?.seat}:${one.by?.clock}`,
        );
      return [
        ...notes.filter((note) => all.includes(note)),
        `${all.length - new Set(all).size} twice`,
      ];
    };
    assert.deepStrictEqual(
      [...new Set(orders(set).map((order) => told(order).join(", ")))],
      [[...notes, "0 twice"].join(", ")],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |           : (handOf(by) ?? (by.seat === mate.id ? mate : undefined)); →           : handOf(by);
  it("DG-LOSTAGENT: A change of Ana's that her Mate's agent deleted is told as the agent's doing, by its Mate's name, with the thing's id; breaks: Ana reads that someone deleted what she changed, and her canvas cannot find the thing", () => {
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const mate = { kind: "mate" as const, id: "juno", name: "Juno" };
    const step = {
      seat: "juno.a",
      clock: 30,
      file: HOME,
      ops: [{ op: "class" as const, id: "x", name: "red", to: true, from: false }],
    };
    const [note] = lostNotes(
      [{ mine: { step, by: ana }, op: step.ops[0]!, by: { seat: "juno", clock: 31 } }],
      () => undefined,
      () => ({ label: "Price card" }),
      () => false,
      mate,
    );
    assert.deepStrictEqual(
      [note!.kind, note!.who, note!.lost, note!.id],
      ["gone", [mate], [ana], "x"],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | if ([...held.ids.values()].some((id) => id.startsWith(made))) return; → if (made === "") return;
  it("DG-OWNPAGEBACK: A page this Mate made, which another's save brought into the project with what it made, keeps its name and stands once; breaks: Ana's new page stands twice, under its name and under page-2, with the same things in both", () => {
    const seat = "juno.a";
    const text = page("one");
    const made = {
      seat,
      clock: 75,
      file: "s107.html",
      ops: [{ op: "make" as const, file: "s107.html", text }],
    };
    const ids = new Map(
      [...idsOf(text, K1)].map(([at], n) => [at, `s:${seat}:75:${String(n)}`] as const),
    );
    const apart = namedApart(
      new Map([["s107.html", { text, ids }]]),
      [{ step: made }],
      new Set(["s107.html"]),
    );
    assert.strictEqual(apart.renamed.size, 0);
    assert.strictEqual(apart.mine[0]!.step.file, "s107.html");
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     mine.push(one); →     if ((lostBy.get(key) ?? []).length < one.step.ops.length) mine.push(one);
  it("DG-KEPTLOST: A change of this Mate's that a colleague's unsaved deletion took off the screen stays its own and goes into its save, so when the colleague takes the deletion back it stands, saved by its drawer; once the deletion is saved it is gone; breaks: Ana's drawing comes back under Ben's name, or vanishes from her saved work without a trace", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card = [...ids.values()][1]!;
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const made = "s:juno.a:5:0";
    const draw = {
      step: {
        seat: "juno.a",
        clock: 5,
        file: HOME,
        ops: [
          {
            op: "insert" as const,
            id: made,
            parent: "body",
            after: card,
            html: '<div class="card">two</div>',
          },
        ],
      },
      by: ana,
    };
    const gone = {
      seat: "mira.b",
      clock: 6,
      file: HOME,
      ops: [
        {
          op: "delete" as const,
          id: made,
          was: '<div class="card">two</div>',
          ids: [made],
          parent: "body",
          after: card,
        },
      ],
    };
    const heard = (step: OpStep) => ({ step, at: 1_000, from: "mira\nrun\nshop", by: ben });
    const at = (theirs: ReadonlyArray<OpStep>, log: ReadonlyArray<OpStep> = []) =>
      putTogether({
        seat: "juno",
        project: new Map([[HOME, { text, ids }]]),
        mine: [draw],
        theirs: theirs.map(heard),
        log,
        now: 2_000,
        within: 45_000,
      });
    const deleted = at([gone]);
    assert.strictEqual(deleted.lost.length, 1);
    assert.deepStrictEqual([deleted.mine.length, deleted.ready.length], [1, 1]);
    assert.match(deleted.save.get(HOME)!.text, /two/u);
    assert.notMatch(deleted.see.get(HOME)!.text, /two/u);
    const back = at([
      gone,
      {
        seat: "mira.b",
        clock: 7,
        file: HOME,
        ops: [{ op: "undo", of: { seat: "mira.b", clock: 6 } }],
      },
    ]);
    assert.match(back.see.get(HOME)!.text, /two/u);
    assert.match(back.save.get(HOME)!.text, /two/u);
    const saved = at([], [gone]);
    assert.notMatch(saved.save.get(HOME)!.text, /two/u);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       if (!before) return; →       if (before || !before) return;
  it("DG-MADETOGETHER: Two Mates' unsaved pages of one name, the later in the order gives way at once to a free name with every step on it, its design.json entries and its own instances of a part, so neither page leaves a screen; the earlier keeps the name; breaks: Ben's whole page is off every screen until somebody saves", () => {
    const text = page("one");
    const mine = (clock: number, file: string, ops: OpStep["ops"]) => ({
      step: { seat: "mira.b", clock, file, ops },
    });
    const own = [
      mine(10, "s11.html", [{ op: "make", file: "s11.html", text }]),
      mine(11, "design.json", [
        { op: "entry", id: "/rows/s11.html", to: { at: 1, n: 0 }, from: null },
      ]),
      mine(12, "parts/card.html", [
        { op: "make", file: "parts/card.html", text: "<template><div>card</div></template>" },
      ]),
      mine(13, "s11.html", [
        {
          op: "insert",
          id: "s:mira.b:13:0",
          parent: "body",
          after: null,
          html: "<x-card></x-card>",
        },
      ]),
    ];
    const heard = (clock: number, file: string) => ({
      seat: "juno.a",
      clock,
      file,
      ops: [{ op: "make" as const, file, text }],
    });
    const apart = namedApart(new Map(), own, new Set(["s11.html", "parts/card.html"]), [
      heard(9, "s11.html"),
      heard(8, "parts/card.html"),
    ]);
    // The name is the maker's own, so two Mates giving way at once never meet again.
    const tail = seatTail("mira.b");
    assert.deepStrictEqual(
      [...apart.renamed],
      [
        ["s11.html", `s11-${tail}.html`],
        ["parts/card.html", `parts/card-${tail}.html`],
      ],
    );
    assert.deepStrictEqual(
      apart.mine.map(({ step }) => step.file),
      [`s11-${tail}.html`, "design.json", `parts/card-${tail}.html`, `s11-${tail}.html`],
    );
    assert.strictEqual((apart.mine[1]!.step.ops[0] as { id: string }).id, `/rows/s11-${tail}.html`);
    assert.strictEqual(
      (apart.mine[3]!.step.ops[0] as { html: string }).html,
      `<x-card-${tail}></x-card-${tail}>`,
    );
    // The later make heard does not take the name from the earlier one made here.
    assert.strictEqual(
      namedApart(new Map(), own, new Set(["s11.html"]), [heard(20, "s11.html")]).renamed.size,
      0,
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     ...held.filter((step) => !carriedKeys.has(stepFileKey(step)) && !carriedMoved(step)), →     ...[],
  it("DG-BOOKLOGGED: A step known here that a save's book claims and the save does not carry (an earlier save carried it, unread here) goes into the log, never out of the record; breaks: Jade's group leaves its own record while its undo stays, and Ben's card in it is lost", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const group: OpStep = {
      seat: "jade.ben",
      clock: 2,
      file: HOME,
      ops: [
        {
          op: "insert",
          id: "s:jade.ben:2:0",
          parent: "body",
          after: null,
          html: '<div class="g"></div>',
        },
      ],
    };
    const undo: OpStep = {
      seat: "jade.ben",
      clock: 3,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "jade.ben", clock: 2 } }],
    };
    const read = takeSave({
      project: new Map([[HOME, { text, ids }]]),
      save: {
        sha: K2,
        mate: "jade",
        holds: { "jade.ben": { [HOME]: 3 } },
        ids: { [HOME]: [...ids.values()] },
        changed: new Map([[HOME, text]]),
        steps: [undo],
      },
      steps: [group, undo],
      log: [],
      clock: 3,
    });
    assert.deepStrictEqual(read.held, [group, undo]);
    assert.deepStrictEqual(read.logged.map(({ clock }) => clock).toSorted(), [2, 3]);
  });
  // witness: packages/shared/src/design/ops.ts |   const mine = input.mine.filter((step) => !held(step)).toSorted((a, b) => a.clock - b.clock); →   const mine = input.mine.toSorted((a, b) => a.clock - b.clock);
  it("DG-ANSWERLOST: A save HQ took whose answer never came (its Mate killed before its record said so), read back at the next start, holds the Mate's own steps it carries: they are saved, never ready again nor laid twice, even where the Mate still has them as its own; breaks: Dana's card, saved as Nora was killed, is carried again by Nora's next save", () => {
    const text = page("one");
    const ids = idsOf(text, K1);
    const card: OpStep = {
      seat: "id-nora",
      clock: 5,
      file: HOME,
      ops: [
        {
          op: "insert",
          id: "s:id-nora:5:0",
          parent: "body",
          after: [...ids.values()].at(-1)!,
          html: '<div class="card">two</div>',
        },
      ],
    };
    const saved = fileNow(HOME, { text, ids }, [card]).file!;
    const read = takeSave({
      project: new Map([[HOME, { text, ids }]]),
      save: {
        sha: K2,
        mate: "id-nora",
        holds: { "id-nora": { [HOME]: 5 } },
        ids: { [HOME]: [...saved.ids.values()] },
        changed: new Map([[HOME, saved.text]]),
        steps: [card],
      },
      steps: [card],
      log: [],
      clock: 5,
    });
    assert.deepStrictEqual(read.held, [card]);
    const by = { kind: "person" as const, id: "u-dana", name: "Dana" };
    const put = putTogether({
      seat: "id-nora",
      project: read.project,
      mine: [{ step: card, by }],
      theirs: [],
      log: read.logged,
      now: 1_000,
      within: 45_000,
    });
    assert.deepStrictEqual(put.ready, []);
    assert.strictEqual(put.see.get(HOME)!.text.split(">two<").length - 1, 1);
    assert.strictEqual(put.save.get(HOME)!.text, saved.text);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | const kept = every.filter(({ on, ops }) => on === null || keeps(on, ops)); → const kept = every;
  it("DG-EMPTYBASE: A whole write is never judged on a version it keeps nothing of, an empty page above all, while one it keeps something of is there; breaks: Ana makes an empty page, Juno's agent writes its outline, a helper writes the finished page whole and the outline stays under it", () => {
    const P = "hp.html";
    const page = (body: string) => `<!doctype html>\n<title>Hp</title>\n<body>\n${body}</body>\n`;
    const empty = { text: page(""), ids: idsOf(page(""), K1) };
    // The outline's top stays; its five empty sections give way to two finished ones. From the
    // empty page that is three things put in; from the outline, five taken out and two put in.
    const top = '  <header class="top">Shop</header>\n';
    const outlined = page(
      `${top}${[1, 2, 3, 4, 5].map((n) => `  <section class="ol">O${String(n)}</section>\n`).join("")}`,
    );
    const outline = { text: outlined, ids: idsOf(outlined, K2) };
    const finished = page(
      `${top}  <section class="fin"><p>F1</p></section>\n  <section class="fin"><p>F2</p></section>\n`,
    );
    const written = fewestChanges(P, [empty, outline], finished, { seat: "juno", clock: 7 });
    assert.strictEqual(written.on?.text, outlined);
    assert.strictEqual(
      fileNow(P, outline, [{ seat: "juno", clock: 7, file: P, ops: written.ops }]).file?.text,
      finished,
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       heldBefore.has(stepFileKey(step)), →       false,
  it("DG-CHECKSAVER: A Mate whose log is cut to its day reads another's save of a page made again from the page its saves hold, so the save's steps give its text; breaks: a day after the agent wrote a page anew, every save of a look on it is said not to give its text, a warning each time", () => {
    const P = "plans.html";
    const old = page("p1");
    const drop: OpStep = {
      seat: "mira",
      clock: 1,
      file: P,
      ops: [{ op: "drop", file: P, was: old, ids: [...idsOf(old, K1).values()] }],
    };
    const anew = `<!doctype html>\n<html>\n<body>\n  <div class="w-[160px] bg-[#7fffff] left-[300px]">k1</div>\n</body>\n</html>\n`;
    const make: OpStep = {
      seat: "mira",
      clock: 2,
      file: P,
      ops: [{ op: "make", file: P, text: anew }],
    };
    const k1 = "s:mira:2:0";
    const look = (seat: string, prop: string, to: string, drop: string, add: string): OpStep => ({
      seat,
      clock: 3,
      file: P,
      ops: [{ op: "style", id: k1, prop, to, from: null, add: [add], drop: [drop] }],
    });
    // Ben's move is older than the day: the logs keep the page's drop and make whole, not his move.
    const ana = look("juno.ana", "background-color", "#1b745a", "bg-[#7fffff]", "bg-[#1b745a]");
    const ben = look("mira.ben", "left", "131px", "left-[300px]", "left-[131px]");
    const atMira = fileNow(P, null, [make, ben]).file!;
    const saved = putTogether({
      seat: "juno",
      project: new Map([[P, atMira]]),
      mine: [{ step: ana }],
      theirs: [],
      log: [drop, make],
      now: 0,
      within: 45_000,
    }).save.get(P)!;
    const read = takeSave({
      project: new Map([[P, atMira]]),
      save: {
        sha: K2,
        mate: "juno",
        holds: { "juno.ana": { [P]: 3 } },
        ids: { [P]: [...saved.ids.values()] },
        changed: new Map([[P, saved.text]]),
        steps: [ana],
      },
      steps: [],
      log: [drop, make],
      clock: 3,
    });
    assert.deepStrictEqual(read.unlike ?? [], []);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     holds, →     holds: new Map(),
  it("DG-PUTHOLDS: A Mate puts its design together knowing what the project's saves hold, from the saved steps it knows: Ana's page redone after the agent's make of its name was saved is saved as hers; breaks: Ana redoes her new page and her save writes the agent's page, hers gone with nobody told", () => {
    const P = "s25.html";
    const on = (seat: string, clock: number, op: OpStep["ops"][number]): OpStep => ({
      seat,
      clock,
      file: P,
      ops: [op],
    });
    const ana = on("juno.t0", 1, { op: "make", file: P, text: page("Ana") });
    const back = on("juno.t0", 2, { op: "undo", of: { seat: "juno.t0", clock: 1 } });
    const agent = on("juno", 3, { op: "make", file: P, text: page("Agent") });
    const redo = on("juno.t0", 4, { op: "undo", of: { seat: "juno.t0", clock: 2 } });
    const put = putTogether({
      seat: "juno",
      project: new Map([[P, { text: page("Agent"), ids: madeIds(page("Agent"), agent) }]]),
      mine: [{ step: redo }],
      theirs: [],
      log: [ana, back, agent],
      now: 0,
      within: 45_000,
    });
    assert.match(put.save.get(P)!.text, /card">Ana</u);
    assert.notMatch(put.save.get(P)!.text, /Agent/u);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       return name === undefined || !going.has(stepFileKey(step)) →       return name === undefined
  it("DG-APARTWORK: A page made here and named apart takes only its make and the work done on it to the free name; work done on the page of that name before the make stays there, in every order of the steps and every cut of the saves; breaks: Ben types into a page Ana deletes, Mira's agent writes the page anew, Ana takes her deletion back, and the page is back without Ben's words, his box gone with the agent's page and told it found no place", () => {
    const P = "plans.html";
    const base = { text: page("p1", "p2"), ids: idsOf(page("p1", "p2"), K1) };
    const p2 = [...base.ids.values()][2]!;
    const anew = page("k11");
    type At = (n: number) => number;
    type Made = (clock: number, at: At, before: ReadonlyArray<OpStep>) => OpStep;
    const by =
      (seat: string, ops: (clock: number, at: At, before: ReadonlyArray<OpStep>) => Op[]): Made =>
      (clock, at, before) => ({ seat, clock, file: P, ops: ops(clock, at, before) });
    const steps: ReadonlyArray<{ readonly made: Made; readonly after: ReadonlyArray<number> }> = [
      {
        made: by("mira.t1", (clock) => [
          {
            op: "insert",
            id: `s:mira.t1:${String(clock)}:0`,
            parent: "body",
            after: null,
            html: '<div class="box">b</div>',
          },
        ]),
        after: [],
      },
      {
        made: by("mira.t1", () => [{ op: "runs", id: p2, to: ["p2 w6"], from: ["p2"] }]),
        after: [],
      },
      // Ana drops the page as she saw it, with its ids: what came before her drop in the order.
      {
        made: by("juno.t0", (_, __, before) => {
          const saw = fileNow(P, base, before).file!;
          return [{ op: "drop", file: P, was: saw.text, ids: [...saw.ids.values()] }];
        }),
        after: [],
      },
      // The agent's write is a make where the page stands nowhere: after the drop.
      { made: by("mira", () => [{ op: "make", file: P, text: anew }]), after: [0, 1, 2] },
      {
        made: by("juno.t0", (_, at) => [{ op: "undo", of: { seat: "juno.t0", clock: at(2) } }]),
        after: [2],
      },
      {
        made: by("mira.t1", (_, at) => [
          { op: "attr", id: `s:mira:${String(at(3))}:1`, name: "data-x", to: "1", from: null },
        ]),
        after: [3],
      },
    ];
    const orders = (n: number): ReadonlyArray<ReadonlyArray<number>> =>
      n === 0
        ? [[]]
        : orders(n - 1).flatMap((rest) =>
            Array.from({ length: n }, (_, at) => [...rest.slice(0, at), n - 1, ...rest.slice(at)]),
          );
    let folds = 0;
    for (const order of orders(steps.length)) {
      if (
        steps.some(({ after }, at) => after.some((one) => order.indexOf(one) > order.indexOf(at)))
      )
        continue;
      const at = (n: number) => order.indexOf(n) + 1;
      const all: Array<OpStep> = [];
      for (const n of order) all.push(steps[n]!.made(all.length + 1, at, [...all]));
      // Juno's saves: none, the drop, the drop and its undo. Mira's: nothing before the make.
      for (const cut of [0, at(2), at(4)]) {
        const held = all.filter((one) => one.seat === "juno.t0" && one.clock <= cut);
        const saved = fileNow(P, base, held).file;
        const project = new Map(saved === null ? [] : [[P, saved] as const]);
        // Heard, or (nothing of Juno's saved) let go unsaved: then the name is held again and
        // the agent's page goes apart at the next put-down.
        for (const heard of cut === 0 ? [true, false] : [true]) {
          const theirs = heard
            ? all.filter((one) => one.seat === "juno.t0" && one.clock > cut)
            : [];
          const mine = all.filter((one) => one.seat.startsWith("mira")).map((step) => ({ step }));
          const apart = namedApart(project, mine, new Set([P]), theirs, held);
          const every = [...held, ...theirs, ...apart.mine.map(({ step }) => step)];
          const files = new Map(
            [P, ...apart.renamed.values()].map((file) => [
              file,
              fileNow(
                file,
                file === P ? base : null,
                every
                  .filter((one) => one.file === file)
                  .toSorted((a, b) => a.clock - b.clock || (a.seat < b.seat ? -1 : 1)),
              ).file?.text ?? "",
            ]),
          );
          const plans = files.get(P)!;
          if (plans.includes(">p2"))
            assert.deepStrictEqual(
              [plans.includes("p2 w6"), plans.includes('class="box"')],
              [true, true],
              `order ${String(order)} cut ${String(cut)}: ${plans}`,
            );
          const agent = [...files.values()].filter((text) => text.includes("k11"));
          assert.strictEqual(agent.length, 1, `order ${String(order)} cut ${String(cut)}`);
          assert.match(agent[0]!, /data-x="1">k11/u);
          assert.notMatch(agent[0]!, />p1</u);
          folds++;
        }
      }
    }
    assert.ok(folds > 20);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | if (named.ops.length > 0) ops.push({ op: "undo", of: op.of }); → if (false) ops.push({ op: "undo", of: op.of });
  it("DG-UNDOGONE: An undo of a change on a thing somebody deleted is kept, so once the deletion is taken back the thing comes back without that change, whichever undo is heard first; one somebody built on goes beside it and is told, the fold keeping what it put in while that change stands; breaks: Ana takes back her move of a heading Ben had deleted, Ben brings the heading back, and it returns where Ana had moved it", () => {
    const text = page("a", "b");
    const ids = idsOf(text, K1);
    const [h1, , b] = [...ids.values()];
    const at = (seat: string, clock: number, ops: OpStep["ops"]): OpStep => ({
      seat,
      clock,
      file: HOME,
      ops,
    });
    const undo = (seat: string, clock: number, ...of: ReadonlyArray<number>) =>
      at(
        seat,
        clock,
        of.map((one) => ({ op: "undo" as const, of: { seat, clock: one } })),
      );
    const again = (step: OpStep, known: ReadonlyArray<OpStep>) =>
      undoneAgain(step, known, { text, ids }).step;
    const order = (steps: ReadonlyArray<OpStep>) =>
      [...fileNow(HOME, { text, ids }, steps).file!.text.matchAll(/<(h1|div)[^>]*>([^<]*)</gu)]
        .map((m) => m[2])
        .join(",");
    // Ana moves the heading under b; Ben deletes it there.
    const moved = at("juno.a", 41, [
      { op: "move", id: h1!, parent: "body", after: b!, from: { parent: "body", after: null } },
    ]);
    const deleted = at("mira.b", 42, [
      { op: "delete", id: h1!, was: "<h1>Guestbook</h1>", ids: [h1!], parent: "body", after: b! },
    ]);
    // Ana takes her move back while it is gone; Ben's undo of his delete is heard after hers,
    // made before (43) or after (45) it.
    const back = again(undo("juno.a", 44, 41), [moved, deleted]);
    assert.deepStrictEqual(back.ops, [{ op: "undo", of: { seat: "juno.a", clock: 41 } }]);
    for (const clock of [43, 45])
      assert.strictEqual(order([moved, deleted, back, undo("mira.b", clock, 42)]), "Guestbook,a,b");
    // Ben's undo heard first: the heading stands, and goes back above a.
    const restored = undo("mira.b", 43, 42);
    const after = again(undo("juno.a", 44, 41), [moved, deleted, restored]);
    assert.strictEqual(order([moved, deleted, restored, after]), "Guestbook,a,b");
    // One press takes back a card Ana put in, which Ben has since changed inside, and her move of
    // the deleted heading: both go, the first told (the fold keeps the card while Ben's change
    // stands), the second kept.
    const card = "s:juno.a:40:0";
    const put = at("juno.a", 40, [
      { op: "insert", id: card, parent: "body", after: b!, html: '<div class="card">x</div>' },
    ]);
    const inside = at("mira.b", 43, [
      { op: "attr", id: card, name: "data-x", to: "1", from: null },
    ]);
    const both = undoneAgain(undo("juno.a", 44, 40, 41), [put, moved, deleted, inside], {
      text,
      ids,
    });
    assert.deepStrictEqual(both.step.ops, [
      { op: "undo", of: { seat: "juno.a", clock: 40 } },
      { op: "undo", of: { seat: "juno.a", clock: 41 } },
    ]);
    assert.ok(
      fileNow(HOME, { text, ids }, [put, moved, deleted, inside, both.step]).file!.text.includes(
        'class="card"',
      ),
    );
    assert.strictEqual(both.told.length, 2);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       told.push({ op }); →       ops.push(op);
  it("DG-UNDOUNHELD: An undo a canvas sends of a step this Mate holds nowhere (older than its first read of the design or its log's day) is told as not taken and never kept as done, while one of a step it holds is made again; breaks: Fern's undo of her saved page drop, sent again after her Mate came anew, is saved as done and her page stays gone, nobody told", () => {
    const drop = {
      seat: "juno.t2",
      clock: 1,
      file: HOME,
      ops: [{ op: "drop" as const, file: HOME, was: "<body></body>", ids: [] }],
    };
    const back = {
      seat: "juno.t2",
      clock: 2,
      file: HOME,
      ops: [{ op: "undo" as const, of: { seat: "juno.t2", clock: 1 } }],
    };
    const unheld = undoneAgain(back, [], null);
    const held = undoneAgain(back, [drop], null);
    assert.deepStrictEqual(
      [unheld.step.ops, unheld.told, held.step.ops.length, held.told],
      [[], [{ op: back.ops[0] }], 1, []],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     if (by !== undefined && mine.by?.kind === "person" && "id" in op) →     if (false)
  it("DG-LOSSONCE: A thing of Ana's that one deletion took is told to her once, whichever of her ops on it a fold finds lost and whenever, and whether the fold or the hearing of the deletion finds it first; another thing the same deletion took is told beside it; breaks: Ana changed Text block twice after Ben deleted it unseen, and she reads that Ben deleted it once a fold, twice in one line", () => {
    const block = "c:1:2";
    const h1 = "c:1:0";
    const left = (id: string, to: string) => ({
      op: "style" as const,
      id,
      prop: "left",
      to,
      from: null,
      add: [`left-[${to}]`],
      drop: [],
    });
    const hers = (clock: number, id: string) => ({
      step: { seat: "juno.a", clock, file: HOME, ops: [left(id, `${clock}px`)] },
      by: anaAt,
    });
    const lostTo = (one: ReturnType<typeof hers>) => ({
      mine: one,
      op: one.step.ops[0]!,
      by: { seat: "mira.b", clock: 8 },
    });
    const told = new Set<string>();
    const heard = new Set<string>();
    // The hearing of Ben's deletion told her of her change before it.
    changedAfter(
      new Map(),
      [
        { step: hers(7, block).step, by: anaAt, at: 0 },
        heardStep("mira.b", 8, [{ ...deleted(block), ids: [block] }], benAt),
      ],
      "juno",
      heard,
      0,
    );
    assert.deepStrictEqual(
      [
        untoldLost([lostTo(hers(9, block))], told, () => true).length,
        untoldLost([lostTo(hers(10, block)), lostTo(hers(9, block))], told, () => true).length,
        untoldLost([lostTo(hers(11, h1))], told, () => true).length,
        untoldLost([lostTo(hers(9, block)), lostTo(hers(10, block))], heard, () => true).length,
      ],
      [1, 0, 1, 0],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |   if (was !== undefined) note(one, was, "both"); →   if (was !== undefined && one.mine.step.clock > was.mine.step.clock) note(one, was, "both");
  it("DG-SAMECLOCK: A change of the same counter as hers, later in the order by its seat, is a change after hers, as the fold has it: Mira's agent writes Home's words at the counter of Ana's third typing, its words stand, and she is told; breaks: Ana's last typing goes under the agent's words and she is told nothing", () => {
    const h1 = "c:1:0";
    const typed = (clock: number, from: string, to: string) =>
      heardStep("juno.g", clock, [{ op: "text" as const, id: h1, to, from }], anaAt);
    const agent = (seat: string) => ({
      step: {
        seat,
        clock: 3,
        file: HOME,
        ops: [{ op: "text" as const, id: h1, to: "aw1 words", from: "t0xx" }],
      },
      at: 0,
    });
    const told = (seat: string) =>
      changedAfter(
        new Map(),
        [typed(1, "h1", "t0x"), typed(2, "t0x", "t0xx"), typed(3, "t0xx", "t0xxx"), agent(seat)],
        "juno",
        new Set(),
        0,
      ).map((one) => [one.after, one.by?.seat]);
    assert.deepStrictEqual(told("mira"), [["both", "mira"]]);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |         !changed(place), →         changed(place),
  it("DG-KEPTCHANGED: Where an agent's whole write keeps fewer of several things alike than it read, the one a person changed since that read is kept and one nobody changed goes; where nobody changed any, one of them goes; breaks: Ana colours the second of two alike cards after the agent read the page, the agent writes one card, and her card is the one deleted", () => {
    const pageOf = (...cards: ReadonlyArray<string>) =>
      `<!doctype html>\n<html>\n<body>\n${cards.map((card) => `  <div class="${card}">A</div>\n`).join("")}</body>\n</html>\n`;
    const read = { text: pageOf("card", "card"), ids: idsOf(pageOf("card", "card"), "c0") };
    const gone = (now: IdText) =>
      fewestChanges(
        HOME,
        [read],
        pageOf("card"),
        { seat: "juno", clock: 9 },
        undefined,
        undefined,
        {
          page: true,
          has: (id) => [...now.ids.values()].includes(id),
          text: now,
        },
      ).ops.flatMap((op) => (op.op === "delete" ? [op.id] : []));
    // Ana coloured the second since: the first goes.
    assert.deepStrictEqual(gone({ text: pageOf("card", "card bg-red-500"), ids: read.ids }), [
      "c:c0:0",
    ]);
    // Nobody changed either: one goes.
    assert.strictEqual(gone(read).length, 1);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     (changes(ops) === changes(than.ops) && →     (ops.length === than.ops.length &&
  it("DG-AGENTMOVE: An agent's write that moves its box on the page as it stands is said as that move, never as a new box of the same look, though a version its open call may have read before a person copied the box explains it with one put in; breaks: Ana duplicates the agent's box, the agent's command moves it, a third box stands and her take-back leaves the agent's copy", () => {
    const box = (left: number) =>
      `  <div data-k="k37" class="absolute left-[${left}px] top-[57px] w-[160px] h-[60px]">k37</div>\n`;
    const pageOf = (...boxes: ReadonlyArray<string>) =>
      `<!doctype html>\n<html>\n<body>\n${boxes.join("")}</body>\n</html>\n`;
    // Before Ana's copy: the agent's box; as it stands: the box and her copy after it.
    const before = { text: pageOf(box(795)), ids: new Map([[0, "s:juno:27:0"]]) };
    const now = {
      text: pageOf(box(795), box(795)),
      ids: new Map([
        [0, "s:juno:27:0"],
        [1, "s:juno.t1:33:0"],
      ]),
    };
    const { ops } = fewestChanges(
      HOME,
      [before, now],
      pageOf(box(622), box(795)),
      { seat: "juno", clock: 40 },
      undefined,
      (id) => id.startsWith("s:juno:27:"),
      { page: true, has: (id) => [...now.ids.values()].includes(id) },
    );
    assert.deepStrictEqual(
      ops.map((op) => [op.op, "id" in op ? op.id : null]),
      [
        ["class", "s:juno:27:0"],
        ["class", "s:juno:27:0"],
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |       (knownMove(ops, than) || →       (false ||
  it("DG-MOVEDOTHERS: An agent's command that moves a box another person drew, while Ana copies it in place, is said as that move on the page as it stands, never as a new box beside the two, though the page as its call began explains it with one put in; a box like hers that the agent writes where she drew one after its call began stands beside hers; breaks: Ben's box moved by Juno's agent leaves three boxes, and Ana's take-back of her copy leaves two", () => {
    const box = (left: number) =>
      `  <div class="absolute left-[${left}px] top-[108px] h-[90px] w-[216px] bg-[#d4d4d4]" data-name="Rectangle"></div>\n`;
    const line = `  <p class="absolute left-[144px] top-[180px]">Our menu</p>\n`;
    const pageOf = (...rest: ReadonlyArray<string>) =>
      `<!doctype html>\n<title>Home</title>\n<body class="bg-page text-ink">\n${line}${rest.join("")}</body>\n`;
    const [text, bens, copy] = ["s:juno.a:2:0", "s:mira.b:4:0", "s:juno.c:5:0"];
    // As the call began: Ana's line and Ben's box; as it stands: Ana's copy right after his box.
    const began = {
      text: pageOf(box(432)),
      ids: new Map([
        [0, text],
        [1, bens],
      ]),
    };
    const now = {
      text: pageOf(box(432), box(432)),
      ids: new Map([
        [0, text],
        [1, bens],
        [2, copy],
      ]),
    };
    const said = (versions: ReadonlyArray<IdText>, page: IdText, after: string) =>
      fewestChanges(HOME, versions, after, { seat: "juno", clock: 6 }, undefined, () => false, {
        page: true,
        has: (id) => [...page.ids.values()].includes(id),
      }).ops.map((op) => [op.op, "id" in op ? op.id : null]);
    // Ana draws her box after the call began; the agent writes one like it, moved.
    const hers = {
      text: pageOf(box(432)),
      ids: new Map([
        [0, text],
        [1, copy],
      ]),
    };
    const lineOnly = { text: pageOf(), ids: new Map([[0, text]]) };
    assert.deepStrictEqual(
      [
        said([began, now], now, pageOf(box(900), box(432))),
        said([lineOnly, hers], hers, pageOf(box(900))),
      ],
      [
        [
          ["class", bens],
          ["class", bens],
        ],
        [["insert", "s:juno:6:0"]],
      ],
    );
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     changes(ops) < changes(than.ops) || →     changes(ops) <= changes(than.ops) ||
  it("DG-AGENTBASE: An agent's whole-page write is read against the version, of those its reading may have seen, that explains it with the fewest changes, the earliest of equals, so a box a person drew meanwhile stays, one a person deleted meanwhile stays gone, and a card the agent adds that looks like hers stands beside it; breaks: the agent's old copy deletes what was drawn during its command, brings back what was deleted, or writes its words into her box", () => {
    const versionOf = (
      before: { text: string; ids: ReadonlyMap<number, string> },
      text: string,
      clock: number,
    ) => {
      const stamp = { seat: "ana", clock };
      return { text, ids: idsAfter(HOME, before, fileOps(HOME, before, text, stamp), text, stamp) };
    };
    const read = { text: page("one"), ids: idsOf(page("one"), K1) };
    // Ana draws a box while the agent's command runs; it writes its copy back with one card changed.
    const drawn = versionOf(read, page("one", "box"), 5);
    const written = fewestChanges(HOME, [read, drawn], page("uno"), { seat: "juno", clock: 6 });
    assert.strictEqual(written.on?.text, page("one"));
    assert.deepStrictEqual(
      written.ops.map(({ op }) => op),
      ["text"],
    );
    // Ana deletes the first card meanwhile; the agent writes its copy with a card more.
    const deleted = versionOf(drawn, page("box"), 7);
    const more = fewestChanges(HOME, [drawn, deleted], page("one", "box", "new"), {
      seat: "juno",
      clock: 8,
    });
    assert.strictEqual(more.on?.text, page("one", "box"));
    assert.deepStrictEqual(
      more.ops.map(({ op }) => op),
      ["insert"],
    );
    // The agent's copy gets a card of its own, shaped like Ana's box: both stand, hers keeps its words.
    const beside = fewestChanges(HOME, [read, drawn], page("one", "agent"), {
      seat: "juno",
      clock: 9,
    });
    assert.strictEqual(beside.on?.text, page("one"));
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | ): IdText | null => (later.length === 0 ? version : fileNow(file, version, later).file); → ): IdText | null => (later.length === 0 ? version : (fileNow(file, version, later).file ?? version));
  it("DG-OWNDROPPED: A version an agent read, on which its own later step took the page away, holds no page; breaks: the agent deletes a page and writes it anew in one turn, its new page is read as changes of the deleted one, lost, and the folder is put back while saved", () => {
    const text = page("one");
    const read = { text, ids: idsOf(text, K1) };
    const dropped: OpStep = {
      seat: "juno",
      clock: 7,
      file: HOME,
      ops: [{ op: "drop", file: HOME, was: text, ids: [...read.ids.values()] }],
    };
    assert.strictEqual(versionWithOwn(HOME, read, [dropped]), null);
    assert.strictEqual(versionWithOwn(HOME, read, []), read);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | const landing = all.filter(({ ops }) => ops.length === 0 || ops.some(lands)); → const landing = all;
  it("DG-BASELANDS: An agent's write is never read against a version none of whose changes would land on the page as it stands (taken away since, or brought back under other ids), while a version some of whose changes land stays as good as before; breaks: a page written again after its deletion, or after its design was brought back, is lost and put back while saved, or an old copy brings back what a person deleted", () => {
    const own = () => true;
    const old = { text: page("one"), ids: idsOf(page("one"), K1) };
    // Gone now: the page as it stands is none, and the write makes it again.
    const gone = fewestChanges(
      HOME,
      [old, null],
      page("one again"),
      { seat: "juno", clock: 8 },
      undefined,
      own,
      {
        page: false,
        has: () => false,
      },
    );
    assert.strictEqual(gone.on, null);
    assert.deepStrictEqual(
      gone.ops.map(({ op }) => op),
      ["make"],
    );
    // Brought back under other ids: the change lands on the page as it stands.
    const back = { text: page("one"), ids: idsOf(page("one"), K2) };
    const standing = new Set(back.ids.values());
    const again = fewestChanges(
      HOME,
      [old, back],
      page("uno"),
      { seat: "juno", clock: 9 },
      undefined,
      own,
      {
        page: true,
        has: (id) => standing.has(id),
      },
    );
    assert.strictEqual(again.on, back);
    // Some of its changes land (Ana deleted "two" since): its old copy is still what it wrote on,
    // and "two" does not come back.
    const read = { text: page("one", "two"), ids: idsOf(page("one", "two"), K1) };
    const two = [...read.ids.values()][2]!;
    const drawn = {
      text: page("one"),
      ids: idsAfter(
        HOME,
        read,
        fileOps(HOME, read, page("one"), { seat: "ana", clock: 5 }),
        page("one"),
        { seat: "ana", clock: 5 },
      ),
    };
    const left = new Set(drawn.ids.values());
    const mixed = fewestChanges(
      HOME,
      [read, drawn],
      page("uno", "dos"),
      { seat: "juno", clock: 10 },
      undefined,
      undefined,
      {
        page: true,
        has: (id) => left.has(id),
      },
    );
    assert.strictEqual(mixed.on, read);
    assert.ok(!left.has(two));
  });
  // witness: apps/server/src/zerops/design/designSteps.ts | ? nameIn(`<body>${made.html}</body>`, insertedIds(made), id) → ? null
  it("DG-UNDONENAME: A change lost because the thing's maker took its making back names the thing as it was made, also through another Mate; breaks: Ana is told she took back something on Home, nothing named", () => {
    const read = { text: page("one"), ids: idsOf(page("one"), K1) };
    const id = "s:mira.a:5:0";
    const made = {
      seat: "mira.a",
      clock: 5,
      file: HOME,
      ops: [
        {
          op: "insert" as const,
          id,
          parent: "body",
          after: null,
          html: '<div class="card">Price card</div>',
        },
      ],
    };
    const undone = {
      seat: "mira.a",
      clock: 7,
      file: HOME,
      ops: [{ op: "undo" as const, of: { seat: "mira.a", clock: 5 } }],
    };
    const moved = {
      seat: "juno.a",
      clock: 6,
      file: HOME,
      ops: [{ op: "attr" as const, id, name: "data-x", to: "40", from: null }],
    };
    const stood = applyOps(HOME, read.text, read.ids, made.ops);
    const name = lostName(
      { mine: { step: moved }, op: moved.ops[0]!, by: { seat: "mira.a", clock: 7 } },
      [made, moved, undone],
      read,
    );
    assert.deepStrictEqual(name, nameIn(stood.text, [...stood.ids.values()], id));
    assert.notStrictEqual(name, null);
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |     if (!unseen && better(base, safe)) safe = base; →     if (better(base, safe)) safe = base;
  it("DG-UNSEENKEPT: An agent's whole-page write never takes away what none of its readers saw, even where a later version explains it with fewer changes; breaks: Ana's box drawn while the agent worked goes with the agent's write because she also made four of its five changes", () => {
    const read = {
      text: page("a", "b", "c", "d", "e"),
      ids: idsOf(page("a", "b", "c", "d", "e"), K1),
    };
    const text = page("A", "B", "C", "D", "e").replace(
      "</body>",
      '  <p class="box">Ana</p>\n</body>',
    );
    const stamp = { seat: "ana", clock: 5 };
    const drawn = {
      text,
      ids: idsAfter(HOME, read, fileOps(HOME, read, text, stamp), text, stamp),
    };
    const after = page("A", "B", "C", "D", "E");
    const juno = { seat: "juno", clock: 6 };
    // Read against the version she drew, the write would be one change and her box taken away.
    assert.deepStrictEqual(
      fileOps(HOME, drawn, after, juno).map(({ op }) => op),
      ["text", "delete"],
    );
    const written = fewestChanges(HOME, [read, drawn], after, juno, new Set(read.ids.values()));
    assert.strictEqual(written.on?.text, read.text);
    assert.isFalse(written.ops.some(({ op }) => op === "delete"));
  });
  // witness: apps/server/src/zerops/design/designSteps.ts |           count(ops, inserts) < count(than.ops, inserts)))); →           false)));
  it("DG-REREAD: Of an agent's copies that explain its write with equally many changes, the one where it changes fewer things not its own wins, then the one where it puts fewer in: it read Ana's box and took it out, rather than writing from its first copy and putting in again the box she drew between; breaks: an agent that read the page twice and wrote it without her newest box doubles her earlier one and keeps the newest", () => {
    const first = { text: page("a"), ids: idsOf(page("a"), K1) };
    const box = (mark: string) => `  <p class="box">${mark}</p>\n`;
    const drawn = (on: typeof first, mark: string, clock: number) => {
      const text = on.text.replace("</body>", `${box(mark)}</body>`);
      const stamp = { seat: "ana", clock };
      return { text, ids: idsAfter(HOME, on, fileOps(HOME, on, text, stamp), text, stamp) };
    };
    // Ana draws B2 after the first read, then B3; the agent reads again and writes without B3.
    const second = drawn(drawn(first, "B2", 2), "B3", 3);
    const after = second.text.replace(box("B3"), "").replace("</body>", "  <h2>X</h2>\n</body>");
    const juno = { seat: "juno", clock: 4 };
    assert.strictEqual(
      fileOps(HOME, first, after, juno).length,
      fileOps(HOME, second, after, juno).length,
    );
    const written = fewestChanges(HOME, [first, second], after, juno, new Set(second.ids.values()));
    assert.strictEqual(written.on?.text, second.text);
    assert.deepStrictEqual(written.ops.map(({ op }) => op).toSorted(), ["delete", "insert"]);
  });
  // witness: packages/shared/src/design/ops.ts |       if (keepsAPage(op)) →       if (false)
  it("DG-MADESTAYS: An undo of a page's make does not stand while another seat's step that stands, later in the order, draws in that page, and stands again once that step is taken back: the same page at every Mate whether the drawing was heard before or after the undo was taken; breaks: Ana takes back her page copy before her Mate heard Ben draw in it, and the page goes with his box", () => {
    const file = "s297.html";
    const made: OpStep = {
      seat: "juno.ana",
      clock: 290,
      file,
      ops: [{ op: "make", file, text: page("a") }],
    };
    const box = '<div class="box">K317</div>';
    const drawn: OpStep = {
      seat: "mira.ben",
      clock: 301,
      file,
      ops: [{ op: "insert", id: "s:mira.ben:301:0", parent: "body", after: null, html: box }],
    };
    const sent: OpStep = {
      seat: "juno.ana",
      clock: 328,
      file,
      ops: [{ op: "undo", of: { seat: "juno.ana", clock: 290 } }],
    };
    const backed: OpStep = {
      seat: "mira.ben",
      clock: 330,
      file,
      ops: [{ op: "undo", of: { seat: "mira.ben", clock: 301 } }],
    };
    // Taken where the drawing was heard before, where it was not yet, and where its own undo was too.
    const takes = [[made, drawn], [made], [made, drawn, backed]].map(
      (known) => undoneAgain(sent, known, null).step,
    );
    for (const undo of takes) {
      const page = fileNow(file, null, [made, drawn, undo]).file;
      assert.isTrue(page?.text.includes(box) ?? false, JSON.stringify(undo.ops));
      assert.strictEqual(fileNow(file, null, [made, drawn, undo, backed]).file, null);
    }
    assert.deepStrictEqual(takes[0], takes[1]);
    assert.deepStrictEqual(takes[0], takes[2]);
  });
  // witness: packages/shared/src/design/ops.ts |     if (heldBy === undefined) return []; →     if (heldBy === undefined || op.op === "undo") return [];
  it("DG-MADESTAYSTOLD: An undo of a page's make that does not stand because another seat drew in the page later is lost to its maker, by that drawing, and told as not taken back; once the drawing is taken back the undo stands and nothing is told; breaks: Ben takes back his new page before his Mate hears Ana change it, the page simply comes back and nobody ever tells him", () => {
    const file = "s385.html";
    const made: OpStep = {
      seat: "mira.ben",
      clock: 320,
      file,
      ops: [{ op: "make", file, text: page("a") }],
    };
    const undo: OpStep = {
      seat: "mira.ben",
      clock: 331,
      file,
      ops: [{ op: "undo", of: { seat: "mira.ben", clock: 320 } }],
    };
    const drawn: OpStep = {
      seat: "juno.ana",
      clock: 335,
      file,
      ops: [{ op: "attr", id: "s:mira.ben:320:1", name: "data-x", to: "1", from: null }],
    };
    const backed: OpStep = {
      seat: "juno.ana",
      clock: 340,
      file,
      ops: [{ op: "undo", of: { seat: "juno.ana", clock: 335 } }],
    };
    const now = fileNow(file, null, [made, undo, drawn]);
    assert.isNotNull(now.file);
    const lost = now.lost.filter(({ step }) => step === undo);
    assert.deepStrictEqual(lost, [
      { step: undo, op: undo.ops[0]!, by: { seat: "juno.ana", clock: 335 }, kept: "unsaved" },
    ]);
    const ana = { kind: "person" as const, id: "u-ana", name: "Ana" };
    const ben = { kind: "person" as const, id: "u-ben", name: "Ben" };
    const mate = { kind: "mate" as const, id: "mira", name: "Mira" };
    const [note] = lostNotes(
      [{ mine: { step: undo, by: ben }, op: undo.ops[0]!, by: { seat: "juno.ana", clock: 335 } }],
      (stamp) => (stamp.seat === "juno.ana" ? ana : undefined),
      () => null,
      () => false,
      mate,
    );
    assert.strictEqual(note?.kind, "since");
    assert.deepStrictEqual(note?.who, [ana]);
    assert.deepStrictEqual(note?.lost, [ben]);
    const gone = fileNow(file, null, [made, undo, drawn, backed]);
    assert.isNull(gone.file);
    assert.isFalse(gone.lost.some(({ step }) => step === undo));
  });
  // witness: packages/shared/src/design/ops.ts |           !cancelled(one.step, one.at), →           true,
  it("DG-THINGSTAYS: Things a person drew and took back stand, all that one step drew, while a later step of another seat changes one of them, and the undo is lost to its maker by that step; once that step is taken back they go; a person's deletion still stands against a later change; breaks: Ben's undo of his boxes taken before his Mate heard Ana retitle one removes both with her words, and nobody is told", () => {
    const file = HOME;
    const start = page();
    const project = { text: start, ids: idsOf(start, K1) };
    const drew: OpStep = {
      seat: "mira.ben",
      clock: 320,
      file,
      ops: [
        { op: "insert", id: "s:mira.ben:320:0", parent: "body", after: null, html: "<p>Fig</p>" },
        {
          op: "insert",
          id: "s:mira.ben:320:1",
          parent: "body",
          after: "s:mira.ben:320:0",
          html: "<p>Pot</p>",
        },
      ],
    };
    const undo: OpStep = {
      seat: "mira.ben",
      clock: 331,
      file,
      ops: [{ op: "undo", of: { seat: "mira.ben", clock: 320 } }],
    };
    const words: OpStep = {
      seat: "juno.ana",
      clock: 325,
      file,
      ops: [{ op: "text", id: "s:mira.ben:320:0", to: "Figs by Ana", from: "Fig" }],
    };
    const back: OpStep = {
      seat: "juno.ana",
      clock: 340,
      file,
      ops: [{ op: "undo", of: { seat: "juno.ana", clock: 325 } }],
    };
    for (const steps of [
      [drew, words, undo],
      [undo, words, drew],
      [words, drew, undo],
    ]) {
      const now = fileNow(file, project, steps);
      assert.include(now.file?.text ?? "", "<p>Figs by Ana</p>");
      assert.include(now.file?.text ?? "", "<p>Pot</p>");
      assert.deepStrictEqual(
        now.lost.filter(({ step }) => step === undo),
        [{ step: undo, op: undo.ops[0]!, by: { seat: "juno.ana", clock: 325 }, kept: "unsaved" }],
      );
    }
    const gone = fileNow(file, project, [drew, words, undo, back]);
    assert.notInclude(gone.file?.text ?? "", "Fig");
    assert.notInclude(gone.file?.text ?? "", "Pot");
    assert.isFalse(gone.lost.some(({ step }) => step === undo));
    const deleted: OpStep = {
      seat: "mira.ben",
      clock: 331,
      file,
      ops: [
        {
          op: "delete",
          id: "s:mira.ben:320:0",
          was: "<p>Fig</p>",
          ids: ["s:mira.ben:320:0"],
          parent: "body",
          after: null,
        },
      ],
    };
    assert.notInclude(fileNow(file, project, [drew, words, deleted]).file?.text ?? "", "Fig");
  });
  // witness: packages/shared/src/design/ops.ts |           (one.step.seat === step.seat ? later(one.step, undo) : later(one.step, step)) && →           (one.step.seat === step.seat ? false : later(one.step, step)) &&
  it("DG-OWNWORKSTAYS: A page or a box its maker took back, kept by another's later change, stays with the maker's own work made after his undo when that change is taken back; his steps from before the undo do not keep it; breaks: Ben, told his copy of Home stays, works on in it, Ana takes her words back and the page goes with his work", () => {
    const file = "s39.html";
    const made: OpStep = {
      seat: "mira.ben",
      clock: 30,
      file,
      ops: [{ op: "make", file, text: page("a") }],
    };
    const before: OpStep = {
      seat: "mira.ben",
      clock: 31,
      file,
      ops: [{ op: "attr", id: "s:mira.ben:30:1", name: "data-b", to: "0", from: null }],
    };
    const undo: OpStep = {
      seat: "mira.ben",
      clock: 32,
      file,
      ops: [{ op: "undo", of: { seat: "mira.ben", clock: 30 } }],
    };
    const ana: OpStep = {
      seat: "juno.ana",
      clock: 33,
      file,
      ops: [{ op: "text", id: "s:mira.ben:30:0", to: "Ana's", from: "Guestbook" }],
    };
    const work: OpStep = {
      seat: "mira.ben",
      clock: 35,
      file,
      ops: [{ op: "attr", id: "s:mira.ben:30:1", name: "data-k", to: "80", from: null }],
    };
    const back: OpStep = {
      seat: "juno.ana",
      clock: 36,
      file,
      ops: [{ op: "undo", of: { seat: "juno.ana", clock: 33 } }],
    };
    for (const steps of [
      [made, before, undo, ana, work, back],
      [back, work, ana, undo, before, made],
      [made, ana, back, before, work, undo],
    ]) {
      const now = fileNow(file, null, steps).file;
      assert.include(
        now?.text ?? "",
        'data-k="80"',
        JSON.stringify(steps.map(({ clock }) => clock)),
      );
      assert.notInclude(now?.text ?? "", "Ana's");
    }
    // Without his later work, Ana's undo lets his undo stand: the page goes.
    assert.isNull(fileNow(file, null, [made, before, undo, ana, back]).file);
    // A box the same way.
    const box = "s:mira.ben:40:0";
    const drew: OpStep = {
      seat: "mira.ben",
      clock: 40,
      file: HOME,
      ops: [{ op: "insert", id: box, parent: "body", after: null, html: "<p>Fig</p>" }],
    };
    const take: OpStep = {
      seat: "mira.ben",
      clock: 41,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "mira.ben", clock: 40 } }],
    };
    const words: OpStep = {
      seat: "juno.ana",
      clock: 42,
      file: HOME,
      ops: [{ op: "text", id: box, to: "Figs", from: "Fig" }],
    };
    const his: OpStep = {
      seat: "mira.ben",
      clock: 43,
      file: HOME,
      ops: [{ op: "attr", id: box, name: "data-k", to: "80", from: null }],
    };
    const unsaid: OpStep = {
      seat: "juno.ana",
      clock: 44,
      file: HOME,
      ops: [{ op: "undo", of: { seat: "juno.ana", clock: 42 } }],
    };
    const start = { text: page(), ids: idsOf(page(), K1) };
    for (const steps of [
      [drew, take, words, his, unsaid],
      [unsaid, his, words, take, drew],
    ]) {
      const now = fileNow(HOME, start, steps).file?.text ?? "";
      assert.include(now, 'data-k="80"');
      assert.notInclude(now, "Figs");
    }
    assert.notInclude(fileNow(HOME, start, [drew, take, words, unsaid]).file?.text ?? "", "Fig");
  });
});

// witness: apps/server/src/zerops/design/designSteps.ts | if (holdsOp(file, before, op) || !holdsOp(file, now, op)) continue; → if (!holdsOp(file, now, op)) continue;
it("DG-STALEWRITE: A helper's whole write of a page a person changed since it, or the agent it came from, last read or wrote it is refused, naming her, the layer and her words; once it read the page again, or where the write leaves her change, where both stand, or where the change was an agent's, it goes through; breaks: the person's headline in Pots is gone at every Mate and she reads nothing, or a helper that read her words is refused again and again", () => {
  const POTS = "pots.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const outline = `<!doctype html>\n<html>\n<body>\n  <h1 data-name="Headline">Our pots</h1>\n  <p>Soon</p>\n</body>\n</html>\n`;
  const seen = { text: outline, ids: idsOf(outline, "p0") };
  const [headline, para] = ["c:p0:0", "c:p0:1"];
  // The lead wrote the outline; Ana types her own headline by hand.
  const typed: CameStep = {
    step: {
      seat: "juno.t1",
      clock: 7,
      file: POTS,
      ops: [{ op: "runs", id: headline, to: ["Thrown by the river"], from: ["Our pots"] }],
    },
    by: ana,
    at: 58_000,
  };
  const finished = (head: string, more = "Six bowls, one jug") =>
    `<!doctype html>\n<html>\n<body>\n  <h1 data-name="Headline">${head}</h1>\n  <p>${more}</p>\n</body>\n</html>\n`;
  const check = (from: typeof seen, steps: ReadonlyArray<CameStep>, after: string) =>
    staleWrite({
      file: POTS,
      seen: from,
      page: fileNow(
        POTS,
        seen,
        steps.map(({ step }) => step),
      ).file!,
      steps,
      after,
    });
  // The helper never read it: it writes the finished page from the outline.
  const refused = check(seen, [typed], finished("Pots for every table"));
  assert.strictEqual(refused.length, 1);
  assert.strictEqual(refused[0]!.by, "Ana");
  assert.strictEqual(refused[0]!.thing?.label, "Headline");
  assert.strictEqual(refused[0]!.words, "Thrown by the river");
  // It read again: the page holds her words, and its write is its own choice.
  const read = fileNow(POTS, seen, [typed.step]).file!;
  assert.deepStrictEqual(check(read, [typed], finished("Pots for every table")), []);
  // A write that keeps her headline, or changes only the rest, stands beside her change.
  assert.deepStrictEqual(check(seen, [typed], finished("Our pots")), []);
  assert.deepStrictEqual(check(seen, [typed], finished("Thrown by the river")), []);
  // The change since was an agent's (another Mate's, or this one's own): no refusal.
  const { by: _, ...agents } = typed;
  assert.deepStrictEqual(
    check(
      seen,
      [{ ...agents, step: { ...typed.step, seat: "mira" } }],
      finished("Pots for every table"),
    ),
    [],
  );
  // Her change of another thing, which the write leaves alone, stands too.
  const other: CameStep = {
    ...typed,
    step: {
      ...typed.step,
      ops: [{ op: "runs", id: para, to: ["Soon, by spring"], from: ["Soon"] }],
    },
  };
  assert.deepStrictEqual(
    check(seen, [other], finished("Pots for every table", "Soon, by spring")),
    [],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |               : one.over === true →               : false
it("DG-WORDSOVERTOLD: Ana's typing whose words gave way to Mira's write of the line is told as a change, by her own words: Mira changed them, nothing was deleted; breaks: she reads “Mira deleted “Body Mira8”, which you changed”, wrong twice", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const mira = { kind: "mate" as const, id: "mira", name: "Mira" };
  const text = "<body>\n  <p>Body Mira8</p>\n</body>\n";
  const now = { text, ids: idsOf(text, "p0") };
  const para = [...now.ids.values()][1]!;
  const step = {
    seat: "juno.ana",
    clock: 4,
    file: HOME,
    ops: [{ op: "runs" as const, id: para, from: ["Body Juno7"], to: ["Ana3 anapara3"] }],
  };
  const write = {
    seat: "mira",
    clock: 5,
    file: HOME,
    ops: [{ op: "text" as const, id: para, from: "Body Juno7", to: "Body Mira8" }],
  };
  const lost = {
    mine: { step, by: ana },
    op: step.ops[0]!,
    by: { seat: "mira", clock: 5 },
    over: true as const,
  };
  const [note] = lostNotes(
    [lost],
    (by) => (by.seat === "mira" ? mira : undefined),
    (one) => lostName(one, [step, write], now),
    () => false,
    mira,
  );
  assert.deepStrictEqual(
    [note!.of, note!.label, note!.kind, note!.who],
    ["words", "Ana3 anapara3", "both", [mira]],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |                 ? "variable" →                 ? "all"
it("DG-VARIABLETOLD: Ana's colour an agent's write set otherwise is told to her as the variable it is, by its name, beside who changed it after her; breaks: she reads that the agent changed theme.css, and not which colour", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "mira" };
  const juno = { kind: "mate" as const, id: "juno", name: "Juno" };
  const step = {
    seat: "mira.ana",
    clock: 17,
    file: "theme.css",
    ops: [{ op: "token" as const, id: "t:--color-sky@dark", to: "#ec4899", from: "#3b82f6" }],
  };
  const [note] = lostNotes(
    [{ mine: { step, by: ana }, op: step.ops[0]!, by: { seat: "juno", clock: 20 }, after: "both" }],
    () => undefined,
    () => null,
    () => false,
    juno,
  );
  assert.deepStrictEqual(
    [note!.of, note!.label, note!.kind, note!.lost],
    ["variable", "--color-sky", "both", [ana]],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |     const wrote = new Set(ops.flatMap((op) => keysOf(file, op))); →     const wrote = new Set(ops.flatMap(thingsOf));
it("DG-THEMESTANDS: Ana's colour that an agent never read (its copy was given it, it wrote the theme whole from its own reading) stands against that agent's write, and so do the write's other colours; a deletion of it stands as her colour; one the agent read and then changed is its change, and Ana is named as overruled; breaks: Juno's agent rewrites the theme with a script and Ana's pink sky, dragged since its last reading, is blue again, nobody told", () => {
  const T = "theme.css";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "mira" };
  const theme = (sky: string | null, moss = false) =>
    `@theme {\n${sky === null ? "" : `  --color-sky: ${sky};\n`}  --color-ink: #111111;\n${moss ? "\n  /* the agent's own */\n  --color-moss: #4d7c0f;\n" : ""}}\n`;
  const read = { text: theme("#3b82f6"), ids: new Map() };
  const hers = {
    step: {
      seat: "mira.ana",
      clock: 17,
      file: T,
      ops: [{ op: "token" as const, id: "t:--color-sky", to: "#ec4899", from: "#3b82f6" }],
    },
    by: ana,
  };
  const page = fileNow(T, read, [hers.step]).file!;
  const stamp = { seat: "juno", clock: 20 };
  const left = (saw: number, after: string) => {
    // Its copy was given the theme as it stands: the write is made on that.
    const said = fileOps(T, page, after, stamp);
    const judged = { file: T, page, steps: [hers], after, said, saw };
    const ops = theirsStand(judged);
    const text = fileNow(T, page, [{ ...stamp, file: T, ops }]).file!.text;
    return [
      /--color-sky: ([^;]+);/u.exec(text)?.[1] ?? null,
      text.includes("--color-moss"),
      takenBy({ ...judged, said: ops }).map(({ mine }) => mine.by?.name ?? null),
    ];
  };
  assert.deepStrictEqual(
    [
      left(14, theme("#3b82f6", true)),
      left(14, theme(null, true)),
      left(18, theme("#3b82f6", true)),
    ],
    [
      ["#ec4899", true, []],
      ["#ec4899", true, []],
      ["#3b82f6", true, ["Ana"]],
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   if (look === null || page === null) return steps; →   if (look !== null || page === null) return steps;
it("DG-UNSEENSTANDS: What Ana changed after an agent last read the page whole stands against its next write of the same thing also once the log no longer knows her step (taken in more than a day before): what the page holds that the reading did not is judged as a person's, nobody named; breaks: a helper whose conversation came back the next day writes the page again from its generator and Ana's headline, typed since its reading, is gone", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (words: string) =>
    `<!doctype html>\n<html>\n<body>\n  <h1 class="hero">${words}</h1>\n</body>\n</html>\n`;
  // The helper wrote the headline at 14 and read the page whole then; Ana typed hers at 17.
  const read = { text: pageOf("A floating sauna"), ids: new Map([[0, "s:juno:14:0"]]) };
  const typed = {
    seat: "juno.t1",
    clock: 17,
    file: FILE,
    ops: [
      { op: "runs" as const, id: "s:juno:14:0", to: ["Six seats"], from: ["A floating sauna"] },
    ],
  };
  const page = fileNow(FILE, read, [typed]).file!;
  const takenIn = Date.UTC(2026, 11, 28, 9);
  // The page's make, older still, stays in the log whatever its age.
  const make = {
    seat: "juno",
    clock: 3,
    file: FILE,
    ops: [{ op: "make" as const, file: FILE, text: read.text }],
  };
  const record = {
    ...EMPTY_RECORD,
    log: [
      { step: make, at: takenIn - 60_000 },
      { step: typed, at: takenIn, by: ana },
    ],
  };
  // Its conversation comes back a day and a minute later: its next write, from its generator.
  const after = pageOf("Warm water all year");
  const left = (now: number) => {
    const kept = prunedLog(record, now);
    const steps = judgedSteps(FILE, kept.log, { saw: 14, seen: read }, page);
    const said = fewestChanges(FILE, [read], after, { seat: "juno", clock: 18 }).ops;
    const ops = theirsStand({ file: FILE, page, steps, after, said, saw: 14 });
    return [
      kept.log.filter(({ step }) => step !== make).length,
      /<h1[\s\S]*?<\/h1>/.exec(
        fileNow(FILE, page, [{ seat: "juno", clock: 18, file: FILE, ops }]).file!.text,
      )?.[0],
    ];
  };
  assert.deepStrictEqual(
    [left(takenIn + 60_000), left(takenIn + 24 * 60 * 60_000 + 60_000)],
    [
      [1, '<h1 class="hero">Six seats</h1>'],
      [0, '<h1 class="hero">Six seats</h1>'],
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts | one.mine.step.clock > (one.gone ? (input.sawWhole ?? input.saw) : input.saw) || → one.mine.step.clock < (one.gone ? (input.sawWhole ?? input.saw) : input.saw) ||
it("DG-WORDSSTAND: What a person changed after an agent last saw the page (its own last write there, or its reading) stands against that agent's next whole write of the same thing, words included, also where it breaks them anew; its other changes are taken; an agent that saw her words may change them; breaks: a helper's script writes the page again from its generator and Ana's headline, typed since, is gone", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (words: string, look = "hero") =>
    `<!doctype html>\n<html>\n<body>\n  <h1 class="${look}">${words}</h1>\n</body>\n</html>\n`;
  // The helper wrote the headline at 14; Ana typed hers at 17.
  const wrote = { text: pageOf("A floating sauna"), ids: new Map([[0, "s:juno:14:0"]]) };
  const typed = {
    step: {
      seat: "juno.t1",
      clock: 17,
      file: FILE,
      ops: [
        { op: "runs" as const, id: "s:juno:14:0", to: ["Six seats"], from: ["A floating sauna"] },
      ],
    },
    by: ana,
  };
  const page = fileNow(FILE, wrote, [typed.step]).file!;
  // Its next write, from its generator: other words, broken in two, and restyled.
  const after = pageOf("Warm water<br />all year", "hero big");
  const left = (saw: number, written = after) => {
    // A write is made on the page its writer last saw.
    const on = saw < typed.step.clock ? wrote : page;
    const said = fewestChanges(FILE, [on], written, { seat: "juno", clock: 18 }).ops;
    const ops = theirsStand({ file: FILE, page, steps: [typed], after: written, said, saw });
    return /<h1[\s\S]*?<\/h1>/.exec(
      fileNow(FILE, page, [{ seat: "juno", clock: 18, file: FILE, ops }]).file!.text,
    )?.[0];
  };
  assert.strictEqual(left(14), '<h1 class="hero big">Six seats</h1>');
  assert.strictEqual(
    left(14, pageOf("Warm water", "hero big")),
    '<h1 class="hero big">Six seats</h1>',
  );
  // It read the page after her words: its own stand.
  assert.strictEqual(left(17), '<h1 class="hero big">Warm water<br />all year</h1>');
});

// witness: apps/server/src/zerops/design/designSteps.ts |       if (touched && made.has(op) && now.ids.has(op.id) && !then.ids.has(op.id)) { →       if (false) {
it("DG-HERTHINGHELD: A thing a person made or changed is hers while it stands on the page, whatever was set on it since, so a whole write that may not take it does not: one she drew and a helper restyled, a helper's box she coloured and another then coloured otherwise, a paragraph she typed in and a helper reworded; breaks: Ana draws a box, a helper restyles every box on the page, another write of it from a generator takes her box, and nobody is told", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const juno = { kind: "mate" as const, id: "juno", name: "Juno" };
  const pageOf = (more = "") =>
    `<!doctype html>\n<html>\n<body>\n  <h1 class="hero">Hours</h1>\n  <div class="card">Its</div>\n  <p class="lead">By the lake</p>\n${more}</body>\n</html>\n`;
  const wrote = {
    text: pageOf(),
    ids: new Map([
      [0, "s:juno:5:0"],
      [1, "s:juno:5:1"],
      [2, "s:juno:5:2"],
    ]),
  };
  const box = "s:juno.t1:7:0";
  const by = (who: typeof ana | typeof juno, clock: number, ...ops: OpStep["ops"]) => ({
    step: { seat: who === ana ? "juno.t1" : "juno", clock, file: FILE, ops },
    by: who,
  });
  const steps = [
    // Ana drew a box, coloured the helper's card and typed in its paragraph.
    by(ana, 7, {
      op: "insert",
      id: box,
      parent: "body",
      after: "s:juno:5:2",
      html: '<div class="rect">Hers</div>',
    }),
    by(ana, 8, { op: "class", id: "s:juno:5:1", name: "gold", to: true, from: false }),
    by(ana, 9, { op: "text", id: "s:juno:5:2", to: "By the lake, warm", from: "By the lake" }),
    // A helper, after a look, restyled her box, coloured the card otherwise and reworded the paragraph.
    by(juno, 10, { op: "class", id: box, name: "big", to: true, from: false }),
    by(
      juno,
      11,
      { op: "class", id: "s:juno:5:1", name: "gold", to: false, from: true },
      { op: "class", id: "s:juno:5:1", name: "teal", to: true, from: false },
    ),
    by(juno, 12, {
      op: "text",
      id: "s:juno:5:2",
      to: "By the lake, all warm",
      from: "By the lake, warm",
    }),
  ];
  const page = fileNow(
    FILE,
    wrote,
    steps.map(({ step }) => step),
  ).file!;
  // A generator's whole write, its writer last shown the page whole at 6: only the headline and a line of its own.
  const after = `<!doctype html>\n<html>\n<body>\n  <h1 class="hero">Hours</h1>\n  <p class="note">Done</p>\n</body>\n</html>\n`;
  const said = fewestChanges(FILE, [page], after, { seat: "juno", clock: 13 }).ops;
  const ops = theirsStand({ file: FILE, page, steps, after, said, saw: 12, sawWhole: 6 });
  const left = fileNow(FILE, page, [{ seat: "juno", clock: 13, file: FILE, ops }]).file!.text;
  assert.include(left, ">Hers</div>");
  assert.include(left, ">Its</div>");
  assert.include(left, "all warm");
  assert.include(left, '<p class="note">Done</p>');
});

// witness: apps/server/src/zerops/design/designSteps.ts |     const made = new Set(step.ops.filter((op) => op.op !== "undo")); →     const made = new Set(set);
it("DG-NOTHELD: What a person took back is not hers to keep: a box she deleted herself stays gone, a helper's card whose colour she set and then undid goes with a whole write that leaves it out, and a box a helper took away and made anew is the helper's; breaks: an undone change of hers keeps a helper's card on the page however often it is rewritten", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (more = "") =>
    `<!doctype html>\n<html>\n<body>\n  <h1 class="hero">Hours</h1>\n  <div class="card">Its</div>\n${more}</body>\n</html>\n`;
  const wrote = {
    text: pageOf(),
    ids: new Map([
      [0, "s:juno:5:0"],
      [1, "s:juno:5:1"],
    ]),
  };
  const coloured = {
    step: {
      seat: "juno.t1",
      clock: 7,
      file: FILE,
      ops: [{ op: "class" as const, id: "s:juno:5:1", name: "gold", to: true, from: false }],
    },
    by: ana,
  };
  const undone = {
    step: {
      seat: "juno.t1",
      clock: 8,
      file: FILE,
      ops: [{ op: "undo" as const, of: { seat: "juno.t1", clock: 7 } }],
    },
    by: ana,
  };
  const hers = (clock: number, ops: OpStep["ops"]) => ({
    step: { seat: "juno.t1", clock, file: FILE, ops },
    by: ana,
  });
  const steps = [
    coloured,
    undone,
    // A box she drew and deleted herself.
    hers(9, [
      {
        op: "insert",
        id: "s:juno.t1:9:0",
        parent: "body",
        after: "s:juno:5:1",
        html: '<div class="rect">Gone</div>',
      },
    ]),
    hers(10, [
      {
        op: "delete",
        id: "s:juno.t1:9:0",
        ids: ["s:juno.t1:9:0"],
        parent: "body",
        after: "s:juno:5:1",
        was: '<div class="rect">Gone</div>',
      },
    ]),
    // A box she drew, which a helper took away and made anew as its own.
    hers(11, [
      {
        op: "insert",
        id: "s:juno.t1:11:0",
        parent: "body",
        after: "s:juno:5:1",
        html: '<div class="rect">Hers</div>',
      },
    ]),
    {
      step: {
        seat: "juno",
        clock: 12,
        file: FILE,
        ops: [
          {
            op: "delete" as const,
            id: "s:juno.t1:11:0",
            ids: ["s:juno.t1:11:0"],
            parent: "body",
            after: "s:juno:5:1",
            was: '<div class="rect">Hers</div>',
          },
          {
            op: "insert" as const,
            id: "s:juno:12:0",
            parent: "body",
            after: "s:juno:5:1",
            html: '<div class="rect">Anew</div>',
          },
        ],
      },
      by: { kind: "mate" as const, id: "juno", name: "Juno" },
    },
  ];
  const page = fileNow(
    FILE,
    wrote,
    steps.map(({ step }) => step),
  ).file!;
  const after = `<!doctype html>\n<html>\n<body>\n  <h1 class="hero">Hours</h1>\n  <p class="note">Done</p>\n</body>\n</html>\n`;
  const said = fewestChanges(FILE, [page], after, { seat: "juno", clock: 13 }).ops;
  const ops = theirsStand({ file: FILE, page, steps, after, said, saw: 6, sawWhole: 6 });
  const left = fileNow(FILE, page, [{ seat: "juno", clock: 13, file: FILE, ops }]).file!.text;
  assert.notInclude(left, ">Its</div>");
  assert.notInclude(left, ">Gone</div>");
  assert.notInclude(left, ">Anew</div>");
  assert.include(left, '<p class="note">Done</p>');
});

// witness: apps/server/src/zerops/design/designSteps.ts |           (!one.gone && input.during?.get(stepFileKey(one.mine.step)) === true), →           false,
it("DG-SETDURING: What a person set after the writer's known ask, words or a colour on a helper's thing, stands against a whole write of that work, whatever it looked at since; set before the ask, or with the ask not known, the look rule judges it and an asked change goes through; breaks: Ana types the heading and colours a section while the helpers work, a helper greps the page, its generator writes the page again and both are gone", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (h2: string, section: string) =>
    `<!doctype html>\n<html>\n<body>\n  <h2 class="text-title">${h2}</h2>\n  <section class="${section}">Price</section>\n</body>\n</html>\n`;
  const wrote = {
    text: pageOf("The hour", "px-16"),
    ids: new Map([
      [0, "s:juno:8:4"],
      [1, "s:juno:8:9"],
    ]),
  };
  // 20403's order: her heading (18), her colour (32), a helper's part look (33), its generator's own words, no colour.
  const typed = {
    step: {
      seat: "juno.t1",
      clock: 18,
      file: FILE,
      ops: [{ op: "runs" as const, id: "s:juno:8:4", to: ["Ana46 headline"], from: ["The hour"] }],
    },
    by: ana,
  };
  // Her first colour (12), then her second over it (32).
  const first = {
    step: {
      seat: "juno.t1",
      clock: 12,
      file: FILE,
      ops: [
        {
          op: "style" as const,
          id: "s:juno:8:9",
          prop: "background-color",
          to: "#fa137c",
          from: null,
          add: ["bg-[#fa137c]"],
          drop: [],
        },
      ],
    },
    by: ana,
  };
  const coloured = {
    step: {
      seat: "juno.t1",
      clock: 32,
      file: FILE,
      ops: [
        {
          op: "style" as const,
          id: "s:juno:8:9",
          prop: "background-color",
          to: "#3454bc",
          from: "#fa137c",
          add: ["bg-[#3454bc]"],
          drop: ["bg-[#fa137c]"],
        },
      ],
    },
    by: ana,
  };
  const steps = [first, typed, coloured];
  const page = fileNow(
    FILE,
    wrote,
    steps.map(({ step }) => step),
  ).file!;
  const after = pageOf("How the sixty minutes go", "px-16 grid");
  const left = (during: ReadonlyMap<string, boolean>) => {
    const said = fewestChanges(FILE, [page], after, { seat: "juno", clock: 41 }).ops;
    const ops = theirsStand({
      file: FILE,
      page,
      steps,
      after,
      said,
      saw: 33,
      sawWhole: 6,
      during,
    });
    return fileNow(FILE, page, [{ seat: "juno", clock: 41, file: FILE, ops }]).file!.text;
  };
  const both = (known: boolean) =>
    new Map([
      [stepFileKey(typed.step), known],
      [stepFileKey(coloured.step), known],
    ]);
  // Set after the writer's known ask: both stand.
  const kept = left(both(true));
  assert.include(kept, ">Ana46 headline</h2>");
  assert.include(kept, "bg-[#3454bc]");
  // Set before the ask, or with the ask not known: the look rule judges it, and the generator's
  // words and look, looked at since, go through.
  for (const looked of [left(new Map()), left(both(false))]) {
    assert.include(looked, ">How the sixty minutes go</h2>");
    assert.notInclude(looked, "#3454bc");
  }
});

// witness: apps/server/src/zerops/design/designSteps.ts |           (one.gone && input.during?.has(stepFileKey(one.mine.step)) === true) || →           false ||
it("DG-DURINGWORK: A thing a person made while the work ran stands against a whole write of that work even where the writer was shown it whole since; one she made before the ask and it was shown goes; a whole page put down does not take it away; breaks: Ana draws a box while the helpers work, a helper cats the page and writes it from its generator, and her box is gone", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (more = "") =>
    `<!doctype html>\n<html>\n<body>\n  <h1 class="hero">Hours</h1>\n${more}</body>\n</html>\n`;
  const wrote = { text: pageOf(), ids: new Map([[0, "s:juno:5:0"]]) };
  // Ana drew a box at 7; the helper was shown the page whole at 8, then writes it from its generator.
  const drew = {
    step: {
      seat: "juno.t1",
      clock: 7,
      file: FILE,
      ops: [
        {
          op: "insert" as const,
          id: "s:juno.t1:7:0",
          parent: "body",
          after: "s:juno:5:0",
          html: '<div class="rect">Hers</div>',
        },
      ],
    },
    by: ana,
  };
  const page = fileNow(FILE, wrote, [drew.step]).file!;
  const left = (after: string, during: ReadonlyMap<string, boolean>) => {
    const said = fewestChanges(FILE, [page], after, { seat: "juno", clock: 9 }).ops;
    const ops = theirsStand({
      file: FILE,
      page,
      steps: [drew],
      after,
      said,
      saw: 8,
      during,
    });
    return fileNow(FILE, page, [{ seat: "juno", clock: 9, file: FILE, ops }]).file!.text;
  };
  const work = new Map([[stepFileKey(drew.step), true]]);
  // Made while the work ran: it stands, the rest of the write is taken.
  const generated = pageOf('  <p class="lead">Done</p>\n');
  assert.include(left(generated, work), '<div class="rect">Hers</div>');
  assert.include(left(generated, work), '<p class="lead">Done</p>');
  // Made before the ask, and shown: it goes.
  assert.notInclude(left(generated, new Map()), "Hers");
  // The same page put down whole: it stands.
  assert.include(left(pageOf(), work), '<div class="rect">Hers</div>');
});

// witness: apps/server/src/zerops/design/designSteps.ts |   const without = withoutOf(theirs) ?? withoutOf(theirs.filter((one) => withoutOf([one]) !== null)); →   const without = withoutOf(theirs);
it("DG-OLDPAGE: What a person changed since an agent last saw a page stands against its whole write however long the page's history: a step of hers that cannot be taken back alone (she made the page, or brought it back after an agent removed it) is left out of the judging, the rest judged; where nothing can be judged at all, the write's every op on what she changed since is left out; breaks: after Ana brought Home back, every helper's whole write takes her words and boxes, untold", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (h1: string, p = "By the lake") =>
    `<!doctype html>\n<html>\n<body>\n  <h1 class="hero">${h1}</h1>\n  <p class="lead">${p}</p>\n</body>\n</html>\n`;
  // Ana made Home at 2; the helper wrote its headline at 5 and read it then.
  const made = {
    step: {
      seat: "juno.t1",
      clock: 2,
      file: FILE,
      ops: [{ op: "make" as const, file: FILE, text: pageOf("Home") }],
    },
    by: ana,
  };
  const wrote = {
    text: pageOf("A floating sauna"),
    ids: new Map([
      [0, "s:juno:5:0"],
      [1, "s:juno:5:1"],
    ]),
  };
  // Since: she typed the headline (8) and drew a box (9).
  const typed = {
    step: {
      seat: "juno.t1",
      clock: 8,
      file: FILE,
      ops: [
        { op: "runs" as const, id: "s:juno:5:0", to: ["Six seats"], from: ["A floating sauna"] },
      ],
    },
    by: ana,
  };
  const drew = {
    step: {
      seat: "juno.t1",
      clock: 9,
      file: FILE,
      ops: [
        {
          op: "insert" as const,
          id: "s:juno.t1:9:0",
          parent: "body",
          after: "s:juno:5:0",
          html: '<div class="rect">Hers</div>',
        },
      ],
    },
    by: ana,
  };
  // She coloured the paragraph at 4, which the helper saw; its generator writes it without.
  const gold = {
    step: {
      seat: "juno.t1",
      clock: 4,
      file: FILE,
      ops: [{ op: "class" as const, id: "s:juno:5:1", name: "gold", to: true, from: false }],
    },
    by: ana,
  };
  const shown = fileNow(FILE, wrote, [gold.step, typed.step, drew.step]).file!;
  const judged = (steps: ReadonlyArray<Mine>, saw = 5) => {
    const after = pageOf("Warm water", "By the lake, all year");
    // Said on the page as it read it, her colour in it.
    const read = fileNow(FILE, wrote, [gold.step]).file!;
    const said = fewestChanges(FILE, [read], after, { seat: "juno", clock: 10 }).ops;
    const ops = theirsStand({ file: FILE, page: shown, steps, after, said, saw });
    return fileNow(FILE, shown, [{ seat: "juno", clock: 10, file: FILE, ops }]).file!.text;
  };
  // Her make is left out; her words and her box stand, and her colour it saw before its write goes
  // with that write: the write is judged, never all of hers kept for want of judging.
  const kept = judged([made, gold, typed, drew]);
  assert.include(kept, '<h1 class="hero">Six seats</h1>');
  assert.include(kept, '<div class="rect">Hers</div>');
  assert.notInclude(kept, "lead gold");
  // The page removed and brought back after the helper read it: the make is newer, and left out
  // all the same.
  const again = { ...made, step: { ...made.step, clock: 7 } };
  const back = judged([gold, again, typed, drew]);
  assert.include(back, '<h1 class="hero">Six seats</h1>');
  assert.notInclude(back, "lead gold");
});

// witness: apps/server/src/zerops/design/designSteps.ts | ops = ops.filter((op) => op !== taking); → ops = [...ops];
it("DG-DRAWNKEPT: A thing a person drew after an agent last saw the page is never taken away by that agent's whole write: drawn on the page or into a part the write keeps, it stands where she put it; an agent that saw it may take it away; breaks: a helper that never read the page writes it whole from its generator and the box Ana drew is gone, untold", () => {
  const FILE = "book.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (rooms: string, after = "") =>
    `<!doctype html>\n<html>\n<body>\n  <section data-name="Rooms">${rooms}</section>\n  <footer>Foot</footer>\n${after}</body>\n</html>\n`;
  const wrote = {
    text: pageOf(""),
    ids: new Map([
      [0, "s:juno:9:0"],
      [1, "s:juno:9:1"],
    ]),
  };
  const drew = (clock: number, parent: string, after: string | null, mark: string) => ({
    step: {
      seat: "juno.t1",
      clock,
      file: FILE,
      ops: [
        {
          op: "insert" as const,
          id: `s:juno.t1:${String(clock)}:0`,
          html: `<div class="box">${mark}</div>`,
          parent,
          after,
        },
      ],
    },
    by: ana,
  });
  const steps = [drew(17, "s:juno:9:0", null, "In"), drew(18, "body", "s:juno:9:1", "Out")];
  const page = fileNow(
    FILE,
    wrote,
    steps.map(({ step }) => step),
  ).file!;
  // Its generator: the rooms finished, nothing of hers.
  const after = pageOf("<h2>Rooms</h2>");
  const said = fewestChanges(FILE, [page], after, { seat: "juno", clock: 20 }).ops;
  const left = (saw: number) =>
    fileNow(FILE, page, [
      {
        seat: "juno",
        clock: 20,
        file: FILE,
        ops: theirsStand({ file: FILE, page, steps, after, said, saw }),
      },
    ]).file!.text.replace(/\s+/gu, " ");
  assert.match(left(9), /<section data-name="Rooms">[^§]*class="box">In<[^§]*<\/section>/u);
  assert.include(left(9), "<h2>Rooms</h2>");
  assert.include(left(9), '<div class="box">Out</div>');
  // It read the page with her boxes and wrote it without them: they go.
  assert.notInclude(left(18), "box");
});

// witness: apps/server/src/zerops/design/designSteps.ts |   return [...putAway(input, met.without, true).values()].filter(({ op }) => !back.has(op.id)); →   return [];
it("DG-COMMANDOVER: What a person set or typed, and an agent's whole write as taken then wrote over or left out, is hers to be told of, whether the agent had read it or not; where the write leaves it, nobody is; breaks: Ana moves a box to 90, the agent's command writes the page from its older copy with the box at 150, and neither of them reads a word", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (left: number, line = "  <p>Soon</p>\n") =>
    `<!doctype html>\n<html>\n<body>\n  <div style="left: ${left}px">A</div>\n${line}</body>\n</html>\n`;
  const old = { text: pageOf(40), ids: idsOf(pageOf(40), "p0") };
  const [box, para] = ["c:p0:0", "c:p0:1"];
  const mine = {
    step: {
      seat: "juno.t1",
      clock: 7,
      file: FILE,
      ops: [
        {
          op: "style" as const,
          id: box,
          prop: "left",
          to: "90px",
          from: "40px",
          add: ["style:left"],
          drop: ["style:left"],
        },
        { op: "text" as const, id: para, to: "By spring", from: "Soon" },
      ],
    },
    by: ana,
  };
  const page = fileNow(FILE, old, [mine.step]).file!;
  const over = (on: IdText, after: string, saw: number) =>
    takenBy({
      file: FILE,
      page,
      steps: [mine],
      after,
      said: fewestChanges(FILE, [on], after, { seat: "juno", clock: 9 }).ops,
      saw,
    }).map(({ op, gone }) => [op.id, gone]);
  assert.deepStrictEqual(over(old, pageOf(150), 5), [[box, false]]);
  assert.deepStrictEqual(over(old, pageOf(150, ""), 5), [
    [box, false],
    [para, true],
  ]);
  // It read her change and took it all the same: told as well.
  assert.deepStrictEqual(over(page, pageOf(150, "  <p>By spring</p>\n"), 7), [[box, false]]);
  assert.deepStrictEqual(over(old, pageOf(90, "  <p>By spring</p>\n"), 5), []);
});

// witness: apps/server/src/zerops/design/designSteps.ts | const ops = input.said ?? fileOps(file, seen, after, write); → const ops = fileOps(file, seen, after, write);
it("DG-NOTESAID: What a person is told an agent's command put away is what that write's own step took or set: a thing it kept under its id, or one another's step took first, is never said gone; breaks: Ana types in a box, the agent's command restyles it and Ana reads that the agent deleted it, while her box and words stand", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
  const pageOf = (box: string, para = "<p>Soon</p>") =>
    `<!doctype html>\n<html>\n<body>\n${box}  ${para}\n</body>\n</html>\n`;
  const boxOf = (words: string, look = "") => `  <div${look} style="left: 40px">${words}</div>\n`;
  // The agent read the page; Ana typed in the box since.
  const old = { text: pageOf(boxOf("A")), ids: idsOf(pageOf(boxOf("A")), "p0") };
  const [box, para] = ["c:p0:0", "c:p0:1"];
  const typed = {
    step: {
      seat: "juno.t1",
      clock: 7,
      file: FILE,
      ops: [{ op: "text" as const, id: box, to: "Pots", from: "A" }],
    },
    by: ana,
  };
  const page = fileNow(FILE, old, [typed.step]).file!;
  const taken = (on: ReadonlyArray<IdText>, after: string) =>
    fewestChanges(FILE, on, after, { seat: "juno", clock: 9 }).ops;
  // It read the page before her words.
  const told = (
    steps: Parameters<typeof takenBy>[0]["steps"],
    folder: IdText,
    on: IdText,
    after: string,
  ) =>
    takenBy({
      file: FILE,
      page: folder,
      steps,
      after,
      said: taken([old, on], after),
      saw: 5,
    }).map(({ op, gone }) => [op.id, gone]);
  // A command restyles the box as it stands: it keeps its id and her words.
  const restyled = pageOf(boxOf("Pots", ' class="card"'));
  assert.deepStrictEqual(told([typed], page, page, restyled), []);
  // Ben deleted the box; the folder still held it when the command wrote the page as the steps leave it.
  const deleted = {
    step: {
      seat: "mira.t2",
      clock: 8,
      file: FILE,
      ops: [
        {
          op: "delete" as const,
          id: box,
          was: boxOf("Pots").trim(),
          ids: [box],
          parent: "body",
          after: null,
        },
      ],
    },
    by: ben,
  };
  const standing = fileNow(FILE, old, [typed.step, deleted.step]).file!;
  const without = pageOf("", '<p class="lead">Soon</p>');
  assert.deepStrictEqual(told([typed, deleted], page, standing, without), []);
  // A true one is still told: the command writes words of its own over hers.
  assert.deepStrictEqual(told([typed], page, page, pageOf(boxOf("Bowls"))), [[box, false]]);
  void para;
});

// witness: apps/server/src/zerops/design/designSteps.ts | if (!covered && holdsOp(file, then, op)) continue; → continue;
it("DG-STALEPLACE: A helper's whole write that puts a box elsewhere than where a person moved it since the helper read the page is refused however long ago it read it, inline and in classes, as is one over her undo; the same place, another property, and words she took back go through; breaks: Ana moves a box to 90, the helper's older page puts it at 150 and she reads nothing", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (box: string, words = "Pots") =>
    `<!doctype html>\n<html>\n<body>\n  <div ${box}>A</div>\n  <h1>${words}</h1>\n  <p>Soon</p>\n</body>\n</html>\n`;
  const inline = (left: number, top = 10) => `style="left: ${left}px; top: ${top}px"`;
  const tailwind = (left: number, top = 10) => `class="absolute left-[${left}px] top-[${top}px]"`;
  const by = (clock: number, ...ops: OpStep["ops"]) => ({
    step: { seat: "juno.t1", clock, file: FILE, ops },
    by: ana,
  });
  const move = (id: string, form: "style" | "class", from: number, to: number): Op => ({
    op: "style",
    id,
    prop: "left",
    to: `${to}px`,
    from: `${from}px`,
    add: [form === "style" ? "style:left" : `left-[${to}px]`],
    drop: [form === "style" ? "style:left" : `left-[${from}px]`],
  });
  const undo = (clock: number): Op => ({ op: "undo", of: { seat: "juno.t1", clock } });
  const [box, headline, para] = ["c:p0:0", "c:p0:1", "c:p0:2"];
  const start = (text: string) => ({ text, ids: idsOf(text, "p0") });
  const ask = (
    seen: IdText,
    page: IdText,
    steps: ReadonlyArray<ReturnType<typeof by>>,
    after: string,
  ) => staleWrite({ file: FILE, seen, page, steps, after }).map(({ by: who }) => who);
  for (const [form, at] of [
    ["style", inline],
    ["class", tailwind],
  ] as const) {
    const seen = start(pageOf(at(40)));
    const moved = by(7, move(box, form, 40, 90));
    const page = fileNow(FILE, seen, [moved.step]).file!;
    assert.include(page.text, form === "style" ? "left: 90px" : "left-[90px]");
    assert.deepStrictEqual(ask(seen, page, [moved], pageOf(at(150))), ["Ana"], form);
    assert.deepStrictEqual(ask(seen, page, [moved], pageOf(at(90))), [], form);
    assert.deepStrictEqual(ask(seen, page, [moved], pageOf(at(40, 30))), [], form);
    // The helper read 90; Ana takes her move back, and its page would put the box at 150.
    const back = by(9, undo(7));
    const undone = start(pageOf(at(40)));
    assert.deepStrictEqual(ask(page, undone, [moved, back], pageOf(at(150))), ["Ana"], form);
  }
  // Her class would stay, and the inline value beside it is what shows.
  const seen = start(pageOf(tailwind(40)));
  const moved = by(7, move(box, "class", 40, 90));
  const page = fileNow(FILE, seen, [moved.step]).file!;
  const both = pageOf(`${tailwind(40)} style="left: 150px"`);
  assert.deepStrictEqual(ask(seen, page, [moved], both), ["Ana"]);
  // Words typed and taken back are no change of hers any more.
  const typed = by(7, { op: "text", id: headline, to: "Bowls", from: "Pots" });
  const other = by(9, { op: "text", id: para, to: "By spring", from: "Soon" });
  const steps = [typed, by(8, undo(7)), other];
  const words = fileNow(
    FILE,
    seen,
    steps.map(({ step }) => step),
  ).file!;
  assert.deepStrictEqual(ask(seen, words, steps, pageOf(tailwind(40), "Vases")), []);
});

// witness: apps/server/src/zerops/design/designSteps.ts | const next = moved.get(path.at(-1)!)?.find((one) => one.told > told); → const next = moved.get(path.at(-1)!)?.find((one) => one.told > told && false);
it("DG-DRAWNON: A canvas's steps belong to the page they were drawn on: sent on a name whose page was named apart in a later state of the Mate than the canvas had it in, they go where that page went, through every renaming since; drawn on that name after the canvas was told, they stay with the page that holds it now; breaks: a box drawn on a new page lands on the page of another person that took its name", () => {
  // Kai's own rect4.html went to rect4-2.html as the Mate's state 40 told it; later, rect4-2.html to rect4-3.html at 52.
  const moved = new Map([
    ["rect4.html", [{ to: "rect4-2.html", told: 40 }]],
    ["rect4-2.html", [{ to: "rect4-3.html", told: 52 }]],
  ]);
  // Drawn before the canvas was told (its first box on the empty page too: nothing in it names the page).
  assert.deepStrictEqual(drawnOn("rect4.html", 37, moved), [
    "rect4.html",
    "rect4-2.html",
    "rect4-3.html",
  ]);
  // Told of the first renaming, not of the second.
  assert.deepStrictEqual(drawnOn("rect4.html", 45, moved), ["rect4.html"]);
  assert.deepStrictEqual(drawnOn("rect4-2.html", 45, moved), ["rect4-2.html", "rect4-3.html"]);
  // Drawn on the new name, or on the other person's page of the old name, once told: where it is.
  assert.deepStrictEqual(drawnOn("rect4-3.html", 53, moved), ["rect4-3.html"]);
  assert.deepStrictEqual(drawnOn("rect4.html", 40, moved), ["rect4.html"]);
  // An older web says nothing: by the name.
  assert.deepStrictEqual(drawnOn("rect4.html", undefined, moved), ["rect4.html"]);
});

// witness: apps/server/src/zerops/design/designSteps.ts | taken === undefined → true
it("DG-NAMEDAPARTON: A page named apart takes along every step taken on it here, whatever the order says of another's make of that name this Mate had not heard of then; breaks: Kai's first boxes on his new page land on Ana's page of the same name once his page is named apart", () => {
  const page = (title: string) =>
    `<!doctype html>\n<html>\n<head><title>${title}</title></head>\n<body>\n</body>\n</html>\n`;
  const FILE = "rect4.html";
  const theirs = {
    seat: "id-Nora.n",
    clock: 41,
    file: FILE,
    ops: [{ op: "make" as const, file: FILE, text: page("Ana's") }],
  };
  const project = new Map([
    [FILE, { text: page("Ana's"), ids: idsOf(page("Ana's"), "1".repeat(40)) }],
  ]);
  const seat = "id-Kai.n";
  const make = {
    step: {
      seat,
      clock: 41,
      file: FILE,
      ops: [{ op: "make" as const, file: FILE, text: page("Kai's") }],
    },
  };
  const box = (clock: number) => ({
    step: {
      seat,
      clock,
      file: FILE,
      ops: [
        {
          op: "insert" as const,
          id: `s:${seat}:${clock}:0`,
          parent: "body",
          after: null,
          html: `<div>K${clock}</div>`,
        },
      ],
    },
    on: { seat, clock: 41 },
  });
  const apart = namedApart(project, [make, box(42), box(43)], new Set([FILE]), [], [theirs]);
  assert.deepStrictEqual(
    apart.mine.map(({ step }) => step.file),
    ["rect4-2.html", "rect4-2.html", "rect4-2.html"],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts | ): boolean => fewestChanges(file, [stands], written, stamp).ops.length > 0; → ): boolean => written !== (stands?.text ?? null);
it("DG-REFUSALSAID: A refusal is said wherever something Juno wrote does not stand and could be seen, by what is lost, never by the count of ops: words merged with Ana's (her word stands, his goes), a thing, an order; never where nothing seen differs: spacing in the source, the order of attributes or classes; breaks: Juno's word lost in a merged run goes without a word, or a reformatted page says a refusal nobody can see", () => {
  const html = (body: string) => `<!doctype html>\n<title>Shop</title>\n<body>\n${body}\n</body>\n`;
  const text = html(`  <h1 class="a b" id="x">Shop</h1>\n  <p>Open nightly and late</p>`);
  const stands = { text, ids: idsOf(text, K1) };
  const said = (written: string) => refusalSaid(HOME, stands, written, { seat: "juno", clock: 9 });
  assert.deepStrictEqual(
    [
      said(html(`  <h1 class="a b" id="x">Shop</h1>\n  <p>Open daily and late</p>`)),
      said(html(`  <h1 class="a b" id="x">Shop</h1>`)),
      said(html(`  <p>Open nightly and late</p>\n  <h1 class="a b" id="x">Shop</h1>`)),
      said(html(`    <h1 class="a b" id="x">Shop</h1>\n\n  <p>Open nightly and late</p>`)),
      said(html(`  <h1 id="x" class="b a">Shop</h1>\n  <p>Open nightly and late</p>`)),
      said(text),
    ],
    [true, true, true, false, false, false],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |     : `${made.seat}:${String(made.clock)}:${contentId(new TextEncoder().encode(make.text)).slice(0, 12)}`; →     : `${made.seat}:${String(made.clock)}`;
it("DG-PAGEKEY: Each page is one page across names: Home and Plans that one take of Juno's made are two pages, Plans kept apart as plans-2 is still Plans, the project's own page is its name's, and Home made two days ago is still Home once the log forgets its older steps; breaks: Juno is told home.html was not deleted when he removed plans.html, or his write of plans.html, gone since, lands on home.html", () => {
  const take = (file: string, text: string) => ({
    seat: "opal",
    clock: 3,
    file,
    ops: [{ op: "make" as const, file, text }],
  });
  const steps = [take("home.html", "<h1>Home</h1>"), take("plans-2.html", "<h1>Plans</h1>")];
  const stamp = { seat: "opal", clock: 3 };
  const home = pageKeyOf("home.html", stamp, steps);
  const plans = pageKeyOf("plans-2.html", stamp, steps);
  // Home made two days ago and changed since, the log trimmed to its last day as the record trims it.
  const day = 24 * 60 * 60_000;
  const log = [
    { step: steps[0]!, at: 0 },
    { step: { seat: "opal", clock: 4, file: "home.html", ops: [] }, at: day / 2 },
    { step: { seat: "opal", clock: 5, file: "home.html", ops: [] }, at: 2 * day },
  ];
  const trimmed = keptAfter(log, day).map(({ step }) => step);
  assert.deepStrictEqual(
    [
      home === plans,
      plans === pageKeyOf("plans.html", stamp, [take("plans.html", "<h1>Plans</h1>")]),
      pageKeyOf("home.html", "before", []),
      pageKeyOf("home.html", null, steps),
      trimmed.length < log.length &&
        pageKeyOf("home.html", pageMade("home.html", null, trimmed), trimmed) === home,
    ],
    [false, true, "before:home.html", null, true],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   for (const [file, key] of now) if (key === meant) return file; →   void now;
it("DG-NAMEMEANS: A name in Juno's copy means the page he last saw or wrote under it, wherever it is called now: his cart kept apart as cart-2 is still his cart; a name he saw nothing under, or that still holds his page, is itself; a page of his that is gone is no name; breaks: Juno writes his cart from memory and replaces Mira's cart, or his own page is never reached again", () => {
  const made = (file: string, clock: number, text: string) => [
    { seat: "opal", clock, file, ops: [{ op: "make" as const, file, text }] },
  ];
  const juno = pageKeyOf("cart-2.html", { seat: "opal", clock: 7 }, made("cart-2.html", 7, "J"))!;
  const mira = pageKeyOf("cart.html", { seat: "opal", clock: 6 }, made("cart.html", 6, "M"))!;
  const now = new Map<string, string | null>([
    ["cart.html", mira],
    ["cart-2.html", juno],
    ["home.html", pageKeyOf("home.html", "before", [])],
  ]);
  assert.deepStrictEqual(
    [
      nameNow("cart.html", juno, now),
      nameNow("cart.html", mira, now),
      nameNow("cart.html", undefined, now),
      nameNow("home.html", "before:home.html", now),
      nameNow("about.html", "opal:3", now),
    ],
    ["cart-2.html", "cart.html", "cart.html", "home.html", null],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |       step.clock > inCopy.at && →       step.clock > (inCopy.readAt[file] ?? -1) &&
it("DG-TAKEAWAYGOES: Juno's rm by name of a page goes when what changed it was in his copy, read or not (a page another Mate's agent made and changed before the last put-in brought it, never opened), and whenever Ana (or Ben through another Mate) changed it, before or after that put-in: she is told and can bring it back; only another conversation's change that is not in his copy (made after the last put-in) keeps it standing, here or at another Mate (another Mate's step that is no person's, its agent or a hand there alike), never a hand outside any copy here; breaks: Ana asks Juno to delete the Cart page Jade's agent made last week and it stays, or Juno's old copy takes away the page Mira's conversation just changed without a word", () => {
  const ana = { kind: "person" as const, id: "u-Ana", name: "Ana" };
  const step = (clock: number, seat = "opal") => ({ seat, clock, file: "cart.html", ops: [] });
  // The last put-in brought Cart at 5; Juno last read it whole at 2.
  const copy = { files: {}, read: {}, readAt: { "cart.html": 2 }, at: 5, named: 0 };
  const goes = (steps: Parameters<typeof takeAwayGoes>[1]) =>
    takeAwayGoes("cart.html", steps, copy, "juno", "opal");
  assert.deepStrictEqual(
    [
      goes([{ step: step(3, "jade") }, { step: step(4, "jade") }]),
      goes([{ step: step(4), conversation: "mira" }]),
      goes([{ step: step(7), conversation: "mira" }]),
      goes([{ step: step(7, "jade") }]),
      goes([{ step: step(4), by: ana }]),
      goes([{ step: step(7), by: ana }]),
      goes([{ step: step(7, "jade"), by: { ...ana, id: "u-Ben", name: "Ben" } }]),
      goes([{ step: step(7), conversation: "juno" }]),
      goes([{ step: step(7) }]),
    ],
    [true, true, false, false, true, true, true, true, true],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |       emptied.has(file) || →       false ||
it("DG-COPYEMPTIED: A page Juno's script left with nothing in it (it died between its open and its write, or wrote a missing file's nothing) never holds his copy's put-ins back: it counts as what the record says, the put-in moves it aside; a page he wrote with something in it still does; breaks: one failed script leaves his copy apart from the design for good, and nobody is told", () => {
  const files = { "home.html": { id: "h1" }, "cart.html": { id: "c1" } };
  const there = new Map([
    ["home.html", "e0"],
    ["cart.html", "c1"],
  ]);
  assert.deepStrictEqual(
    [
      copyAsRecorded(files, undefined, there, new Set(["home.html"])),
      copyAsRecorded(files, undefined, there, new Set()),
    ],
    [true, false],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   [...new Set([...Object.keys(files), ...Object.keys(coming ?? {}), ...folder.keys()])].every( →   [...folder.keys()].every(
it("DG-COPYASRECORDED: A put-in goes only where Juno's copy holds what its record says, each page as last left there or as a put-in under way said is coming; a page he wrote, made or removed since the last take holds it back until taken; breaks: a sed, a cat > or an rm of Juno's that lands between the take and the put-in is moved aside as known and lost without a word", () => {
  const files = { "home.html": { id: "h1" }, "cart.html": { id: "c1" } };
  const folder = (...pages: Array<[string, string]>) => new Map(pages);
  const asRecorded: (
    ...args: [typeof files, Parameters<typeof copyAsRecorded>[1], Map<string, string>]
  ) => boolean = (one, coming, there) => copyAsRecorded(one, coming, there, new Set());
  assert.deepStrictEqual(
    [
      asRecorded(files, undefined, folder(["home.html", "h1"], ["cart.html", "c1"])),
      asRecorded(files, undefined, folder(["home.html", "h2"], ["cart.html", "c1"])),
      asRecorded(files, undefined, folder(["home.html", "h1"])),
      asRecorded(
        files,
        undefined,
        folder(["home.html", "h1"], ["cart.html", "c1"], ["about.html", "a1"]),
      ),
      asRecorded(
        files,
        { "home.html": { id: "h3" } },
        folder(["home.html", "h3"], ["cart.html", "c1"]),
      ),
      asRecorded(files, { "home.html": { id: "h3" } }, folder(["home.html", "h3"])),
    ],
    [true, false, false, false, true, true],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   (dropped.conversation !== undefined || dropped.by?.kind === "mate"); →   false;
it("DG-GONEANEW: Juno writing by a name whose page is gone makes the page anew where an agent took it away (a conversation of its Mate, or Mira's agent at another Mate), and that is said once; where Ana took it away hers stands, seen or not; breaks: Juno's change of a page Mira's old copy took away is gone without a word, or Ana is told her deletion was undone", () => {
  const ana = { kind: "person" as const, id: "u-Ana", name: "Ana" };
  const mira = { kind: "mate" as const, id: "id-Mira", name: "Mira" };
  assert.deepStrictEqual(
    [
      backSaid({ by: ana }),
      backSaid({ conversation: "mira" }),
      backSaid({ by: mira }),
      backSaid(undefined),
      backSaid({}),
    ],
    [false, true, true, false, false],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   if (one.by?.kind === "person") return one.by; →   if (one.by?.kind !== "person") return one.by!;
it("DG-WHOSESTEP: A told clash names whose step stands: Mira's conversation at Fern by Fern, Ana here by Ana, Ben through another Mate by Ben with that Mate, another Mate's agent by that Mate; never nobody; breaks: Juno's kept-out write is told as the merged design's, or as a person's who did nothing", () => {
  const nameOf = (mate: string) => (mate === "id-Fern" ? "Fern" : "Jade");
  const ana = { kind: "person" as const, id: "u-Ana", name: "Ana", mate: "id-Fern" };
  const ben = { kind: "person" as const, id: "u-Ben", name: "Ben", mate: "id-Jade" };
  assert.deepStrictEqual(
    [
      whoseStep({ step: { seat: "id-Fern" } }, nameOf),
      whoseStep({ step: { seat: "id-Fern" }, by: ana }, nameOf),
      whoseStep({ step: { seat: "id-Jade" }, by: ben }, nameOf),
      whoseStep({ step: { seat: "id-Jade.2" } }, nameOf),
    ],
    [
      { kind: "mate", id: "id-Fern", name: "Fern" },
      ana,
      ben,
      { kind: "mate", id: "id-Jade", name: "Jade" },
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |     const changed = who.length === 0 ? "it was changed" : `${names} changed it`; →     const changed = `${names} changed it`;
it('DG-KEPTUNNAMED: Juno\'s removal kept by a change nobody can be named for (a page with no known hand) is told without a name; breaks: Juno reads " changed it", a sentence without its subject', () => {
  assert.deepStrictEqual(
    keptLines({ "opal:3": keptJoin(undefined, [], true) }, () => "plans.html"),
    ["plans.html was not deleted: it was changed since it last came into your copy."],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |     if (emptied === true) →     if (false)
it("DG-KEPTEMPTIED: Juno, whose script left home.html empty or cut off inside a tag in his copy, is told once at his next words that the design kept its page and his copy holds it again; breaks: he goes on believing the page is empty, or that the design lost it", () => {
  assert.deepStrictEqual(
    keptLines(
      { "opal:3": { who: [], cut: false, removal: false, emptied: true } },
      () => "home.html",
    ),
    [
      "home.html was left unfinished in your copy (empty, or cut off inside a tag: look for a missing quote or >), so the design kept its page; your copy holds it again.",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |     if (cut) →     if (cut && !removal)
it("DG-KEPTLINES: Juno is told at his next words, once a page, in the past tense, what he wrote that did not go in, by the page's name now: two writes cut on Home are one line with both names; a removal kept and a write cut on one page are two lines; Mira's conversation at his own Mate is another conversation of his, never his Mate's name; a write that only set back what he read names nobody; a page gone since says nothing; breaks: Juno says the heading is green while Ana's red stands, reads \"'s changes there stand\", takes his own Mate's name for somebody else, or is never told to read a page whose removal was kept", () => {
  const read = "Read the page again before you say what it holds.";
  const home = keptJoin(keptJoin(undefined, ["Ana"], false), ["Ben", "Ana"], false);
  const both = keptJoin(keptJoin(undefined, ["Ana"], false), [OWN_CONVERSATION], true);
  assert.deepStrictEqual(home, { who: ["Ana", "Ben"], cut: true, removal: false });
  const names = new Map([
    ["opal:3", "home.html"],
    ["opal:4", "cart-2.html"],
    ["opal:5", "plans.html"],
  ]);
  assert.deepStrictEqual(
    keptLines(
      {
        "opal:3": home,
        "opal:4": both,
        "opal:5": keptJoin(undefined, [], false),
        "opal:6": home,
      },
      (key) => names.get(key) ?? null,
    ),
    [
      `Part of what you wrote on home.html did not go in: Ana and Ben's changes there stand. ${read}`,
      `cart-2.html was not deleted: Ana and another conversation of yours changed it since it last came into your copy.`,
      `Part of what you wrote on cart-2.html did not go in: Ana and another conversation of yours changed it there. ${read}`,
      `Part of what you wrote on plans.html did not go in: it would have set back what changed after you read the page. ${read}`,
    ],
  );
});

/** A page as its copy held it, as its agent last read it, and as the agent wrote it. */
const wishAsked = (copy: string, reading: string, written: string) => {
  const ids = idsOf(reading, K1);
  const stamp = { seat: "juno", clock: 9 };
  // What a person changed since the reading, as a step of hers: the copy's ids are the design's.
  const hers = { seat: "ana", clock: 8, file: HOME };
  const inCopy = fileNow(HOME, { text: reading, ids }, [
    { ...hers, ops: fewestChanges(HOME, [{ text: reading, ids }], copy, hers).ops },
  ]).file!;
  const wish = wishOf(
    fewestChanges(HOME, [inCopy], written, stamp).ops,
    new Set(ids.values()),
    new Set(),
  );
  return {
    wish,
    page: fileNow(HOME, inCopy, [{ ...stamp, file: HOME, ops: wish.ops }]).file!.text,
  };
};
const shop = (line: string, more = "") =>
  `<!doctype html>\n<html>\n<body>\n  <h1>Shop</h1>\n  <p>${line}</p>\n${more}</body>\n</html>\n`;

// witness: apps/server/src/zerops/design/designSteps.ts |       if (seen(op.id)) return [op]; →       return [op];
it("DG-WISHUNREAD: A thing its agent never read stays when the agent's whole write leaves it out; breaks: Mira's box, put into the copy after the agent's last look, goes when it writes the page from that look", () => {
  const read = shop("Open daily");
  const { page } = wishAsked(
    shop("Open daily", '  <div class="box">Mira</div>\n'),
    read,
    read.replace("<h1>Shop</h1>", "<h1>Bakery</h1>"),
  );
  assert.include(page, "Mira");
  assert.include(page, "<h1>Bakery</h1>");
});

describe("a section an agent writes again under its name, as the take judges it", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (...lines: ReadonlyArray<string>) =>
    `<!doctype html>\n<html>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n</html>\n`;
  const outlineOf = (inside: string) =>
    pageOf(
      `<section data-name="Day and hour" style="min-height:700px" class="bg-paper">${inside}</section>`,
      '<section data-name="Your details" class="bg-surface"></section>',
    );
  const inForm = (h1: string) =>
    pageOf(
      '<form data-name="Booking">',
      `  <section data-name="Day and hour" class="px-5"><h1 class="text-title">${h1}</h1></section>`,
      '  <section data-name="Your details"><p>Your name</p></section>',
      "</form>",
    );
  /** Her steps on the outline, then the agent's whole write of it, its copy never holding hers. */
  const taken = (
    outline: string,
    hers: (ids: ReadonlyArray<string>) => OpStep["ops"],
    after: string,
  ) => {
    const made = { text: outline, ids: idsOf(outline, K1) };
    const steps = [
      {
        step: { seat: "juno.t1", clock: 4, file: HOME, ops: hers([...made.ids.values()]) },
        by: ana,
      },
    ];
    const page = fileNow(HOME, made, [steps[0]!.step]).file!;
    const stamp = { seat: "juno", clock: 8 };
    const said = fewestChanges(HOME, [made], after, stamp).ops;
    const ops = theirsStand({ file: HOME, page, steps, after, said, saw: 2, sawWhole: 2 });
    return fileNow(HOME, page, [{ ...stamp, file: HOME, ops }]).file!.text;
  };
  const times = (text: string) => text.split('data-name="Day and hour"').length - 1;

  // witness: packages/shared/src/design/tree.ts |         if (one === undefined || pairs.has(one)) continue; →         continue;
  it("DG-SAMENAMETAKEN: Juno's agent writes the page anew inside a form while Ana's recolour of Day and hour waits unseen by it: one Day and hour, in the form, in her colour; breaks: Day and hour stands twice and the agent is told Ana's changes stand", () => {
    const text = taken(
      outlineOf(""),
      ([day]) => [
        { op: "class", id: day!, name: "bg-[#751734]", to: true, from: false },
        { op: "class", id: day!, name: "bg-paper", to: false, from: true },
      ],
      inForm("Choose your hour"),
    );
    assert.deepStrictEqual(
      [
        times(text),
        text.includes("bg-[#751734]"),
        text.indexOf("Booking") < text.indexOf("Day and hour"),
      ],
      [1, true, true],
    );
  });
});

describe("a section a writer left out, kept by the law, and written again", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const pageOf = (...lines: ReadonlyArray<string>) =>
    `<!doctype html>\n<html>\n<body>\n${lines.map((line) => `  ${line}\n`).join("")}</body>\n</html>\n`;
  const hour =
    '<section data-name="Your hour" style="min-height:640px" class="bg-paper"></section>';
  const come = (inside = "") =>
    `<section data-name="Before you come" style="min-height:620px" class="bg-surface">${inside}</section>`;
  const yours = '  <section data-name="Your hour" class="relative"><h1>Your hour</h1></section>';
  const part1 = pageOf("<main>", yours, "</main>");
  const part2 = (inside = "<h2>Bring</h2>") =>
    pageOf(
      "<main>",
      yours,
      `  <section data-name="Before you come" class="bg-surface px-5 py-14">${inside}</section>`,
      "</main>",
    );
  type Logged = { readonly step: OpStep; readonly by?: typeof ana };
  /**
   * A page and its steps; each take of a whole write as the take does it: on its base (the copy as
   * the writer left it), the writer given the page up to `given` (its copy's put-in), never shown it
   * whole; without `given`, a write in the design's folder, given what no person did after `saw`.
   */
  const design = (outline: IdText, hers: ReadonlyArray<Logged>, given?: number) => {
    const log: Array<Logged> = [...hers];
    const page = () =>
      fileNow(
        HOME,
        outline,
        log.map(({ step }) => step),
      ).file!;
    const take = (base: IdText, after: string, clock: number) => {
      const stamp = { seat: "juno", clock };
      const standing = page();
      const first = fewestChanges(HOME, [base], after, stamp);
      const kept = keptLeftOut(HOME, first.on, standing, after, given);
      const shown = (until: number) =>
        log.filter(({ step, by }) =>
          given === undefined ? by === undefined || step.clock <= 2 : step.clock <= until,
        );
      const again =
        kept === null
          ? null
          : writtenAgain(
              HOME,
              first.on!,
              fileNow(
                HOME,
                outline,
                shown(kept.until).map(({ step }) => step),
              ).file,
              kept.ids,
              after,
              stamp,
            );
      const { on, ops } = again ?? first;
      const asked =
        given === undefined ? { ops } : wishOf(ops, new Set(), new Set(again?.seen ?? []));
      const said = theirsStand({
        file: HOME,
        page: standing,
        steps: hers,
        after,
        said: asked.ops,
        saw: 2,
        sawWhole: 2,
      });
      log.push({ step: { ...stamp, file: HOME, ops: said } });
      return { text: after, ids: idsAfter(HOME, on!, ops, after, stamp) };
    };
    return { page, take };
  };
  const times = (text: string, name = "Before you come") =>
    text.split(`data-name="${name}"`).length - 1;
  const outlineOf = (inside = "") => {
    const text = pageOf(hour, come(inside));
    return { text, ids: idsOf(text, K1) };
  };
  const hersOn = (ops: OpStep["ops"]) => ({
    step: { seat: "juno.t1", clock: 4, file: HOME, ops },
    by: ana,
  });
  const recolour = (id: string) => [
    { op: "class" as const, id, name: "bg-[#f6f3ff]", to: true, from: false },
    { op: "class" as const, id, name: "bg-surface", to: false, from: true },
  ];

  // witness: apps/server/src/zerops/design/designSteps.ts |   return ids.length === 0 ? null : { until, ids }; →   return null;
  it("DG-WRITTENAGAIN: Juno's generator writes the page in parts, the first leaving Before you come out while Ana's recolour of it waits unseen (kept), the next writing it inside the new main: one Before you come, in main, in her colour, with its words, also when written once more; the same for a write in the design's folder; breaks: Before you come stands twice", () => {
    for (const given of [2, undefined]) {
      const outline = outlineOf();
      const { page, take } = design(
        outline,
        [hersOn(recolour([...outline.ids.values()][1]!))],
        given,
      );
      const one = take(outline, part1, 8);
      assert.strictEqual(times(page().text), 1);
      const two = take(one, part2(), 9);
      const text = page().text;
      assert.deepStrictEqual(
        [
          times(text),
          text.includes("bg-[#f6f3ff]"),
          text.indexOf("<main>") < text.indexOf("Before you come"),
          text.includes("<h2>Bring</h2>"),
        ],
        [1, true, true, true],
      );
      take(two, part2("<h2>Bring this</h2>"), 10);
      assert.strictEqual(times(page().text), 1);
    }
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |     for (const one of ids) seen.add(one); →     void ids;
  it("DG-WRITTENAGAININSIDE: in the kept section, Ana's words, the box she drew and her colour, alone or together, stand untouched when the agent writes it anew; the agent's own unchanged paragraph stands once; the outline's line only an agent had goes; breaks: the paragraph stands twice, her box or words go, or the old line stays", () => {
    const outline = outlineOf("<p>Old line</p><p>Bring a towel</p>");
    const [, section, , towel] = [...outline.ids.values()];
    const words = {
      op: "text" as const,
      id: towel!,
      to: "Bring two towels",
      from: "Bring a towel",
    };
    const box = {
      op: "insert" as const,
      id: "s:juno.t1:4:0",
      html: '<div data-name="Note" class="h-4 bg-[#ff0000]"></div>',
      parent: section!,
      after: towel!,
    };
    for (const hers of [[words], [box], recolour(section!), [...recolour(section!), words, box]]) {
      const { page, take } = design(outline, [hersOn(hers)], 2);
      take(take(outline, part1, 8), part2("<h2>Bring</h2><p>Bring a towel</p>"), 9);
      const text = page().text;
      const at = text.indexOf('data-name="Before you come"');
      assert.deepStrictEqual(
        [
          times(text),
          text.includes("Old line"),
          text.split("towel").length - 1,
          !hers.includes(words) || text.indexOf("Bring two towels") > at,
          !hers.includes(box) || text.indexOf('data-name="Note"') > at,
          hers.length < 2 || text.includes("bg-[#f6f3ff]"),
          text.includes("<h2>Bring</h2>"),
        ],
        [1, false, 1, true, true, true, true],
      );
    }
  });

  // witness: apps/server/src/zerops/design/designSteps.ts |       made <= until && →       true &&
  it("DG-WRITTENAGAINNOT: a Before you come another conversation made after Juno's copy was given the page, a section of another name, and a name twice on the page or in the write are no section written again: each stands as it would, nothing joined; breaks: Juno's new section takes over another's, or two of one name are joined", () => {
    const bare = { text: pageOf(hour), ids: idsOf(pageOf(hour), K1) };
    // Mira's conversation put hers in at 7, after Juno's copy was given the page at 5.
    const theirs = {
      step: {
        seat: "juno",
        clock: 7,
        file: HOME,
        ops: [
          {
            op: "insert" as const,
            id: "s:juno:7:0",
            parent: "body",
            after: [...bare.ids.values()][0]!,
            html: come("<p>Mira</p>"),
          },
        ],
      },
    };
    const mira = design(bare, [theirs], 5);
    assert.strictEqual(keptLeftOut(HOME, bare, mira.page(), part2(), 5), null);
    mira.take(bare, part2(), 9);
    assert.deepStrictEqual([times(mira.page().text), mira.page().text.includes("Mira")], [2, true]);
    const outline = outlineOf();
    const other = design(outline, [hersOn(recolour([...outline.ids.values()][1]!))], 2);
    other.take(
      other.take(outline, part1, 8),
      pageOf("<main>", yours, '  <section data-name="Send it"><p>Send</p></section>', "</main>"),
      9,
    );
    assert.deepStrictEqual([times(other.page().text), times(other.page().text, "Send it")], [1, 1]);
    const written = pageOf(
      "<main>",
      yours,
      '  <section data-name="Before you come"><p>One</p></section>',
      '  <section data-name="Before you come"><p>Two</p></section>',
      "</main>",
    );
    const twice = design(outline, [hersOn(recolour([...outline.ids.values()][1]!))], 2);
    twice.take(twice.take(outline, part1, 8), written, 9);
    assert.strictEqual(times(twice.page().text), 3);
  });
});

describe("a step resting on another Mate's live step", () => {
  const now = 100_000;
  const at = (seat: string, clock: number, ops: OpStep["ops"]): OpStep => ({
    seat,
    clock,
    file: HOME,
    ops,
  });
  const mine = (...steps: ReadonlyArray<OpStep>) => steps.map((step) => ({ step }));
  const heard = (...steps: ReadonlyArray<OpStep>) =>
    steps.map((step) => ({
      step,
      at: now,
      from: step.seat.split(".")[0]!,
      by: { kind: "mate" as const, id: step.seat.split(".")[0]!, name: "Mate" },
    }));
  const undo = (seat: string, clock: number, of: number) =>
    at(seat, clock, [{ op: "undo", of: { seat, clock: of } }]);
  const put = (
    seat: string,
    project: IdText,
    own: ReadonlyArray<OpStep>,
    theirs: ReadonlyArray<OpStep>,
    log: ReadonlyArray<OpStep>,
  ) =>
    putTogether({
      seat,
      project: new Map([[HOME, project]]),
      mine: mine(...own),
      theirs: heard(...theirs),
      log,
      now,
      within: 45_000,
    });

  // witness: packages/shared/src/design/ops.ts |               ...namedIn(op).map(stampOf), →               ...[],
  it("DG-WORDSREST: Ben's typing at Mira inside Ana's bold, which her Mate has not saved, waits on her steps there; once her bold and its undo are saved it goes, and its save holds his word in her bold; breaks: Mira saves his typing before her bold, the save holds no byte, neither Mate's save holds his word, and it vanishes once her steps are let go", () => {
    const text =
      "<!doctype html>\n<html>\n<body>\n  <h1>Plants to swap near you</h1>\n</body>\n</html>\n";
    const project = { text, ids: idsOf(text, K1) };
    const [h1] = [...project.ids.values()];
    const span = "s:juno.a:54:0";
    const bold = at("juno.a", 54, [
      {
        op: "insert",
        id: span,
        html: '<span class="font-normal">you</span>',
        parent: h1!,
        after: null,
        among: { chars: 16, spaceBefore: true, spaceAfter: false },
      },
      {
        op: "runs",
        id: h1!,
        to: ["Plants to swap near ", { node: span, runs: ["you"] }],
        from: ["Plants to swap near you"],
      },
    ]);
    const typed = at("mira.b", 55, [
      {
        op: "runs",
        id: h1!,
        to: ["Plants to swap near ", { node: span, runs: ["you fern"] }],
        from: ["Plants to swap near ", { node: span, runs: ["you"] }],
      },
    ]);
    const back = undo("juno.a", 56, 54);
    const heading = (page: IdText) => /<h1>(.*)<\/h1>/u.exec(page.text)?.[1];
    const live = put("mira", project, [typed], [bold, back], []);
    const saved = put("mira", project, [typed], [], [bold, back]);
    assert.deepStrictEqual(
      [
        live.ready.length,
        saved.ready.map(({ step }) => step.clock),
        heading(saved.save.get(HOME)!),
      ],
      [0, [55], 'Plants to swap near <span class="font-normal">you fern</span>'],
    );
  });
});

// witness: apps/server/src/zerops/design/designSteps.ts |       if (!then.ids.has(op.id) && carried(op.id)) continue; →       if (false) continue;
it("DG-CARRIEDANEW: A write that takes away what held a person's thing and puts in, in the same step, her thing as it stands (her change in it) takes it with the rest: nothing of hers is kept out, and the page holds it once; breaks: she changes a word of the headline, the agent's small edit says the page anew, and the headline stands twice, once at the top of the page", () => {
  const FILE = "home.html";
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "opal" };
  const hero = (h1: string) =>
    `<section data-name="Hero" class="bg-surface"><div class="mx-auto"><h1 class="text-7xl">${h1}</h1><p>Twelve cabins</p></div></section>`;
  const text = `<!doctype html>\n<html>\n<body>\n  <x-site-header data-name="Header"></x-site-header>\n  ${hero("Wake above the clouds")}\n</body>\n</html>\n`;
  const wrote: IdText = { text, ids: idsOf(text, "c0") };
  const h1 = wrote.ids.get(3)!;
  const typed: Mine = {
    step: {
      seat: "opal.t1",
      clock: 19,
      file: FILE,
      ops: [
        { op: "runs", id: h1, to: ["Sleep above the clouds"], from: ["Wake above the clouds"] },
      ],
    },
    by: ana,
  };
  const page = fileNow(FILE, wrote, [typed.step]).file!;
  // The helper's write as an outside spelling makes the take say it: the hero said anew, holding her words.
  const after = page.text.replace("<p>Twelve cabins</p>", "<p>Twelve cabins, high up</p>");
  const said: ReadonlyArray<Op> = [
    {
      op: "delete",
      id: wrote.ids.get(1)!,
      ids: [1, 2, 3, 4].map((at) => wrote.ids.get(at)!),
      parent: "body",
      after: wrote.ids.get(0)!,
      was: hero("Sleep above the clouds"),
    },
    {
      op: "insert",
      id: "s:opal:21:0",
      parent: "body",
      after: wrote.ids.get(0)!,
      html: hero("Sleep above the clouds").replace("Twelve cabins", "Twelve cabins, high up"),
    },
  ];
  const ops = theirsStand({ file: FILE, page, steps: [typed], after, said, saw: 12 });
  const left = fileNow(FILE, page, [{ seat: "opal", clock: 21, file: FILE, ops }]).file!.text;
  assert.strictEqual(left.split("Sleep above the clouds").length - 1, 1);
  assert.strictEqual(left, after);
});

/** A page of a header and a hero holding `inner`; her step sets words on its element `at` (document order, body aside). */
const heroOf = (inner: string) =>
  `<section data-name="Hero" class="bg-surface"><div class="mx-auto">${inner}<p>Twelve cabins</p></div></section>`;
const heroPage = (inner: string) => {
  const text = `<!doctype html>\n<html>\n<body>\n  <x-site-header data-name="Header"></x-site-header>\n  ${heroOf(inner)}\n</body>\n</html>\n`;
  return { text, ids: idsOf(text, "c0") } as IdText;
};
/** Her words on the element at `at`, and the helper's write that says the hero anew as `written` (null: no hero). */
const heroWrite = (
  inner: string,
  at: number,
  words: readonly [string, string],
  written: string | null,
) => {
  const FILE = "home.html";
  const wrote = heroPage(inner);
  const typed: Mine = {
    step: {
      seat: "opal.t1",
      clock: 19,
      file: FILE,
      ops: [{ op: "runs", id: wrote.ids.get(at)!, to: [words[1]], from: [words[0]] }],
    },
    by: { kind: "person", id: "u-ana", name: "Ana", mate: "opal" },
  };
  const page = fileNow(FILE, wrote, [typed.step]).file!;
  const ids = [...wrote.ids.values()];
  const said: ReadonlyArray<Op> = [
    {
      op: "delete",
      id: wrote.ids.get(1)!,
      ids: ids.slice(1),
      parent: "body",
      after: wrote.ids.get(0)!,
      was: heroOf(inner).replace(words[0], words[1]),
    },
    ...(written === null
      ? []
      : [
          {
            op: "insert" as const,
            id: "s:opal:21:0",
            parent: "body",
            after: wrote.ids.get(0)!,
            html: written,
          },
        ]),
  ];
  const after = page.text.replace(heroOf(inner).replace(words[0], words[1]), written ?? "");
  const input = { file: FILE, page, steps: [typed], after, said, saw: 12 };
  const ops = theirsStand(input);
  return {
    left: fileNow(FILE, page, [{ seat: "opal", clock: 21, file: FILE, ops }]).file!.text,
    taken: takenBy({ ...input, said: ops }),
  };
};

// witness: apps/server/src/zerops/design/designSteps.ts |     const twin = twinOf(input.file, input.page, without, ops, taking, hers.id, writeClock); →     const twin = null;
it("DG-HERWORDFOLLOWS: A write that takes away what held a thing a person changed unseen and puts in, in the same step, that thing as it read before her change takes the new one as hers: her words stand in it, at its place, once, and nothing of hers is kept beside it; breaks: she changes the headline's first word, the agent says the hero anew with the old word, and the headline stands twice, hers alone at the top of the page", () => {
  const h1 = '<h1 class="text-7xl">Wake above the clouds</h1>';
  const { left } = heroWrite(
    h1,
    3,
    ["Wake above the clouds", "Sleep above the clouds"],
    heroOf(h1).replace("Twelve cabins", "Twelve cabins, high up"),
  );
  assert.strictEqual(left.split("above the clouds").length - 1, 1);
  assert.match(
    left,
    /<section data-name="Hero" class="bg-surface"><div class="mx-auto">\s*<h1 class="text-7xl">Sleep above the clouds<\/h1>\s*<p>Twelve cabins, high up<\/p><\/div><\/section>/u,
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   const chosen = alike[Math.min(k, alike.length - 1)]; →   const chosen = alike[0];
it("DG-HERWORDTWINS: Of two things that read alike in what a write puts in anew, the one at her thing's place among them takes her change; breaks: she renames the second of two equal headings and the first one shows her word", () => {
  const two = "<h2>Plans</h2><h2>Plans</h2>";
  const { left } = heroWrite(
    two,
    4,
    ["Plans", "Prices"],
    heroOf(two).replace("Twelve cabins", "Twelve cabins, high up"),
  );
  assert.match(left, /<h2>Plans<\/h2>\s*<h2>Prices<\/h2>\s*<p>Twelve cabins, high up<\/p>/u);
  assert.strictEqual(left.split("<h2>").length - 1, 2);
});

// witness: apps/server/src/zerops/design/designSteps.ts |     if (into === undefined || made === undefined || path === null || parent === undefined) continue; →     if (into === undefined || made === undefined || path === null || parent === undefined) { ops = ops.map((op) => (op === taking ? kept : op)); continue; }
it("DG-HERWORDDROPPED: A thing a person changed unseen inside a section a write takes away and puts in nothing like is taken with it and told to her as taken, never kept alone on the page; breaks: the agent drops the hero and her changed headline stands by itself at the top of the page", () => {
  const h1 = '<h1 class="text-7xl">Wake above the clouds</h1>';
  const { left, taken } = heroWrite(
    h1,
    3,
    ["Wake above the clouds", "Sleep above the clouds"],
    '<section data-name="Gallery"><p>Photos</p></section>',
  );
  assert.notInclude(left, "above the clouds");
  assert.include(left, '<section data-name="Gallery">');
  assert.isAbove(taken.length, 0);
});

/**
 * An agent's write from what it read (`read`: the steps its reading held), made on the page as its
 * copy holds it now (`copy`, the page by default: a put-in since), judged by the law, folded.
 */
const fromMemoryPage = (input: {
  readonly file?: string;
  readonly base: string;
  readonly steps: ReadonlyArray<Mine>;
  readonly read: ReadonlyArray<string>;
  readonly write: (text: string) => string;
  readonly copy?: ReadonlyArray<string>;
}) => {
  const file = input.file ?? "home.html";
  const base = { text: input.base, ids: idsOf(input.base, "c0") };
  const at = (keys: ReadonlyArray<string>) =>
    fileNow(
      file,
      base,
      input.steps.flatMap(({ step }) =>
        keys.includes(`${step.seat}:${String(step.clock)}`) ? [step] : [],
      ),
    ).file!;
  const all = input.steps.map(({ step }) => `${step.seat}:${String(step.clock)}`);
  const reading = at(input.read);
  const page = at(all);
  const copy = input.copy === undefined ? page : at(input.copy);
  const after = input.write(reading.text);
  const stamp = { seat: "fern", clock: 99 };
  const asked = wishOf(
    fewestChanges(file, [copy], after, stamp).ops,
    new Set(reading.ids.values()),
    new Set(),
  );
  const saw = Math.max(0, ...input.read.map((key) => Number(key.split(":").at(-1))));
  const ops = theirsStand({ file, page, steps: input.steps, after, said: asked.ops, saw });
  return fileNow(file, page, [{ ...stamp, file, ops }]).file!;
};
const fromMemory = (input: Parameters<typeof fromMemoryPage>[0]) => fromMemoryPage(input).text;

// witness: apps/server/src/zerops/design/designSteps.ts |       ? { ...op, to: wordsOf(op.to) } →       ? op
it("DG-BACKNAMED: Ana types a heading anew and the mark in it goes with it; an agent then wraps the same word in the same mark: the mark is hers brought back, and the line's words name it, so it stands where the agent wrote it, blanks and all, at the end, in the middle and with a mark inside; breaks: “Plants to swap near<i>you</i> ”, the blank behind the word, read as “nearyou”", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const wrapped = (first: string, mark: string, last: string, plain: string) => {
    const base = `<title>Home</title>\n<body>\n  <h1>${first}${mark}${last}</h1>\n  <p>Last</p>\n</body>\n`;
    const ids = [...idsOf(base, "c0").values()].slice(1, -1);
    const typed: Mine = {
      step: {
        seat: "juno.a",
        clock: 2,
        file: "home.html",
        ops: [
          { op: "delete", id: ids[0]!, ids, parent: "c:c0:0", after: null, was: mark },
          {
            op: "runs",
            id: "c:c0:0",
            from: [first, { node: ids[0]!, runs: ["you"] }, last].filter((one) => one !== ""),
            to: [`${first}${plain}${last}`],
          },
        ],
      },
      by: ana,
    };
    const text = fromMemory({
      base,
      steps: [typed],
      read: ["juno.a:2"],
      write: (page) => page.replace(`${first}${plain}${last}`, `${first}${mark}${last}`),
    });
    return /<h1>([\s\S]*)<\/h1>/u.exec(text)?.[1];
  };
  assert.deepEqual(
    [
      wrapped("Plants to swap near ", "<i>you</i>", "", "you"),
      wrapped("Plants near ", "<i>you</i>", " to swap", "you"),
      wrapped("Plants near ", "<i>all <b>of</b> you</i>", " to swap", "all of you"),
    ],
    [
      "Plants to swap near <i>you</i>",
      "Plants near <i>you</i> to swap",
      "Plants near <i>all <b>of</b> you</i> to swap",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |     if (id === undefined) return op; →     return op;
it("DG-BACKASHERS: An agent writes a page whole from what it had, after a person took things away: what it puts in again with the same bytes at the same place (her box she took back, a paragraph she deleted, put back after what is left of its place) is hers again under her own id, so she is told who brought it back; anything else it puts in (a new line at the end, a line of the same words elsewhere) is its own and stands where it wrote it; breaks: her box comes back as the agent's own and nobody is told, or the agent's new line is taken for her deleted paragraph and moved into its place", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const base = `<title>Home</title>\n<body>\n  <h1>Cabins</h1>\n  <p>Old words</p>\n  <p>Last</p>\n</body>\n`;
  const box = '<div data-name="Rectangle" class="absolute left-[200px] bg-[#e5e5e5]">Ana0</div>';
  const hers = (clock: number, op: Op): Mine => ({
    step: { seat: "juno.a", clock, file: "home.html", ops: [op] },
    by: ana,
  });
  const drawn = hers(2, {
    op: "insert",
    id: "s:juno.a:2:0",
    parent: "body",
    after: "c:c0:2",
    html: box,
  });
  const boxBack = hers(4, { op: "undo", of: { seat: "juno.a", clock: 2 } });
  const deleted = hers(5, {
    op: "delete",
    id: "c:c0:1",
    ids: ["c:c0:1"],
    parent: "body",
    after: "c:c0:0",
    was: "<p>Old words</p>",
  });
  /** The page's body after the write, each element by whose it is (hers, the page's, the agent's). */
  const after = (
    steps: ReadonlyArray<Mine>,
    read: ReadonlyArray<string>,
    write: (text: string) => string,
  ) => {
    const page = fromMemoryPage({ base, steps, read, write });
    const body = /<body>([\s\S]*)<\/body>/u.exec(page.text)![1]!.trim().split(/\n\s*/u);
    return body.map((html, at) => {
      const id = page.ids.get(at)!;
      return `${html.replace(/<(\w+)[^>]*>([^<]*)<\/\w+>/u, "$1 $2")} (${id.startsWith("s:juno.a") || (id === "c:c0:1" && steps.includes(deleted)) ? "hers" : id.startsWith("c:") ? "page" : "agent's"})`;
    });
  };
  const line = (words: string) => (text: string) =>
    text.replace("</body>", `  <p>${words}</p>\n</body>`);
  assert.deepEqual(
    [
      // Her box taken back (or asked for again: the same write), written back from what it had.
      after([drawn, boxBack], ["juno.a:2"], line("Memory line")),
      // Her paragraph deleted, the agent reading after it: a new line at the end.
      after([deleted], ["juno.a:5"], line("Quite new words")),
      // Her paragraph deleted: a line of the same words elsewhere.
      after([deleted], ["juno.a:5"], line("Old words")),
      // Her paragraph deleted: written back where it stood.
      after([deleted], ["juno.a:5"], (text) =>
        text.replace("<h1>Cabins</h1>", "<h1>Cabins</h1>\n  <p>Old words</p>"),
      ),
      // The agent read the page before her deletion: what it carries back in place is hers again.
      after([deleted], [], line("Quite new words")),
    ],
    [
      [
        "h1 Cabins (page)",
        "p Old words (page)",
        "p Last (page)",
        "div Ana0 (hers)",
        "p Memory line (agent's)",
      ],
      ["h1 Cabins (page)", "p Last (page)", "p Quite new words (agent's)"],
      ["h1 Cabins (page)", "p Last (page)", "p Old words (agent's)"],
      ["h1 Cabins (page)", "p Old words (hers)", "p Last (page)"],
      ["h1 Cabins (page)", "p Old words (hers)", "p Last (page)", "p Quite new words (agent's)"],
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   return [...putAway(input, met.without, true).values()].filter(({ op }) => !back.has(op.id)); →   return [...putAway(input, met.without, true).values()];
it("DG-BACKNOTCHANGED: Ana's box she took back, written back by an agent where it stood, is no change of hers: the Mate tells her nothing of where it stands, and her canvas says who brought it back; breaks: she reads that the agent changed where her box stands", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const file = "home.html";
  const base = `<title>Home</title>\n<body>\n  <h1>Cabins</h1>\n</body>\n`;
  const page0 = { text: base, ids: idsOf(base, "c0") };
  const box = '<div data-name="Rectangle" class="absolute left-[200px]">Ana0</div>';
  const steps: ReadonlyArray<Mine> = [
    {
      step: {
        seat: "juno.a",
        clock: 2,
        file,
        ops: [{ op: "insert", id: "s:juno.a:2:0", parent: "body", after: "c:c0:0", html: box }],
      },
      by: ana,
    },
    {
      step: {
        seat: "juno.a",
        clock: 4,
        file,
        ops: [{ op: "undo", of: { seat: "juno.a", clock: 2 } }],
      },
      by: ana,
    },
  ];
  const reading = fileNow(file, page0, [steps[0]!.step]).file!;
  const page = fileNow(
    file,
    page0,
    steps.map(({ step }) => step),
  ).file!;
  const after = reading.text;
  const stamp = { seat: "fern", clock: 99 };
  const asked = wishOf(
    fewestChanges(file, [page], after, stamp).ops,
    new Set(reading.ids.values()),
    new Set(),
  );
  const judged = { file, page, steps, after, said: asked.ops, saw: -1 };
  const said = theirsStand(judged);
  assert.deepEqual(
    [said.map((op) => op.op), takenBy({ ...judged, said }).map(({ op }) => op.op)],
    [["restore"], []],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |       now !== valueIn(file, free(), one) && →       false &&
it("DG-UNDONESTAYS: What a person took back stays taken back when an agent writes the page from a reading older than her undo, words, a colour, a place, a thing deleted and brought back or a page's name, a colleague's change built on hers or not, before or after her undo, and with two people's undos; what the agent read as it is now and changed on purpose stands, so does her redo; breaks: Ana takes back her words, Ben had built on them, an agent writes the page from memory and her taken-back words are on the page for good", () => {
  const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "juno" };
  const ben = { kind: "person" as const, id: "u-ben", name: "Ben", mate: "mira" };
  const page = (body: string) =>
    `<title>Home</title>\n<body>\n  <h1>Cabins</h1>\n  ${body}\n</body>\n`;
  const T = "c:c0:1";
  const her = (clock: number, ...ops: ReadonlyArray<Op>): Mine => ({
    step: { seat: "juno.a", clock, file: "home.html", ops },
    by: ana,
  });
  const his = (clock: number, ...ops: ReadonlyArray<Op>): Mine => ({
    step: { seat: "mira.b", clock, file: "home.html", ops },
    by: ben,
  });
  const runs = (from: string, to: string): Op => ({ op: "runs", id: T, to: [to], from: [from] });
  const undo = (seat: string, clock: number): Op => ({ op: "undo", of: { seat, clock } });
  const words = (text: string) => /<p>([^<]*)<\/p>/u.exec(text)?.[1];
  const h1 = (text: string) => /<h1>([^<]*)<\/h1>/u.exec(text)?.[1];
  const W = her(2, runs("Text", "Open at six"));
  const U = her(4, undo("juno.a", 2));
  const textPage = page("<p>Text</p>");
  const h1Too = (text: string) => text.replace("<h1>Cabins</h1>", "<h1>Cabins up high</h1>");
  const rows: Array<[string, string | undefined, string]> = [];
  const row = (name: string, text: string, want: string) => rows.push([name, words(text), want]);
  // 1. Her words taken back after Ben built on them; the agent read them with his.
  const C = his(3, runs("Open at six", "Now Open at six"));
  row(
    "built on, before her undo",
    fromMemory({ base: textPage, steps: [W, C, U], read: ["juno.a:2", "mira.b:3"], write: h1Too }),
    "Now Text",
  );
  // 2. Without him, and with his change after her undo.
  row(
    "alone",
    fromMemory({ base: textPage, steps: [W, U], read: ["juno.a:2"], write: h1Too }),
    "Text",
  );
  const after = his(5, runs("Text", "Now Text"));
  row(
    "his after her undo",
    fromMemory({ base: textPage, steps: [W, U, after], read: ["juno.a:2"], write: h1Too }),
    "Now Text",
  );
  // 4. The agent read the page as it is now and changed that very text on purpose, or put the old words back having seen it.
  const all = ["juno.a:2", "mira.b:3", "juno.a:4"];
  row(
    "read now, changed on purpose",
    fromMemory({
      base: textPage,
      steps: [W, C, U],
      read: all,
      write: (text) => text.replace("Now Text", "Later Text"),
    }),
    "Later Text",
  );
  row(
    "read now, the old words back",
    fromMemory({
      base: textPage,
      steps: [W, C, U],
      read: all,
      write: (text) => text.replace("Now Text", "Now Open at six"),
    }),
    "Now Open at six",
  );
  // 5. Her redo: the words are hers again; the agent read them taken back.
  const R = her(5, undo("juno.a", 4));
  row(
    "her redo",
    fromMemory({ base: textPage, steps: [W, C, U, R], read: all, write: h1Too }),
    "Now Open at six",
  );
  // 6. Two people's undos on one text.
  const V = his(5, undo("mira.b", 3));
  row(
    "two undos",
    fromMemory({
      base: textPage,
      steps: [W, C, U, V],
      read: ["juno.a:2", "mira.b:3"],
      write: h1Too,
    }),
    "Text",
  );
  // 3. A colour and a place, each taken back by her; a page's name.
  const box = page('<div class="bg-white">Box</div>\n  <section><p>Text</p></section>');
  const colour = fromMemory({
    base: box,
    steps: [
      her(2, {
        op: "style",
        id: T,
        prop: "background-color",
        to: "#ff0000",
        from: null,
        add: ["bg-[#ff0000]"],
        drop: ["bg-white"],
      }),
      her(4, undo("juno.a", 2)),
    ],
    read: ["juno.a:2"],
    write: h1Too,
  });
  rows.push(["a colour", /<div class="([^"]*)"/u.exec(colour)?.[1], "bg-white"]);
  const moved = fromMemory({
    base: box,
    steps: [
      her(2, {
        op: "move",
        id: T,
        parent: "c:c0:2",
        after: null,
        from: { parent: "body", after: "c:c0:0" },
      }),
      her(4, undo("juno.a", 2)),
    ],
    read: ["juno.a:2"],
    write: h1Too,
  });
  rows.push(["a place", String(/<section><div/u.test(moved.replace(/\s+/gu, ""))), "false"]);
  const kept = fromMemory({
    base: box,
    steps: [
      her(2, {
        op: "delete",
        id: T,
        ids: [T],
        parent: "body",
        after: "c:c0:0",
        was: '<div class="bg-white">Box</div>',
      }),
      her(4, undo("juno.a", 2)),
    ],
    read: ["juno.a:2"],
    write: h1Too,
  });
  rows.push(["a deleted thing brought back", String(kept.includes(">Box<")), "true"]);
  const manifest = `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens: ["home.html"] }] }, null, 2)}\n`;
  const named = fromMemory({
    file: MANIFEST_FILE,
    base: manifest,
    steps: [
      {
        step: {
          seat: "juno.a",
          clock: 2,
          file: MANIFEST_FILE,
          ops: [{ op: "entry", id: "/name", to: "Cabins", from: "Shop" }],
        },
        by: ana,
      },
      {
        step: { seat: "juno.a", clock: 4, file: MANIFEST_FILE, ops: [undo("juno.a", 2)] },
        by: ana,
      },
    ],
    read: ["juno.a:2"],
    write: (text) => text,
  });
  rows.push(["a page's name", JSON.parse(named).name, "Shop"]);
  assert.deepStrictEqual(
    rows.map(([name, got]) => [name, got]),
    rows.map(([name, , want]) => [name, want]),
  );
  void h1;
});

// witness: apps/server/src/zerops/design/designSteps.ts |     namedBy: named.length === 1 ? named[0]!.conversation : undefined, →     namedBy: at.length === 1 ? at[0]!.conversation : undefined,
it("DG-FOLDERCREDIT: A write in a design's folder is credited (drawn here, its steps' conversation) only to the one conversation at work that named the design; one alone at work that never named it is still told and protected as its writer, so a person's words kept out of its write are still said to it, but is credited nothing; of two that named it, or none named and two at work, nobody; breaks: a docs agent alone at work is taken for the drawer of a hand's change to Shop's home page", () => {
  const writer = (...atWork: ReadonlyArray<[string, boolean]>) => {
    const who = folderWriterOf(atWork.map(([conversation, named]) => ({ conversation, named })));
    return who === undefined ? null : [who.conversation ?? null, who.namedBy ?? null];
  };
  assert.deepStrictEqual(
    [
      writer(["docs", false]),
      writer(["juno", true]),
      writer(["docs", false], ["juno", true]),
      writer(["juno", true], ["mira", true]),
      writer(["docs", false], ["mira", false]),
      writer(),
    ],
    [["docs", null], ["juno", "juno"], ["juno", "juno"], [null, null], [null, null], null],
  );
});
