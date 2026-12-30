import { assert, it } from "@effect/vitest";
import type { DesignBy } from "@t3tools/contracts";
import { fileNow, fileOps, type IdText, idsOf, type OpStep } from "@t3tools/shared/design/ops";

import { changedBy, type Standing, withSave } from "./designOneSave.ts";
import { idListOf, laidOf, type Mine, type Theirs } from "./designRecord.ts";
import { packSteps, saveMessage } from "./designSave.ts";
import { putTogether } from "./designSteps.ts";

const FILE = "home.html";
const ana: DesignBy = { kind: "person", id: "u-ana", name: "Ana", mate: "juno" };
const ben: DesignBy = { kind: "person", id: "u-ben", name: "Ben", mate: "mira" };
const juno: DesignBy = { kind: "mate", id: "juno", name: "Juno" };
const card = '  <div class="card">one</div>\n';
const text = `<!doctype html>\n<html>\n<body>\n  <h1>Book</h1>\n${card}  <p>end</p>\n</body>\n</html>\n`;
const start: IdText = { text, ids: idsOf(text, "p0") };
const [headline, oldCard, para] = ["c:p0:0", "c:p0:1", "c:p0:2"];

/** One write of the page at `page`, as the step a seat makes of it. */
const wrote = (seat: string, clock: number, page: IdText, after: string): OpStep => ({
  seat,
  clock,
  file: FILE,
  ops: fileOps(FILE, page, after, { seat, clock }),
});
const on = (page: IdText, ...steps: ReadonlyArray<OpStep>): IdText =>
  fileNow(FILE, page, steps).file!;

// Ana, at Juno, cuts the card and pastes it back where it was; Juno's agent changes the last line.
const cut = wrote("juno.a", 1, start, text.replace(card, ""));
const paste = wrote("juno.a", 2, on(start, cut), text);
const pasted = on(start, cut, paste);
const agents = wrote("juno", 3, pasted, text.replace("end", "soon"));
const saved = on(start, cut, paste, agents);
const newCard = "s:juno.a:2:0";

const drawn: ReadonlyArray<Mine> = [
  { step: cut, by: ana },
  { step: paste, by: ana },
  { step: agents, conversation: "talk-1" },
];
const commit = {
  sha: "5".repeat(40),
  message: saveMessage({
    design: "Shop",
    name: "shop",
    screens: ["Home"],
    record: {
      by: [ana, juno],
      files: [FILE],
      mate: "juno",
      steps: packSteps(drawn),
      holds: { "juno.a": { [FILE]: 2 }, juno: { [FILE]: 3 } },
      ids: { [FILE]: idListOf(saved.ids) },
    },
  }),
  changed: new Map([[FILE, saved.text]]),
};
const at = { now: 1_000_000, pastAt: 1 };
const standing = (more: Partial<Standing>): Standing => ({
  project: new Map([[FILE, start]]),
  mine: [],
  theirs: [],
  log: [],
  clock: 0,
  ...more,
});
const words = (seat: string, clock: number, id: string, from: string, to: string): OpStep => ({
  seat,
  clock,
  file: FILE,
  ops: [{ op: "text", id, from, to }],
});
// Drawn on at both while the save was on its way.
const anaSince: Mine = { step: words("juno.a", 4, headline!, "Book", "Buy"), by: ana };
const agentSince: Mine = {
  step: words("juno", 5, para!, "soon", "later"),
  conversation: "talk-2",
};
const benSince: Mine = { step: words("mira.b", 4, newCard, "one", "two"), by: ben };
const live = (step: OpStep, by: DesignBy): Theirs => ({ step, at: 900_000, from: "run-1", by });

const saver = () => withSave(standing({ mine: [...drawn, anaSince, agentSince] }), commit, at);
const colleague = () =>
  withSave(
    standing({
      mine: [benSince],
      theirs: [
        live(cut, ana),
        live(paste, ana),
        // The link names another Mate's agent by no name of its own.
        live(agents, { kind: "mate", id: "juno", name: "Another Mate" }),
      ],
    }),
    commit,
    at,
  );
const later = () => withSave(standing({}), commit, at);
const sides = () => [saver(), colleague(), later()];
const pageIn = (side: Standing) => side.project.get(FILE)!;

