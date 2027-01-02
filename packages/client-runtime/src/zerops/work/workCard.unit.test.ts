import { checkWords } from "./checkWords.ts";
import { handCheck } from "../__fixtures__/acceptingPreviewBuild.ts";
import { handDraft, handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import { changeReviewActions } from "../changeAct.ts";
import type { HqChangeNext } from "@t3tools/shared/hqChanges";
import { DESIGN_CHANGE_TITLE } from "@t3tools/shared/hqRecipe";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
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
import { navigationStandingLiteral, standingLiterals } from "../standingLiterals.ts";
import {
  workMoment,
  draftlessWorkCards,
  openedPullRequest,
  previewCheckSteps,
  cardStanding,
  mergePressed,
  nextReleaseSaid,
  acceptPressed,
  changeWorkPeople,
  draftAccepts,
  type WorkChangeRecord,
  previewCheck,
  upNextWork,
} from "./workCard.ts";
import {
  changeCard,
  cardRun,
  phaseTips,
  sheetPresses,
  sheetSendsBack,
  type CardFacts,
} from "./changeCard.ts";
import { sheetFootPresses } from "./actPresses.ts";
import { draftlessName } from "./workTitle.ts";
import { changeWorkProcess, type ChangeWorkRecord } from "./changeWork.ts";
import { namedWorkRow, workStep } from "./workStep.ts";
import { PROCESS_STEP_WORDS } from "../phaseWords.ts";
import { acceptingPreviewBuild } from "../__fixtures__/acceptingPreviewBuild.ts";
import { noProductionGate, readyGate } from "./__fixtures__/mergedGate.ts";
import type { MergedGateState } from "./mergedGate.ts";

/** A card as the cases read it: its status's words, its presses, or its stop's own running or dimmed in their seat. */
const cardSeen = (process: WorkProcess, who: ProcessReader, facts?: CardFacts) => {
  const card = changeCard(process, who, facts);
  return {
    is: card.now.is,
    stop: card.stop,
    toward: card.toward,
    moves: card.moves,
    wrong: card.status?.wrong,
    reason: card.status?.reason,
    says: card.status?.says,
    short: card.status?.short,
    working: card.status?.who?.at === "work",
    asleep: card.status?.who?.at === "asleep",
    face: card.status?.who?.face.id,
    drafts: card.status?.drafts?.map(({ number }) => number),
    presses: card.press !== undefined && "offers" in card.press ? (card.press.offers ?? []) : [],
    runs: card.press !== undefined && "runs" in card.press ? card.press.runs : undefined,
    running: card.press !== undefined && "running" in card.press ? card.press.running : undefined,
    held: card.press !== undefined && "held" in card.press ? card.press.held : undefined,
    then: card.status?.then,
    menu: card.menu?.map(({ act }) => act),
    mergeNow: card.mergeNow?.label,
    reply: card.reply,
    again: card.repair?.again && `${card.repair.again.act}: ${card.repair.again.label}`,
    mayStop: card.mayStop,
    links: card.links,
    run: cardRun(card),
  };
};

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

const offers = (
  order: NonNullable<WorkProcess["offered"]>["order"],
  build?: Parameters<typeof checkWords>[0],
) => ({
  reading: { ...handOffers(...order), now: build?.check?.says ?? now },
  order,
  accepts: [],
  check: checkWords(build),
  waits: false,
  mergeAsking: undefined,
});
const draft: WorkProcess = {
  offered: offers(["accept"]),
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

// witness: packages/client-runtime/src/zerops/mateWork.ts | (line) => line.repo === copy.repo && line.host === copy.host && line.branch === copy.branch, → (line) => line.repo === copy.repo,
it("WSA-DRAFTOFCOPY: The open side panel of work no Draft holds yet goes on as its Draft's once HQ attaches the work line of its copy to a change, the copy found by its repository, service and branch; breaks: the panel keeps saying its Mate is making it after the Draft opened, or follows the Draft of another copy in the same repository", () => {
  const copy = { repo: "web", host: "appdev", branch: "mate/footer" };
  const other = line({ branch: "mate/cart", change: 4 });
  expect(draftOfCopy([other, line({})], copy)).toBeUndefined();
  expect(draftOfCopy([other, line({ change: 11 })], copy)).toBe(11);
  expect(draftOfCopy(undefined, copy)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const stop = WORK_PHASE[step.state]; →   const stop = step.tone === "busy" && step.state === "making" ? 2 : WORK_PHASE[step.state];
it("WSA163: An accepted Draft whose HQ Work state is still making stands In progress on its card while its check runs, at the stop HQ's Work state lights, as its Board row does; breaks: the card reads In review over a Board row that stands in In progress", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 23,
      offered: offers([], acceptingPreviewBuild),
      step: hq("making", "checking", { tone: "busy" }),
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
    "Draft",
    "Checking",
    true,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | const checking = checkRuns; → const checking = true;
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

// witness: packages/client-runtime/src/zerops/work/checkWords.ts | active !== false → active !== null
it("WSA208: A Preview build that ended runs none of its parts: a step it left started reads done where it passed and failed where it did not, so a stopped or timed-out Accept leaves no check running; breaks: a Draft accepted again and stopped reads Building the Preview, with a clock from its earlier Accept, and hides the Accept HQ offers", () => {
  const build = (state: "building" | "stopped" | "unavailable" | "passed") =>
    ({
      id: "b",
      number: 20,
      repos: [{ repo: "shop", head: "a".repeat(40) }],
      origin: "accept",
      at: "2026-12-07T09:42:58Z",
      state,
      check: handCheck(
        state === "building" ? "checking" : state === "unavailable" ? "not_checked" : state,
        "reported",
        state === "building",
      ),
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
          offered: offers([], previewBuild),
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
    ["stopped", "draft"],
    ["unfinished", "draft"],
    ["unfinished", "draft"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | active && order.includes("stop") → active
it("WSA209: A running check offers Stop only to a reader HQ offers it to; breaks: a teammate who did not start the build reads Stop on the check, and pressing it does nothing", () => {
  const stops = (mayStop: boolean) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        offered: offers(mayStop ? ["stop"] : [], acceptingPreviewBuild),
        step: hq("checked"),
        record: {
          acceptedVersion: { acceptedAt: "2026-12-06T12:38:00Z" },
          standing: { draft: { kind: "accepting" } },
        },
        check: [{ name: "Preview", state: "running" }],
        merger: { kind: "person", person: dana },
      },
    );
    if (process === null) throw new Error("no moment");
    return [
      processSteps(process, reader(dana)).steps.some(
        (item) => item.kind === "step" && item.presses.some((press) => press.act === "stop-check"),
      ),
      cardSeen(process, reader(dana)).mayStop,
    ];
  };
  expect([stops(true), stops(false)]).toEqual([
    [true, true],
    [false, false],
  ]);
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     frame.crew?.run !== undefined && →     frame.crew?.run === undefined &&
it("WSA-CREWMERGE: A change a crew's run works in after its Accept, its check running or passed, keeps HQ's stop while the crew works on it: its card says so and waits on nobody, nothing offers Merge, and its owner's step tells the crew; a merge its person already asked for, which follows the check, stands with its Stop; once the run ended, its check and its Merge are the reader's again; breaks: the owner reads Ready to merge and merges the version accepted before, closing the change under the crew still landing into it", () => {
  const crew = {
    name: "Feature crew",
    lead: { id: "nell", name: "Nell", tint: "sky" as const },
    builders: [],
  };
  const atWork = { ...crew, run: { environmentId: "wren", crewId: "main" } };
  const checked = (checkRuns: boolean, active = false) => ({
    offered: {
      ...offers(
        checkRuns ? [] : ["merge", "send-back"],
        checkRuns ? acceptingPreviewBuild : undefined,
      ),
      waits: !active && !checkRuns,
      reading: {
        ...handOffers("merge"),
        now: {
          ...now,
          label: active ? "Working" : "Ready",
          line: active ? "Working" : "Ready",
          moving: active,
        },
      },
    },
    number: 23,
    step: hq("checked", "", { waits: !checkRuns, cell: "change" }),
    record: {
      acceptedVersion: { acceptedBy: dana.id, acceptedAt: "2026-12-06T12:38:00Z" },
      ...(checkRuns ? { standing: { draft: { kind: "accepting" } } } : {}),
    },
    check: [{ name: "Preview", state: checkRuns ? ("running" as const) : ("done" as const) }],
    merger: { kind: "person" as const, person: dana },
    mayMerge: !checkRuns,
    maySendBack: true,
  });
  const seen = (checkRuns: boolean, frameCrew: typeof crew) => {
    const process = workMoment(
      { mate: lark, owner: dana, crew: frameCrew },
      checked(checkRuns, "run" in frameCrew),
    );
    if (process === null) throw new Error("no moment");
    const card = cardSeen(process, reader(dana));
    const acts = new Set([
      ...card.presses.map(({ act }) => act),
      ...processSteps(process, reader(dana)).steps.flatMap((item) =>
        item.kind === "step" || item.kind === "person" ? item.presses.map(({ act }) => act) : [],
      ),
    ]);
    return {
      at: process.at,
      word: card.says,
      waits: cardStanding(process).waits,
      merges: acts.has("merge"),
      tells: acts.has("tell-crew"),
      asks: card.reply,
    };
  };
  const crewWorks = {
    word: "Working",
    waits: false,
    merges: false,
    tells: true,
    asks: false,
  };
  expect([seen(false, atWork), seen(true, atWork)]).toEqual([
    { at: "checked", ...crewWorks },
    { at: "checking", ...crewWorks, word: "Working · Checking" },
  ]);
  expect([seen(false, crew), seen(true, crew).at]).toEqual([
    { at: "checked", word: undefined, waits: true, merges: true, tells: false, asks: true },
    "checking",
  ]);
  expect(workMoment({ mate: lark, owner: dana, crew: atWork }, checked(true, true))?.at).toBe(
    "checking",
  );
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | meter: meter?.usualMs !== undefined || meter?.total !== undefined, → meter: true,
it("WSA196: A running check's bar is paced by its application's usual check time where one is measured, and is not drawn without one, however many parts it builds: a first build shows its clock alone; breaks: a nine-minute build shows a bar that sits empty the whole time, or one that jumps part by part", () => {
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
        check: { ...handCheck("checking", "taken", true), done: 0, total: parts },
        steps: Array.from({ length: parts }, (_, index) => ({
          part: `part${String(index)}stage`,
          phase: "build" as const,
          state: "started" as const,
        })),
        selection: Array.from({ length: parts }, (_, index) => ({
          repo: "shop",
          part: `part${String(index)}stage`,
        })),
      },
    };
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 7,
        step: hq("checked"),
        record,
        offered: offers([], record.previewBuild),
        check: previewCheck(record.previewBuild),
        merger: { kind: "role", words: "a merger" },
      },
    );
    if (process === null) throw new Error("no moment");
    const run = cardSeen(
      process,
      reader(dana),
      checkUsualMs === undefined ? {} : { checkUsualMs },
    ).run;
    return run === undefined ? undefined : { meter: run.meter, usualMs: run.usualMs };
  };
  expect([runOf(1, 570_000), runOf(1, undefined), runOf(2, undefined)]).toEqual([
    { meter: true, usualMs: 570_000 },
    { meter: false, usualMs: undefined },
    { meter: false, usualMs: undefined },
  ]);
});

const prUrl = "https://github.com/acme/shop/pull/58";

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     : { number: pullRequest.number, url: pullRequest.url }; →     : undefined;
it("WSA130: An accepted change's card carries the pull request its Accept opened on GitHub as a done row named by its number, with no time where HQ gives none, and none once GitHub closed it; breaks: the card goes from Accepted straight to Checked over an open pull request", () => {
  const facts = {
    number: 12,
    step: hq("checked"),
    record: { acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" } },
    check: [{ name: "Preview", state: "done" }],
    merger: { kind: "person", person: dana },
  } as const;
  const rowOf = (state: "open" | "merged" | "closed") => {
    const pullRequest = openedPullRequest({ number: 58, state, url: prUrl });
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts | ? { at: build.at } → ? { by: { id: "x", name: "Reader" }, at: build.at }
it("WSA117: While the check its Accept started runs, the Accepted row names nobody until HQ records who accepted, and then that person; breaks: the Accepted row wears the Mate that runs the check, or whoever HQ names next", () => {
  const acceptedOf = (record: WorkChangeRecord) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 12,
        step: hq("making"),
        record,
        offered: offers([], record.previewBuild),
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
      check: handCheck("checking", "taken", true),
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     offered?.reading.facts.side === "draft" && →     false &&
it("WSA151: A Draft its Mate added work to after its Accept stands at its Accept again, the earlier Accept drawn on no step, even where that Accept's check failed; breaks: the card keeps the earlier Accept as done and stands at its failed check, though the new work waits for its Accept", () => {
  const moment = workMoment(
    { mate: lark, owner: dana },
    {
      number: 12,
      offered: {
        ...offers(["accept"]),
        reading: { ...handOffers("accept"), beside: now, besideFacts: { side: "change" } },
      },
      step: hq("making"),
      record: {
        acceptedVersion: { acceptedBy: "dana", acceptedAt: "2026-01-15T08:20:00.000Z" },
        standing: { draft: { kind: "ready" }, change: { kind: "newer-work" } },
      },
      check: previewCheck(undefined),
      merger: { kind: "role", words: "a merger" },
      hold: { word: "no longer builds on main", failed: true, who: { kind: "mate" } },
    },
  );
  expect(moment).toMatchObject({ at: "draft" });
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | const phases = ["build", "deploy", "health"] → const phases = ["deploy","build","health"]
it("WSA135: A Draft's sheet lists its check by the phases its build reported, in Zerops' order, each in the worst state any part reached it, a failed one with that part's reason, and no phases before a report; breaks: a phase one part failed reads passed because another part passed it", () => {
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
      check: handCheck(state === "building" ? "checking" : state, "reported", state === "building"),
      steps,
      parts:
        state === "failed"
          ? ([
              {
                repo: "web",
                part: "api",
                setup: "api",
                role: "changed",
                outcome: "failed",
                phase: "deploy",
                reason: "The health check returned 503.",
              },
            ] as const)
          : [],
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
    [],
    [
      { name: "Build", state: "done" },
      { name: "Deploy", state: "running" },
    ],
    [
      { name: "Build", state: "done" },
      { name: "Deploy", state: "failed", reason: "api · The health check returned 503." },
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |       if (work.merging === true) →       if (work.merging === false)
it("WSA136: A change whose merge is under way, pressed or HQ merging it, stands checked with Merge running and no press, and one HQ already calls merged stands In main before its change says when; breaks: pressing Merge swaps the sheet's steps for its prose until HQ's record catches up", () => {
  const facts = {
    number: 9,
    offered: offers([], {
      ...acceptingPreviewBuild,
      version: 1,
      check: handCheck("passed", "passed"),
    }),
    record: {
      said: { ...handOffers(), facts: { side: "change" } },
      previewBuild: {
        ...acceptingPreviewBuild,
        at: "2026-12-06T15:02:00Z",
        version: 1,
        check: handCheck("passed", "passed"),
      },
      acceptedVersion: { number: 1, acceptedAt: "2026-12-06T15:02:00Z" },
    },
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
  ).toEqual([
    ["step", "accepted", "done", "15:02"],
    ["step", "check", "done", undefined],
    ["step", "in-main", "done", undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | const checkPassed = check?.says.word === "passed"; → const checkPassed = true;
it("WSA-MERGEDWAY: A merged change keeps its Accept and pull request. Only a passed check gets a tick.", () => {
  const keys = (word: string) => {
    const build = { ...acceptingPreviewBuild, version: 1, check: handCheck(word, "reported") };
    const record = {
      acceptedVersion: { number: 1, acceptedAt: build.at },
      previewBuild: build,
      said: { ...handOffers(), facts: { side: "change" } },
    };
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 1,
        record,
        pullRequest: { number: 1, url: "https://example.test/1" },
        merger: { kind: "person", person: dana },
        check: previewCheck(build),
        step: hq("merged"),
      },
    );
    return processSteps(process!, reader(dana)).steps.map((item) => item.key);
  };
  expect(keys("passed")).toEqual(["accepted", "pull-request", "check", "in-main"]);
  expect(keys("skipped")).toEqual(["accepted", "pull-request", "in-main"]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |           step("merge", "running", PROCESS_STEP.merging, { →           step("merge", "running", PROCESS_STEP.merge, {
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   const shown = options.sheet === true ? sheetSteps(steps, options.seated) : steps; →   const shown = steps;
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |       ? { kind: "nobody" } →       ? { kind: "person", person: owner }
it("WSA162: A change's move is held by the reader where HQ waits on them, else by whom HQ names next — the reader where it names them among others — else by nobody, never by its Mate or its author where HQ named nobody; breaks: a Board row leads with a face HQ never named, or with a colleague's face where the move is the reader's", () => {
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
    { kind: "nobody" },
    { kind: "role", words: "a merger" },
  ]);
  expect(holder({ who: ["rhea", "ivo"], move: "merge" })).toEqual({
    kind: "role",
    words: "Rhea or Ivo",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | return !changeCard(process, reader).reply; → return true;
it("WSA-ONEWAYBACK: Where HQ offers its reader Send back, a change's sheet stands one way back: on a ready Draft and on an accepted change that clashes with main, Ask its Mate to change it on the card's step and no Send back under it; a reader who cannot ask its Mate keeps Send back alone; where HQ offers no Send back neither stands; breaks: the sheet offers that ask and Send back side by side, leaves its reader with no way back, or takes the Accept back where HQ does not let it", () => {
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const seen = (answer: Parameters<typeof navigationStandingLiteral>[2], asks: boolean) => {
    const change = {
      ...navigationStandingLiteral(38, "Footer contacts", answer),
      authorUserId: "dana",
    };
    const step = workStep(namedWorkRow(change), standingReader);
    const presses = answer.may.flatMap((press) =>
      press === "drop" || press === "end-task" ? [] : [press],
    );
    const people = changeWorkPeople(
      change,
      { accept: presses.includes("accept"), merge: false, waits: step.waits },
      standingReader,
    );
    const { process } = changeWorkProcess(
      change,
      { step, people, presses },
      { ...standingReader, mate: lark },
    );
    if (process === null) throw new Error("no moment");
    const sheetReader: ProcessReader = {
      ...reader(people.reader),
      ...(asks ? {} : { asks: false }),
    };
    const card = cardSeen(process, sheetReader);
    const foot = sheetFootPresses(
      answer.may.map((press) => ({ press })),
      {
        unmapped: false,
        steps: processSteps(process, sheetReader).steps,
        sendsBack: sheetSendsBack(process, sheetReader),
      },
    );
    const asksIt = card.reply || card.presses.some(({ act }) => act === "ask-to-fix");
    return [asksIt, foot.some(({ press }) => press === "send-back")];
  };
  const ready = {
    ...standingLiterals.readyAcceptFirst,
    said: handOffers("accept", "send-back", "drop"),
    may: ["accept", "send-back", "drop"],
  } as const;
  expect([
    seen(ready, true),
    seen(ready, false),
    seen(standingLiterals.conflictAuthor, true),
    seen(standingLiterals.conflictAuthor, false),
    seen(
      {
        ...standingLiterals.conflictAuthor,
        may: ["review"],
        said: handOffers("review"),
        next: { who: "mate", move: "merge-main" },
      },
      true,
    ),
  ]).toEqual([
    [true, false],
    [false, true],
    [true, false],
    [false, true],
    [false, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ? { ...process, merging: true, maySendBack: undefined } →     ? { ...process, merging: true }
it("WSA-MERGINGNOBACK: A checked change HQ offers Send back has the ask to change it on its card beside Merge, and its sheet no second way back; once its reader presses Merge, while it runs, neither offers it; breaks: a person who tried the Preview and wants it otherwise finds only Merge, or is offered a way back beside Merging, an outcome a change on its way into main cannot have", () => {
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const answer = {
    ...standingLiterals.mergeableAuthor,
    said: handOffers("merge", "send-back", "drop"),
    may: ["review", "merge", "drop", "send-back"],
    next: { who: ["dana"], move: "merge" },
  } as const;
  const change = {
    ...navigationStandingLiteral(38, "Footer contacts", answer),
    authorUserId: "dana",
  };
  const step = workStep(namedWorkRow(change), standingReader);
  const presses = ["review", "merge", "send-back"] as const;
  const people = changeWorkPeople(
    change,
    { accept: false, merge: true, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const seen = (press: string | undefined) => {
    const work = mergePressed(process, press);
    const sheetReader = reader(people.reader);
    const card = cardSeen(work, sheetReader);
    const foot = sheetFootPresses(
      answer.may.map((each) => ({ press: each })),
      {
        unmapped: false,
        steps: processSteps(work, sheetReader).steps,
        sendsBack: sheetSendsBack(work, sheetReader),
      },
    );
    return [card.reply, foot.some(({ press: each }) => each === "send-back")];
  };
  expect([seen(undefined), seen("merge")]).toEqual([
    [true, false],
    [false, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |     links: facts.links?.kind === "none" ? undefined : facts.links, →     links: undefined,
it("WSA-WORKINGOPEN: A Draft its Mate still works on, not handed over, keeps its running copy's Open on its card for its author and a colleague alike and offers no Accept; once handed over it offers its author HQ's Accept beside Open; breaks: a working Draft can be accepted before its Mate hands it over, or the person cannot open what the Mate already shows", () => {
  const links = {
    kind: "copy" as const,
    place: "draft" as const,
    parts: [
      {
        key: "webdev",
        name: "web",
        mark: "running" as const,
        changed: true,
        address: {
          url: "https://webdev-3000.prg1.zerops.app",
          host: "webdev-3000.prg1.zerops.app",
          groupId: "app",
          mateProjectId: "mate",
        },
      },
    ],
  };
  const seen = (
    answer: Parameters<typeof navigationStandingLiteral>[2],
    may: Parameters<typeof changeWorkProcess>[1]["presses"],
    who: ProcessPerson,
  ) => {
    const change = { ...navigationStandingLiteral(16, "Weather", answer), authorUserId: "dana" };
    const standingReader = { mateName: "Lark", userId: who.id, person: () => who.name };
    const step = workStep(namedWorkRow(change), standingReader);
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
    const card = cardSeen(process, reader(who), {
      links,
    });
    const accept = card.presses.some(({ act }) => act === "accept-draft" || act === "accept-merge");
    const app = card.links?.parts[0];
    return `${app?.address === undefined ? "no open" : "open"}, ${accept ? "accept" : "no accept"}`;
  };
  const ready: Parameters<typeof navigationStandingLiteral>[2] = {
    ...standingLiterals.ready,
    next: { who: ["dana"], move: "accept" },
  };
  const rows = [
    [standingLiterals.working, ["drop"]],
    [ready, ["accept", "drop"]],
  ] as const;
  expect(
    rows.flatMap(([answer, may]) => [dana, rhea].map((who) => seen(answer, may, who))),
  ).toEqual(["open, no accept", "open, no accept", "open, accept", "open, no accept"]);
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   const left = repos.flatMap(({ repo, merged }) => (merged === undefined ? [repo] : [])); →   const left = repos.flatMap(({ repo, merged }) => (merged === undefined ? [repo] : [])).reverse();
it("WSA-MERGE-ORDER: A checked change that merges into several repositories says on its Merge step the order HQ merges them in, called parts first, whoever merges; breaks: a person merges api and web with nothing saying api goes first", () => {
  const remarkOf = (merger: ProcessPerson, repos?: ReadonlyArray<string>) => {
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
        ...(repos === undefined ? {} : { repoMerges: repos.map((repo) => ({ repo })) }),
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

// witness: packages/client-runtime/src/zerops/nextReleaseLinks.ts |   return carries.filter((carried) => carried !== key).length; →   return carries.length;
it("WSA-NEXTRELEASE: A merged change's card says the release it goes live in with the other merged changes HQ's Work says that release carries, only the release where HQ names no other or does not say, Production or not, that it is not live yet where HQ names no release, and a live one names the version it runs in; breaks: the card counts the change among its own others, or promises users a release where nothing is counted", () => {
  const said = (carries: ReadonlyArray<string> | null | undefined, noProduction = false) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: { work: { stands: { stage: true, release: "carried" } } },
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
    return cardSeen(process, reader(dana)).says;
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
    cardSeen(live, reader(dana)).says,
  ]).toEqual([
    "In v0.1.5 with 2 others",
    "In v0.1.5 with 1 other",
    "In v0.1.5",
    "In v0.1.5",
    "Not live yet",
    "Live in v1.3.0",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | release.tag == null ? undefined : { tag: release.tag, state: "ready" }; → { state: "ready" };
it("WSA-NAMEDBYSLIDE: A merged change's way out names the release that carries it by the version its slide makes while it is only offered, as the Board's Merged lane and the release's sheet do, and says it goes out in its version once it is in flight; breaks: the change says In the next release while the Board and the sheet say Release v0.1.5", () => {
  const goesOut = (inFlight: string | null) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: { work: { stands: { stage: true, release: "carried" } } },
        check: [],
        merger: { kind: "person", person: dana },
        nextRelease: {
          release: { tag: "v0.1.5", inFlight, reason: null, carries: ["c:23", "c:26"] },
        },
      },
    );
    if (process === null) throw new Error("no moment");
    const link = processSteps(process, reader(dana)).steps.at(-1);
    return link?.kind === "link" ? [link.title, link.press.label] : undefined;
  };
  expect([goesOut(null), goesOut("v0.1.5")]).toEqual([
    ["In v0.1.5 with 1 other", "Open the release v0.1.5"],
    ["Goes out in v0.1.5", "Open the release v0.1.5"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const waits = !NO_CANDIDATE.has(gate.g) && work.tag !== null; →   const waits = work.tag !== null;
it("WSA-STALECANDIDATE: A candidate Work still holds cannot reopen a merged change's card once the next release moved on: nothing waits names no version, and another version carries none of the old one's changes; breaks: the card says In v0.1.5 while Production already runs it", () => {
  const work = { tag: "v0.1.5", inFlight: null, carries: ["c:23"] };
  const runs = "v0.1.4";
  const ready = { g: "ready", next: "v0.1.5", count: 1, runs, halves: null } as const;
  expect([
    nextReleaseSaid(work, ready, "v0.1.5"),
    nextReleaseSaid(work, { g: "nothing", runs }, "v0.1.5"),
    nextReleaseSaid(work, ready, "v0.1.6"),
    nextReleaseSaid(work, { g: "releasing", version: "v0.1.6", count: 1, runs }, "v0.1.7"),
    nextReleaseSaid(work, { g: "outside" }, null),
  ]).toEqual([
    { tag: "v0.1.5", inFlight: null, carries: ["c:23"], reason: null },
    { tag: null, inFlight: null, carries: null, reason: null },
    { tag: "v0.1.6", inFlight: null, carries: null, reason: null },
    { tag: "v0.1.6", inFlight: "v0.1.6", carries: null, reason: null },
    { tag: null, inFlight: null, carries: null, reason: "outside-production" },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (work.release?.state === "running" && → if (work.release?.state === "ready" &&
it("WSA-RELEASING: A merged change whose release is on its way says Releasing with that release's version in its progress, where before it said nothing beside its press, and its release stays one press away; breaks: the card says it goes out with a release while the app bar and the menu say Releasing", () => {
  const card = (inFlight: string | null) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: { work: { stands: { stage: true, release: "carried" } } },
        check: [],
        merger: { kind: "person", person: dana },
        nextRelease: {
          release: { tag: "v0.1.5", inFlight, reason: null, carries: ["c:23", "c:26"] },
        },
      },
    );
    if (process === null) throw new Error("no moment");
    const shown = cardSeen(process, reader(dana), {
      releaseGate: readyGate(2, "v0.1.5"),
    });
    return [shown.says ?? shown.run?.steps[0], shown.presses.map(({ act }) => act)];
  };
  expect([card(null), card("v0.1.5")]).toEqual([
    [undefined, ["open-release"]],
    ["Releasing v0.1.5", ["open-release"]],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |     presses: [...(block.presses?.filter(opensPage) ?? []), ...(block.offered ?? [])], →     presses: [...(block.presses?.filter(opensPage) ?? [])],
it("WSA-REVIEW-OPEN: A change GitHub's reviewer asked changes of draws Open the review on its hold, opening the review's page on GitHub, though the hold is its Mate's to clear; breaks: the hold says Changes requested on GitHub with no way to read who asked and why", () => {
  const url = "https://github.com/acme/shop/pull/12#pullrequestreview-7";
  const literal = {
    ...standingLiterals.githubWaitReview,
    said: {
      ...standingLiterals.githubWaitReview.said,
      facts: { side: "change", review: "Use capitals." },
    },
    standing: {
      change: {
        kind: "github-wait",
        reason: "review",
        githubReview: { state: "changes_requested", said: "Use capitals.", url },
      },
    },
  } as unknown as Parameters<typeof navigationStandingLiteral>[2];
  const change = navigationStandingLiteral(22, "Show opening hours", literal);
  const standingReader = { mateName: "Opal", userId: "dana", person: () => "Dana" };
  const step = workStep(namedWorkRow(change), standingReader);
  const named = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people: named, presses: ["review", "drop"] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const hold = processSteps(process, reader(named.reader)).steps.find(
    (item) => item.key === "hold",
  );
  const presses = hold?.kind === "step" || hold?.kind === "person" ? hold.presses : [];
  expect([step.cell, presses.map(({ act, url: opens }) => [act, opens])]).toEqual([
    "change",
    [["open-review", url]],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | ...(change.releases?.live === undefined ? {} : { live: change.releases.live }), → ...(change.releases?.live === undefined ? { live: { tag: "" } } : { live: change.releases.live }),
it("WSA-LIVE-UNTAGGED: Work HQ calls live whose release HQ does not name stands live and folds to Merged #N · Live, its card saying Live with no version; breaks: live work without a tag draws the ended card", () => {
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
  const card = cardSeen(process, reader(dana));
  expect(card.says).toBe("Live");
});

/** A change's card for a reader, through HQ's step, people and moment, from HQ's answer. */
const cardFrom = (
  answer: Parameters<typeof navigationStandingLiteral>[2] &
    Pick<ChangeWorkRecord, "acceptWish" | "automaticMerge">,
  userId: "dana" | "sam",
  links?: CardFacts["links"],
  repos?: ChangeWorkRecord["repos"],
) => {
  const change = {
    ...navigationStandingLiteral(15, "Opening hours", answer),
    authorUserId: "dana",
    ...(answer.acceptWish === undefined ? {} : { acceptWish: answer.acceptWish }),
    ...(answer.automaticMerge === undefined ? {} : { automaticMerge: answer.automaticMerge }),
    ...(repos === undefined ? {} : { repos }),
  };
  const standingReader = {
    mateName: "Lark",
    userId,
    person: (id: string) => (id === "dana" ? "Dana" : "Sam"),
  };
  const step = workStep(namedWorkRow(change), standingReader);
  const people = changeWorkPeople(
    change,
    { accept: true, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    {
      step,
      people,
      presses: (answer.may ?? []).flatMap((press) => (press === "end-task" ? [] : [press])),
    },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const card = cardSeen(process, reader(people.reader), links === undefined ? {} : { links });
  return {
    wrong: card.wrong,
    short: card.short,
    says: card.says,
    presses: card.presses.map(({ act }) => act),
    working: card.working,
    face: card.face,
    reply: card.reply,
    waits: cardStanding(process).waits,
    running: card.running,
    held: card.held,
    then: card.then,
    mergeNow: card.mergeNow,
    sheet: processSteps(process, reader(people.reader), { sheet: true }).steps.flatMap((step) =>
      "presses" in step && step.key === "merge"
        ? [step.act, ...step.presses.map(({ label, look }) => `${look} ${label}`)]
        : [],
    ),
  };
};

const offeredWork = (
  said: NonNullable<ChangeWorkRecord["said"]>,
  previewBuild?: ChangeWorkRecord["previewBuild"],
  next: ChangeWorkRecord["next"] = null,
  mateWork?: ChangeWorkRecord["mateWork"],
) => {
  const change = {
    ...handDraft,
    ...(mateWork && { mateWork }),
    said,
    next,
    asks: false,
    work: navigationStandingLiteral(2, handDraft.title, standingLiterals.mergeableAuthor).work,
    ...(previewBuild && { previewBuild }),
    acceptedVersion: { number: 1, title: handDraft.title, acceptedAt: handDraft.updatedAt },
    standing: {
      draft: said.facts.side === "draft" ? { kind: "ready" as const } : null,
      change: previewBuild ? { kind: "rebuilding" as const } : { kind: "mergeable" as const },
    },
  };
  const person = { id: "a", name: "Reader" };
  const mate = { id: "m", name: "Mate", tint: "violet" } as const;
  const viewer = { mate, mateName: mate.name, userId: person.id, person: () => person.name };
  const actions = changeReviewActions(change, {
    title: change.title,
    version: change.acceptedVersion,
  });
  const step = workStep(namedWorkRow(change), viewer);
  const people = changeWorkPeople(change, { accept: false, merge: false, waits: false }, viewer);
  const { process } = changeWorkProcess(
    change,
    {
      actions,
      step,
      people,
      presses: actions.map(({ press }) => press),
    },
    viewer,
  );
  if (!process) throw new Error("Missing card");
  return { process, viewer: reader(person) };
};

const offeredCard = (...of: Parameters<typeof offeredWork>) => {
  const { process, viewer } = offeredWork(...of);
  return cardSeen(process, viewer);
};

// witness: packages/client-runtime/src/zerops/changeWords.ts | who: "mate" as const → who: next.who
it("WSA-ASKEDSEAT: A failure its reader asked the Mate to fix has the Mate at work on its seat, with no press of its own, until the Mate stops; breaks: asked to fix it, the change stands with a grey Merge that says nothing of who works", () => {
  const failed = (at: "changing" | "idle") => {
    const card = offeredCard(
      {
        ...handOffers("send-back", "drop", "review"),
        seat: "send-back",
        now: { ...now, word: "failed-people", tone: "danger", moving: false },
        facts: { side: "draft" },
      },
      undefined,
      { who: ["a"], move: "review", why: "checks_failed" },
      { at, seen: now.seen },
    );
    return [card.working, card.short?.says, card.presses.map(({ act }) => act)];
  };
  expect(failed("changing")).toEqual([true, "Mate is fixing it", []]);
  expect(failed("idle")).toEqual([false, undefined, ["ask-to-fix"]]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | [whatChanged.act, ...seated] → [whatChanged.act]
it("WSA-ONCEINSHEET: On a change's sheet every press of its card stands once: Check again of a change its Mate repairs is on the seat and in no step, and where the seat says its Mate's work, Accept waits in the sheet's ··· as in the card's; breaks: Check again stands twice, or a reader who opened the change's page has no Accept the card still offers", () => {
  const sheet = (said: Parameters<typeof offeredWork>[0]) => {
    const { process, viewer } = offeredWork(said, undefined, { who: "mate", move: "describe" });
    const { seated, menu } = sheetPresses(process, viewer);
    const steps = (held: typeof seated) =>
      processSteps(process, viewer, { sheet: true, seated: held }).steps.flatMap((item) =>
        item.kind === "step" ? item.presses.map(({ act }) => act) : [],
      );
    return { bare: steps([]), seated, steps: steps(seated), menu: menu.map(({ act }) => act) };
  };
  expect
    .soft(
      sheet({
        ...handOffers("rebuild", "send-back", "review"),
        now: { ...now, word: "recheck-failed-mate", tone: "info" },
        facts: { side: "change" },
      }),
    )
    .toEqual({
      bare: ["update-preview"],
      seated: ["update-preview"],
      steps: [],
      menu: [],
    });
  expect
    .soft(
      sheet({
        ...handOffers("send-back", "accept", "drop", "review"),
        seat: "send-back",
        now: { ...now, word: "failed-mate", moving: true },
        facts: { side: "draft" },
      }),
    )
    .toEqual({ bare: [], seated: [], steps: [], menu: ["accept-draft"] });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (seat !== "merge") → if (seat === "merge")
it("WSA-SEAT: An optional check's repair leaves Merge now in the menu alone.", () => {
  const repair = {
    ...handOffers("review", "send-back", "merge", "drop"),
    seat: null,
    now: { ...now, word: "github-optional-mate" },
    facts: { side: "change", checks: ["CI"] },
  };
  const card = offeredCard(repair, undefined, {
    who: "mate",
    move: "describe",
    why: "checks_failed",
  });
  expect.soft(card.mergeNow).toBe("Merge now");
  expect.soft(card.presses).toEqual([]);
  expect.soft(card.says).toContain("is fixing it. “CI” failed on GitHub.");
  expect(offeredCard({ ...repair, may: [] }).mergeNow).toBeUndefined();
  const future = offeredCard({ ...repair, seat: "merge", now: { ...now, word: "future" } });
  expect(future.presses.map(({ act }) => act)).toEqual(["merge"]);
  expect(future.says).toBe(now.line);
  const automatic = offeredCard({
    ...repair,
    ...handOffers("not-now", "merge"),
    seat: null,
    now: { ...now, word: "future" },
  });
  expect.soft(automatic.presses).toEqual([]);
  expect.soft(automatic.menu).toEqual(["not-now"]);
  const asked = offeredCard({
    ...repair,
    ...handOffers("decline-ask", "merge"),
    now: { ...now, word: "asked-of-you" },
  });
  expect.soft(asked.presses.map(({ act }) => act)).toEqual(["merge"]);
  expect.soft(asked.menu).toEqual(["decline-ask"]);
});

/** A Draft's card after its check failed for these reasons: what it says is wrong, says, and says whole. */
const failedCheck = (reasons: ReadonlyArray<string>, word = "failed-people") => {
  const card = offeredCard(
    {
      ...handOffers("send-back", "accept", "drop"),
      now: {
        ...now,
        word,
        label: "Check failed",
        tone: word === "failed-people" ? "danger" : "info",
      },
      facts: { side: "draft" },
    },
    {
      id: "b",
      number: 20,
      repos: [{ repo: "shop", head: "a".repeat(40) }],
      origin: "accept",
      at: "2026-12-07T09:42:58Z",
      state: "failed",
      check: {
        says: {
          word: "failed",
          label: "Check failed",
          line: "The check didn’t pass.",
          tone: "danger",
          moving: false,
          since: null,
          seen: null,
        },
        reason: "build",
        done: null,
        total: null,
      },
      parts: reasons.map((reason) => ({
        repo: "shop",
        part: "app",
        setup: "app",
        role: "changed" as const,
        outcome: "failed" as const,
        phase: "build" as const,
        reason,
      })),
    },
    { who: ["a"], move: "accept" },
  );
  return [card.wrong, card.says, card.reason];
};

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | !/(?:^|-)failed-/u.test( → !/never/u.test(
it("WSA-FAILEDONCE: A failed check is said once on its card, beside its cross; breaks: 2 tests failed is followed by the same failure a second time, or by what the button beside it says", () => {
  expect.soft(failedCheck(["2 tests failed"])).toEqual(["2 tests failed", undefined, undefined]);
  expect.soft(failedCheck([])).toEqual(["Check failed", undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | ...(failure !== undefined && { reason: failure }), →
it("WSA-FAILEDWHOLE: A check that failed for a reason its short words leave out says it whole on its card once, whether the reader or its Mate fixes it; breaks: the card says only that app did not build, and why is on no line of the page while its Mate works", () => {
  const why = "npm run build exited with 1: Module not found ./map.css";
  const whole = `app didn’t build. ${why}`;
  expect.soft(failedCheck([why])).toEqual(["app didn’t build", undefined, whole]);
  expect.soft(failedCheck([why], "failed-mate")).toEqual([undefined, "Mate is fixing it.", whole]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | { again: offers.shift() } → { again: undefined }
it("WSA-DRAFTTURN: A failed check its Mate no longer repairs shows two presses, Ask Lark to fix it and Check again beside it, its other ways on in the card's ···, and one its Mate repairs by itself shows neither; breaks: a version that did not build stands under a black Accept, the card asks its Mate twice, or the press that tries it again hides in a list", () => {
  const turn = (
    word: string,
    moving: boolean,
    side: "draft" | "change" = "draft",
    ways: Parameters<typeof handOffers> = ["accept", "accept-merge"],
  ) => {
    const card = offeredCard({
      ...handOffers("send-back", ...ways, "drop"),
      seat: "send-back",
      now: { ...now, word, moving },
      facts: { side },
    });
    return [
      card.presses.map(({ act, label }) => `${act}: ${label}`),
      card.again,
      card.menu ?? [],
      card.reply,
    ];
  };
  const fix = "ask-to-fix: Ask Mate to fix it";
  expect
    .soft(turn("failed-people", false))
    .toEqual([[fix], "accept-draft: Check again", ["accept-merge"], true]);
  expect
    .soft(turn("clash-people", false))
    .toEqual([[fix], "accept-draft: Accept", ["accept-merge"], true]);
  expect
    .soft(turn("failed-mate", true))
    .toEqual([[], undefined, ["accept-draft", "accept-merge"], true]);
  const rebuilds = ["rebuild", "rebuild-merge"] as const;
  const again = ["update-preview: Check again", "update-merge: Check again and merge"];
  expect
    .soft(turn("recheck-failed-people", false, "change", [...rebuilds]))
    .toEqual([[fix], again[0], ["update-merge"], true]);
  expect.soft(turn("clash-people", false, "change", [])).toEqual([[fix], undefined, [], true]);
  expect.soft(turn("github-changes", false, "change", [])).toEqual([[], undefined, [], true]);
  const moved = offeredCard({
    ...handOffers("rebuild", "rebuild-merge", "drop"),
    now: { ...now, word: "main-moved" },
    facts: { side: "change" },
  });
  expect.soft(moved.presses.map(({ act, label }) => `${act}: ${label}`)).toEqual(again);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | ask: card.reply ? askToChange → ask: false ? askToChange
it("WSA-ASKINCORNER: Asking its Mate to change a change is a small press in the card's and its sheet's corner, from the Draft to the merge, and no button beside the next step nor a row of the ···; breaks: a third button stands under every change for what a message in the conversation does, or the sheet, which has no conversation, loses the ask", () => {
  const asks = (word: string, side: "draft" | "change", ...ways: Parameters<typeof handOffers>) => {
    const { process, viewer } = offeredWork({
      ...handOffers(...ways),
      now: { ...now, word },
      facts: { side },
    });
    const card = cardSeen(process, viewer);
    return [
      card.reply,
      card.presses.some(({ act }) => act === "ask-to-change"),
      sheetPresses(process, viewer).menu.some(({ act }) => act === "ask-to-change"),
      sheetPresses(process, viewer).ask?.label,
    ];
  };
  expect({
    ready: asks("ready", "draft", "accept", "send-back", "drop"),
    mergeable: asks("mergeable", "change", "merge", "send-back", "drop"),
    waits: asks("waits-base", "change", "review"),
  }).toEqual({
    ready: [true, false, false, "Ask Mate to change it"],
    mergeable: [true, false, false, "Ask Mate to change it"],
    waits: [false, false, false, undefined],
  });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | for (const press of mends ? [] : order) { → for (const press of order) {
it("WSA-MENDS: While its Mate brings the merged code into a Draft its card offers no Accept: its first place says what the Mate does; breaks: an Accept nobody can make stands black, or grey, where the card says at every other step who works", () => {
  const clashing = (moving: boolean) => {
    const offered = handOffers("accept", "send-back", "drop");
    return offeredCard(
      {
        ...offered,
        now: { ...now, word: "clash-mate", label: "Mate is fixing a clash", moving },
        may: offered.may.map((one) =>
          one.act === "accept"
            ? { act: "accept" as const, not: "mate-repairs", line: "Accept comes after that." }
            : one,
        ),
        facts: { side: "draft" },
      },
      undefined,
      { who: "mate", move: "merge-main" },
    );
  };
  const card = clashing(true);
  expect([card.presses, card.working, card.reply]).toEqual([[], true, true]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (offers.length === 0 && seat === null) offers.push(...onward); → if (false) offers.push(...onward);
it("WSA-WAYON: Where the only way on is the repository's own press or Drop, the card's button is that press; breaks: the card says to reconnect GitHub, check again or drop the change beside a dim Merge, and the press hides in the menu", () => {
  const stands = (
    word: string,
    may: NonNullable<WorkProcess["offered"]>["order"],
    press?: { readonly act: "reconnect-github" | "check-github"; readonly label: string },
  ) => {
    const offered = offers(may);
    const card = cardSeen(
      {
        ...draft,
        at: "checked",
        accepted: {},
        merger: { kind: "role", words: "a merger" },
        offered: {
          ...offered,
          reading: { ...offered.reading, facts: { side: "change" }, now: { ...now, word } },
        },
        ...(press && {
          hold: {
            word,
            failed: true,
            who: { kind: "role", words: "an Owner or Admin" },
            press: { ...press, look: "primary" },
          },
        }),
      },
      reader(dana),
    );
    return [card.presses.map(({ act }) => act), card.menu ?? []];
  };
  const reconnect = { act: "reconnect-github", label: "Reconnect GitHub…" } as const;
  expect.soft(stands("github-off", ["drop"], reconnect)).toEqual([["reconnect-github"], []]);
  expect
    .soft(stands("github-refused", ["drop"], { act: "check-github", label: "Check again" }))
    .toEqual([["check-github"], []]);
  expect.soft(stands("nothing-left", ["drop"])).toEqual([["drop"], []]);
  expect.soft(stands("unrelated", ["drop"])).toEqual([[], []]);
  expect
    .soft(stands("github-off", ["rebuild"], reconnect))
    .toEqual([["update-preview"], ["reconnect-github"]]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | (now.word === "ready" || now.word === "mergeable") && → false &&
it("WSA-QUIETREADY: A card whose live press says it all adds no words, only the Drafts it includes, and where its Mate works on it the Mate's face works on its stop; breaks: every ready card repeats beside Accept that it can be accepted, or nobody is seen at work on a change its Mate is changing", () => {
  const plain = { ...handOffers("accept", "send-back"), seat: "accept" } as const;
  const ready = offeredCard(plain);
  expect.soft([ready.says, ready.short, ready.working]).toEqual([undefined, undefined, false]);
  const merge = offeredCard({
    ...handOffers("merge"),
    now: { ...now, word: "mergeable" },
    facts: { side: "change" },
  });
  expect.soft(merge.says).toBeUndefined();
  expect.soft(offeredCard(handOffers("review")).says).toBe(now.line);
  const repaired = offeredCard(
    { ...handOffers("review"), now: { ...now, word: "failed-mate", moving: true } },
    undefined,
    { who: "mate", move: "describe", why: "checks_failed" },
  );
  expect.soft(repaired.working).toBe(true);
  const including = changeCard(
    {
      ...draft,
      includes: [{ number: 1, title: "Hours" }],
      offered: { ...draft.offered, accepts: [{ act: "accept-draft", label: "Accept" }] },
    } as WorkProcess,
    reader(dana),
  );
  expect.soft(including.status?.says).toBe("Includes");
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (offers.length > 0) → if (offers.length > 0 && !check?.active)
it("WSA-TWOSIDES: A card shows the running check and newer Draft's actual offers.", () => {
  const build = {
    ...acceptingPreviewBuild,
    origin: "rebuild",
    version: 1,
    state: "queued",
    steps: [],
    check: {
      says: { ...now, word: "queued", label: "Waits its turn", moving: true },
      reason: "waiting",
      total: null,
      done: null,
    },
  } as const;
  const beside = { ...now, word: "rechecking", label: "Checking again" };
  const both = { beside, besideFacts: { side: "change" } };
  const wait = { who: null, move: "wait-build" } as const;
  const ready = {
    ...handOffers("review", "accept", "accept-merge", "force-merge", "send-back", "drop"),
    ...both,
  };
  const card = offeredCard(ready, build, wait);
  expect
    .soft(card.presses.map(({ act }) => act))
    .toEqual(["accept-draft", "accept-merge", "force-merge"]);
  expect.soft(card.says).toContain("Waits its turn");
  expect.soft(card.stop).toBe(0);
  expect.soft(card.moves).toBe(true);
  // The version beside it failed its check; the Draft was never checked.
  const clashing = offeredCard(
    {
      ...handOffers("send-back", "accept", "drop"),
      now: { ...now, word: "clash-people" },
      beside: { ...now, word: "recheck-failed-people", label: "Check failed", tone: "danger" },
      besideFacts: { side: "change" },
      facts: { side: "draft" },
    },
    {
      ...build,
      state: "failed",
      check: {
        ...build.check,
        says: { ...now, word: "failed", label: "Check failed", tone: "danger" },
        reason: "build",
      },
    },
  );
  expect.soft(clashing.again).toBe("accept-draft: Accept");
  const reordered = offeredCard({ ...ready, seat: "accept-merge" }, build, wait);
  expect.soft(reordered.presses[0]?.act).toBe("accept-merge");
  const dimmed = offeredCard(
    { ...ready, may: [{ act: "accept", not: "waiting", line: "Wait for the check." }] },
    build,
    wait,
  );
  expect.soft(dimmed.presses.map(({ act }) => act)).toEqual(["accept-draft"]);
  expect.soft(dimmed.says).toContain("Wait for the check.");
  expect.soft(card.mayStop).toBe(false);
  const blocked = offeredCard(
    { ...handOffers("review", "send-back", "drop"), ...both, seat: null },
    build,
    wait,
  );
  expect.soft(blocked.presses).toEqual([]);
  expect.soft(blocked.runs).toBe("Waits its turn");
  const stop = { ...handOffers("review", "stop"), now: beside, facts: both.besideFacts };
  expect.soft(offeredCard(stop, build, wait).mayStop).toBe(true);
  const unread = offeredCard({ ...stop, now: { ...now, word: "future" } }, build);
  expect.soft(unread.mayStop).toBe(true);
  expect.soft(unread.says).toContain("Waits its turn");
  const ended = { ...build, check: { ...build.check, says: { ...now, word: "stopped" } } };
  expect.soft(offeredCard(stop, ended, wait).mayStop).toBe(false);
  expect.soft(offeredCard(stop, { ...build, version: 2 }, wait).mayStop).toBe(false);
  expect
    .soft(offeredCard({ ...stop, now: { ...now, word: "main-moved" } }, undefined, wait).mayStop)
    .toBe(false);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |   act: "merge", →   act: "ask-to-change",
it("WSA-REVIEWASK: At Pull request, where HQ offers the reader Send back, Merge stays the card's one press on, the way back being its quiet ask beside it; breaks: asking its Mate to change it stands as a second press on and sends the Draft back at a press", () => {
  const asks = (answer: Parameters<typeof cardFrom>[0]) => cardFrom(answer, "dana").presses;
  const sendBack = ["review", "merge", "drop", "send-back"] as const;
  expect([
    asks({
      ...standingLiterals.mergeableAuthor,
      may: sendBack,
      next: { who: ["dana"], move: "merge" },
    }),
    asks({ ...standingLiterals.githubWaitChecks, may: ["review", "drop", "send-back"] }),
    asks({ ...standingLiterals.mergingClaimed, may: ["review", "send-back"] }),
    asks({ ...standingLiterals.mergeableAuthor, next: { who: ["dana"], move: "merge" } }),
  ]).toEqual([["merge"], [], [], ["merge"]]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |       tagUrl: pullRequest.url, →       tagUrl: undefined,
it("WSA-PR-LINK: An accepted change's pull request row opens its page on GitHub, the url HQ gives with its number; breaks: the card names #N and nothing opens it", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 12,
      step: hq("checked"),
      record: { acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" } },
      check: [{ name: "Preview", state: "done" }],
      merger: { kind: "person", person: dana },
      pullRequest: openedPullRequest({ number: 58, state: "open", url: prUrl }),
    },
  );
  if (process === null) throw new Error("no moment");
  const row = processSteps(process, reader(dana)).steps.find(
    (item) => item.kind === "step" && item.key === "pull-request",
  );
  expect(row?.kind === "step" ? [row.tag, row.tagUrl] : null).toEqual(["#58", prUrl]);
});

/** A change across two repositories as its detail reads, eval2 landed on GitHub outside Mate. */
const outsideMerged = (
  answer: Parameters<typeof navigationStandingLiteral>[2],
  tst123: { readonly mergedSha: string | null; readonly landedOutside?: boolean },
) => {
  const change = {
    ...navigationStandingLiteral(28, "Greeting", answer),
    repos: [
      { repo: "eval2", mergedSha: "a".repeat(40), landedOutside: true },
      { repo: "tst123", ...tst123 },
    ],
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = workStep(namedWorkRow(change), standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: true, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses: ["merge"] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  return processSteps(process, reader(dana)).steps.map((item) => [
    item.key,
    "remark" in item ? item.remark : undefined,
    item.kind === "step" ? item.actor : undefined,
  ]);
};

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |             mergedSha == null →             mergedSha === undefined
it("WSA-OUTSIDELEFT: An open change one of whose repositories was merged on GitHub outside Mate names on its Merge step only the repositories left to merge, then the one merged on GitHub; breaks: the card says Merge eval2, then tst123 for a repository GitHub already merged", () => {
  expect(
    outsideMerged(standingLiterals.mergeableAuthor, { mergedSha: null }).find(
      ([key]) => key === "merge",
    )?.[1],
  ).toBe("tst123 · eval2 merged on GitHub");
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   if (!repos.some(({ merged }) => merged === "on GitHub")) return undefined; →   if (repos.some(({ merged }) => merged === "on GitHub")) return undefined;
it("WSA-MERGEDWHERE: A merged change whose home repository GitHub merged outside Mate and whose other one Mate merged says on In main who merged each, not GitHub for both; breaks: the card reads Merged · GitHub though Mate merged tst123", () => {
  expect(
    outsideMerged(standingLiterals.mergedInMate, {
      mergedSha: "b".repeat(40),
      landedOutside: false,
    }).find(([key]) => key === "in-main"),
  ).toEqual(["in-main", "eval2 merged on GitHub · tst123 merged in Mate", undefined]);
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |   if (ended.reason === "on GitHub") return { mergedOnGithub: true }; →   if (change.merge?.repos.some(({ via }) => via === "github") === true) return { mergedOnGithub: true };
it("WSA-MERGEDWHO: A merged change says on In main who merged it: the person whose Merge landed it, also where that Merge travelled through GitHub; GitHub only where it was merged there; nobody where a rule merged it; breaks: a change its reader merged in Mate reads Merged · GitHub", () => {
  const inMainBy = (answer: Parameters<typeof navigationStandingLiteral>[2]) => {
    const change = {
      ...navigationStandingLiteral(10, "Goal", answer),
      merge: {
        id: "merge-10",
        version: 1,
        state: "merged" as const,
        by: "dana",
        repos: [{ repo: "app", via: "github" as const, state: "merged" as const }],
      },
    };
    const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
    const step = workStep(namedWorkRow(change), standingReader);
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
    const inMain = processSteps(process, reader(dana)).steps.find(({ key }) => key === "in-main");
    return inMain?.kind === "step" ? inMain.actor?.name : undefined;
  };
  expect([
    inMainBy(standingLiterals.mergedInMate),
    inMainBy(standingLiterals.mergedOnGitHub),
    inMainBy(standingLiterals.mergedByRule),
  ]).toEqual(["You", "GitHub", undefined]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | return { ...process, accepting: true }; → return process;
it("WSA-ACCEPTING: A Draft one of whose Accepts was just pressed says so in its press's seat at once, running in place until HQ's record moves it on: Accepting… for Accept and for Accept and merge, Merging… for Merge now, unchecked; breaks: the card reads Needs you with Accept greyed for seconds after the press, or says Accepting, then Merge, then Merging for one press", () => {
  const seat = (press: string | undefined) =>
    cardSeen(acceptPressed(draft, press), reader(dana)).running;
  expect([seat("accept"), seat("accept-merge"), seat("force-merge"), seat(undefined)]).toEqual([
    "Accepting…",
    "Accepting…",
    "Merging…",
    undefined,
  ]);
});

/** A change merged a moment ago, HQ standing it with the next release as `release` says. */
const mergedNow = (release: "carried" | "pending" | "not-carried", over: object = {}) => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 23,
      step: hq("merged"),
      mergedAt: "2026-12-06T15:19:00Z",
      record: { work: { stands: { stage: false, release } } },
      check: [],
      merger: { kind: "person", person: dana },
      nextRelease: { release: { tag: "v0.1.5", inFlight: null, reason: null, carries: null } },
      ...over,
    },
  );
  if (process === null || process.at !== "merged") throw new Error("no merged moment");
  return process;
};

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | releaseUnread(work) && gateUnsaid(facts.releaseGate) → false
it("WSA-SEATSTAYS: Merged, a change's card holds its release's press while HQ reads what that release carries, dimmed until HQ says whose it is; once HQ has said, the reader has a live press or none; breaks: the press goes as the merge lands and comes back a moment later, so everything under it jumps twice, or a press nobody here can make stands dimmed for good", () => {
  const ada = { id: "ada", name: "Ada K.", you: false };
  const seat = (
    releaseGate: MergedGateState | undefined,
    over: object = {},
    release: "carried" | "pending" | "not-carried" = "pending",
  ) => {
    const card = cardSeen(
      mergedNow(release, over),
      reader(dana),
      releaseGate === undefined ? {} : { releaseGate },
    );
    return card.held ?? card.presses.map(({ label }) => `[${label}]`).join(" ");
  };
  expect({
    unread: seat(undefined),
    offerBefore: seat(undefined, {
      nextRelease: { release: { tag: null, inFlight: null, reason: null, carries: null } },
    }),
    reading: seat({ g: "reading", runs: "v0.1.4", yours: true }),
    readingTheirs: seat({ g: "reading", runs: "v0.1.4", yours: false }),
    before: seat({ g: "released", version: "v0.1.4", count: 1, at: null }),
    nothing: seat({ g: "nothing", runs: "v0.1.4" }),
    ready: seat(readyGate(1, "v0.1.5")),
    theirs: seat({ g: "noRelease", count: 1, runs: "v0.1.4", says: null, releasers: [ada] }),
    noReleaser: seat({ g: "noReleaser", count: 1, runs: "v0.1.4" }),
    hidden: seat({ g: "hidden", count: 1 }),
    saidNotCarried: seat({ g: "nothing", runs: "v0.1.4" }, {}, "not-carried"),
    saidNoGate: seat(undefined, {}, "carried"),
    noOffer: seat(undefined, { nextRelease: undefined }),
    outside: seat({ g: "outside" }),
    design: seat(undefined, { design: true }),
  }).toEqual({
    unread: "Review release…",
    offerBefore: "Review release…",
    reading: "[Review release…]",
    readingTheirs: "",
    before: "Review release…",
    nothing: "Review release…",
    ready: "[Review release…]",
    theirs: "",
    noReleaser: "",
    hidden: "",
    saidNotCarried: "",
    saidNoGate: "",
    noOffer: "",
    outside: "",
    design: "",
  });
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | if (release.inFlight == null) return stands === "pending" ? "unread" : false; → if (release.inFlight == null) return false;
it("WSA-RELEASESTEP: Merged, a change's sheet holds the step of its release from the merge on, naming no version until HQ has read what that release carries; breaks: the step arrives a moment after the merge and pushes the description and the files down", () => {
  const last = (release: "carried" | "pending" | "not-carried") => {
    const step = processSteps(mergedNow(release), reader(dana), { sheet: true }).steps.at(-1);
    return step?.kind === "link" ? step.title : step?.key;
  };
  expect([last("pending"), last("carried"), last("not-carried")]).toEqual([
    "Not live yet",
    "In v0.1.5",
    "in-main",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | ? stands === "pending" → ? false
it("WSA-PENDINGCARRIES: A merged change reads the release in flight as its own where HQ's record stands it pending and the release names no changes, or names it, and offers See progress there; one the release leaves out stays merged; breaks: card #3 says Merged and offers Review release while its release runs", () => {
  const card = (carries: ReadonlyArray<string> | null) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: { work: { stands: { stage: true, release: "pending" } } },
        check: [],
        merger: { kind: "person", person: dana },
        nextRelease: { release: { tag: "v0.1.5", inFlight: "v0.1.5", reason: null, carries } },
      },
    );
    if (process === null || process.at !== "merged") throw new Error("no merged moment");
    const drawn = cardSeen(process, reader(dana));
    return [process.release?.state, drawn.presses.map(({ label }) => label)];
  };
  expect(card(null)).toEqual(["running", ["Open release"]]);
  expect(card(["c:23"])).toEqual(["running", ["Open release"]]);
  expect(card(["c:26"])[0]).not.toBe("running");
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | const REVIEW_RELEASE = "Review release…"; → const REVIEW_RELEASE = "Release";
it("WSA-RELEASEVERB: A merged change's card names its way out by what the press opens: Review release… where Production stands, Put live… for the first release; breaks: the card's press says Release and only opens the release's sheet, or offers the first release by another verb than the Release card's Put live", () => {
  const presses = (noProduction: boolean) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: {},
        check: [],
        merger: { kind: "person", person: dana },
        nextRelease: {
          release: {
            tag: "v0.1.5",
            inFlight: null,
            reason: noProduction ? "first-setup" : null,
            carries: ["c:23"],
          },
        },
      },
    );
    if (process === null) throw new Error("no moment");
    return cardSeen(process, reader(dana), {
      releaseGate: noProduction ? noProductionGate(1) : readyGate(1, "v0.1.5"),
    }).presses.map(({ label }) => label);
  };
  expect([presses(false), presses(true)]).toEqual([["Review release…"], ["Put live…"]]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | : { moves: true }; → : {};
it("WSA-MAINBUILDS: A merged change its Mate's main does not run yet turns main's own stop and says no words beside its press, and one main did not build says so; breaks: a line about main stands beside the release for minutes, or Production's stop turns with no release on its way", () => {
  const seen = (main: "building" | "failed" | undefined) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: {},
        check: [],
        merger: { kind: "person", person: dana },
        nextRelease: {
          release: { tag: "v0.1.5", inFlight: null, reason: null, carries: ["c:23"] },
        },
      },
    );
    if (process === null) throw new Error("no moment");
    const card = cardSeen(process, reader(dana), {
      releaseGate: readyGate(1, "v0.1.5"),
      links: { kind: "copy", place: "draft", parts: [], ...(main === undefined ? {} : { main }) },
    });
    return [card.moves, card.toward, card.says, card.wrong];
  };
  expect([seen("building"), seen("failed"), seen(undefined)]).toEqual([
    [true, undefined, undefined, undefined],
    [false, undefined, undefined, "Main didn’t build"],
    [false, undefined, undefined, undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | case "unknown": → case "noRelease":
it("WSA-RELEASEOFFER: A merged change's card offers Release only to a reader HQ's release offer lets release, and tells anyone else who can as the Release card's line does; unread, it offers none; breaks: the card under the chat offers Release to a reader HQ refuses, beside a Release card that says who can", () => {
  const ada = { id: "ada", name: "Ada K.", you: false };
  const drawn = (releaseGate: MergedGateState | undefined) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: hq("merged"),
        mergedAt: "2026-12-06T15:19:00Z",
        record: {},
        check: [],
        merger: { kind: "person", person: dana },
        nextRelease: {
          release: { tag: "v0.1.5", inFlight: null, reason: null, carries: ["c:23"] },
        },
      },
    );
    if (process === null) throw new Error("no moment");
    const card = cardSeen(process, reader(dana), releaseGate === undefined ? {} : { releaseGate });
    return [card.presses.map(({ label }) => label), card.says];
  };
  expect(drawn(readyGate(1, "v0.1.5"))).toEqual([["Review release…"], undefined]);
  expect(drawn({ g: "noRelease", count: 1, says: null, releasers: [ada], runs: "v0.1.4" })).toEqual(
    [[], "Ada K. can release"],
  );
  expect(drawn(noProductionGate(1, { kind: "theirs", releasers: [ada] }))).toEqual([
    [],
    "Ada K. can put it live",
  ]);
  expect(drawn(undefined)).toEqual([[], "Not live yet"]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | else if (runs) press = → else if (false) press =
it("WSA-SEATAHEAD: Before any Draft and while the accepted version builds nothing is the reader's to press and no press stands; breaks: a dimmed Accept or Merge invites a press that does nothing", () => {
  const facts = {};
  const making: WorkProcess = { process: "work", mate: lark, owner: dana, at: "building" };
  const checking: WorkProcess = {
    offered: offers([], acceptingPreviewBuild),
    process: "work",
    mate: lark,
    owner: dana,
    maySendBack: true,
    step: hq("checked", "checking", { tone: "busy" }),
    at: "checking",
    accepted: { by: dana, at: "2026-12-06T16:39:00Z" },
    check: [{ name: "web", state: "running" }],
  };
  const seen = (process: WorkProcess) => {
    const card = cardSeen(process, reader(dana), facts);
    return [card.running, card.runs, card.presses.map(({ act }) => act)];
  };
  expect([seen(making), seen(checking)]).toEqual([
    [undefined, undefined, []],
    [undefined, "Checking", []],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | pressing === "Merging…" ? (2 as const) : (1 as const) → 1 as const
it("WSA-MOVING: A pressed Accept draws the card's path on to In review and a pressed Merge on to Merged while each runs in its seat, and a release on its way draws it on to Live; a card nothing moves draws none; breaks: the press only dims and nothing says where it goes for the seconds until HQ's record moves", () => {
  const facts = {};
  const checked: WorkProcess = {
    offered: offers(["merge"]),
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("checked", "accepted by Dana", { waits: true }),
    at: "checked",
    accepted: { by: dana, at: "2026-12-06T16:31:00Z" },
    merger: { kind: "person", person: dana },
    mayMerge: true,
  };
  const merged = (state: "ready" | "running"): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("merged", "in main"),
    at: "merged",
    release: { tag: "v0.2.1", state },
  });
  const toward = (process: WorkProcess) => cardSeen(process, reader(dana), facts).toward;
  expect([
    toward(acceptPressed(draft, "accept")),
    toward(mergePressed(checked, "merge")),
    toward(merged("running")),
    toward(draft),
    toward(merged("ready")),
  ]).toEqual([1, 2, 3, undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts |   if (work.stage === "failed") return { is: "stage-failed" }; →   if (work.stage === "failed" && work.release === undefined) return { is: "stage-failed" };
it("WSA-MERGEDWAYS: A merged change says first what stopped on its way, Stage before its release, then how it goes out: by its release, with the setup it changes, or outside Production; a release that runs is said over both; breaks: a change Stage never built reads as if it goes live next", () => {
  const merged = (more: Partial<Extract<WorkProcess, { at: "merged" }>>): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("merged", "in main"),
    at: "merged",
    ...more,
  });
  const told = (more: Partial<Extract<WorkProcess, { at: "merged" }>>) => {
    const { is, wrong, says, presses } = cardSeen(merged(more), reader(dana), {
      releaseGate: readyGate(1, "v0.2.1"),
    });
    return [is, wrong ?? says, presses.map(({ label }) => label).join()];
  };
  const failed = { tag: "v0.2.1", state: "failed" } as const;
  expect([
    told({ stage: "failed", release: failed }),
    told({ release: failed }),
    told({ stage: "failed", release: { tag: "v0.2.1", state: "running" } })[0],
    told({ setup: true })[0],
    told({ outsideProduction: true, release: failed })[0],
  ]).toEqual([
    ["stage-failed", "Stage didn’t build", "Review release…"],
    ["release-failed", "v0.2.1 didn’t go live", "Review release…"],
    "releasing",
    "merged-setup",
    "goes-out-elsewhere",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | appProduction === "moved" ? LINK_WORDS.movedWhy : LINK_WORDS.outsideWhy → LINK_WORDS.outsideWhy
it("WSA-PRODMOVED: A merged change of an application whose Production another organization has says so on its card and at its Production stop; breaks: it tells people to go live with a deploy of their own to a project they lost", () => {
  const merged: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("merged", "in main"),
    at: "merged",
    outsideProduction: true,
  };
  const facts = { number: 31, app: "Shop", appProduction: "moved" } as const;
  const tip = phaseTips(merged, 2, facts, []).find(({ name }) => name === "Production");
  expect([cardSeen(merged, reader(dana), facts).says, tip?.head, tip?.line]).toEqual([
    "Production moved away",
    "Production moved away.",
    "Production moved to another organization. Nothing goes live there from here.",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts |     return work.part === undefined ? { is: "not-started" } : { is: "piece", part: work.part }; →     return { is: "not-started" };
it("WSA-PIECE: Before its Draft a piece of work says it is not started, or its builder's part and that part's check on its place; breaks: a crew's piece reads as nobody's while its builder works", () => {
  const planned = { process: "work", mate: lark, owner: dana, step: hq("making"), at: "planning" };
  const part = (check: "waiting" | "failed") =>
    ({ ...planned, part: { builder: lark, place: "appdev", check } }) as WorkProcess;
  const seen = (process: WorkProcess) => {
    const { is, wrong, says } = cardSeen(process, reader(dana));
    return [is, wrong ?? says];
  };
  expect([seen(planned as WorkProcess), seen(part("waiting")), seen(part("failed"))]).toEqual([
    ["not-started", "Not started yet"],
    ["piece", "Lark is building it"],
    ["piece", "Its check on appdev failed"],
  ]);
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | isRecipeChange(change) && change.title?.startsWith(DESIGN_CHANGE_TITLE) === true → isRecipeChange(change) && change.title === DESIGN_CHANGE_TITLE
it("WSA-DESIGNCHANGE: A change that merges a design alone speaks of the design at every stop, never of setup files or of Production, ends its way at main also once a release took it along, and its Merge promises Production nothing; breaks: a person who pressed Merge on a drawing reads that HQ checks setup files and that Production starts with it", () => {
  const told = (
    production: "none" | "stands",
    moment: "judged" | "merge" | "merged" | "released",
    title = `${DESIGN_CHANGE_TITLE}Checkout`,
  ) => {
    const over = moment === "merged" || moment === "released";
    const change = {
      ...navigationStandingLiteral(
        31,
        title,
        over ? standingLiterals.mergedByRule : standingLiterals.mergeWaitsSetup,
      ),
      repos: [{ repo: RECIPE_REPO, hasHead: true }],
      ...(over
        ? {}
        : {
            standing: { draft: null, change: { kind: "mergeable" as const } },
            next:
              moment === "judged"
                ? ({ who: null, move: "wait-core" } as const)
                : ({ who: ["dana"], move: "merge" } as const),
            may: moment === "merge" ? (["merge"] as const) : [],
          }),
      said: {
        ...handOffers(...(moment === "merge" ? (["merge"] as const) : [])),
        now: {
          ...now,
          ...(over
            ? { word: "merged", label: "Merged", line: "The setup files are in the merged code." }
            : moment === "judged"
              ? {
                  word: "judging",
                  label: "Checking setup",
                  line: "The setup files are checked before they merge.",
                }
              : {
                  word: "setup-mergeable",
                  label: "Ready to merge",
                  line: "This setup needs someone to merge it.",
                }),
        },
        facts: { side: "setup" },
      },
      work: {
        key: "c:31",
        title,
        stands: null,
        state:
          moment === "released"
            ? ("live" as const)
            : moment === "merged"
              ? ("merged" as const)
              : ("checked" as const),
        reach: { production: true },
      },
    };
    const who = { mateName: "Opal", userId: "dana", person: () => "Dana" };
    const step = workStep(namedWorkRow(change), who);
    const people = changeWorkPeople(
      change,
      { accept: false, merge: moment === "merge", waits: step.waits },
      who,
    );
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: moment === "merge" ? ["merge"] : [] },
      { ...who, mate: lark },
    );
    if (process === null) throw new Error("no moment");
    const facts = { number: 31, app: "Shop", appProduction: production };
    const { stop, last } = changeCard(process, reader(people.reader), facts);
    const { says, wrong, presses } = cardSeen(process, reader(people.reader), facts);
    const tips = phaseTips(process, 1, facts, presses);
    const words = JSON.stringify([step.word, step.explain, says, wrong, presses, tips]);
    return [stop <= last, last, /setup|Production/iu.test(words)];
  };
  const moments = (["judged", "merge", "merged", "released"] as const).flatMap((moment) =>
    (["none", "stands"] as const).map((production) => told(production, moment)),
  );
  expect(moments).toEqual(moments.map(() => [true, 2, false]));
  expect(told("none", "judged", "Add a cache")).toEqual([true, 3, true]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | said === undefined || said.moving → said === undefined
it("WSA-UPNEXTWHY: A task's folded row in the chat says HQ's word for why its Mate has not begun it, with the reason under it only where it will not go on by itself; with no such answer, or held by a crew, it says what it said before; breaks: the chat says Up next of a task that will never start, or a crew's name gives way to it", () => {
  const stands = {
    word: "not-begun",
    label: "Not begun",
    line: "Lark could not begin it: sign in again.",
    tone: "danger" as const,
    moving: false,
    since: null,
    seen: null,
  };
  const crew = { kind: "up-next", crew: "Signup", after: null } as const;
  const said = (...on: [Parameters<typeof upNextWork>[1], Parameters<typeof upNextWork>[2]?]) => {
    const { word, reason } = upNextWork("Pot size", ...on);
    return [word, reason];
  };
  expect({
    failed: said(null, stands),
    quiet: said(null, { ...stands, tone: "warning" }),
    moving: said(null, { ...stands, label: "Waits for an update", moving: true }),
    unsaid: said(null),
    crew: said(crew, stands),
  }).toEqual({
    failed: ["Not begun", { line: stands.line, failed: true }],
    quiet: ["Not begun", { line: stands.line, failed: false }],
    moving: ["Waits for an update", null],
    unsaid: ["Up next", null],
    crew: ["Up next for Signup", null],
  });
});
