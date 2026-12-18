import type { HqChangeNext } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  processSteps,
  type ProcessMate,
  type ProcessPerson,
  type ProcessReader,
  type ProcessWorkStep,
  type WorkProcess,
} from "./processSteps.ts";
import { draftOfCopy, type MateWorkLine } from "../mateWork.ts";
import {
  cutoverChangeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "../standingLiterals.ts";
import {
  chapterStanding,
  workMoment,
  draftlessWorkCards,
  openedPullRequest,
  previewCheckSteps,
  cardStanding,
  workHold,
  changeWorkPeople,
  draftAccepts,
  type WorkChangeRecord,
  previewCheck,
} from "./workCard.ts";
import { CHANGE_CARD_WORDS, changeCard, phaseTips } from "./changeCard.ts";
import { draftlessName } from "./workTitle.ts";
import { changeWorkProcess, changeBeingChanged } from "./changeWork.ts";
import type { DraftWork } from "./turnSubject.ts";
import { changeWorkStep } from "./workStep.ts";
import { PROCESS_STEP_WORDS } from "../phaseWords.ts";
import { acceptingPreviewBuild } from "../__fixtures__/acceptingPreviewBuild.ts";

const dana: ProcessPerson = { id: "dana", name: "Dana" };
const rhea: ProcessPerson = { id: "rhea", name: "Rhea" };
const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const reader = (person: ProcessPerson): ProcessReader => ({
  person,
  now: Date.parse("2026-12-06T16:40:00Z"),
  clock: (iso) => iso.slice(11, 16),
});

/** HQ's Work step of a change for the case's reader, in the words `workStep` gives it. */
const hq = (
  state: ProcessWorkStep["state"],
  word = "",
  more: Partial<Omit<ProcessWorkStep, "state" | "word">> = {},
): ProcessWorkStep => ({ state, word, tone: "quiet", waits: false, ...more });

const draft: WorkProcess = {
  process: "work",
  mate: lark,
  owner: dana,
  step: hq("making", "ready to accept", { waits: true }),
  at: "draft",
  tookMs: 380_000,
  draft: 11,
};

const line = (overrides: Partial<MateWorkLine>): MateWorkLine => ({
  repo: "web",
  host: "appdev",
  branch: "mate/footer",
  head: "abc1234",
  kind: "lease",
  unsaved: 3,
  unpushed: 0,
  at: "2026-12-06T16:39:00Z",
  holder: { conversationId: "chat" },
  ...overrides,
});

const draftless = (lines: ReadonlyArray<MateWorkLine> | undefined, running: boolean) =>
  draftlessWorkCards({
    mate: lark,
    owner: dana,
    lines,
    conversationId: "chat",
    title: "Tidy the footer links",
    running,
  });

/** What a conversation's work with no Draft yet draws: each card's moment, or its quiet line. */
const drawn = (work: ReturnType<typeof draftless>) =>
  work === null
    ? null
    : work.kind === "working"
      ? work.cards.map(({ card }) => card.process.at)
      : { files: work.files, commits: work.commits };

// witness: packages/client-runtime/src/zerops/mateWork.ts | return line.change === undefined && (line.unsaved > 0 || line.unpushed > 0); → return line.change === undefined && (line.unsaved > 0 || line.unpushed > 0 || line.writes !== undefined);
it("WSA109: A conversation is a piece of work only once its Mate changed code in a copy it holds, a file changed or a commit not pushed; a copy it holds only to read is no work, even while its turn runs; breaks: a question, a plan or an audit grows a work card, or work the Mate changed reads as nothing", () => {
  const reading = line({ unsaved: 0, unpushed: 0, writes: "Edit" });
  const cases = [
    { lines: [reading], running: true, drawn: null },
    { lines: [reading], running: false, drawn: null },
    { lines: [line({ unsaved: 1 })], running: true, drawn: ["building"] },
    { lines: [line({ unsaved: 0, unpushed: 1 })], running: true, drawn: ["building"] },
  ] as const;
  for (const { lines, running, drawn: expected } of cases)
    expect(drawn(draftless(lines, running))).toEqual(expected);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | if (!facts.running) → if (facts.running)
it("WSA124: A chat's work with no Draft yet is an In progress card per unattached lease, worktree or branch its own conversation holds while the Mate's turn runs, and once it stops one quiet line counting the changed files and unpushed commits they hold, never the person's step; breaks: another chat's or the crew's work shows here, saved work that HQ carries in a change shows twice, or work the Mate stopped on asks the person to open a Draft", () => {
  const cases = [
    { lines: [line({})], running: true, drawn: ["building"] },
    { lines: [line({})], running: false, drawn: { files: 3, commits: 0 } },
    {
      lines: [
        line({ unsaved: 0, unpushed: 2, kind: "worktree" }),
        line({ unsaved: 1, unpushed: 1, kind: "branch", branch: "mate/cart" }),
      ],
      running: false,
      drawn: { files: 1, commits: 3 },
    },
    { lines: [line({ change: 11 })], running: false, drawn: null },
    { lines: [line({ kind: "crew-copy" }), line({ kind: "helper" })], running: true, drawn: null },
    { lines: [line({ holder: { conversationId: "other" } })], running: false, drawn: null },
    { lines: undefined, running: true, drawn: null },
  ] as const;
  for (const { lines, running, drawn: expected } of cases)
    expect(drawn(draftless(lines, running))).toEqual(expected);
});

// witness: packages/client-runtime/src/zerops/work/workTitle.ts | kind: taskTitle === undefined ? "request" : "task", → kind: "task",
it("WSA-NONAME: Work no Draft holds yet is called by its Board task's title where it stands in a taken task's chapter, and otherwise has no name: it is known by the first line of the person's request, marked as their words, with the whole request kept where it says more than that line; breaks: a chat message poses as the work's title, or a taken task's card is headed by the first line of its brief", () => {
  const request = "feel free to do the upgrade draft\n\nKeep the old plan's price.";
  expect(draftlessName(request, undefined)).toEqual({
    kind: "request",
    words: "feel free to do the upgrade draft",
    more: request,
  });
  expect(draftlessName("feel free to do the upgrade draft", undefined)).toEqual({
    kind: "request",
    words: "feel free to do the upgrade draft",
  });
  expect(draftlessName(request, "Upgrade the plan")).toEqual({
    kind: "task",
    words: "Upgrade the plan",
    more: request,
  });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | line: { said: words.line, working: true, next: words.next }, → line: { said: words.line, working: true },
it("WSA-DRAFTNEXT: While its Mate makes work no Draft holds yet, its card's line says after who makes it that its Draft comes next, since nothing of it can be tried or accepted yet, and its folded row names only who makes it; once its Mate opens the Draft or changes one, no line says a Draft is still to come; breaks: the card reads as a Draft whose number is missing, or a Draft that stands still promises one", () => {
  const facts = { number: undefined, app: "web", production: undefined };
  const before = { process: "work", mate: lark, owner: dana } as const;
  const making = changeCard({ ...before, at: "building" }, reader(dana), facts);
  expect(making.line?.next).toBe(CHANGE_CARD_WORDS.making("Lark").next);
  expect(making.word?.next).toBeUndefined();
  expect(changeCard({ ...before, at: "opening" }, reader(dana), facts).line?.next).toBeUndefined();
  expect(
    changeCard({ ...draft, changing: true }, reader(dana), { ...facts, number: 11 }).line?.next,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateWork.ts | (line) => line.repo === copy.repo && line.host === copy.host && line.branch === copy.branch, → (line) => line.repo === copy.repo,
it("WSA-DRAFTOFCOPY: The open side panel of work no Draft holds yet goes on as its Draft's once HQ attaches the work line of its copy to a change, the copy found by its repository, service and branch; breaks: the panel keeps saying its Mate is making it after the Draft opened, or follows the Draft of another copy in the same repository", () => {
  const copy = { repo: "web", host: "appdev", branch: "mate/footer" };
  const other = line({ branch: "mate/cart", change: 4 });
  expect(draftOfCopy([other, line({})], copy)).toBeUndefined();
  expect(draftOfCopy([other, line({ change: 11 })], copy)).toBe(11);
  expect(draftOfCopy(undefined, copy)).toBeUndefined();
});

/** #9 as HQ read it live: accepted, its rebuild on today's main failed, a fix asked of its author. */
const brokenOnMain = (ask: "fix" | null) => ({
  ...navigationStandingLiteral(9, "Sort the guestbook's entries newest first", {
    ...standingLiterals.rebuildFailedAcceptAgain,
  }),
  authorUserId: "dana",
  work: {
    key: "c:9",
    title: "Work title",
    state: "making" as const,
    stands: null,
    ask: ask === null ? null : { kind: ask, since: "2026-12-06T12:40:00Z" },
  },
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | if (!failed && act !== "ask-to-fix" && act !== "ask-mate" && step.cell !== "C10-not-yet") → if (true)
it("WSA125: An accepted change HQ says no longer builds on main stops at its failed check and is its author's step, with HQ's Work ask as the press, on its card, its folded row and its steps alike; breaks: a check reads running forever with Stop while HQ asks the author to have the Mate fix it", () => {
  const cases = [
    {
      ask: "fix" as const,
      word: "Doesn’t build on today’s main",
      press: "Ask Opal to fix it",
      check: "failed",
    },
    {
      ask: null,
      word: "Doesn’t build on today’s main",
      press: undefined,
      check: "failed",
    },
  ];
  for (const { ask, word, press, check } of cases) {
    const record = brokenOnMain(ask);
    const step = changeWorkStep(record, { mateName: "Opal", userId: "dana", person: () => "Dana" });
    const hold = workHold(step, record.work.ask, {
      mateName: "Opal",
      who: { kind: "person", person: step.waits ? dana : rhea },
    });
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 9,
        step: { ...step, state: "making" },
        record: { acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" } },
        check: [{ name: "Preview", state: "failed" }],
        merger: { kind: "person", person: dana },
        hold,
      },
    );
    if (process === null) throw new Error("no moment");
    // The change card folds to the row that carries the reader's one press.
    const row = changeCard(process, reader(dana), { number: 9, app: "web", production: true });
    const steps = processSteps(process, reader(dana)).steps;
    const checkStep = steps.find((item) => item.key === "check");
    expect({
      word: cardStanding(process).word,
      press: row.rowPress?.label,
      check: checkStep?.kind === "step" ? checkStep.mark : undefined,
      stop: steps.some(
        (item) => item.kind === "step" && item.presses.some((step) => step.act === "stop-check"),
      ),
    }).toEqual({ word, press, check, stop: false });
  }
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | (record === null || (record.stop !== null && record.tone !== "failed")) → record === null
it("WSA126: A task chapter reads its linked change's phase and words while open. A task outcome or failure keeps its own standing", () => {
  // The task's own record: its Mate at work on it.
  const task = { status: "working" } as const;
  const facts = {
    number: 23,
    step: hq("making", "ready to accept", { waits: true }),
    check: [],
    merger: { kind: "person", person: dana },
  } as const;
  const record = { acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" } };
  const cases = [
    { change: facts, at: [1, "Ready to accept", "attention"] },
    {
      change: {
        ...facts,
        step: hq("checked", "accepted by Dana", { summary: "ready to merge", waits: true }),
        record,
      },
      at: [2, "Ready to merge", "attention"],
    },
    {
      change: { ...facts, step: hq("merged", "in main"), mergedAt: "2026-12-06T13:00:00Z" },
      at: [3, "In main", "ok"],
    },
    {
      change: {
        ...facts,
        step: hq("live", "live in v1.4.0"),
        mergedAt: "2026-12-06T13:00:00Z",
        live: { tag: "v1.4.0" },
      },
      at: [4, "Live in v1.4.0", "ok"],
    },
    { change: null, at: [1, "In progress", "busy"] },
  ] as const;
  for (const { change, at } of cases) {
    const process = change === null ? null : workMoment({ mate: lark, owner: dana }, change);
    const standing = chapterStanding(
      task,
      process === null ? undefined : { process, reader: reader(dana) },
    );
    expect([standing?.stop, standing?.word, standing?.tone]).toEqual(at);
  }
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const stop = WORK_PHASE[step.state]; →   const stop = step.tone === "busy" && step.state === "making" ? 2 : WORK_PHASE[step.state];
it("WSA163: An accepted Draft whose HQ Work state is still making stands In progress on its card while its check runs, at the stop HQ's Work state lights, as its Board row does; breaks: the card reads In review over a Board row that stands in In progress", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 23,
      step: hq("making", "checking · 1 of 3", { tone: "busy" }),
      record: { acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" } },
      check: [{ name: "Preview", state: "running" }],
      merger: { kind: "person", person: dana },
    },
  );
  if (process === null) throw new Error("no moment");
  const at = cardStanding(process);
  expect([process.at, at.stop, at.stopName, at.word, at.pulse]).toEqual([
    "checking",
    1,
    "In progress",
    "Checking · 1 of 3",
    true,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     checkRuns || (!describing && change.check.some((part) => part.state === "running")); →     !describing && change.check.some((part) => part.state !== "done");
it("WSA204: An accepted change with no Preview build open and no Accept answer standing has no check running: its card stands where HQ's answer puts it, never at a check with a Stop and a clock counting from its Accept; breaks: a change whose main moved reads Building the Preview for days, with a Stop that stops nothing", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 20,
      step: hq("making"),
      record: {
        acceptedVersion: { acceptedAt: "2026-12-07T09:48:00Z" },
        standing: { change: { kind: "main-moved", repo: "shop" } },
      },
      check: previewCheck(undefined),
      merger: { kind: "person", person: dana },
    },
  );
  if (process === null) throw new Error("no moment");
  const steps = processSteps(process, reader(dana)).steps;
  expect([
    process.at,
    ...steps.map((item) => `${item.key}:${item.kind === "step" ? item.mark : item.kind}`),
  ]).toEqual(["draft", "build:done", "accept:person"]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | const open = build.state === "queued" || build.state === "building"; → const open = true;
it("WSA208: A Preview build that ended runs none of its parts: a step it left started reads done where it passed and failed where it did not, so a stopped or timed-out Accept leaves no check running; breaks: a Draft accepted again and stopped reads Building the Preview, with a clock from its earlier Accept, and hides the Accept HQ offers", () => {
  const build = (state: "building" | "stopped" | "unavailable" | "passed") =>
    ({
      id: "b",
      number: 20,
      repos: [{ repo: "shop", head: "a".repeat(40) }],
      origin: "accept",
      at: "2026-12-07T09:42:58Z",
      state,
      steps: [{ part: "app", phase: "build", state: "started" }],
    }) as const;
  const at = (state: "building" | "stopped" | "unavailable" | "passed") => {
    const previewBuild = build(state);
    const check = previewCheck(previewBuild);
    return [
      check.map((part) => part.state).join(),
      workMoment(
        { mate: lark, owner: dana },
        {
          number: 20,
          step: hq("making"),
          record: {
            acceptedVersion: { acceptedAt: "2026-12-01T09:00:00Z" },
            standing: { draft: { kind: "ready" } },
            previewBuild,
          },
          check,
          merger: { kind: "person", person: dana },
        },
      )?.at,
    ];
  };
  expect([at("building"), at("stopped"), at("unavailable"), at("passed")]).toEqual([
    ["running", "checking"],
    ["failed", "draft"],
    ["failed", "draft"],
    ["done", "draft"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |               work.mayStop === true →               work.mayStop !== false
it("WSA209: A running check offers Stop only to a reader HQ offers it to; breaks: a teammate who did not start the build reads Stop on the check, and pressing it does nothing", () => {
  const stops = (mayStop: boolean) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("checked"),
        record: {
          acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" },
          standing: { draft: { kind: "accepting" } },
        },
        check: [{ name: "Preview", state: "running" }],
        merger: { kind: "person", person: dana },
        mayStop,
      },
    );
    if (process === null) throw new Error("no moment");
    return processSteps(process, reader(dana)).steps.some(
      (item) => item.kind === "step" && item.presses.some((press) => press.act === "stop-check"),
    );
  };
  expect([stops(true), stops(false)]).toEqual([true, false]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   return work.mayMerge === true ? [press] : []; →   return work.mayMerge !== false ? [press] : [];
it("WSA211: A checked change's merger step offers Merge only to a reader HQ offers it to on the version read; breaks: a reader whose read of the change holds no Merge is drawn one, and pressing it does nothing", () => {
  const merges = (mayMerge: boolean) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("checked", "", { waits: true }),
        record: { acceptedVersion: { acceptedBy: dana.id, acceptedAt: "2026-12-06T12:38:00Z" } },
        check: [{ name: "Preview", state: "done" }],
        merger: { kind: "person", person: dana },
        mayMerge,
      },
    );
    if (process === null) throw new Error("no moment");
    return processSteps(process, reader(dana)).steps.some(
      (item) => item.kind === "person" && item.presses.some((press) => press.act === "merge"),
    );
  };
  expect([merges(true), merges(false)]).toEqual([true, false]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |   if (reader.asks === false) return presses; →   if (false) return presses;
it("WSA207: A reader who cannot ask the work's Mate is drawn no Ask press, on its card or on its steps; breaks: a merger reviewing an automated Mate's Draft reads Ask Lark to change it, and pressing it does nothing", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 7,
      step: hq("making", "ready to accept", { waits: true }),
      check: [],
      merger: { kind: "person", person: dana },
      accepts: draftAccepts(["accept"], {}),
    },
  );
  if (process === null) throw new Error("no moment");
  const asks = (who: ProcessReader) => {
    const card = changeCard(process, who, { number: 7, app: "web", production: false });
    const steps = processSteps(process, who).steps;
    return [
      card.presses.some((press) => press.act === "ask-to-change"),
      steps.some(
        (step) =>
          step.kind === "person" &&
          (step.quiet ?? []).some((press) => press.act === "ask-to-change"),
      ),
    ];
  };
  expect([asks(reader(dana)), asks({ ...reader(dana), asks: false })]).toEqual([
    [true, true],
    [false, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |             label: WORK_ASK_PRESSES[act === "ask-to-fix" ? "fix" : ask.kind].label(mateName), →             label: WORK_ASK_PRESSES[ask.kind].label(mateName),
it("WSA206: HQ's ask to try again on a change's hold is a press that asks its Mate and says so, Ask its Mate to fix it, as its fix ask does; breaks: Let Lark try again opens a composer on a change while the same words make HQ run a task again", () => {
  const press = (kind: "retry" | "fix") =>
    workHold(
      { cell: "M2", word: "Stage failed", tone: "failed", waits: true },
      { kind, since: "2026-12-10T08:00:00Z" },
      { mateName: "Lark", who: { kind: "person", person: dana } },
    )?.press;
  expect([press("retry"), press("fix")].map((given) => [given?.act, given?.label])).toEqual([
    ["ask-to-fix", "Ask Lark to fix it"],
    ["ask-to-fix", "Ask Lark to fix it"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | : { ...record, liveStop: workLiveStop(record.stop === 4 ? "live" : undefined, task.reach) }; → : { ...record, liveStop: workLiveStop(undefined, undefined) };
it("WSA161: A task's chapter heading has a Live stop wherever HQ says its work can reach Production, from its change once read and from its own record before, and keeps it at Live; breaks: an In progress task with no Draft yet draws 3 stops where its Board sheet draws 4, or a live task's heading drops the Live stop it stands at", () => {
  const record = (stop: 1 | 4) => ({ status: stop === 1 ? "working" : "live" }) as const;
  const reaches = { production: true } as const;
  const making = workMoment(
    { mate: lark, owner: dana },
    {
      number: 23,
      step: hq("making"),
      check: [],
      merger: { kind: "person", person: dana },
      reach: reaches,
    },
  );
  const cases = [
    { change: null, at: record(1), reach: reaches, live: true },
    { change: null, at: record(1), reach: { production: false }, live: false },
    { change: null, at: record(1), reach: undefined, live: false },
    { change: null, at: record(4), reach: undefined, live: true },
    { change: making, at: record(1), reach: undefined, live: true },
  ] as const;
  for (const { change, at, reach, live } of cases)
    expect(
      chapterStanding(
        { ...at, reach },
        change === null ? undefined : { process: change, reader: reader(dana) },
      )?.liveStop,
    ).toBe(live);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |       if (checkRuns && change.hold === undefined && !merging) →       if (false)
it("WSA149: An accepted change whose Preview check still runs stands at its check from the Accept's own answer on, the check running with its meter and Merge still ahead, though HQ's Work already says checked; breaks: for the whole check, or for the instant before its build exists, the card reads Checked and a Merge that waits on a merger, as if someone else had to act", () => {
  const moment = (change: WorkChangeRecord) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 31,
        step: hq("checked"),
        record: { ...change, acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" } },
        check: previewCheck(change.previewBuild),
        merger: { kind: "role", words: "a merger" },
      },
    );
    if (process === null) throw new Error("no moment");
    const steps = processSteps(process, reader(dana)).steps;
    return [
      process.at,
      ...steps.map((item) => `${item.key}:${item.kind === "step" ? item.mark : item.kind}`),
    ];
  };
  const build = {
    id: "b",
    number: 31,
    repos: [{ repo: "shop", head: "a".repeat(40) }],
    origin: "accept",
    at: "2026-12-06T15:02:00Z",
  } as const;
  expect([
    // The Accept's own answer: HQ stands the Draft at accepting before any build exists.
    moment({ standing: { draft: { kind: "accepting" } } }),
    moment({ previewBuild: { ...build, state: "queued" } }),
    moment({ previewBuild: { ...build, state: "building" } }),
    moment({ previewBuild: { ...build, state: "passed" } }),
  ]).toEqual([
    ["checking", "accepted:done", "check:running", "merge:waiting"],
    ["checking", "accepted:done", "check:running", "merge:waiting"],
    ["checking", "accepted:done", "check:running", "merge:waiting"],
    ["checked", "accepted:done", "check:done", "merge:waiting"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | meter: facts.checkUsualMs !== undefined || total > 1, → meter: true,
it("WSA196: A running check's bar is paced by its application's usual check time where one is measured, counts its parts where it has several, and is not drawn for one part with nothing to pace it; breaks: a nine-minute build shows a bar that sits empty the whole time", () => {
  const runOf = (parts: number, checkUsualMs: number | undefined) => {
    const record: WorkChangeRecord = {
      acceptedVersion: { acceptedAt: "2026-12-10T06:59:34Z" },
      previewBuild: {
        id: "b",
        number: 7,
        repos: [{ repo: "shop", head: "a".repeat(40) }],
        origin: "accept",
        at: "2026-12-10T06:59:34Z",
        state: "building",
        steps: Array.from({ length: parts }, (_, index) => ({
          part: `part${String(index)}stage`,
          phase: "build" as const,
          state: "started" as const,
        })),
      },
    };
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 7,
        step: hq("checked"),
        record,
        check: previewCheck(record.previewBuild),
        merger: { kind: "role", words: "a merger" },
      },
    );
    if (process === null) throw new Error("no moment");
    const run = changeCard(process, reader(dana), {
      number: 7,
      app: "shop",
      production: true,
      ...(checkUsualMs === undefined ? {} : { checkUsualMs }),
    }).run;
    return run === undefined ? undefined : { meter: run.meter, usualMs: run.usualMs };
  };
  expect([runOf(1, 570_000), runOf(1, undefined), runOf(2, undefined)]).toEqual([
    { meter: true, usualMs: 570_000 },
    { meter: false, usualMs: undefined },
    { meter: true, usualMs: undefined },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | ({ name: partName(hostname), state }) → ({ name: hostname, state })
it("WSA177: A running Preview check names each part as people read it, its stage hostname without the trailing stage, counted, where the build has several; one part builds the Preview; breaks: the card reads Building appstage · 1 of 1, or a one-repository change reads Building app, a service's name where the person reads the Preview", () => {
  const runOf = (
    steps: ReadonlyArray<{
      readonly part: string;
      readonly phase: "build" | "deploy";
      readonly state: "started" | "passed";
    }>,
  ) => {
    const record: WorkChangeRecord = {
      acceptedVersion: { acceptedAt: "2026-12-09T21:45:16Z" },
      previewBuild: {
        id: "b",
        number: 7,
        repos: [{ repo: "shop", head: "a".repeat(40) }],
        origin: "accept",
        at: "2026-12-09T21:45:16Z",
        state: "building",
        steps,
      },
    };
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 7,
        step: hq("checked"),
        record,
        check: previewCheck(record.previewBuild),
        merger: { kind: "role", words: "a merger" },
      },
    );
    if (process === null) throw new Error("no moment");
    return changeCard(process, reader(dana), { number: 7, app: "shop", production: true }).run
      ?.steps;
  };
  expect([
    runOf([{ part: "appstage", phase: "build", state: "started" }]),
    runOf([
      { part: "apistage", phase: "deploy", state: "passed" },
      { part: "webstage", phase: "build", state: "started" },
    ]),
  ]).toEqual([["Building the Preview"], ["Building api · 1 of 2", "Building web · 2 of 2"]]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | const merges = process.step.cell === "C2"; → const merges = false;
it("WSA-THENMERGES: A Preview build that an Accept and merge or an Update and merge started says the merge that follows on each step; one with no merge after it says none; breaks: Accept and merge reads Building the Preview and the person cannot tell it merges on its own", () => {
  const runOf = (
    cell: "C1" | "C2",
    steps: ReadonlyArray<{
      readonly part: string;
      readonly phase: "build" | "deploy";
      readonly state: "started" | "passed";
    }>,
  ) => {
    const record: WorkChangeRecord = {
      acceptedVersion: { acceptedAt: "2026-12-09T21:45:16Z" },
      previewBuild: {
        id: "b",
        number: 7,
        repos: [{ repo: "shop", head: "a".repeat(40) }],
        origin: "accept",
        at: "2026-12-09T21:45:16Z",
        state: "building",
        steps,
      },
    };
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 7,
        step: hq("checked", "", { cell }),
        record,
        check: previewCheck(record.previewBuild),
        merger: { kind: "role", words: "a merger" },
      },
    );
    if (process === null) throw new Error("no moment");
    return changeCard(process, reader(dana), { number: 7, app: "shop", production: true }).run
      ?.steps;
  };
  const one = [{ part: "appstage", phase: "build", state: "started" }] as const;
  const two = [
    { part: "apistage", phase: "deploy", state: "passed" },
    { part: "webstage", phase: "build", state: "started" },
  ] as const;
  expect([runOf("C2", one), runOf("C2", two), runOf("C1", one)]).toEqual([
    ["Building the Preview, then it merges"],
    ["Building api · 1 of 2, then it merges", "Building web · 2 of 2, then it merges"],
    ["Building the Preview"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     : { number: pullRequest.number }; →     : undefined;
it("WSA130: An accepted change's card carries the pull request its Accept opened on GitHub as a done row named by its number, with no time where HQ gives none, and none once GitHub closed it; breaks: the card goes from Accepted straight to Checked over an open pull request", () => {
  const facts = {
    number: 12,
    step: hq("checked"),
    record: { acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" } },
    check: [{ name: "Preview", state: "done" }],
    merger: { kind: "person", person: dana },
  } as const;
  const rowOf = (state: "open" | "merged" | "closed") => {
    const pullRequest = openedPullRequest({ number: 58, state });
    const process = workMoment(
      { mate: lark, owner: dana },
      pullRequest === undefined ? facts : { ...facts, pullRequest },
    );
    if (process === null) throw new Error("no moment");
    const row = processSteps(process, reader(dana)).steps.find(
      (item) => item.kind === "step" && item.key === "pull-request",
    );
    return row?.kind === "step" ? [row.mark, row.tag, row.time] : null;
  };
  expect([rowOf("open"), rowOf("merged"), rowOf("closed")]).toEqual([
    ["done", "#58", undefined],
    ["done", "#58", undefined],
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   return work?.stands?.stage === true ? "done" : undefined; →   return "done";
it("WSA131: A merged change's Stage build row stands as HQ's work row says Stage stands with it: running while its build runs, failed where it failed, done where Stage runs it, and no row without Stage evidence; breaks: an application with no Stage shows Stage build done the instant it merges", () => {
  const rowOf = (work: WorkChangeRecord["work"]) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: { work },
        check: [],
        merger: { kind: "person", person: dana },
      },
    );
    if (process === null) throw new Error("no moment");
    const row = processSteps(process, reader(dana)).steps.find(
      (item) => item.kind === "step" && item.key === "stage-build",
    );
    return row?.kind === "step" ? row.mark : null;
  };
  const stands = (stage: boolean) => ({ stage, release: null, reason: null, liveIn: null });
  expect([
    rowOf({ busy: ["stage"], failed: [], stands: stands(false) }),
    rowOf({ busy: [], failed: ["stage"], stands: stands(false) }),
    rowOf({ busy: [], failed: [], stands: stands(true) }),
    rowOf({ busy: [], failed: [], stands: stands(false) }),
  ]).toEqual(["running", "failed", "done", null]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ? { at: build.at } →     ? { by: { id: "sam", name: "Sam" }, at: build.at }
it("WSA117: While the check its Accept started runs, the Accepted row names nobody until HQ records who accepted, and then that person; breaks: the Accepted row wears the Mate that runs the check, or whoever HQ names next", () => {
  const acceptedOf = (record: WorkChangeRecord) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 12,
        step: hq("making"),
        record,
        person: (id) => (id === "dana" ? "Dana" : undefined),
        check: [{ name: "Preview", state: "running" }],
        merger: { kind: "role", words: "a merger" },
      },
    );
    return process?.at === "checking" ? process.accepted : undefined;
  };
  const accepting = {
    previewBuild: {
      id: "b",
      number: 12,
      repos: [{ repo: "shop", head: "a".repeat(40) }],
      state: "building",
      origin: "accept",
      at: "2026-01-15T08:15:00.000Z",
    },
    standing: { draft: { kind: "accepting" } },
  } as const;
  expect([
    acceptedOf(accepting),
    acceptedOf({
      ...accepting,
      acceptedVersion: { acceptedBy: "dana", acceptedAt: "2026-01-15T08:20:00.000Z" },
    }),
  ]).toEqual([{ at: "2026-01-15T08:15:00.000Z" }, { by: dana, at: "2026-01-15T08:20:00.000Z" }]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (change.standing?.change?.kind === "newer-work") return undefined; →   if (false) return undefined;
it("WSA151: A Draft its Mate added work to after its Accept stands at its Accept again, the earlier Accept drawn on no step, even where that Accept's check failed; breaks: the card keeps the earlier Accept as done and stands at its failed check, though the new work waits for its Accept", () => {
  expect(
    workMoment(
      { mate: lark, owner: dana },
      {
        number: 12,
        step: hq("making"),
        record: {
          acceptedVersion: { acceptedBy: "dana", acceptedAt: "2026-01-15T08:20:00.000Z" },
          standing: { draft: { kind: "ready" }, change: { kind: "newer-work" } },
        },
        check: previewCheck(undefined),
        merger: { kind: "role", words: "a merger" },
        hold: { word: "no longer builds on main", failed: true, who: { kind: "mate" } },
      },
    )?.at,
  ).toBe("draft");
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     if (reached.some((step) => step.state === "failed")) { →     if (reached.every((step) => step.state === "failed")) {
it("WSA135: A Draft's sheet lists its check by the phases its build reported, in Zerops' order, each in the worst state any part reached it, a failed one with that part's reason, and one queued Build while nothing is reported yet; breaks: a phase one part failed reads passed because another part passed it", () => {
  const build = (
    state: "queued" | "building" | "passed" | "failed",
    steps: ReadonlyArray<{
      readonly part: string;
      readonly phase: "build" | "deploy" | "health";
      readonly state: "started" | "passed" | "failed";
    }>,
  ) =>
    ({
      id: "b1",
      number: 11,
      repos: [{ repo: "web", head: "a".repeat(40) }],
      origin: "accept",
      state,
      steps,
      parts: [
        {
          repo: "web",
          part: "api",
          setup: "api",
          role: "changed",
          outcome: "failed",
          phase: "deploy",
          reason: "The health check returned 503.",
        },
      ],
      at: "2026-12-06T09:49:00Z",
    }) as const;
  expect([
    previewCheckSteps(undefined),
    previewCheckSteps(build("queued", [])),
    previewCheckSteps(
      build("building", [
        { part: "web", phase: "deploy", state: "started" },
        { part: "web", phase: "build", state: "passed" },
      ]),
    ),
    previewCheckSteps(
      build("failed", [
        { part: "web", phase: "build", state: "passed" },
        { part: "api", phase: "build", state: "passed" },
        { part: "web", phase: "deploy", state: "passed" },
        { part: "api", phase: "deploy", state: "failed" },
      ]),
    ),
  ]).toEqual([
    [],
    [{ name: "Build", state: "queued" }],
    [
      { name: "Build", state: "done" },
      { name: "Deploy", state: "running" },
    ],
    [
      { name: "Build", state: "done" },
      { name: "Deploy", state: "failed", reason: "The health check returned 503." },
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |       who: { kind: "role", words: ROLE_ACTORS[who] }, →       who: { kind: "person", person: { id: who, name: ROLE_ACTORS[who] } },
it("WSA118: A change's card and sheet name as a person only a person HQ names: the Mate HQ names next stands as the Mate, a role HQ names (any merger, an Owner or Admin) by its words, and the Draft's owner stays a person; breaks: \"an Owner or Admin\" or the Mate wears a person's letter avatar on the Merge or hold row", () => {
  const people = { person: (id: string) => (id === "rhea" ? "Rhea" : undefined) };
  const standingReader = { mateName: "Opal", userId: "dana", ...people };
  const offers = { accept: false, merge: false, waits: false };
  const cases = [
    {
      next: { who: "mergers", move: "merge" },
      merger: { kind: "role", words: "a merger" },
      holder: { kind: "role", words: "a merger" },
    },
    {
      next: { who: "structure-writers", move: "reconnect" },
      merger: { kind: "role", words: "a merger" },
      holder: { kind: "role", words: "an Owner or Admin" },
    },
    {
      next: { who: "mate", move: "merge-main" },
      merger: { kind: "role", words: "a merger" },
      holder: { kind: "mate" },
    },
    {
      next: { who: ["rhea"], move: "merge" },
      merger: { kind: "person", person: { id: "rhea", name: "Rhea" } },
      holder: { kind: "person", person: { id: "rhea", name: "Rhea" } },
    },
  ] as const;
  for (const { next, merger, holder } of cases) {
    const named = changeWorkPeople({ next, authorUserId: "rhea" }, offers, standingReader);
    expect({ next, owner: named.owner, merger: named.merger, holder: named.holder }).toEqual({
      next,
      owner: { id: "rhea", name: "Rhea" },
      merger,
      holder,
    });
  }
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (step.cell === "C13" || step.cell === "C10-main-moved") { →   if (step.cell === "C10-main-moved") {
it("WSA119: A checked change GitHub's lost connection holds draws that hold on its card: the reader HQ asks to reconnect gets it as their step with Reconnect GitHub, anyone else, a watcher included, a waiting row naming an Owner or Admin with no press, never their turn; breaks: the card shows Checked then a plain waiting Merge while the menu says it is the reader's turn, or a watcher is told to reconnect", () => {
  const blocked = standingLiterals.blockedGitHubDisconnected;
  const cases = [
    {
      label: "may reconnect",
      asks: true,
      watching: false,
      waits: true,
      press: "Reconnect GitHub…",
    },
    { label: "member", asks: false, watching: false, waits: false, press: undefined },
    { label: "watcher", asks: true, watching: true, waits: false, press: undefined },
  ];
  for (const { label, asks, watching, waits, press } of cases) {
    const change = navigationStandingLiteral(22, "Show opening hours", { ...blocked, asks });
    const standingReader = { mateName: "Opal", userId: "dana", person: () => "Dana", watching };
    const step = changeWorkStep(change, standingReader);
    const named = changeWorkPeople(
      change,
      { accept: false, merge: false, waits: step.waits },
      standingReader,
    );
    const process = workMoment(
      { mate: lark, owner: named.owner },
      {
        number: 22,
        step,
        record: { acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" } },
        check: [{ name: "Preview", state: "done" }],
        merger: named.merger,
        hold: workHold(step, change.work?.ask, { mateName: "Opal", who: named.holder }),
      },
    );
    if (process === null) throw new Error("no moment");
    const hold = processSteps(process, reader(named.reader)).steps.find(
      (item) => item.key === "hold",
    );
    expect({
      label,
      waits: cardStanding(process).waits,
      press: hold?.kind === "person" ? hold.presses[0]?.label : undefined,
      actor: hold?.kind === "step" ? hold.actor : undefined,
    }).toEqual({
      label,
      waits,
      press,
      actor: waits ? undefined : { kind: "role", name: "an Owner or Admin" },
    });
  }
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | const also = holdPress(step.secondary, "secondary"); → const also = undefined;
it("WSA-UNARCHIVE: A checked change an archived GitHub repository holds gives the reader HQ asks Unarchive on GitHub and Disconnect on its hold, a gone one Disconnect alone; breaks: the card offers only Unarchive and no way to keep working in Mate", () => {
  const acts = (literal: Parameters<typeof navigationStandingLiteral>[2]) => {
    const change = navigationStandingLiteral(22, "Show opening hours", { ...literal, asks: true });
    const standingReader = { mateName: "Opal", userId: "dana", person: () => "Dana" };
    const step = changeWorkStep(change, standingReader);
    const named = changeWorkPeople(
      change,
      { accept: false, merge: false, waits: step.waits },
      standingReader,
    );
    const process = workMoment(
      { mate: lark, owner: named.owner },
      {
        number: 22,
        step,
        record: { acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" } },
        check: [{ name: "Preview", state: "done" }],
        merger: named.merger,
        hold: workHold(step, change.work?.ask, { mateName: "Opal", who: named.holder }),
      },
    );
    if (process === null) throw new Error("no moment");
    const hold = processSteps(process, reader(named.reader)).steps.find(
      (item) => item.key === "hold",
    );
    return hold?.kind === "person" ? hold.presses.map(({ act }) => act) : [];
  };
  expect(acts(standingLiterals.blockedGitHubArchived)).toEqual([
    "unarchive-github",
    "disconnect-github",
  ]);
  expect(acts(standingLiterals.blockedGitHubGone)).toEqual(["disconnect-github"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |       if (work.merging === true) →       if (work.merging === false)
it("WSA136: A change whose merge is under way, pressed or HQ merging it, stands checked with Merge running and no press, and one HQ already calls merged stands In main before its change says when; breaks: pressing Merge swaps the sheet's steps for its prose until HQ's record catches up", () => {
  const facts = {
    number: 9,
    record: { acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" } },
    check: [{ name: "Preview", state: "done" }],
    merger: { kind: "person", person: dana },
  } as const;
  const stepsOf = (process: WorkProcess | null) =>
    process === null
      ? null
      : processSteps(process, reader(dana)).steps.map((item) => [
          item.kind,
          item.key,
          item.kind === "step" ? item.mark : item.kind,
          item.kind === "step" ? item.time : undefined,
        ]);
  expect(
    stepsOf(
      workMoment({ mate: lark, owner: dana }, { ...facts, step: hq("checked"), merging: true }),
    ),
  ).toEqual([
    ["step", "accepted", "done", "15:02"],
    ["step", "check", "done", undefined],
    ["step", "merge", "running", undefined],
  ]);
  expect(
    stepsOf(workMoment({ mate: lark, owner: dana }, { ...facts, step: hq("merged") })),
  ).toEqual([["step", "in-main", "done", undefined]]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |           step("merge", "running", PROCESS_STEP.merging, { →           step("merge", "running", merge.label, {
it("WSA-MERGING: A pressed Merge under way says its working word in its step from the press on; breaks: the step keeps saying Merge beside a spinner, which reads as the press not yet taken", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 9,
      step: hq("checked"),
      record: { acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" } },
      check: [{ name: "Preview", state: "done" }],
      merger: { kind: "person", person: dana },
      merging: true,
    },
  );
  if (process === null) throw new Error("no moment");
  const merge = processSteps(process, reader(dana)).steps.find((item) => item.key === "merge");
  expect(merge?.kind === "step" ? [merge.mark, merge.act] : null).toEqual(["running", "Merging…"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | look: index === 0 ? "primary" : "secondary", → look: "primary",
it("WSA137: Where HQ offers a Draft's reader both Accept and Accept and merge, the reader's step holds both, HQ's first as its filled press and the other beside it; breaks: the other Accept stands under the step, a second press for one decision in another place", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 13,
      step: hq("making"),
      check: [],
      merger: { kind: "person", person: dana },
      accepts: draftAccepts(["accept-merge", "drop", "accept"], {}),
    },
  );
  if (process === null) throw new Error("no moment");
  const step = processSteps(process, reader(dana)).steps.find((item) => item.kind === "person");
  expect(
    step?.kind === "person" ? step.presses.map(({ act, label, look }) => [act, label, look]) : null,
  ).toEqual([
    ["accept-merge", "Accept and merge", "primary"],
    ["accept-draft", "Accept only", "secondary"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     : (mergeNamed?.who ?? { kind: "role", words: ROLE_ACTORS.mergers }); →     : (mergeNamed?.who ?? { kind: "person", person: owner });
it("WSA142: A checked change names as its merger only the reader HQ offers Merge or the person HQ names next to merge; with neither it waits on a merger, never on a merge candidate or its author; breaks: Dana's card reads Waits on Rhea, a person HQ never asked to merge it", () => {
  const merger = (merge: boolean, next: HqChangeNext | null) => {
    const change = { authorUserId: "rhea", next, mergeCandidates: ["sam"] };
    return changeWorkPeople(
      change,
      { accept: false, merge, waits: false },
      {
        mateName: "Lark",
        userId: "dana",
        person: (id) => ({ ada: "Ada", dana: "Dana", sam: "Sam", rhea: "Rhea" })[id],
      },
    ).merger;
  };
  expect([
    merger(true, null),
    merger(false, null),
    merger(false, { who: ["ada"], move: "merge" }),
  ]).toEqual([
    { kind: "person", person: dana },
    { kind: "role", words: "a merger" },
    { kind: "person", person: { id: "ada", name: "Ada" } },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     if (merge !== undefined || ask === "merge" || canMerge) { →     if (merge !== undefined || ask === "merge" || canMerge || askedOf !== undefined) {
it("WSA155: A checked change reads Ready to merge only for the one who merges it, and Waits for that person for its author under a merge limit, as HQ's Work step names them; breaks: Rhea's card says Ready to merge over a Merge step that waits on Dana", () => {
  const stands = (change: Parameters<typeof changeWorkStep>[0], person: ProcessPerson) => {
    const step = changeWorkStep(change, {
      mateName: "Lark",
      userId: person.id,
      person: (id) => ({ ada: "Ada", dana: "Dana", rhea: "Rhea" })[id],
    });
    const process = workMoment(
      { mate: lark, owner: rhea },
      {
        number: 9,
        step,
        record: { acceptedVersion: { acceptedAt: "2026-12-06T13:20:00Z" } },
        check: [{ name: "Preview", state: "done" }],
        merger: { kind: "role", words: "a merger" },
      },
    );
    if (process === null) throw new Error("no moment");
    const at = cardStanding(process);
    return [at.stop, at.word, at.waits];
  };
  expect([
    stands(navigationStandingLiteral(9, "Footer", standingLiterals.mergeableAuthor), dana),
    stands(navigationStandingLiteral(9, "Footer", standingLiterals.mergeableAuthorHasAsked), rhea),
  ]).toEqual([
    [2, "Ready to merge", true],
    [2, "Waits for Ada", false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   const shown = options.sheet === true ? sheetSteps(steps) : steps; →   const shown = steps;
it("WSA144: A work's sheet offers its Description once, as its own section: the steps it stands, drawn from the card's, carry no Description press, and every other press stays; breaks: the sheet shows a Description link a few lines above its Description section", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 9,
      step: hq("merged"),
      check: [{ name: "Preview", state: "done" }],
      merger: { kind: "person", person: dana },
    },
  );
  if (process === null) throw new Error("no moment");
  const onCard = processSteps(process, reader(dana)).steps;
  const acts = (steps: typeof onCard) =>
    steps.flatMap((item) => (item.kind === "step" ? item.presses.map(({ act }) => act) : []));
  expect(acts(onCard)).toContain("what-changed");
  const inSheet = processSteps(process, reader(dana), { sheet: true }).steps;
  expect(acts(inSheet)).toEqual(acts(onCard).filter((act) => act !== "what-changed"));
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     : (named?.who ?? { kind: "mate" }); →     : (named?.who ?? { kind: "person", person: owner });
it("WSA162: A change's move is held by the reader where HQ waits on them, else by whom HQ names next — the reader where it names them among others — else by its Mate, never by its author where HQ named nobody; breaks: a Board row leads with the author's face over a Draft its Mate is still building, or with a colleague's face where the move is the reader's", () => {
  const standingReader = {
    mateName: "Opal",
    userId: "dana",
    person: (id: string) => ({ dana: "Dana", rhea: "Rhea", ivo: "Ivo" })[id],
  };
  const holder = (next: HqChangeNext | null, waits = false) =>
    changeWorkPeople(
      { next, authorUserId: "rhea" },
      { accept: false, merge: false, waits },
      standingReader,
    ).holder;
  expect([
    holder({ who: ["rhea"], move: "accept" }, true),
    holder({ who: ["rhea"], move: "accept" }),
    holder({ who: ["ivo", "dana"], move: "merge" }),
    holder({ who: "mate", move: "describe" }),
    holder(null),
    holder({ who: "mergers", move: "merge" }),
  ]).toEqual([
    { kind: "person", person: { id: "dana", name: "Dana" } },
    { kind: "person", person: { id: "rhea", name: "Rhea" } },
    { kind: "person", person: { id: "dana", name: "Dana" } },
    { kind: "mate" },
    { kind: "mate" },
    { kind: "role", words: "a merger" },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (hold.failed && changing) { → if (hold.failed && false) {
it("WSA170: A Draft whose check failed reads that its Mate is fixing it, its face at work and no press, while its Mate pushes to it again, whether or not it took the notice; breaks: the card says its Mate knows and is on it, or offers to ask it for the fix, while it is already pushing the fix", () => {
  const hold = (told: boolean) => ({
    word: "Check failed",
    failed: true,
    who: { kind: "person" as const, person: dana },
    reason: "2 tests failed",
    ...(told ? { told: true as const } : {}),
    press: { act: "ask-to-fix" as const, label: "Ask Lark to fix it", look: "primary" as const },
  });
  const step = hq("making", "check failed", { tone: "failed", waits: true });
  // Held before HQ recorded its Accept, and after it, at its check.
  const moments = (told: boolean, changing: boolean): ReadonlyArray<WorkProcess> => [
    { ...draft, step, hold: hold(told), ...(changing ? { changing: true as const } : {}) },
    {
      process: "work",
      mate: lark,
      owner: dana,
      step,
      at: "checking",
      accepted: { by: dana },
      check: [{ name: "Preview", state: "failed" }],
      hold: hold(told),
      ...(changing ? { changing: true as const } : {}),
    },
  ];
  const cases = [
    [false, true],
    [true, true],
    [false, false],
  ] as const;
  expect(
    cases.map(([told, changing]) => {
      const [held, checking] = moments(told, changing).map((process) => {
        const card = changeCard(process, reader(dana), {
          number: 11,
          app: "web",
          production: true,
        });
        return {
          line: card.line,
          word: card.word,
          presses: card.presses.map(({ label }) => label),
        };
      });
      expect(checking).toEqual(held);
      return { told, changing, ...held };
    }),
  ).toEqual([
    {
      told: false,
      changing: true,
      line: {
        cause: "The check failed: 2 tests failed.",
        said: "Lark is fixing it.",
        working: true,
      },
      word: { cause: "Check failed,", said: "Lark is fixing it", working: true },
      presses: [],
    },
    {
      told: true,
      changing: true,
      line: {
        cause: "The check failed: 2 tests failed.",
        said: "Lark is fixing it.",
        working: true,
      },
      word: { cause: "Check failed,", said: "Lark is fixing it", working: true },
      presses: [],
    },
    {
      told: false,
      changing: false,
      line: { cause: "The check failed: 2 tests failed." },
      word: { cause: "Check failed: 2 tests failed" },
      presses: ["Ask Lark to fix it"],
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |     const lead = reasonLead(why); →     const lead = why;
it("WSA-FAILWORD: A failed check's word, the one a row shows, says why without the files its reason lists, while its card's line keeps them; breaks: the Mate card's row shows a merge conflict's paths in place of the Draft's title", () => {
  const failed = CHANGE_CARD_WORDS.failed("merge conflict: apps/web/src/a.tsx, apps/web/src/b.tsx");
  expect(failed).toEqual({
    line: "The check failed: merge conflict: apps/web/src/a.tsx, apps/web/src/b.tsx.",
    word: "Check failed: merge conflict",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (hold.told === true && press === undefined) { → if (hold.told === true) {
it("WSA-TOLDWAITS: A Draft whose check failed and whose Mate took the notice and stopped offers the reader HQ asks the same press Needs you does, and never says its Mate is on it while HQ asks anyone; breaks: the card says the Mate is on it with no press while Needs you lists the fix", () => {
  const presses = (who: ProcessPerson) => {
    const process: WorkProcess = {
      ...draft,
      step: hq("making", "check failed", { tone: "failed", waits: true }),
      hold: {
        word: "Check failed",
        failed: true,
        who: { kind: "person", person: who },
        reason: "2 tests failed",
        told: true,
        press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" },
      },
    };
    return changeCard(process, reader(dana), {
      number: 11,
      app: "web",
      production: true,
    }).presses.map(({ act }) => act);
  };
  expect([presses(dana), presses(rhea)]).toEqual([["ask-to-fix"], []]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |         ...(record.standing?.change?.kind === "rebuild-failed" ? { checkNotPassed: true } : {}), →         ...(record.standing?.change?.kind === "rebuilding" ? { checkNotPassed: true } : {}),
it('WSA173: An accepted change HQ never checked on the Preview, brought over before the Preview existed, stands for a colleague at its Check, not done, then at what holds it short of its merge; breaks: a colleague reads Accepted · Checked · Merge beside "Not on the Preview yet"', () => {
  // HQ asks a colleague nothing and names the author's Accept next.
  const change = {
    ...cutoverChangeLiterals.colleague,
    ...navigationStandingLiteral(1, "Colours", {
      ...standingLiterals.rebuildFailedReader,
      next: { who: ["rhea"], move: "accept" },
    }),
    authorUserId: "rhea",
  };
  const standingReader = {
    mateName: "Opal",
    userId: "dana",
    person: (id: string) => (id === "rhea" ? "Rhea" : "Dana"),
  };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses: [] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  expect(
    processSteps(process, reader(people.reader)).steps.map((item) => [
      item.key,
      item.kind === "step" ? item.mark : item.kind,
    ]),
  ).toEqual([
    ["accepted", "done"],
    ["check", "stopped"],
    ["hold", "waiting"],
    ["merge", "waiting"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |   const changing = changeBeingChanged({ ...being, atWork: local.atWork }); →   const changing = changeBeingChanged({ ...being, atWork: null });
it("WSA175: A ready Draft whose Mate is at work on it reads that its Mate is changing it, In progress and nobody's turn, with no Accept on its card or in its side panel's steps, and offers HQ's Accept again once its Mate stops; breaks: a person accepts a Draft its Mate is still fixing, or a Draft keeps saying it is being changed after its Mate stopped", () => {
  const change = {
    ...navigationStandingLiteral(15, "Opening hours", {
      ...standingLiterals.ready,
      next: { who: ["dana"], move: "accept" },
    }),
    authorUserId: "dana",
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: true, merge: false, waits: step.waits },
    standingReader,
  );
  const seen = (atWork: boolean) => {
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: ["accept", "drop"] },
      { ...standingReader, mate: lark },
      { atWork: atWork ? "changing" : null },
    );
    if (process === null) throw new Error("no moment");
    const card = changeCard(process, reader(people.reader), {
      number: 15,
      app: "web",
      production: false,
    });
    const { stop, tone, waits } = cardStanding(process);
    const accepts = (acts: ReadonlyArray<string>) =>
      acts.filter((act) => act === "accept-draft" || act === "accept-merge");
    return {
      working: card.word?.working === true,
      card: accepts(card.presses.map(({ act }) => act)),
      panel: accepts(
        processSteps(process, reader(people.reader)).steps.flatMap((item) =>
          "presses" in item ? item.presses.map(({ act }) => act) : [],
        ),
      ),
      stop,
      tone,
      waits,
    };
  };
  expect([seen(true), seen(false)]).toEqual([
    { working: true, card: [], panel: [], stop: 1, tone: "busy", waits: false },
    {
      working: false,
      card: ["accept-draft"],
      panel: ["accept-draft"],
      stop: 1,
      tone: "attention",
      waits: true,
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |     ...(sites === undefined ? {} : { sites }), →     ...(sites === undefined || process.changing === true ? {} : { sites }),
it("WSA-WORKINGOPEN: A Draft its Mate still works on, not handed over, keeps its running copy's Open on its card for its author and a colleague alike and offers no Accept; once handed over it offers its author HQ's Accept beside Open, and while its stage check builds nobody accepts; breaks: a working Draft can be accepted before its Mate hands it over, or the person cannot open what the Mate already shows", () => {
  const sites = {
    place: "draft" as const,
    changed: [
      {
        key: "webdev",
        name: "web",
        mark: "running" as const,
        address: {
          url: "https://webdev-3000.prg1.zerops.app",
          host: "webdev-3000.prg1.zerops.app",
          groupId: "app",
          mateProjectId: "mate",
        },
      },
    ],
    unchanged: [],
  };
  const seen = (
    answer: Parameters<typeof navigationStandingLiteral>[2],
    may: Parameters<typeof changeWorkProcess>[1]["presses"],
    who: ProcessPerson,
  ) => {
    const change = { ...navigationStandingLiteral(16, "Weather", answer), authorUserId: "dana" };
    const standingReader = { mateName: "Lark", userId: who.id, person: () => who.name };
    const step = changeWorkStep(change, standingReader);
    const people = changeWorkPeople(
      change,
      { accept: who.id === "dana", merge: false, waits: step.waits },
      standingReader,
    );
    const { process } = changeWorkProcess(
      change,
      // HQ offers its writes to the reader it answers: a colleague's answer carries no Accept.
      { step, people, presses: who.id === "dana" ? may : [] },
      { ...standingReader, mate: lark },
      { atWork: null },
    );
    if (process === null) return "no moment";
    const card = changeCard(process, reader(who), {
      number: 16,
      app: "web",
      production: false,
      sites,
    });
    const accept = card.presses.some(({ act }) => act === "accept-draft" || act === "accept-merge");
    return `${card.sites?.changed[0]?.address === undefined ? "no open" : "open"}, ${accept ? "accept" : "no accept"}`;
  };
  const ready: Parameters<typeof navigationStandingLiteral>[2] = {
    ...standingLiterals.ready,
    next: { who: ["dana"], move: "accept" },
  };
  const rows = [
    [standingLiterals.working, ["drop"]],
    [ready, ["accept", "drop"]],
    [standingLiterals.checkingBuilding, ["stop", "drop"]],
  ] as const;
  expect(
    rows.flatMap(([answer, may]) => [dana, rhea].map((who) => seen(answer, may, who))),
  ).toEqual([
    "open, no accept",
    "open, no accept",
    "open, accept",
    "open, no accept",
    "open, no accept",
    "open, no accept",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("D12", {}, { ...writesWith(), readyDraft: true }); → return cell("D3", {}, { ...writesWith(), readyDraft: true });
it("WSA-MATEUPDATE: A ready Draft whose Accept HQ withholds until its Mate is updated (note needs a Mate update, HQ asking its author to review it) stands as needing a Mate update on its card and its mark, waits on nobody and offers no Accept, for its author and a colleague alike; one HQ offers Accept stands Ready to accept and waits on its author; breaks: the card or the pill says Ready to accept with Needs you while no Accept can be pressed", () => {
  const seen = (
    answer: Parameters<typeof navigationStandingLiteral>[2],
    may: Parameters<typeof changeWorkProcess>[1]["presses"],
    who: ProcessPerson,
  ) => {
    const change = { ...navigationStandingLiteral(17, "Map", answer), authorUserId: "dana" };
    const standingReader = { mateName: "Lark", userId: who.id, person: () => who.name };
    const step = changeWorkStep(change, standingReader);
    const people = changeWorkPeople(
      change,
      { accept: who.id === "dana", merge: false, waits: step.waits },
      standingReader,
    );
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: who.id === "dana" ? may : [] },
      { ...standingReader, mate: lark },
      { atWork: null },
    );
    if (process === null) return "no moment";
    const card = changeCard(process, reader(who), { number: 17, app: "web", production: false });
    const accept = card.presses.some(({ act }) => act === "accept-draft" || act === "accept-merge");
    const standing = cardStanding(process);
    return `${standing.word}, ${accept ? "accept" : "no accept"}, ${standing.waits ? "waits" : "nobody"}`;
  };
  const withheld: Parameters<typeof navigationStandingLiteral>[2] = {
    ...standingLiterals.readyNeedsMateUpdate,
    asks: true,
    next: { who: ["dana"], move: "review" },
  };
  const offered: Parameters<typeof navigationStandingLiteral>[2] = {
    ...standingLiterals.ready,
    next: { who: ["dana"], move: "accept" },
  };
  expect([
    seen(withheld, ["drop"], dana),
    seen(withheld, [], rhea),
    seen(offered, ["accept", "drop"], dana),
  ]).toEqual([
    "Needs a Mate update, no accept, nobody",
    "Needs a Mate update, no accept, nobody",
    "Ready to accept, accept, waits",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | const tried = process.at === "draft" || process.at === "checking" || process.at === "checked"; → const tried = process.at !== "planning";
it("WSA205: A change's card says its Mate's main's preview did not build while it is a Draft or accepted short of its merge, never once merged where a Production follows, and offers its Mate's fix only to the person whose Mate it is; breaks: merged work keeps a broken-main line no press of its own can act on, or a colleague is offered to write in a conversation that is not theirs", () => {
  const facts = { number: 11, app: "web", production: true, mainFailed: { parts: ["api"] } };
  const checked: WorkProcess = {
    ...draft,
    step: hq("checked", "accepted by Dana"),
    at: "checked",
    accepted: { by: dana, at: "2026-12-06T16:31:00Z" },
    checkTookMs: 160_000,
    checkParts: 1,
    merger: { kind: "person", person: dana },
  };
  const merged: WorkProcess = {
    ...draft,
    step: hq("merged", "in main"),
    at: "merged",
    inMainAt: "2026-12-06T16:35:00Z",
  };
  const said = (process: WorkProcess, person: ProcessPerson) => {
    const line = changeCard(process, reader(person), facts).mainFailed;
    return line === undefined ? "none" : line.ask === undefined ? "line" : "line and ask";
  };
  expect([said(draft, dana), said(checked, dana), said(checked, rhea), said(merged, dana)]).toEqual(
    ["line and ask", "line and ask", "line", "none"],
  );
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts | if (input.hold?.press !== undefined) return false; → if (input.hold?.press === null) return false;
it("WSA-ASKSTANDS: A change whose failed check HQ asks someone to have fixed waits on them, as Needs you lists it, though its standing still says it is being revised, until a turn of its Mate works on it; breaks: the card says its Mate is fixing it, with no press, while the Mate waits for the person to ask", () => {
  const hold = (asks: boolean) => ({
    word: "Check failed",
    failed: true,
    who: { kind: "person" as const, person: dana },
    ...(asks
      ? {
          press: {
            act: "ask-to-fix" as const,
            label: "Ask Lark to fix it",
            look: "primary" as const,
          },
        }
      : {}),
  });
  const being = (asks: boolean, atWork: boolean) =>
    changeBeingChanged({
      atWork: atWork ? "changing" : null,
      cell: "C10",
      readyDraft: false,
      hold: hold(asks),
      revising: true,
    });
  expect([being(true, false), being(true, true), being(false, false)]).toEqual([false, true, true]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask !== "ask-mate"; → true;
it("WSA-CONFLICTASK: A change that clashes with main, whose Mate took the notice and set it aside, offers the reader HQ asks to have it bring main in that press on its card, as Needs you lists it, and holds it while a turn of its Mate works on it; breaks: the card says its Mate is bringing main in, with no press, while the Mate waits for the person to ask", () => {
  const change = {
    ...navigationStandingLiteral(9, "Search", {
      ...standingLiterals.conflictAuthor,
      standing: { draft: null, change: { kind: "conflict", notice: "taken" } },
      next: { who: ["dana"], move: "ask-mate" },
    }),
    authorUserId: "dana",
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const acts = (atWork: DraftWork | null) => {
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: ["review", "ask-mate", "drop"] },
      { ...standingReader, mate: lark },
      { atWork },
    );
    if (process === null) throw new Error("no moment");
    return changeCard(process, reader(people.reader), {
      number: 9,
      app: "web",
      production: true,
    }).presses.map(({ act }) => act);
  };
  expect([acts(null), acts("changing")]).toEqual([["ask-mate"], []]);
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |   const known = input.atWork !== null && input.atWork !== undefined && input.atWork !== "waits"; →   const known = input.atWork !== null && input.atWork !== undefined;
it("WSA-WAITSASK: A change HQ asks the reader to have its Mate bring main in keeps that press while only its copy's conversation works, since nothing says the Mate is at it, and loses it only to a turn known to work on it; a ready Draft whose copy's conversation works waits with no Accept; breaks: feedback typed after a hand-over hides Ask the Mate to bring main in, and the Draft waits on a Mate nobody asked", () => {
  const conflict = {
    ...navigationStandingLiteral(9, "Search", {
      ...standingLiterals.conflictAuthor,
      standing: { draft: null, change: { kind: "conflict", notice: "taken" } },
      next: { who: ["dana"], move: "ask-mate" },
    }),
    authorUserId: "dana",
  };
  const ready = navigationStandingLiteral(9, "Search", standingLiterals.ready);
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const acts = (
    change: typeof conflict | typeof ready,
    presses: ReadonlyArray<"review" | "ask-mate" | "drop" | "accept">,
    atWork: DraftWork | null,
  ) => {
    const step = changeWorkStep(change, standingReader);
    const people = changeWorkPeople(
      change,
      { accept: presses.includes("accept"), merge: false, waits: step.waits },
      standingReader,
    );
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: [...presses] },
      { ...standingReader, mate: lark },
      { atWork },
    );
    if (process === null) throw new Error("no moment");
    return changeCard(process, reader(people.reader), {
      number: 9,
      app: "web",
      production: true,
    }).presses.map(({ act }) => act);
  };
  const asked = ["review", "ask-mate", "drop"] as const;
  expect([acts(conflict, asked, "waits"), acts(conflict, asked, "changing")]).toEqual([
    ["ask-mate"],
    [],
  ]);
  expect(acts(ready, ["accept", "drop"], "waits"), "ready, its copy's conversation works").toEqual(
    [],
  );
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |   const known = input.atWork !== null && input.atWork !== undefined && input.atWork !== "waits"; →   const known = input.atWork === "changing";
it("WSA-PAUSEDASK: A change HQ asks the reader to have its Mate bring main in, whose rework a usage limit paused, offers no ask press, as while its Mate changes it: the paused rework is known work, and goes on with the change at its reset; breaks: the reader presses Ask the Mate to bring main in, which replaces the paused rework at the reset", () => {
  const change = {
    ...navigationStandingLiteral(9, "Search", {
      ...standingLiterals.conflictAuthor,
      standing: { draft: null, change: { kind: "conflict", notice: "taken" } },
      next: { who: ["dana"], move: "ask-mate" },
    }),
    authorUserId: "dana",
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const card = (atWork: DraftWork) => {
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: ["review", "ask-mate", "drop"] },
      { ...standingReader, mate: lark },
      { atWork },
    );
    if (process === null) throw new Error("no moment");
    const model = changeCard(process, reader(people.reader), {
      number: 9,
      app: "web",
      production: true,
    });
    return { line: model.line?.said, presses: model.presses.map(({ act }) => act) };
  };
  expect(card({ resumesAt: null })).toEqual({ line: "Clashes with main", presses: [] });
  expect(card({ resumesAt: null }), "as while its Mate changes it").toEqual(card("changing"));
});

/** Lark's ready Draft #9 whose rework a usage limit paused until `resumesAt`: its line and presses. */
const pausedCard = (resumesAt: number | null) => {
  const change = navigationStandingLiteral(9, "Search", standingLiterals.ready);
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: true, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses: ["accept", "drop"] },
    { ...standingReader, mate: lark },
    { atWork: { resumesAt } },
  );
  if (process === null) throw new Error("no moment");
  const model = changeCard(process, reader(people.reader), {
    number: 9,
    app: "web",
    production: true,
  });
  return { line: model.line?.said, presses: model.presses.map(({ act }) => act) };
};

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |                 : process.mateWait?.on === "resume" →                 : false
it("WSA-WAITSRESUME: A ready Draft whose rework a usage limit paused waits until its Mate resumes, saying when where the limit says, with no Accept; breaks: a rework paused for hours offers its Draft's Accept, or reads as its Mate changing it while nothing runs", () => {
  expect([pausedCard(Date.parse("2026-12-06T19:00:00Z")), pausedCard(null)]).toEqual([
    { line: "Waits until Lark resumes, 19:00.", presses: [] },
    { line: "Waits until Lark resumes.", presses: [] },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |                       process.mateWait.at === null || process.mateWait.at <= reader.now →                       process.mateWait.at === null
it("WSA-RESUMEPAST: A paused rework's Draft whose reset time has passed says only that it waits until its Mate resumes, naming no time; breaks: a Mate that has not come back yet reads as resuming at a time already gone", () => {
  expect(pausedCard(Date.parse("2026-12-06T16:00:00Z"))).toEqual({
    line: "Waits until Lark resumes.",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |       draft?.kind !== "ready" && →       true &&
it("WSA-NEWHEAD: A change whose recheck failed, and whose Mate then pushed a new version and described it, offers its owner that version's Accept, as HQ does, not only a fix of the old one; breaks: the reader can only ask the Mate to fix a version it already replaced, and the change never merges", () => {
  const change = {
    ...navigationStandingLiteral(7, "Search", {
      standing: { draft: { kind: "ready" }, change: { kind: "rebuild-failed" } },
      may: ["review", "accept", "send-back", "rebuild"],
      asks: true,
      next: { who: ["dana"], move: "accept" },
    }),
    authorUserId: "dana",
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: true, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses: ["review", "accept", "send-back", "rebuild"] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const acts = changeCard(process, reader(people.reader), {
    number: 7,
    app: "web",
    production: true,
  }).presses.map(({ act }) => act);
  // The step Needs you, the strip and the sheet read: the new version's Accept, no failed recheck.
  expect({ cell: step.cell, accepts: acts.includes("accept-draft") }).toEqual({
    cell: "D3",
    accepts: true,
  });
});

// witness: packages/client-runtime/src/zerops/acceptedTime.ts |   return build?.origin === "accept" && →   return false &&
it("WSA-ACCEPTEDAT: An accepted change's Accepted step reads when its Accept was pressed, by the build that press made, not when that build passed and HQ recorded the version; breaks: Accepted reads the check's end, a minute after the press", () => {
  const moment = (version: number) =>
    workMoment(
      { mate: lark, owner: dana },
      {
        number: 9,
        step: hq("checked", "accepted by Dana", { summary: "ready to merge", waits: true }),
        record: {
          acceptedVersion: { number: 1, acceptedAt: "2026-12-11T10:18:40Z" },
          previewBuild: { ...acceptingPreviewBuild, version, at: "2026-12-11T10:17:07Z" },
        },
        check: [],
        merger: { kind: "person", person: dana },
      },
    );
  const acceptedAt = (version: number) => {
    const process = moment(version);
    return process !== null && "accepted" in process ? process.accepted.at : undefined;
  };
  // Its own Accept's build, then a later recheck's build of another version: HQ's record stands.
  expect([acceptedAt(1), acceptedAt(2)]).toEqual(["2026-12-11T10:17:07Z", "2026-12-11T10:18:40Z"]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (draft?.kind !== "ready" || draft.note !== "stopped") return undefined; →   if (draft?.kind !== "ready" || draft.note === "stopped") return undefined;
it("WSA-STOPPED: A Draft whose check a press stopped draws its check stopped by whoever HQ names, on its steps and its card, until its next Accept; breaks: Stop sends the change back to Accept with nothing saying the Stop took", () => {
  const stoppedOf = (note: string | undefined) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 9,
        step: hq("making", "ready to accept", { waits: true }),
        record: {
          standing: { draft: note === undefined ? { kind: "ready" } : { kind: "ready", note } },
          previewBuild: {
            id: "b",
            number: 9,
            repos: [{ repo: "api", head: "a".repeat(40) }],
            origin: "accept",
            at: "2026-12-11T10:00:00Z",
            state: "stopped",
            stoppedBy: "dana",
          },
        },
        person: (id) => (id === "dana" ? "Dana" : undefined),
        check: [{ name: "api", state: "failed" }],
        merger: { kind: "person", person: dana },
      },
    );
    if (process === null) throw new Error("no moment");
    const step = processSteps(process, reader(dana)).steps.find(
      (item) => item.kind === "step" && item.mark === "stopped",
    );
    const card = changeCard(process, reader(dana), { number: 9, app: "shop", production: true });
    return [step?.kind === "step" ? step.actor?.kind : undefined, card.word?.said !== undefined];
  };
  expect([stoppedOf("stopped"), stoppedOf(undefined)]).toEqual([
    ["person", true],
    [undefined, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |         ...(change.mergeOrder === undefined ? {} : { mergeOrder: change.mergeOrder }), →         ...(change.mergeOrder === undefined ? {} : { mergeOrder: [...change.mergeOrder].reverse() }),
it("WSA-MERGE-ORDER: A checked change that merges into several repositories says on its Merge step the order HQ merges them in, called parts first, whoever merges; breaks: a person merges api and web with nothing saying api goes first", () => {
  const remarkOf = (merger: ProcessPerson, mergeOrder?: ReadonlyArray<string>) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 24,
        step: hq("checked", "", { waits: true }),
        record: { acceptedVersion: { acceptedBy: dana.id, acceptedAt: "2026-12-11T10:00:00Z" } },
        check: [
          { name: "api", state: "done" },
          { name: "web", state: "done" },
        ],
        merger: { kind: "person", person: merger },
        mayMerge: merger === dana,
        ...(mergeOrder === undefined ? {} : { mergeOrder }),
      },
    );
    if (process === null) throw new Error("no moment");
    const step = processSteps(process, reader(dana)).steps.find((item) => item.key === "merge");
    return step?.kind === "step" || step?.kind === "person" ? step.remark : undefined;
  };
  const order = PROCESS_STEP_WORDS.mergeOrder(["api", "web"]);
  expect([remarkOf(dana, ["api", "web"]), remarkOf(rhea, ["api", "web"]), remarkOf(dana)]).toEqual([
    order,
    order,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |   if (!whoIsReader(process.merger, reader)) return waitingOn(base, process, reader); →   if (!whoIsReader(process.merger, reader)) return base;
it("WSA-CARDWAITS: A checked change whose Merge is a colleague's leads its card's line and its folded row with that colleague, and names nobody where a role merges; breaks: the card says nothing of who it waits for, and the person cannot tell whom to ask", () => {
  const checked = (merger: Extract<WorkProcess, { at: "checked" }>["merger"]): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "quiet", waits: false },
    at: "checked",
    accepted: { by: dana, at: "2026-12-06T14:10:00Z" },
    checkParts: 1,
    merger,
  });
  const leads = (work: WorkProcess) => {
    const card = changeCard(work, reader(dana), { number: 7, app: "web", production: false });
    return [card.line?.person?.id ?? null, card.word?.person?.id ?? null];
  };
  expect([
    leads(checked({ kind: "person", person: rhea })),
    leads(checked({ kind: "role", words: "a merger" })),
  ]).toEqual([
    ["rhea", "rhea"],
    [null, null],
  ]);
});

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |   return carries.filter((carried) => carried !== key).length; →   return carries.length;
it("WSA-NEXTRELEASE: A merged change's card says it goes out in the next release with the other merged changes HQ's Work says that release carries, only that it is in the next release where HQ names no other or does not say, Production or not, and a live one names the version it runs in; breaks: the card counts the change among its own others, or promises users a release where nothing is counted", () => {
  const said = (carries: ReadonlyArray<string> | null | undefined, noProduction = false) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: {},
        check: [],
        merger: { kind: "person", person: dana },
        nextRelease:
          carries === undefined
            ? undefined
            : {
                release: {
                  tag: "v0.1.5",
                  inFlight: null,
                  reason: noProduction ? "first-setup" : null,
                  carries,
                },
              },
      },
    );
    if (process === null) throw new Error("no moment");
    return changeCard(process, reader(dana), { number: 23, app: "web", production: !noProduction })
      .line?.said;
  };
  const live: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("live"),
    at: "live",
    live: { tag: "v1.3.0" },
  };
  expect([
    said(["c:23", "c:26", "c:27"]),
    said(["c:23", "c:26"], true),
    said(["c:23"]),
    said(null),
    said(undefined),
    changeCard(live, reader(dana), { number: 7, app: "web", production: true }).line?.version,
  ]).toEqual([
    "In the next release with 2 others",
    "In the next release with 1 other",
    "In the next release",
    "In the next release",
    "In the next release",
    { tag: "v1.3.0" },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | withEffectParts(facts.productionSites, → withEffectParts(facts.sites,
it("WSA-LIVESITES: A released change opens Production, never the main's preview it ran on before its release; breaks: a live change's card sends the person to a copy their users do not use", () => {
  const live: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "live", word: "", tone: "quiet", waits: false },
    at: "live",
    live: { tag: "v0.1.0" },
  };
  const model = changeCard(live, reader(dana), {
    number: 7,
    app: "web",
    production: true,
    sites: {
      place: "main",
      changed: [{ key: "appstage", name: "app", mark: "running" }],
      unchanged: [],
    },
    productionSites: {
      place: "production",
      changed: [{ key: "app", name: "app", mark: "running" }],
      unchanged: [],
    },
  });
  expect(model.sites?.place).toBe("production");
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | : parts.created.filter(({ name }) => verdict.adds.includes(name)); → : parts.created;
it("WSA-LIVEEFFECTS: A released setup change's tiles are Production's doors and, beside them, what its release created that HQ's verdict on its merge says it adds, every creation where HQ did not judge it, and each service its release changed the settings of; a code change's and one HQ judged to leave Production as it was show the doors alone; breaks: the cache a setup change added appears nowhere on its Live card, or a code change released with the first release claims every service Put it live created", () => {
  const parts = {
    created: [
      { key: "effect:cache", name: "cache", mark: "running" as const, words: "Running" },
      { key: "effect:db", name: "db", mark: "running" as const, words: "Running" },
    ],
    changed: [{ key: "effect:search", name: "search", mark: "running" as const, words: "Running" }],
  };
  const live = (setup?: WorkProcess["setupVerdict"]): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "live", word: "", tone: "quiet", waits: false },
    at: "live",
    live: { tag: "v0.1.9" },
    ...(setup === undefined ? {} : { setup: true as const, setupVerdict: setup }),
  });
  const verdict = (adds: ReadonlyArray<string>, untouched?: true) => ({
    setup: { adds, uncarried: [], ...(untouched === undefined ? {} : { untouched }) },
  });
  const names = (process: WorkProcess) =>
    changeCard(process, reader(dana), {
      number: 34,
      app: "shop",
      production: true,
      productionSites: {
        place: "production",
        changed: [{ key: "s-app", name: "app", mark: "running" }],
        unchanged: [],
      },
      effectParts: parts,
    }).sites?.changed.map(({ name }) => name);
  expect([
    names(live(verdict(["cache"]))),
    names(live({})),
    names(live(verdict([], true))),
    names(live()),
  ]).toEqual([["app", "cache", "search"], ["app", "cache", "db", "search"], ["app"], ["app"]]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | return facts.sites ?? previewToCome(process); → return facts.sites;
it("WSA-PREVIEWSEAT: An accepted change's preview tiles stand from its Accept on, each part its check builds marked building, until its Mate reports where they run, and once checked keep their place until that report arrives; breaks: the preview tile pops in under the card's path when the check passes and pushes everything below it down", () => {
  const record: WorkChangeRecord = {
    acceptedVersion: { acceptedAt: "2026-12-09T21:45:16Z" },
    previewBuild: {
      id: "b",
      number: 7,
      repos: [{ repo: "shop", head: "a".repeat(40) }],
      origin: "accept",
      at: "2026-12-09T21:45:16Z",
      state: "building",
      steps: [{ part: "appstage", phase: "build", state: "started" }],
    },
  };
  const checking = workMoment(
    { mate: lark, owner: dana },
    {
      number: 7,
      step: hq("checked"),
      record,
      check: previewCheck(record.previewBuild),
      merger: { kind: "role", words: "a merger" },
    },
  );
  const checked: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("checked"),
    at: "checked",
    accepted: {},
    checkParts: 1,
    checkNames: ["app"],
    merger: { kind: "role", words: "a merger" },
  };
  if (checking === null) throw new Error("no moment");
  const tiles = (work: WorkProcess) =>
    changeCard(work, reader(dana), { number: 7, app: "shop", production: true }).sites?.changed.map(
      ({ name, mark }) => `${name} ${mark}`,
    );
  expect([tiles(checking), tiles(checked)]).toEqual([["app busy"], ["app busy"]]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | return [...holdPresses(reader, hold.press), ...holdPresses(reader, hold.also)].map( → return [hold.press!].map(
it("WSA-CARDSIGNIN: A failed check's card offers Sign in in place of the ask that would wake its Mate where that Mate needs the reader's sign-in, as its steps do; breaks: the change's sheet asks a signed-out Mate to fix it over its own Sign in", () => {
  const record = brokenOnMain("fix");
  const step = changeWorkStep(record, { mateName: "Opal", userId: "dana", person: () => "Dana" });
  const hold = workHold(step, record.work.ask, {
    mateName: "Opal",
    who: { kind: "person", person: dana },
  });
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 9,
      step: { ...step, state: "making" },
      record: { acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" } },
      check: [{ name: "Preview", state: "failed" }],
      merger: { kind: "person", person: dana },
      hold,
    },
  );
  if (process === null) throw new Error("no moment");
  const presses = (who: ProcessReader) =>
    changeCard(process, who, { number: 9, app: "web", production: true }).presses.map(
      ({ act }) => act,
    );
  expect([presses(reader(dana)), presses({ ...reader(dana), asks: false, signIn: true })]).toEqual([
    ["ask-to-fix"],
    ["sign-in"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const stageChecking = record.standing?.draft?.kind === "checking"; →   const stageChecking = false;
it("WSA-STAGECHECK: A Draft HQ checks on its stage stays a Draft and shows the check on its card while it runs, its clock from the build's start and Stop where HQ offers it, though an earlier version was accepted, and shows none once HQ says it failed; breaks: the card stands silent for the minutes the check takes, or it reads as the accepted version's check with a Merge ahead", () => {
  const build = {
    id: "b",
    number: 11,
    repos: [{ repo: "shop", head: "a".repeat(40) }],
    origin: "describe",
    state: "building",
    at: "2026-12-12T15:00:00Z",
  } as const;
  const cardOf = (record: WorkChangeRecord) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 11,
        step: hq("making"),
        record: { ...record, acceptedVersion: { acceptedAt: "2026-12-12T14:00:00Z" } },
        check: previewCheck(record.previewBuild),
        merger: { kind: "role", words: "a merger" },
        mayStop: true,
      },
    );
    if (process === null) throw new Error("no moment");
    const card = changeCard(process, reader(dana), { number: 11, app: "web", production: true });
    return [process.at, card.run?.label, card.run?.steps, card.run?.startedAt, card.stoppable];
  };
  expect([
    cardOf({ standing: { draft: { kind: "checking" } }, previewBuild: build }),
    cardOf({
      standing: { draft: { kind: "failed" } },
      previewBuild: { ...build, state: "failed" },
    }),
  ]).toEqual([
    ["draft", "Checking it builds", ["Checking it builds"], "2026-12-12T15:00:00Z", true],
    ["draft", undefined, undefined, undefined, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |     presses: block.presses?.filter(opensPage) ?? [], →     presses: [],
it("WSA-REVIEW-OPEN: A change GitHub's reviewer asked changes of draws Open the review on its hold, opening the review's page on GitHub, though the hold is its Mate's to clear; breaks: the hold says Changes requested on GitHub with no way to read who asked and why", () => {
  const url = "https://github.com/acme/shop/pull/12#pullrequestreview-7";
  const literal = {
    ...standingLiterals.githubWaitReview,
    standing: {
      change: {
        kind: "github-wait",
        reason: "review",
        githubReview: { state: "changes_requested", said: "Use capitals.", url },
      },
    },
  } as Parameters<typeof navigationStandingLiteral>[2];
  const change = navigationStandingLiteral(22, "Show opening hours", literal);
  const standingReader = { mateName: "Opal", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const named = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const process = workMoment(
    { mate: lark, owner: named.owner },
    {
      number: 22,
      step,
      record: { acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" } },
      check: [{ name: "Preview", state: "done" }],
      merger: named.merger,
      hold: workHold(step, change.work?.ask, { mateName: "Opal", who: named.holder }),
    },
  );
  if (process === null) throw new Error("no moment");
  const hold = processSteps(process, reader(named.reader)).steps.find(
    (item) => item.key === "hold",
  );
  const presses = hold?.kind === "step" || hold?.kind === "person" ? hold.presses : [];
  expect([step.cell, presses.map(({ act, url: opens }) => [act, opens])]).toEqual([
    "C6b",
    [["open-review", url]],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |   return stop < at ? "passed" : stop === at ? "here" : "ahead"; →   return stop <= at ? "passed" : stop === at ? "here" : "ahead";
it("WSA-STEP-TIP: Each stop's tip stands as its stop does, passed, the one the work stands at, or ahead, and a stop not reached says what it waits for, never what is done; breaks: a merged card's Live tip says your users have it before any release carried it", () => {
  const facts = { number: 9, app: "web", production: true };
  const merged = phaseTips(draft, 2, facts, []);
  const live = phaseTips(draft, 3, facts, []);
  expect(merged.map(({ standing }) => standing)).toEqual(["passed", "passed", "here", "ahead"]);
  expect(live.map(({ standing }) => standing)).toEqual(["passed", "passed", "passed", "here"]);
  // Not reached, Live says what it waits for; reached, what holds.
  expect(merged[3]?.head).not.toBe(live[3]?.head);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (process.queued === true) { → if (process.queued === false) {
it("WSA-QUEUEDCHECK: A check whose build waits queued says what it waits for, the next release to build main after a merge or else to be built, as its one step with its clock and no meter; breaks: a check nothing builds of reads Building the Preview and Taking longer than usual for as long as main's previews build a merge", () => {
  const checking: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("making", "checking", { tone: "busy" }),
    at: "checking",
    accepted: { by: dana },
    check: [{ name: "Preview", state: "running" }],
    checkFrom: "2026-12-06T16:20:00Z",
    queued: true,
  };
  const facts = { number: 16, app: "web", production: true, checkUsualMs: 300_000 };
  const runOf = (mainBuilding: boolean) =>
    changeCard(checking, reader(dana), {
      ...facts,
      ...(mainBuilding ? { mainBuilding: true } : {}),
    }).run;
  const waiting = (mainBuilds: boolean) => ({
    label: CHANGE_CARD_WORDS.checkingLabel,
    steps: [CHANGE_CARD_WORDS.checkWaits(mainBuilds)],
    at: 0,
    startedAt: "2026-12-06T16:20:00Z",
    meter: false,
  });
  expect([runOf(true), runOf(false)]).toEqual([waiting(true), waiting(false)]);
  expect(CHANGE_CARD_WORDS.checkWaits(true)).not.toBe(CHANGE_CARD_WORDS.checkWaits(false));
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ...(build?.state === "queued" ? { queued: true as const } : {}), →     ...(build !== undefined ? { queued: true as const } : {}),
it("WSA-QUEUEDBUILD: An accepted change's check waits queued only while HQ holds its Preview build queued, and runs once zcp took it; breaks: a taken build reads as waiting, or a queued one as building", () => {
  const build = {
    id: "b",
    number: 31,
    repos: [{ repo: "shop", head: "a".repeat(40) }],
    origin: "accept",
    at: "2026-12-06T15:02:00Z",
  } as const;
  const queuedOf = (state: "queued" | "building") => {
    const record: WorkChangeRecord = {
      acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" },
      previewBuild: { ...build, state },
    };
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 31,
        step: hq("checked"),
        record,
        check: previewCheck(record.previewBuild),
        merger: { kind: "role", words: "a merger" },
      },
    );
    return process !== null && "queued" in process ? process.queued : undefined;
  };
  expect([queuedOf("queued"), queuedOf("building")]).toEqual([true, undefined]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (step.cell === "C13" || step.cell === "C10-main-moved") { →   if (step.cell === "C13") {
it("WSA-BEHIND-MAIN-CARD: A change behind main holds its card with Update and merge for a merger and Update Preview beside it; breaks: the card says Behind main and offers nothing to press", () => {
  const step = {
    cell: "C10-main-moved",
    word: "Behind main",
    tone: "asks",
    waits: true,
    primary: { id: "rebuild-merge", label: "Update and merge" },
    secondary: { id: "rebuild", label: "Update Preview" },
  } as unknown as Parameters<typeof workHold>[0];
  const hold = workHold(step, null, { mateName: "Opal", who: { kind: "you" } as never });
  expect(hold?.press).toEqual({ act: "update-merge", label: "Update and merge", look: "primary" });
  expect(hold?.also).toEqual({ act: "update-preview", label: "Update Preview", look: "secondary" });
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | ...(change.live === undefined ? {} : { live: change.live }), → ...(change.live === undefined ? { live: { tag: "" } } : { live: change.live }),
it("WSA-LIVE-UNTAGGED: Work HQ calls live whose release HQ does not name stands live and folds to Merged #N · Live, its card saying its users have it; breaks: live work without a tag draws the ended card", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 23,
      step: hq("live", "live"),
      mergedAt: "2026-12-06T13:00:00Z",
      check: [],
      merger: { kind: "person", person: dana },
    },
  );
  expect(process?.at).toBe("live");
  if (process === null) throw new Error("no moment");
  const card = changeCard(process, reader(dana), { number: 23, app: "web", production: true });
  expect([card.line?.said, card.line?.version]).toEqual(["Your users have it.", undefined]);
});