// witness: apps/server/src/zerops/design/designRecord.ts |         (!changed.includes(file) && sameIds(project[file]?.ids, ids)) →         !changed.includes(file)
it("DG-SAVEOWED: A save of a thing cut and pasted back where it was says the elements the page holds now, though no byte of the design changed, and one of an edit taken back says none; breaks: a colleague keeps the cut thing, and what they do to it next is lost under the pasted one", () => {
  const files = new Map([[FILE, "id-of-text"]]);
  const owed = (page: IdText) =>
    changedBy({
      saved: new Map([[FILE, page]]),
      files,
      projectFiles: files,
      project: { [FILE]: { ids: idListOf(start.ids) } },
    });
  assert.strictEqual(pasted.text, text);
  assert.deepStrictEqual(owed(pasted), {
    touched: [],
    ids: { [FILE]: [headline!, newCard, para!] },
  });
  const undo: OpStep = {
    seat: "juno.a",
    clock: 2,
    file: FILE,
    ops: [{ op: "undo", of: { seat: "juno.a", clock: 1 } }],
  };
  assert.deepStrictEqual(owed(on(start, cut, undo)), { touched: [], ids: {} });
});

// witness: apps/server/src/zerops/design/designOneSave.ts | const by = one === undefined ? here?.by : handIn(said, one); → const by = here?.by ?? one?.by;
it("DG-ONESAVE: The Mate that saved, a colleague's that saw it drawn and one that opens the design later hold the same page, the same elements and the same author of every step; breaks: two people point at one element by two names, or one edit is told as two people's", () => {
  for (const side of sides()) {
    assert.strictEqual(pageIn(side).text, text.replace("end", "soon"));
    assert.deepStrictEqual(idListOf(pageIn(side).ids), [headline, newCard, para]);
    assert.deepStrictEqual(
      side.log.map(({ step, by }) => [step.seat, step.clock, by]),
      [
        ["juno.a", 1, ana],
        ["juno.a", 2, ana],
        ["juno", 3, juno],
      ],
    );
    assert.deepStrictEqual(side.unlike, []);
    assert.strictEqual(side.clock, 3);
  }
});

// witness: apps/server/src/zerops/design/designOneSave.ts | mine: mine.filter((one) => !held.has(one.step)), → mine: [],
it("DG-SAVEPENDING: What was drawn while a save was on its way waits for the next one with its author and its conversation, at the Mate that saved and at a colleague's; breaks: an edit made in the second a save lands is gone", () => {
  assert.deepStrictEqual(saver().mine, [anaSince, agentSince]);
  assert.deepStrictEqual(colleague().mine, [benSince]);
  assert.deepStrictEqual(colleague().theirs, []);
  assert.include(on(pageIn(colleague()), benSince.step).text, '<div class="card">two</div>');
});

// witness: apps/server/src/zerops/design/designOneSave.ts | const conversation = own.get(key)?.conversation; → const conversation = undefined;
it("DG-SAVETALK: A saved step of this Mate's agent keeps the conversation it was drawn in; breaks: after a save one agent's older page is read as another agent's and doubles what it drew", () => {
  assert.deepStrictEqual(
    saver().log.map(({ conversation }) => conversation),
    [undefined, undefined, "talk-1"],
  );
});

// witness: apps/server/src/zerops/design/designOneSave.ts | const kept = withLogged(log, logged); → const kept = log;
it("DG-SAVEUNDO: An undo of what a save holds gives the same page with the same elements at the Mate that saved, at a colleague's and at one that opened the design later; breaks: taking a paste back works for one person and leaves the thing standing for the other", () => {
  const undo = (clock: number, of: number): OpStep => ({
    seat: "juno.a",
    clock,
    file: FILE,
    ops: [{ op: "undo", of: { seat: "juno.a", clock: of } }],
  });
  for (const side of sides()) {
    const steps = side.log.map(({ step }) => step);
    const saves = new Set(steps);
    const page = fileNow(FILE, pageIn(side), [...steps, undo(6, 2), undo(7, 1)], {
      holds: (step) => saves.has(step),
    }).file!;
    assert.strictEqual(page.text, text.replace("end", "soon"));
    assert.deepStrictEqual(idListOf(page.ids), [headline, oldCard, para]);
  }
});

// witness: apps/server/src/zerops/design/designOneSave.ts | at: here === undefined ? at.pastAt : (here.at ?? at.now), → at: at.pastAt,
it("DG-SAVEPAST: A design read for the first time takes its saves as its past, and a step that stood here unsaved as taken now; breaks: after her first save a person is no longer told that somebody changed what she just drew", () => {
  assert.deepStrictEqual([...new Set(later().log.map((one) => one.at))], [at.pastAt]);
  assert.deepStrictEqual([...new Set(saver().log.map((one) => one.at))], [at.now]);
});

/** The page as a Mate shows it, and saves it next, once Ana draws `step` on the design it holds. */
const drawnOn = (side: Standing, step: OpStep): IdText =>
  putTogether({
    seat: "juno",
    project: side.project,
    mine: [{ step, by: ana }],
    theirs: side.theirs,
    log: laidOf(side.log),
    now: at.now,
    within: 60_000,
  }).save.get(FILE)!;
/** What Ben's Mate saves of the page it holds as `page` with `step` of his. */
const bensSave = (page: IdText, step: OpStep) => {
  const after = on(page, step);
  return {
    sha: "7".repeat(40),
    message: saveMessage({
      design: "Shop",
      name: "shop",
      screens: ["Home"],
      record: {
        by: [ben],
        files: [FILE],
        mate: "mira",
        steps: packSteps([{ step, by: ben }]),
        holds: { [step.seat]: { [FILE]: step.clock } },
        ids: { [FILE]: idListOf(after.ids) },
      },
    }),
    changed: new Map([[FILE, after.text]]),
  };
};

// witness: apps/server/src/zerops/design/designOneSave.ts | (lays.get(one.step.file)?.has(one.step) ?? true) ? one → true ? one
it("DG-SAVESTANDS: What a save says stands at every Mate also after the next edit, though the saver never heard of an earlier cut and paste: his words on the thing it knew stay, and his step can still be taken back; breaks: Ben's Mate of an older version changes the card's words and saves, Ana changes the heading, and her save puts the card's old words back", () => {
  const knowing = standing({
    project: new Map([[FILE, pasted]]),
    log: [cut, paste].map((step) => ({ step, by: ana, at: at.now })),
    clock: 2,
  });
  const bens = words("mira.b", 3, oldCard!, "one", "two");
  const save = bensSave(start, bens);
  for (const side of [withSave(knowing, save, at), withSave(standing({}), save, at)]) {
    const page = drawnOn(side, words("juno.a", 4, headline!, "Book", "Read"));
    assert.include(page.text, "<h1>Read</h1>");
    assert.include(page.text, '<div class="card">two</div>');
    assert.deepStrictEqual(idListOf(page.ids), [headline, oldCard, para]);
    assert.deepStrictEqual(laidOf(side.log), [bens]);
  }
});

// witness: apps/server/src/zerops/design/designSteps.ts | Math.max(0, ...input.log.map(({ clock }) => clock)) + 1 → 11
it("DG-SAVEGIT: A change made in Git by hand stands before whatever is drawn on it, at a Mate much was drawn at and at a quiet one alike; breaks: Ben rewrites the words a commit brought and saves, and Ana's next save puts the commit's words back", () => {
  const byHand = {
    sha: "6".repeat(40),
    message: "Say it better",
    changed: new Map([[FILE, text.replace("one", "xxx")]]),
  };
  const [busy, quiet] = [10, 1].map((clock) => withSave(standing({ clock }), byHand, at));
  // The next step drawn at the quiet one, as its canvas counts.
  const bens = words("mira.b", quiet!.clock + 1, oldCard!, "xxx", "two");
  const save = bensSave(quiet!.project.get(FILE)!, bens);
  for (const side of [busy!, quiet!]) {
    const next = withSave(side, save, at);
    assert.deepStrictEqual(next.unlike, []);
    assert.deepStrictEqual(
      next.log.map(({ step }) => [step.seat, step.clock]),
      [
        ["git-666666666666", 1],
        ["mira.b", 3],
      ],
    );
    const page = drawnOn(next, words("juno.a", 11, headline!, "Book", "Read"));
    assert.include(page.text, '<div class="card">two</div>');
  }
});

/** The same numbers for the same seed. */
const numbers = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const LINES = [
  "<!doctype html>",
  "<html>",
  "<body>",
  "  <h1>Book</h1>",
  "  <div>",
  "    <p>a</p>",
  "    <p>b</p>",
  "  </div>",
  "  <p>c</p>",
  "</body>",
  "</html>",
  "",
];
/**
 * One afternoon of two Mates on one page: each draws, cuts and pastes, takes back, hears the other
 * late or never, reads a save late, saves; a commit is made by hand, and an older Mate that knows
 * no save without a changed file writes a word. After every commit both Mates and one that opens
 * the design then are asked for the page, and for the page after the next edit. Answers what
 * differed, with what was done until then.
 */
const afternoon = (seed: number, acts: number): string | null => {
  const next = numbers(seed);
  const pick = <T>(of: ReadonlyArray<T>): T => of[Math.floor(next() * of.length)]!;
  const page: IdText = { text: LINES.join("\n"), ids: idsOf(LINES.join("\n"), "p0") };
  const empty = standing({ project: new Map([[FILE, page]]) });
  interface Side {
    readonly name: string;
    now: Standing;
    read: number;
    coming: Array<Mine>;
  }
  const side = (name: string): Side => ({ name, now: empty, read: 0, coming: [] });
  const two = [side("juno"), side("mira")];
  const commits: Array<Parameters<typeof withSave>[1]> = [];
  const did: Array<string> = [];
  let word = 0;
  const together = (of: Standing, seat: string) =>
    putTogether({
      seat,
      project: of.project,
      mine: of.mine,
      theirs: of.theirs,
      log: laidOf(of.log),
      now: at.now,
      within: 60_000,
    });
  const readTo = (one: Side, to: number) => {
    for (; one.read < to; one.read += 1) one.now = withSave(one.now, commits[one.read]!, at);
  };
  const commitOf = (kind: string, message: string, was: string, now: string) =>
    commits.push({
      sha: `${kind}${String(commits.length).padStart(5, "0")}`.padEnd(40, "0"),
      message,
      changed: was === now ? new Map() : new Map([[FILE, now]]),
    });
  const saveOf = (one: Side) => {
    const { ready, save } = together(one.now, one.name);
    const [was, now] = [one.now.project.get(FILE)!, save.get(FILE)!];
    const ids = idListOf(now.ids);
    if (was.text === now.text && idListOf(was.ids).join() === ids.join()) return;
    const holds = Math.max(...ready.map(({ step }) => step.clock));
    const message = saveMessage({
      design: "Shop",
      name: "shop",
      screens: [],
      record: {
        by: [ana],
        files: was.text === now.text ? [] : [FILE],
        mate: one.name,
        steps: packSteps(ready),
        holds: { [`${one.name}.t`]: { [FILE]: holds } },
        ids: { [FILE]: ids },
      },
    });
    commitOf("a", message, was.text, now.text);
  };
  const draw = (one: Side, change: (lines: ReadonlyArray<string>) => ReadonlyArray<string>) => {
    const { text: was, ids } = together(one.now, one.name).see.get(FILE)!;
    const clock = one.now.clock + 1;
    const step = wrote(
      `${one.name}.t`,
      clock,
      { text: was, ids },
      change(was.split("\n")).join("\n"),
    );
    if (step.ops.length > 0) drew(one, step);
  };
  const drew = (one: Side, step: OpStep) => {
    one.now = { ...one.now, mine: [...one.now.mine, { step, by: ana }], clock: step.clock };
    two.find((each) => each !== one)?.coming.push({ step, by: ana });
  };
  const retype = (lines: ReadonlyArray<string>) => {
    const line = pick(lines.filter((each) => /<p>|<h1>/u.test(each)));
    word += 1;
    return lines.map((each) =>
      each === line ? each.replace(/>[^<]*</u, `>w${String(word)}<`) : each,
    );
  };
  const looks = (of: Standing, edit: OpStep | null) => {
    const { save } = together(
      { ...of, mine: edit === null ? [] : [{ step: edit }], theirs: [] },
      "zed",
    );
    const shown = edit === null ? of.project.get(FILE)! : save.get(FILE)!;
    return `${shown.text.replaceAll(/\s+/gu, " ")} ${idListOf(shown.ids).join(" ")}`;
  };
  for (let act = 0; act < acts; act += 1) {
    const [one, what, before] = [pick(two), next(), commits.length];
    if (what < 0.25) draw(one, retype);
    else if (what < 0.45) {
      let taken = "";
      draw(one, (lines) => {
        taken = pick(["", ...lines.filter((line) => line.includes("<p>"))]);
        return lines.filter((line) => line !== taken);
      });
      if (taken !== "" && next() < 0.8)
        draw(one, (lines) =>
          lines.flatMap((line) => (line === "</body>" ? [taken, line] : [line])),
        );
    } else if (what < 0.55) {
      const own = [...one.now.log, ...one.now.mine]
        .map(({ step }) => step)
        .filter(({ seat }) => seat === `${one.name}.t`);
      const last = own.at(-1 - Math.floor(next() * 3));
      if (last !== undefined) {
        const of = { seat: last.seat, clock: last.clock };
        const clock = one.now.clock + 1;
        drew(one, { seat: last.seat, clock, file: FILE, ops: [{ op: "undo", of }] });
      }
    } else if (what < 0.7) {
      const heard = one.coming.splice(0, 1 + Math.floor(next() * 3)).filter(({ step }) => {
        const same = ({ step: known }: Mine) =>
          known.seat === step.seat && known.clock === step.clock;
        return !one.now.log.some(same);
      });
      one.now = {
        ...one.now,
        theirs: [...one.now.theirs, ...heard.map(({ step }) => live(step, ana))],
        clock: Math.max(one.now.clock, ...heard.map(({ step }) => step.clock)),
      };
    } else if (what < 0.73) {
      one.coming = [];
      one.now = { ...one.now, theirs: [] };
    } else if (what < 0.8) readTo(one, Math.min(commits.length, one.read + 1));
    else if (what < 0.85) {
      const was =
        commits.findLast(({ changed }) => changed.has(FILE))?.changed.get(FILE) ?? page.text;
      commitOf("e", "By hand", was, retype(was.split("\n")).join("\n"));
    } else if (what < 0.9) {
      const older = side("older");
      for (const commit of commits)
        if (commit.changed.size > 0) older.now = withSave(older.now, commit, at);
      draw(older, retype);
      saveOf(older);
    } else {
      readTo(one, commits.length);
      if (together(one.now, one.name).ready.length > 0) saveOf(one);
    }
    did.push(`${one.name} ${what.toFixed(2)}`);
    if (commits.length === before) continue;
    const all = [...two, side("later")].map((each) => ({ ...each }));
    for (const each of all) readTo(each, commits.length);
    const saved = looks(all[0]!.now, null);
    const text = commits.at(-1)!.changed.get(FILE);
    if (typeof text === "string" && !saved.startsWith(text.replaceAll(/\s+/gu, " ")))
      return `the page is not the save's after ${did.join(", ")}`;
    const heading = /<h1>([^<]*)</u.exec(saved)![1]!;
    const wanted = saved.replace(`<h1>${heading}<`, "<h1>Next<");
    for (const from of all) {
      const edit = words("zed.t", from.now.clock + 1, headline!, heading, "Next");
      for (const each of all) {
        if (looks(each.now, null) !== saved) return `${each.name} differs after ${did.join(", ")}`;
        if (looks(each.now, edit) !== wanted)
          return `${each.name} differs at the next edit after ${did.join(", ")}`;
      }
    }
  }
  return null;
};

// witness: apps/server/src/zerops/design/designOneSave.ts | (lays.get(one.step.file)?.has(one.step) ?? true) ? one → true ? one
it("DG-SAVEWALK: However two Mates draw, cut and paste, take back, hear each other late or never and save at once, beside a commit by hand and a Mate of an older version, after every save both and one that opens the design then hold one page, and hold one page after the next edit; breaks: one person's save puts back what another's took away", () => {
  // The first three each once ended in two pages; three thousand more were walked beside them.
  for (const seed of [23, 26, 92, ...Array.from({ length: 20 }, (_, at) => at + 1)])
    assert.strictEqual(afternoon(seed, 30), null, `seed ${String(seed)}`);
});
