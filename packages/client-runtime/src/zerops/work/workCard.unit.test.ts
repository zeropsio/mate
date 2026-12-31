import { CLASHES_WITH_MAIN, type HqChangeNext } from "@t3tools/shared/hqChanges";
import { DESIGN_CHANGE_TITLE } from "@t3tools/shared/hqRecipe";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";

import {
  processSteps,
  type ProcessHold,
  type ProcessMate,
  type ProcessPerson,
  type ProcessReader,
  type ProcessWorkStep,
  type WorkProcess,
} from "./processSteps.ts";
import { draftOfCopy, type MateWorkLine } from "../mateWork.ts";
import {
  cutoverPreviewBuild,
  cutoverChangeLiterals,
  failedDraftTold,
  navigationStandingLiteral,
  overviewStandingLiterals,
  standingLiterals,
} from "../standingLiterals.ts";
import {
  workMoment,
  draftlessWorkCards,
  openedPullRequest,
  previewCheckSteps,
  cardStanding,
  workHold,
  mergePressed,
  nextReleaseSaid,
  acceptPressed,
  changeWorkPeople,
  draftAccepts,
  type WorkChangeFacts,
  type WorkChangeRecord,
  previewCheck,
  upNextWork,
} from "./workCard.ts";
import { changeCard, cardRun, phaseTips, sheetSendsBack, type CardFacts } from "./changeCard.ts";
import { pressRoute, sheetFootPresses } from "./actPresses.ts";
import { draftlessName } from "./workTitle.ts";
import { changeWorkProcess, changeBeingChanged, type ChangeWorkRecord } from "./changeWork.ts";
import { changeWorkStep } from "./workStep.ts";
import { PROCESS_STEP_WORDS } from "../phaseWords.ts";
import { acceptingPreviewBuild } from "../__fixtures__/acceptingPreviewBuild.ts";
import { changeCardLinks } from "../changeSites.ts";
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
    mergeNow: card.mergeNow?.label,
    reply: card.reply === "free",
    mayStop: card.mayStop,
    links: card.links,
    run: cardRun(card),
  };
};

const CLASHES = "Clashes with merged code";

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

// witness: packages/client-runtime/src/zerops/work/workCard.ts | if (!failed && act !== "ask-to-fix" && step.cell !== "C10-not-yet") → if (true)
it("WSA125: An accepted change HQ says no longer builds on main stops at its failed check and is its author's step, with HQ's Work ask as the press, on its card, its folded row and its steps alike; breaks: a check reads running forever with Stop while HQ asks the author to have the Mate fix it", () => {
  const cases = [
    {
      ask: "fix" as const,
      word: "Doesn’t build on today’s merged code",
      press: "Ask Opal to fix it",
      check: "failed",
    },
    {
      ask: null,
      word: "Doesn’t build on today’s merged code",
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
    const row = cardSeen(process, reader(dana));
    const steps = processSteps(process, reader(dana)).steps;
    const checkStep = steps.find((item) => item.key === "check");
    expect({
      word: cardStanding(process).word,
      press: row.presses[0]?.label,
      check: checkStep?.kind === "step" ? checkStep.mark : undefined,
      stop: steps.some(
        (item) => item.kind === "step" && item.presses.some((step) => step.act === "stop-check"),
      ),
    }).toEqual({ word, press, check, stop: false });
  }
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const stop = WORK_PHASE[step.state]; →   const stop = step.tone === "busy" && step.state === "making" ? 2 : WORK_PHASE[step.state];
it("WSA163: An accepted Draft whose HQ Work state is still making stands In progress on its card while its check runs, at the stop HQ's Work state lights, as its Board row does; breaks: the card reads In review over a Board row that stands in In progress", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 23,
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts | const checking = checkRuns || change.check.some((part) => part.state === "running"); → const checking = change.check.some((part) => part.state !== "done");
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | work.mayStop === true → work.mayStop !== false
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
  const checked = (checkRuns: boolean, cell?: "C2") => ({
    number: 23,
    step: hq("checked", "", { waits: !checkRuns, ...(cell === undefined ? {} : { cell }) }),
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
    const process = workMoment({ mate: lark, owner: dana, crew: frameCrew }, checked(checkRuns));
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
    word: "Feature crew is working on it",
    waits: false,
    merges: false,
    tells: true,
    asks: false,
  };
  expect([seen(false, atWork), seen(true, atWork)]).toEqual([
    { at: "checked", ...crewWorks },
    { at: "checking", ...crewWorks },
  ]);
  expect([seen(false, crew), seen(true, crew).at]).toEqual([
    { at: "checked", word: undefined, waits: true, merges: true, tells: false, asks: true },
    "checking",
  ]);
  expect(workMoment({ mate: lark, owner: dana, crew: atWork }, checked(true, "C2"))?.at).toBe(
    "checking",
  );
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (reader.asks === false || work.crew?.run !== undefined) return undefined; → if (work.crew?.run !== undefined) return undefined;
it("WSA207: A reader who cannot ask the work's Mate is drawn no Ask press, on its card or on its steps; breaks: a merger reviewing an automated Mate's Draft reads Ask Lark to change it, and pressing it does nothing", () => {
  const process = workMoment(
    { mate: lark, owner: dana },
    {
      number: 7,
      step: hq("making", "ready to accept", { waits: true }),
      check: [],
      merger: { kind: "person", person: dana },
      accepts: draftAccepts(["accept"], {}),
      maySendBack: true,
    },
  );
  if (process === null) throw new Error("no moment");
  const asks = (who: ProcessReader) => {
    const card = cardSeen(process, who);
    const steps = processSteps(process, who).steps;
    return [
      card.reply,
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |       if (checkRuns && !repairing && change.hold === undefined && !merging) →       if (false)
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts | ({ name: partName(hostname), state }) → ({ name: hostname, state })
it("WSA177: A running Preview check names each part as people read it, its stage hostname without the trailing stage, counted, where the build has several; one part reads Checking alone; breaks: the card reads Checking: appstage · 1 of 1, or a one-repository change reads Checking: app, a service's name where the person reads the Preview", () => {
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
        selection: steps.map(({ part }) => ({ repo: "shop", part })),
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
    const run = cardSeen(process, reader(dana)).run;
    return run?.steps[run.at];
  };
  expect([
    runOf([{ part: "appstage", phase: "build", state: "started" }]),
    runOf([
      { part: "apistage", phase: "deploy", state: "passed" },
      { part: "webstage", phase: "build", state: "started" },
    ]),
  ]).toEqual(["Checking", "Checking 1 of 2 · api and web"]);
});

const buildingParts = (): WorkProcess => ({
  process: "work",
  mate: lark,
  owner: dana,
  step: hq("making", "checking", { tone: "busy" }),
  at: "checking",
  accepted: { by: dana },
  check: [
    { name: "api", state: "done" },
    { name: "web", state: "running" },
  ],
  checkFrom: "2026-12-06T16:20:00Z",
});

const tile = (name: string) => ({
  key: `${name}stage`,
  name,
  mark: "unknown" as const,
  changed: true,
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | facts.links?.parts.some((part) => part.name === name) === → facts.links?.parts.some(() => true) ===
it("WSA-NAMEDBUILD: A build of several parts counts them alone where a tile stands for every part it builds, and names them where one has none; breaks: the progress repeats api and web under the api and web tiles, or counts parts nothing names", () => {
  const stepOf = (links?: ReadonlyArray<ReturnType<typeof tile>>) =>
    cardSeen(
      buildingParts(),
      reader(dana),
      links === undefined
        ? {}
        : {
            links: { kind: "building" as const, place: "preview" as const, parts: links },
          },
    ).run?.steps[1];
  expect([stepOf([tile("api"), tile("web")]), stepOf([tile("web")]), stepOf()]).toEqual([
    "Checking 2 of 2",
    "Checking 2 of 2 · api and web",
    "Checking 2 of 2 · api and web",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |       if (checkRuns && !repairing && change.hold === undefined && !merging) →       if (checkRuns && change.hold === undefined && !merging)
it("WSA-NEWERNOTICKS: A repair its Mate makes under the Accept HQ keeps stays where HQ stands the change, with a Preview build still open or a hold on it, its Check never ticked; breaks: the card falls back to Draft, or the steps keep Checked ticked, while the repair is made", () => {
  const at = (record: WorkChangeRecord, hold?: { readonly word: string }) =>
    workMoment(
      { mate: lark, owner: dana },
      {
        number: 39,
        changing: true,
        step: hq("checked", "", { cell: "D10" }),
        record: {
          acceptedVersion: { acceptedAt: "2026-12-19T22:10:00Z" },
          standing: { change: { kind: "newer-work" } },
          ...record,
        },
        check: previewCheck(record.previewBuild),
        merger: { kind: "person", person: dana },
        ...(hold === undefined
          ? {}
          : { hold: { ...hold, failed: false, who: { kind: "mate" as const } } }),
      },
    );
  const seen = (process: ReturnType<typeof at>) =>
    process === null
      ? null
      : [
          process.at,
          processSteps(process, reader(dana)).steps.some(
            (row) => row.kind === "step" && row.key === "check" && row.mark === "done",
          ),
        ];
  expect([
    seen(
      at({
        previewBuild: {
          id: "b",
          number: 39,
          repos: [{ repo: "shop", head: "a".repeat(40) }],
          origin: "accept",
          at: "2026-12-19T22:10:00Z",
          state: "building",
        },
      }),
    ),
    seen(at({}, { word: "waits for Lark" })),
  ]).toEqual([
    ["checked", false],
    ["checked", false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (open && build.selection === undefined && parts.size > 0) →   if (false && build.selection === undefined && parts.size > 0)
it("WSA-CHECKSETKNOWN: A running Preview check counts its parts only where its Mate stated them before it began, those not reached yet waiting; one whose parts arrive as the build reaches them is the Preview alone; breaks: the Board row and the sheet read Checking 1 of 3, then 4 of 5, the total growing while it counts", () => {
  const build = (selection?: ReadonlyArray<string>) =>
    ({
      id: "b",
      number: 7,
      repos: [{ repo: "shop", head: "a".repeat(40) }],
      origin: "accept",
      at: "2026-12-09T21:45:16Z",
      state: "building",
      steps: [{ part: "apistage", phase: "build", state: "started" }],
      ...(selection === undefined
        ? {}
        : { selection: selection.map((part) => ({ repo: "shop", part })) }),
    }) as const;
  expect([previewCheck(build()), previewCheck(build(["apistage", "webstage"]))]).toEqual([
    [{ name: "Preview", state: "running" }],
    [
      { name: "api", state: "running" },
      { name: "web", state: "queued" },
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ...(open && build.wait === "unavailable" →     ...(false && build.wait === "unavailable"
it("WSA-CHECKRETRY: A Preview build whose Mate waits to try again, as a preview did not answer, says so and when, with no meter filling; one that builds says it checks; breaks: a build nothing runs for reads Checking for twenty minutes, its bar filling as if it built", () => {
  const runOf = (wait: { readonly wait?: "unavailable"; readonly retryAt?: string }) => {
    const record: WorkChangeRecord = {
      acceptedVersion: { acceptedAt: "2026-12-09T21:45:16Z" },
      previewBuild: {
        id: "b",
        number: 7,
        repos: [{ repo: "shop", head: "a".repeat(40) }],
        origin: "accept",
        at: "2026-12-09T21:45:16Z",
        state: "building",
        steps: [{ part: "pressstage", phase: "build", state: "started" }],
        ...wait,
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
    const card = cardSeen(process, reader(dana));
    return { steps: card.run?.steps, meter: card.run?.meter };
  };
  expect([
    runOf({ wait: "unavailable", retryAt: "2026-12-09T22:07:00Z" }),
    runOf({ wait: "unavailable" }),
    runOf({}),
  ]).toEqual([
    { steps: ["A preview didn’t answer · Lark tries again at 22:07"], meter: false },
    { steps: ["A preview didn’t answer"], meter: false },
    { steps: ["Checking"], meter: false },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | const merges = work.step.cell === "C2"; → const merges = false;
it("WSA-THENMERGES: A Preview build that an Accept and merge or an Update and merge started says the merge that follows on each step; one with no merge after it says none; breaks: Accept and merge reads Checking and the person cannot tell it merges on its own", () => {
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
        selection: steps.map(({ part }) => ({ repo: "shop", part })),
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
    const run = cardSeen(process, reader(dana)).run;
    return run?.steps[run.at];
  };
  const one = [{ part: "appstage", phase: "build", state: "started" }] as const;
  const two = [
    { part: "apistage", phase: "deploy", state: "passed" },
    { part: "webstage", phase: "build", state: "started" },
  ] as const;
  expect([runOf("C2", one), runOf("C2", two), runOf("C1", one)]).toEqual([
    "Checking, then merges",
    "Checking, then merges · api and web",
    "Checking",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const mergeFollows = change.step.cell === "C2"; →   const mergeFollows = false;
it("WSA-MERGEFOLLOWS: While the build an Accept and merge started runs, its card and its sheet offer no way back even where HQ offers Send back; a plain Accept's build keeps the one way back on its card, beside the check it runs, and on its sheet, which draws no step of the reader's while the check runs, Send back; breaks: the person accepts and merges and the card still asks them whether to send it back, or a check that runs leaves nothing to say to its Mate", () => {
  const asks = (cell: "C1" | "C2") => {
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
        selection: [{ repo: "shop", part: "appstage" }],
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
        maySendBack: true,
      },
    );
    if (process === null) throw new Error("no moment");
    const { presses, reply, runs } = cardSeen(process, reader(dana));
    return [presses.length, runs, reply, sheetSendsBack(process, reader(dana))];
  };
  expect([asks("C2"), asks("C1")]).toEqual([
    [0, "Checking, then merges", false, false],
    [0, "Checking", true, true],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |     : "held"; →     : undefined;
it("WSA-ASKHELD: The ask to change it keeps its place beside the press from the request to the merge, held while its Mate makes it or changes it and from its author's press on while it checks to merge by itself, never for another, pressable on a ready Draft, while its check runs and once it passed, and gone beside the press that asks for its fix and once merged; breaks: the ask comes and goes from step to step, and the press beside it changes its size under a finger", () => {
  const work = { process: "work", mate: lark, owner: dana } as const;
  const ready = {
    ...draft,
    maySendBack: true,
    accepts: draftAccepts(["accept"], {}),
  } as WorkProcess;
  const checked: WorkProcess = {
    ...work,
    step: hq("checked", "ready to merge", { waits: true }),
    at: "checked",
    accepted: { by: dana, at: "2026-12-06T16:31:00Z" },
    checkParts: 1,
    merger: { kind: "person", person: dana },
    mayMerge: true,
    maySendBack: true,
  };
  const checking = {
    ...work,
    step: hq("checked", "checking", { tone: "busy" }),
    at: "checking",
    accepted: { by: dana, at: "2026-12-06T16:31:00Z" },
    check: [{ name: "app", state: "running" }],
  } as const satisfies WorkProcess;
  const moments: Readonly<Record<string, WorkProcess>> = {
    making: { ...work, at: "building" },
    ready,
    changing: { ...ready, changing: true } as WorkProcess,
    checking: { ...checking, maySendBack: true },
    mergesPressed: acceptPressed(ready, "accept-merge"),
    mergesItself: checking,
    another: { ...checking, owner: { ...dana, id: "ben" }, mayStop: true },
    checked,
    fix: {
      ...checked,
      hold: {
        word: "check didn’t pass",
        failed: true,
        who: { kind: "person", person: dana },
        press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" },
      },
    },
    merged: { ...work, step: hq("merged"), at: "merged", inMainAt: "2026-12-06T16:31:00Z" },
  };
  expect(
    Object.fromEntries(
      Object.entries(moments).map(([at, process]) => [at, changeCard(process, reader(dana)).reply]),
    ),
  ).toEqual({
    making: "held",
    ready: "free",
    changing: "held",
    checking: "free",
    mergesPressed: "held",
    mergesItself: "held",
    another: undefined,
    checked: "free",
    fix: undefined,
    merged: undefined,
  });
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const accepting = record.standing?.draft?.kind === "accepting"; →   const accepting = false;
it("WSA-NEWERACCEPTED: A newer Draft beside an accepted version, once accepted and merged, stands at its own check with the build's progress and the merge that follows, accepted at its build's start; breaks: the card stays at the Draft, its Accept dimmed beside \"changed it after you accepted\", while its Preview builds unseen", () => {
  const listed = navigationStandingLiteral(20, "Welcome", {
    standing: {
      draft: { kind: "accepting", reason: "building", note: "then merges" },
      change: { kind: "newer-work" },
    },
    may: ["review", "stop", "send-back"],
    asks: false,
  });
  if (listed.work === undefined) throw new Error("no Work");
  const change = {
    ...listed,
    work: { ...listed.work, state: "checked" as const },
    acceptedVersion: {
      number: 1,
      title: "Welcome",
      heads: { web: "a".repeat(40) },
      acceptedAt: "2026-01-15T08:15:00.000Z",
    },
    previewBuild: {
      id: "b2",
      number: 20,
      repos: [{ repo: "web", head: "b".repeat(40) }],
      origin: "accept",
      at: "2026-01-15T09:40:00.000Z",
      state: "building",
      steps: [{ part: "appstage", phase: "build", state: "started" }],
      selection: [{ repo: "web", part: "appstage" }],
    },
    authorUserId: "dana",
  } as const;
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses: ["review", "stop", "send-back"] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const card = cardSeen(process, reader(people.reader));
  expect([
    step.cell,
    process.at,
    process.at === "checking" ? process.accepted : undefined,
    card.run?.steps,
    card.presses.map(({ act }) => act),
  ]).toEqual(["C2", "checking", { at: "2026-01-15T09:40:00.000Z" }, ["Rechecks, then merges"], []]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   standing?.draft?.voidedAccept !== undefined || standing?.change?.kind === "newer-work"; →   standing?.change?.kind === "newer-work";
it("WSA-VOIDEDACCEPT: A Draft whose Accept a void ended says beside the Accept offered again that it changed after Accept, as one with new work since its accepted version does, and a Draft nobody accepted says nothing of it; breaks: a person's Accept and merge is gone with nothing said", () => {
  const names: Readonly<Record<string, string>> = { dana: "Dana", rhea: "Rhea" };
  const seen = (
    draft: { readonly kind: "ready"; readonly voidedAccept?: { readonly by: string } },
    userId: string,
    acceptedBy?: string,
  ) => {
    const listed = navigationStandingLiteral(21, "Cart", {
      standing: { draft, change: acceptedBy === undefined ? null : { kind: "newer-work" } },
      may: ["review", "accept", "send-back", "drop"],
      asks: true,
    });
    const change = {
      ...listed,
      authorUserId: "dana",
      ...(acceptedBy === undefined
        ? {}
        : {
            acceptedVersion: {
              number: 1,
              title: "Cart",
              heads: { web: "a".repeat(40) },
              acceptedAt: "2026-01-15T08:15:00.000Z",
              acceptedBy,
            },
          }),
    };
    const standingReader = { mateName: "Lark", userId, person: (id: string) => names[id] };
    const step = changeWorkStep(change, standingReader);
    const people = changeWorkPeople(
      change,
      { accept: true, merge: false, waits: step.waits },
      standingReader,
    );
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: ["review", "accept", "send-back"] },
      { ...standingReader, mate: lark },
    );
    if (process === null) throw new Error("no moment");
    return cardSeen(process, reader(people.reader)).says;
  };
  const voided = { kind: "ready", voidedAccept: { by: "dana" } } as const;
  expect([
    seen({ kind: "ready" }, "dana"),
    seen(voided, "dana"),
    seen({ kind: "ready" }, "dana", "rhea"),
  ]).toEqual([undefined, "Changed after Accept", "Changed after Accept"]);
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (change.standing?.change?.kind === "newer-work" && !kept) return running; →   if (false) return running;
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (step.cell === "C13" || step.cell === "C10-main-moved" || refusedPush) { →   if (step.cell === "C10-main-moved" || refusedPush) {
it("WSA119: A watcher whom HQ asks can repair GitHub, and anyone without the ask sees who can repair it", () => {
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
    { label: "watcher", asks: false, watching: true, waits: false, press: undefined },
    { label: "admin", asks: true, watching: true, waits: true, press: "Reconnect GitHub…" },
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts | also = holdPress(step.secondary, "secondary"), → also = undefined,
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
  ).toEqual([
    ["step", "accepted", "done", "15:02"],
    ["step", "check", "done", undefined],
    ["step", "in-main", "done", undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     change.check.length > 0 && change.check.every(({ state }) => state === "done"); →     change.check.length > 0;
it("WSA-MERGEDWAY: A merged or live change keeps the steps it took before main above In main, its Accept, its pull request and its check, the check only where every part of it passed; breaks: a change merged unchecked reads as checked once it merged", () => {
  const facts = {
    number: 9,
    record: { acceptedVersion: { acceptedAt: "2026-12-06T15:02:00Z" } },
    pullRequest: { number: 621, url: "https://github.com/example/app/pull/621" },
    merger: { kind: "person", person: dana },
  } as const;
  const keysOf = (process: WorkProcess | null) =>
    process === null ? null : processSteps(process, reader(dana)).steps.map(({ key }) => key);
  const passed = [{ name: "Preview", state: "done" }] as const;
  const failed = [{ name: "Preview", state: "failed" }] as const;
  expect(
    keysOf(workMoment({ mate: lark, owner: dana }, { ...facts, check: passed, step: hq("live") })),
  ).toEqual(["accepted", "pull-request", "check", "in-main", "live"]);
  expect(
    keysOf(
      workMoment({ mate: lark, owner: dana }, { ...facts, check: failed, step: hq("merged") }),
    ),
  ).toEqual(["accepted", "pull-request", "in-main"]);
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

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (hold.merge === true) → if (hold.merge !== true)
it("WSA-NOTMERGED: A change whose check passed and whose Merge did not land says on its card that it didn't merge and why, the repository HQ refused it in first where it touches several, never that its check failed; breaks: a Merge another landing raced to main reads \"The check failed: didn't merge\" on a change whose Preview passed", () => {
  const standingReader = { mateName: "Opal", userId: "dana", person: () => "Dana" };
  const card = (repos: ReadonlyArray<string>) => {
    const change = {
      ...navigationStandingLiteral(31, "Colours", standingLiterals.notMergedRefusedMerger),
      repos: repos.map((repo) => ({ repo, hasHead: true })),
      mergeRefusal: { reason: "main_moved", repo: repos.at(-1)! },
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
    const shown = cardSeen(process, reader(people.reader));
    return [shown.wrong, shown.reason, shown.short?.wrong];
  };
  expect([card(["web"]), card(["api", "web"])]).toEqual([
    ["Didn’t merge", "Didn’t merge. Other work merged while it was merging.", "Didn’t merge"],
    [
      "Didn’t merge in web",
      "web didn’t merge. Other work merged while it was merging.",
      "Didn’t merge in web",
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (hold?.told === true && hold.press === undefined && trouble !== undefined) → if (hold?.told === true && trouble !== undefined)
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
    return cardSeen(process, reader(dana)).presses.map(({ act }) => act);
  };
  expect([presses(dana), presses(rhea)]).toEqual([["ask-to-fix"], []]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |         ...(record.standing?.change?.kind === "rebuild-failed" || →         ...(record.standing?.change?.kind === "rebuilding" ||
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |         record.standing?.draft?.kind === "failed" →         record.standing?.draft?.kind === "ready"
it("WSA-KEPTFAILED: A Draft whose check failed under the Accept HQ keeps for its fix stands accepted, its Check failed, never Checked, then its Mate's Fix with no ask where HQ gives the Mate the repair, then Merge; breaks: the sheet shows Checked beside Check didn't pass, or offers to ask the Mate HQ already told", () => {
  const literal = navigationStandingLiteral(55, "Greeting", {
    ...failedDraftTold,
    next: { who: "mate", move: "describe" },
  });
  const change = {
    ...literal,
    authorUserId: "dana",
    work: {
      ...literal.work!,
      state: "checked" as const,
      // HQ asks nobody while the Mate still has the repair.
      ask: null,
      failed: ["preview" as const],
    },
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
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
      item.kind === "link" ? [] : item.presses.map(({ act }) => act),
    ]),
  ).toEqual([
    ["accepted", "done", ["what-changed"]],
    ["check", "failed", []],
    ["fix", "waiting", ["open-conversation"]],
    ["merge", "waiting", []],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     ask !== undefined && →     ask !== undefined && ask !== "fix" &&
it("WSA-REPAIRENDED: A Draft whose check failed and whose Mate's repair ended with nothing new, which HQ asks its author to have fixed, is the author's though HQ still says the Mate took its notice: its steps and its card offer Ask Lark to fix it; breaks: a repair that ended without success asks nobody, and the Draft stands failed for good", () => {
  const literal = navigationStandingLiteral(55, "Greeting", {
    ...failedDraftTold,
    next: { who: ["dana"], move: "accept" },
  });
  const change = {
    ...literal,
    authorUserId: "dana",
    work: {
      ...literal.work!,
      state: "checked" as const,
      ask: { kind: "fix" as const, since: "2026-01-15T08:15:00.000Z" },
      failed: ["preview" as const],
    },
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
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
  const card = cardSeen(process, reader(people.reader));
  expect([
    processSteps(process, reader(people.reader)).steps.map((item) => [
      item.key,
      item.kind === "step" ? item.mark : item.kind,
      item.kind === "link" ? [] : item.presses.map(({ act }) => act),
    ]),
    card.says,
    card.presses.map(({ act }) => act),
  ]).toEqual([
    [
      ["accepted", "done", ["what-changed"]],
      ["check", "failed", []],
      ["hold", "person", ["ask-to-fix"]],
      ["merge", "waiting", []],
    ],
    undefined,
    ["ask-to-fix"],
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
    const card = cardSeen(process, reader(people.reader));
    const { stop, tone, waits } = cardStanding(process);
    const accepts = (acts: ReadonlyArray<string>) =>
      acts.filter((act) => act === "accept-draft" || act === "accept-merge");
    return {
      working: card.working,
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

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |           ? { on: "finish" } →           ? undefined
it("WSA-WAITSFINISH: A Draft HQ stands not handed over, with no turn of its Mate known at work on it, reads that it waits for its Mate to finish it, In progress with nothing shown running, its Work step waiting and nothing to accept; a turn known at work on it reads that its Mate is changing it; breaks: a Draft whose Mate stopped short of handing it over says its Mate is changing it, spinning for good", () => {
  const change = {
    ...navigationStandingLiteral(19, "Add press", standingLiterals.working),
    authorUserId: "dana",
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: true, merge: false, waits: step.waits },
    standingReader,
  );
  const seen = (atWork: "changing" | null) => {
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: ["drop"] },
      { ...standingReader, mate: lark },
      { atWork },
    );
    if (process === null) throw new Error("no moment");
    const card = cardSeen(process, reader(people.reader));
    const { tone, pulse } = cardStanding(process);
    const work = processSteps(process, reader(people.reader)).steps.find(
      (item) => item.kind === "step" && item.key === "build",
    );
    return {
      line: card.says,
      working: card.working,
      tone,
      pulse,
      work: work?.kind === "step" ? work.mark : undefined,
      presses: card.presses.map(({ act }) => act),
    };
  };
  expect([seen(null), seen("changing")]).toEqual([
    {
      line: "Waits for Lark to finish it",
      working: false,
      tone: "busy",
      pulse: false,
      work: "waiting",
      presses: [],
    },
    {
      line: "Lark is changing it",
      working: true,
      tone: "busy",
      pulse: true,
      work: "running",
      presses: [],
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |         ? step.cell === "D1" || step.cell === "D10" →         ? step.cell === "D1"
it("WSA-NEWERFINISH: An accepted change whose Mate pushed a newer version it never handed over, with no turn of its Mate known at work on it, reads that it waits for its Mate to finish it with nothing shown running; a turn known at work on it reads that its Mate is changing it; breaks: a repair its Mate pushed and stopped short of handing over spins as being changed for good, and nobody learns whom it waits on", () => {
  const change = {
    ...navigationStandingLiteral(38, "Footer contacts", standingLiterals.newerWorkAuthorWorking),
    authorUserId: "dana",
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const seen = (atWork: "changing" | null) => {
    const { process } = changeWorkProcess(
      change,
      { step, people, presses: ["drop"] },
      { ...standingReader, mate: lark },
      { atWork },
    );
    if (process === null) throw new Error("no moment");
    const card = cardSeen(process, reader(people.reader));
    return { line: card.says, working: card.working };
  };
  expect([step.cell, seen(null), seen("changing")]).toEqual([
    "D10",
    { line: "Waits for Lark to finish it", working: false },
    { line: "Lark is changing it", working: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | .steps.some(holdsCardPresses) → .steps.some((step) => !holdsCardPresses(step))
it("WSA-ONEWAYBACK: Where HQ offers its reader Send back, a change's sheet stands one way back: on a ready Draft, Ask its Mate to change it on the reader's step and no Send back under it; on an accepted change that clashes with main and somebody else merges, which draws no step of the reader's, Send back under it; a reader who cannot ask its Mate keeps Send back alone; while its Mate repairs the clash neither stands; breaks: the sheet offers that ask and Send back side by side, leaves its reader with no way back, or takes the Accept back under the Mate's repair", () => {
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const seen = (answer: Parameters<typeof navigationStandingLiteral>[2], asks: boolean) => {
    const change = {
      ...navigationStandingLiteral(38, "Footer contacts", answer),
      authorUserId: "dana",
    };
    const step = changeWorkStep(change, standingReader);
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
    return [card.reply, foot.some(({ press }) => press === "send-back")];
  };
  const ready = {
    ...standingLiterals.readyAcceptFirst,
    may: ["accept", "send-back", "drop"],
  } as const;
  expect([
    seen(ready, true),
    seen(ready, false),
    seen(standingLiterals.conflictAuthor, true),
    seen(standingLiterals.conflictAuthor, false),
    seen({ ...standingLiterals.conflictAuthor, next: { who: "mate", move: "merge-main" } }, true),
  ]).toEqual([
    [true, false],
    [false, true],
    [true, true],
    [false, true],
    [false, false],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ? { ...process, merging: true, maySendBack: undefined } →     ? { ...process, merging: true }
it("WSA-MERGINGNOBACK: A checked change HQ offers Send back has the ask to change it on its card beside Merge, and its sheet no second way back; once its reader presses Merge, while it runs, neither offers it; breaks: a person who tried the Preview and wants it otherwise finds only Merge, or is offered a way back beside Merging, an outcome a change on its way into main cannot have", () => {
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const answer = {
    ...standingLiterals.mergeableAuthor,
    may: ["review", "merge", "drop", "send-back"],
    next: { who: ["dana"], move: "merge" },
  } as const;
  const change = {
    ...navigationStandingLiteral(38, "Footer contacts", answer),
    authorUserId: "dana",
  };
  const step = changeWorkStep(change, standingReader);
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

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | ...(work.at === "live" || facts.links?.kind === "none" → ...(work.at === "live" || now.is === "worked-on" || now.is === "unfinished" || facts.links?.kind === "none"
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("D12", {}, { ...writesWith(), readyDraft: true }); → return cell("D3", {}, { ...writesWith(), readyDraft: true });
it("WSA-MATEUPDATE: A ready Draft whose Accept HQ withholds until its Mate is updated (note needs a Mate update, HQ asking nobody) stands as needing a Mate update on its card and its mark, waits on nobody and offers no Accept, for its author and a colleague alike; one HQ offers Accept stands Ready to accept and waits on its author; breaks: the card or the pill says Ready to accept with Needs you while no Accept can be pressed", () => {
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
    const card = cardSeen(process, reader(who));
    const accept = card.presses.some(({ act }) => act === "accept-draft" || act === "accept-merge");
    const standing = cardStanding(process);
    return `${standing.word}, ${accept ? "accept" : "no accept"}, ${standing.waits ? "waits" : "nobody"}`;
  };
  const withheld: Parameters<typeof navigationStandingLiteral>[2] = {
    ...standingLiterals.readyNeedsMateUpdate,
    asks: false,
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
  const model = cardSeen(process, reader(people.reader));
  return {
    line: model.says,
    presses: model.presses.map(({ act }) => act),
    ...(model.asleep ? { rests: !model.moves } : {}),
  };
};

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (wait?.on === "resume") return { → if (wait?.on === "never") return {
it("WSA-WAITSRESUME: A ready Draft whose rework a usage limit paused waits until its Mate resumes, saying when where the limit says, with no Accept; breaks: a rework paused for hours offers its Draft's Accept, or reads as its Mate changing it while nothing runs", () => {
  expect([pausedCard(Date.parse("2026-12-06T19:00:00Z")), pausedCard(null)]).toEqual([
    { line: "Lark resumes at 19:00", presses: [], rests: true },
    { line: "Lark resumes soon", presses: [], rests: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | who: { face: at.mate, at: "asleep" }, → who: { face: at.mate, at: "work" },
it("WSA-RESTS: A Draft whose rework waits out a usage limit draws its Mate's face asleep and its stop still, while nothing works on it; breaks: a rework paused for hours breathes and shows its Mate at work", () => {
  expect(pausedCard(Date.parse("2026-12-06T19:00:00Z")).rests).toBe(true);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | until === null || until <= at.reader.now → until === null
it("WSA-RESUMEPAST: A paused rework's Draft whose reset time has passed says only that it waits until its Mate resumes, naming no time; breaks: a Mate that has not come back yet reads as resuming at a time already gone", () => {
  expect(pausedCard(Date.parse("2026-12-06T16:00:00Z"))).toEqual({
    line: "Lark resumes soon",
    presses: [],
    rests: true,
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
  const acts = cardSeen(process, reader(people.reader)).presses.map(({ act }) => act);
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (draft.note !== "stopped") return undefined; →   if (draft.note === "stopped") return undefined;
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
    const card = cardSeen(process, reader(dana));
    return [step?.kind === "step" ? step.actor?.kind : undefined, card.says !== undefined];
  };
  expect([stoppedOf("stopped"), stoppedOf(undefined)]).toEqual([
    ["person", true],
    [undefined, false],
  ]);
});

const queuedPreview = {
  id: "b",
  number: 9,
  repos: [{ repo: "api", head: "a".repeat(40) }],
  origin: "accept",
  at: "2026-12-11T10:00:00Z",
} as const;

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (draft.note === "could not build") return { is: "not-checked" }; →   if (draft.note === "after failure") return { is: "not-checked" };
it("WSA-NOTCHECKED: A Draft whose Accept's check could not be done says so on its card and its steps, with Accept beside it, until its next Accept; breaks: an accepted change comes back Ready to accept with nothing saying what became of its Accept", () => {
  const seen = (
    draft: NonNullable<WorkChangeRecord["standing"]>["draft"],
    state: "unavailable" | "building",
    includes?: WorkChangeFacts["includes"],
  ) => {
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 9,
        step: hq("making", "ready to accept", { waits: true }),
        record: {
          standing: { draft },
          previewBuild: { ...queuedPreview, state, reason: "a Preview stage did not answer" },
        },
        includes,
        check: [{ name: "api", state: "failed" }],
        merger: { kind: "person", person: dana },
      },
    );
    if (process === null) throw new Error("no moment");
    const card = cardSeen(process, reader(dana));
    const step = processSteps(process, reader(dana)).steps.find(
      (item) => item.kind === "step" && item.key === "check",
    );
    return [
      card.says,
      card.presses.map(({ label }) => label),
      step?.kind === "step" ? step.act : undefined,
      card.drafts,
    ];
  };
  const ended = { kind: "ready", note: "could not build" };
  expect(seen(ended, "unavailable")).toEqual([
    "Couldn’t be checked",
    ["Accept"],
    "Couldn’t be checked",
    undefined,
  ]);
  expect(seen(ended, "unavailable", [{ number: 2 }])).toEqual([
    "Couldn’t be checked · includes",
    ["Accept"],
    "Couldn’t be checked",
    [2],
  ]);
  expect(seen({ kind: "accepting" }, "building")[0]).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts |         note: endedCheckNote(work), →         note: undefined,
it("WSA-WAITCHECK: A Draft shows how its check ended beside the person or role it waits for; breaks: a colleague sees who can accept it but cannot tell why it returned", () => {
  if (draft.at !== "draft") throw new Error("expected a Draft");
  const person = { kind: "person", person: draft.owner } as const;
  const role = { kind: "role", words: "a merger" } as const;
  for (const [turn, waits, face] of [
    [person, `Waits for ${draft.owner.name}`, draft.owner.id],
    [role, "Waits for a merger", undefined],
  ] as const) {
    const work = { ...draft, accepts: [], turn };
    const viewer = reader(rhea);
    const card = cardSeen(
      { ...work, endedCheck: { is: "not-checked" }, includes: [{ number: 2 }] },
      viewer,
    );
    expect([card.says, card.face, card.drafts, card.presses]).toEqual([
      `${waits}. Couldn’t be checked · includes`,
      face,
      [2],
      [],
    ]);
    expect(cardSeen({ ...work, endedCheck: { is: "stopped" } }, viewer).says).toBe(
      `${waits}. Its check was stopped`,
    );
  }
});

/** The card of an accepted change whose check HQ still has to finish. */
const checkCard = (
  record: Pick<WorkChangeRecord, "standing" | "previewBuild">,
  mate: ProcessMate,
  cell?: ProcessWorkStep["cell"],
) => {
  const process = workMoment(
    { mate, owner: dana },
    {
      number: 9,
      step: hq("checked", "checking", { tone: "busy", ...(cell === undefined ? {} : { cell }) }),
      record: { acceptedVersion: { acceptedAt: "2026-12-11T10:00:00Z" }, ...record },
      check: previewCheck(record.previewBuild),
      merger: { kind: "person", person: dana },
    },
  );
  if (process === null) throw new Error("no moment");
  const { is, says, short, runs, then, run } = cardSeen(process, reader(dana), {
    mainBuilding: true,
  });
  return { is, says, short: short?.says, runs, then, startedAt: run?.startedAt, meter: run?.meter };
};
const WAITS_FOR_LARK = {
  accept: {
    standing: { draft: { kind: "accepting", reason: "waiting", wait: "offline" } },
    previewBuild: { ...queuedPreview, state: "queued" },
  },
  rebuild: {
    standing: { draft: null, change: { kind: "rebuilding" } },
    previewBuild: { ...queuedPreview, origin: "rebuild", state: "queued", wait: "offline" },
  },
} as const;

// witness: packages/client-runtime/src/zerops/work/changeNow.ts |   if (work.waitsForMate === true) return { is: "waits-for-mate", merges }; →   if (work.waitsForMate !== true) return { is: "waits-for-mate", merges };
it("WSA-MATEAWAY: A queued check whose Mate is offline names the Mate and says that it checks it once it is back, with no clock and nothing of the last merge, whether the Draft or its build says the wait; breaks: the card counts Waits its turn for as long as a laptop is closed", () => {
  const away = {
    is: "waits-for-mate",
    says: "Lark is offline · checks it once it is back",
    short: "Lark is offline",
    runs: undefined,
    then: undefined,
    startedAt: undefined,
    meter: false,
  };
  expect(checkCard(WAITS_FOR_LARK.accept, lark)).toEqual(away);
  expect(checkCard(WAITS_FOR_LARK.rebuild, lark)).toEqual(away);
  expect(checkCard(WAITS_FOR_LARK.accept, lark, "C2")).toEqual({
    ...away,
    says: "Lark is offline · checks it once it is back, then merges",
    then: "then merges",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |     const [away, back] = mate.stopped →     const [away, back] = !mate.stopped
it("WSA-MATESTOPPED: A queued check whose Mate is stopped says to start it, never that it comes back by itself; breaks: a person waits for a Mate that only a press starts", () => {
  const stopped = { ...lark, stopped: true } as const;
  expect(checkCard(WAITS_FOR_LARK.accept, stopped)).toMatchObject({
    says: "Lark is stopped · start it and it checks this",
    short: "Lark is stopped",
  });
  expect(checkCard(WAITS_FOR_LARK.accept, stopped, "C2").says).toBe(
    "Lark is stopped · start it and it checks this, then merges",
  );
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ...(queued && away ? { waitsForMate: true as const } : {}), →     ...(open && away ? { waitsForMate: true as const } : {}),
it("WSA-BUILDINGAWAY: A check that builds while its Mate's link is down keeps saying Checking; breaks: a build that goes on reads as one that waits for its Mate", () => {
  expect(
    checkCard(
      {
        ...WAITS_FOR_LARK.rebuild,
        previewBuild: { ...WAITS_FOR_LARK.rebuild.previewBuild, state: "building" },
      },
      lark,
    ).is,
  ).toBe("checking");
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

// witness: packages/client-runtime/src/zerops/work/changeNow.ts |     : { is: "waits-for", who, trouble }; →     : { is: "said", ...saidBy(work) };
it("WSA-CARDWAITS: A checked change whose Merge is a colleague's says it waits for that colleague beside their face, and for the role where HQ names one; breaks: the card says nothing of who it waits for, and the person cannot tell whom to ask", () => {
  const checked = (merger: Extract<WorkProcess, { at: "checked" }>["merger"]): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    step: { state: "checked", word: "", tone: "quiet", waits: false },
    at: "checked",
    accepted: { by: dana, at: "2026-12-06T14:10:00Z" },
    checkParts: 1,
    merger,
    turn: merger,
  });
  const leads = (work: WorkProcess) => {
    const card = cardSeen(work, reader(dana));
    return [card.says, card.face];
  };
  expect([
    leads(checked({ kind: "person", person: rhea })),
    leads(checked({ kind: "role", words: "a merger" })),
  ]).toEqual([
    ["Waits for Rhea", "rhea"],
    ["Waits for a merger", undefined],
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
// witness: packages/client-runtime/src/zerops/work/workCard.ts |     carries: same ? work.carries : null, →     carries: work.carries,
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

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | const offers = [...holdPresses(reader, hold.press), ...holdPresses(reader, hold.also)].map( → const offers = [hold.press!].map(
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
  const presses = (who: ProcessReader) => cardSeen(process, who).presses.map(({ act }) => act);
  expect([presses(reader(dana)), presses({ ...reader(dana), asks: false, signIn: true })]).toEqual([
    ["ask-to-fix"],
    ["sign-in"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |     presses: [...(block.presses?.filter(opensPage) ?? []), ...(block.offered ?? [])], →     presses: [...(block.presses?.filter(opensPage) ?? [])],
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
  } as unknown as Parameters<typeof navigationStandingLiteral>[2];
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

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (work.queued === true) → if (work.queued === false)
it("WSA-QUEUEDCHECK: A check whose build waits queued says that it waits its turn, as its one step with its clock and no meter; breaks: a check nothing builds of reads Building the Preview and Taking longer than usual for as long as main's previews build a merge", () => {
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
  const facts = { checkUsualMs: 300_000 };
  expect(cardSeen(checking, reader(dana), facts).run).toEqual({
    label: "Checking",
    steps: ["Waits its turn"],
    at: 0,
    startedAt: "2026-12-06T16:20:00Z",
    meter: false,
  });
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ...(queued ? { queued: true as const } : {}), →     ...(build !== undefined ? { queued: true as const } : {}),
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

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   if (step.cell === "C13" || step.cell === "C10-main-moved" || refusedPush) { →   if (step.cell === "C13" || refusedPush) {
it("WSA-BEHIND-MAIN-CARD: A change behind main holds its card with Update and merge for a merger and Update Preview beside it; breaks: the card says Behind main and offers nothing to press", () => {
  const step = {
    cell: "C10-main-moved",
    word: "Out of date",
    tone: "asks",
    waits: true,
    primary: { id: "rebuild-merge", label: "Update and merge" },
    secondary: { id: "rebuild", label: "Update Preview" },
  } as unknown as Parameters<typeof workHold>[0];
  const hold = workHold(step, null, { mateName: "Opal", who: { kind: "you" } as never });
  expect(hold?.press).toEqual({ act: "update-merge", label: "Update and merge", look: "primary" });
  expect(hold?.also).toEqual({ act: "update-preview", label: "Update Preview", look: "secondary" });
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
  const step = changeWorkStep(change, standingReader);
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

/** What a card says of a clash: its words, presses, whose face it shows and whether they are at it, and its mark. */
const clashCard = (...args: Parameters<typeof cardFrom>) => {
  const { wrong, says, presses, working, face, reply, waits } = cardFrom(...args);
  return { wrong, says, presses, working, face, reply, waits };
};

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (who === "mate" && change.next?.move === "merge-main") { → if (who === "mate" || change.next?.move === "review") {
it("WSA-CLASHNEXT: A change that clashes with main says its Mate is fixing it, its face working and nobody asked, only while HQ's next move is the Mate's merge-main; where HQ hands it to a person it says the clash beside that person's press and mark, and a ready Draft that clashes keeps its author's Accept and mark beside the clash; breaks: a person HQ asks to review a clash reads that the Mate is fixing it and is never asked, a clash goes unsaid, or a message sent to a Mate at its repair takes the Accept back under it", () => {
  const conflict = standingLiterals.conflictAuthor;
  expect(clashCard({ ...conflict, next: { who: "mate", move: "merge-main" } }, "dana")).toEqual({
    wrong: CLASHES,
    says: "Lark is fixing it",
    presses: [],
    working: true,
    face: "lark",
    reply: false,
    waits: false,
  });
  // The Mate gone or its notice released: HQ hands the clash to its author's review.
  expect(clashCard({ ...conflict, next: { who: ["dana"], move: "review" } }, "dana")).toEqual({
    wrong: CLASHES,
    says: undefined,
    presses: [],
    working: false,
    face: undefined,
    reply: true,
    waits: true,
  });
  expect(
    clashCard(
      { ...standingLiterals.conflictReader, next: { who: ["dana"], move: "review" } },
      "sam",
    ),
  ).toMatchObject({ working: false, waits: false, wrong: "Clashes" });
  const readyClash = {
    ...standingLiterals.ready,
    standing: {
      draft: { kind: "ready", note: CLASHES_WITH_MAIN, repo: "web" },
      change: null,
    },
    next: { who: ["dana"], move: "accept" },
  } as const;
  expect(clashCard(readyClash, "dana")).toEqual({
    wrong: CLASHES,
    says: undefined,
    presses: ["accept-draft"],
    working: false,
    face: undefined,
    reply: false,
    waits: true,
  });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | return { held: mergeWord(work, "trouble" in now && now.trouble !== undefined) }; → return { held: MERGE };
it("WSA-FIXMERGES: While its Mate fixes what stopped an Accept and merge, a clash or a failed GitHub check, Merge's seat says it merges once fixed beside what stopped it, its Mate at work, nobody asked and no message sent that would take the Accept back; where HQ keeps no merge the seat stays Merge and the card says it didn't merge; breaks: the person thinks their Accept and merge was undone and presses it again", () => {
  const { conflictTold, notMergedCheck } = standingLiterals;
  const failedCheck = {
    ...notMergedCheck,
    may: [...notMergedCheck.may, "send-back"],
    asks: false,
    next: { who: "mate", move: "describe" },
  } as const;
  const seen = (answer: Parameters<typeof cardFrom>[0]) => {
    const { held, says, presses, working, waits, reply } = cardFrom(answer, "dana");
    return { held, says, presses, working, waits, reply };
  };
  const fixed = {
    says: "Lark is fixing it",
    presses: [],
    working: true,
    waits: false,
    reply: false,
  };
  expect([
    cardFrom({ ...failedCheck, acceptWish: "merge" }, "dana").wrong,
    cardFrom({ ...failedCheck, acceptWish: "change" }, "dana").wrong,
  ]).toEqual(["GitHub's checks failed", "Didn’t merge. GitHub's checks failed."]);
  for (const stopped of [conflictTold, failedCheck]) {
    expect(seen({ ...stopped, acceptWish: "merge" })).toEqual({
      ...fixed,
      held: "Merges once fixed",
    });
    expect(seen({ ...stopped, acceptWish: "change" })).toEqual({
      ...fixed,
      held: "Merge",
      reply: stopped === failedCheck,
    });
  }
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ...(step.cell === "C8" ? { clash: true } : {}), →     ...(step.cell === "C9" ? { clash: true } : {}),
it("WSA-CLASHFIX: An accepted version that clashes with main, its Mate taking no notice, which HQ asks its author to have fixed, says the clash with Ask its Mate to fix it on its card and its sheet and no second ask or Send back beside it, and the press asks the Mate to bring main in and settle only the clash, taking no Accept back; breaks: the Mate is told a check failed that never did, or the kept Accept ends", () => {
  const answer = standingLiterals.conflictAuthor;
  const listed = navigationStandingLiteral(38, "Footer contacts", {
    ...answer,
    next: { who: ["dana"], move: "review" },
  });
  if (listed.work === undefined) throw new Error("no Work");
  const change = {
    ...listed,
    authorUserId: "dana",
    work: { ...listed.work, ask: { kind: "fix" as const, since: "2026-12-10T08:00:00Z" } },
  };
  const names = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, names);
  const presses = answer.may.flatMap((press) => (press === "drop" ? [] : [press]));
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    names,
  );
  const { process, hold } = changeWorkProcess(
    change,
    { step, people, presses },
    { ...names, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const sheetReader = reader(people.reader);
  const card = cardSeen(process, sheetReader);
  const { steps } = processSteps(process, sheetReader);
  expect({
    wrong: card.wrong,
    reply: card.reply,
    presses: card.presses.map(({ act, label }) => [act, label]),
    sheet: steps
      .flatMap((item) => ("presses" in item ? item.presses.map(({ act }) => act) : []))
      .filter((act) => act !== "what-changed"),
    foot: sheetFootPresses(
      presses.map((press) => ({ press })),
      { unmapped: false, steps, sendsBack: sheetSendsBack(process, sheetReader) },
    ).filter(({ press }) => press === "send-back"),
    does: pressRoute({ act: "ask-to-fix" }, { hold, repo: undefined }),
  }).toEqual({
    wrong: CLASHES,
    reply: false,
    presses: [["ask-to-fix", "Ask Lark to fix it"]],
    sheet: ["ask-to-fix"],
    foot: [],
    does: {
      to: "mate",
      ask: "It clashes with main. Bring main in and settle only the clash; change nothing else.",
      sendsBack: false,
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     ...(change.clashIn === undefined ? {} : { clashIn: change.clashIn }), →
it("WSA-CLASHREPOS: A change of several repositories says in which ones it clashes with the merged code, or main moved, on its Draft and its accepted version alike, and the ask to its Mate names them; one of a single repository says none; breaks: work only in the second repository clashes and nothing says where", () => {
  const repos = [{ repo: "api" }, { repo: "code" }, { repo: "web" }];
  const clashing = (...names: ReadonlyArray<string>) =>
    ({
      ...standingLiterals.conflictAuthor,
      standing: { draft: null, change: { kind: "conflict", repo: names[0]!, repos: names } },
      next: { who: ["dana"], move: "review" },
    }) as const;
  const draft = {
    ...standingLiterals.ready,
    standing: {
      draft: { kind: "ready", note: CLASHES_WITH_MAIN, repo: "web", repos: ["web"] },
      change: null,
    },
    next: { who: ["dana"], move: "accept" },
  } as const;
  const moved = {
    ...standingLiterals.mainMovedMerger,
    standing: { draft: null, change: { kind: "main-moved", repo: "api", repos: ["api", "web"] } },
  } as const;
  expect([
    cardFrom(clashing("web"), "dana", undefined, repos).wrong,
    cardFrom(clashing("api", "web"), "dana", undefined, repos).wrong,
    cardFrom(draft, "dana", undefined, repos).wrong,
    cardFrom(clashing("web"), "dana", undefined, [{ repo: "web" }]).wrong,
    cardFrom(moved, "dana", undefined, repos).says,
  ]).toEqual([
    "Clashes in web",
    "Clashes in api and web",
    "Clashes in web",
    CLASHES,
    "Behind merged code in api and web",
  ]);
  expect(
    pressRoute(
      { act: "ask-to-fix" },
      {
        hold: { clash: true, clashIn: "api and web" },
        repo: undefined,
      },
    ),
  ).toMatchObject({
    ask: "It clashes with main in api and web. Bring main in there and settle only the clash; change nothing else.",
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |         ? draft.notice →         ? undefined
it("WSA-CLASHDRAFT: A handed-over Draft that clashes with main, while HQ's next move is its Mate's merge-main, says its Mate is fixing it, its face working, with nothing to press and nobody asked; while HQ's notice still waits for the Mate it says the Mate hasn't seen it, at rest; breaks: a Draft whose Mate never heard of its clash reads as being fixed, or one being fixed asks its person to Accept it", () => {
  const told = (notice: "waiting" | "taken") =>
    ({
      ...standingLiterals.ready,
      may: ["review", "send-back", "drop"],
      asks: false,
      standing: {
        draft: { kind: "ready", note: CLASHES_WITH_MAIN, repo: "web", notice },
        change: null,
      },
      next: { who: "mate", move: "merge-main" },
    }) as const;
  expect(cardFrom(told("taken"), "dana")).toMatchObject({
    wrong: CLASHES,
    says: "Lark is fixing it",
    presses: [],
    running: undefined,
    working: true,
    waits: false,
  });
  expect(cardFrom(told("waiting"), "dana")).toMatchObject({
    wrong: "Clashes",
    says: "Lark hasn’t seen it",
    working: false,
    face: "lark",
    waits: false,
  });
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (work.at !== "checking" && work.merging === true) → if (work.at !== "checking" && work.merging !== true)
it("WSA-SEAT: The stop's press stands only where it is the reader's to press: lit where HQ asks them, none beside the words naming whom it waits for or while GitHub holds it, and running in place, its working word Merging…, while it merges; breaks: a dimmed press leads a card on which the reader has nothing to press", () => {
  const seen = (answer: Parameters<typeof cardFrom>[0], userId: "dana" | "sam") => {
    const { running, presses, says } = cardFrom(answer, userId);
    return { running, presses, says };
  };
  expect(seen(standingLiterals.ready, "dana")).toEqual({
    running: undefined,
    presses: ["accept-draft"],
    says: undefined,
  });
  expect(
    seen(
      { ...standingLiterals.ready, asks: false, may: [], next: { who: ["dana"], move: "accept" } },
      "sam",
    ),
  ).toEqual({
    running: undefined,
    presses: [],
    says: "Waits for Dana",
  });
  expect(
    seen({ ...standingLiterals.githubWaitChecks, may: ["review", "drop", "send-back"] }, "dana"),
  ).toMatchObject({ running: undefined, presses: [] });
  expect(
    seen({ ...standingLiterals.mergingClaimed, may: ["review", "send-back"] }, "dana"),
  ).toEqual({
    running: "Merging…",
    presses: [],
    says: undefined,
  });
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

// witness: packages/client-runtime/src/zerops/work/changeWork.ts | mergeability === "empty") → mergeability === "unrelated")
it("WSA-NOTHING: A checked change main already holds whole says there is nothing to merge, with Drop where HQ offers it to the reader; one whose files HQ has not judged so keeps waiting for a merger; breaks: a repair that undid its own change waits for a merger for good, its owner a merger with a dimmed Merge and no way on", () => {
  const seen = (mergeability: "empty" | "clean", may: ReadonlyArray<"review" | "drop">) => {
    const { says, presses } = cardFrom(
      {
        may,
        asks: false,
        standing: { draft: null, change: null },
        next: mergeability === "clean" ? { who: "mergers", move: "merge" } : null,
        work: { state: "checked" },
      } as never,
      "dana",
      undefined,
      [{ repo: "web", mergeability }],
    );
    return { says, presses };
  };
  expect(seen("empty", ["review", "drop"])).toEqual({
    says: "Nothing new to merge",
    presses: ["drop"],
  });
  expect(seen("empty", ["review"])).toEqual({
    says: "Nothing new to merge",
    presses: [],
  });
  expect(seen("clean", ["review", "drop"])).toEqual({ says: "Waits for a merger", presses: [] });
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | (change.hold.failed !== true && → (false &&
it("WSA-NOTHING-MOVED: A checked change main already holds whole says so with Drop also after main moved on, and one with files of its own keeps HQ's Check again; breaks: a change with nothing left to merge offers its owner a check that leads nowhere, and hides the Drop that ends it", () => {
  const seen = (mergeability: "empty" | "clean") => {
    const { says, presses } = cardFrom(
      {
        may: ["review", "drop", "rebuild"],
        asks: false,
        standing: { draft: null, change: { kind: "main-moved", repo: "web" } },
        next: null,
        work: { state: "checked" },
      } as never,
      "dana",
      undefined,
      [{ repo: "web", mergeability }],
    );
    return { says, presses };
  };
  expect(seen("empty")).toEqual({
    says: "Nothing new to merge",
    presses: ["drop"],
  });
  expect(seen("clean").presses).toEqual(["update-preview"]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |         return { whole, lead: whole }; →         return { lead: whole };
it("WSA-FAILEDPART: A Draft whose Accept did not build names the part that did not build, on its open card and on its folded row alike; breaks: a card with several parts says only that something failed", () => {
  const build = {
    ...acceptingPreviewBuild,
    state: "failed",
    steps: [],
    parts: [
      { repo: "web", part: "webstage", setup: "web", role: "caller", outcome: "ok" },
      { repo: "web", part: "apistage", setup: "api", role: "changed", outcome: "failed" },
    ],
  } as const;
  const links = changeCardLinks(
    {
      appId: "shop",
      mateProjectId: "mate",
      number: 15,
      state: "open",
      open: null,
      previewBuild: build,
      standing: standingLiterals.failed.standing,
    },
    [],
    () => false,
    { called: new Set() },
  );
  const { wrong, short } = cardFrom(standingLiterals.failed, "dana", links);
  expect([wrong, short?.wrong]).toEqual(["api didn’t build", "api didn’t build"]);
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (work.mateAsks === true) return → if (work.at === "draft" && work.mateAsks === true) return
it("WSA-CLASHASKS: A change whose Mate asked a person about it before it goes on says the Mate waits for an answer, its face at rest, with no press and no ask to change it, whether it clashes or has work only on GitHub; breaks: every surface says the Mate is fixing a clash that stands until a person answers", () => {
  const next = { who: "mate", move: "merge-main", waitsAnswer: true } as const;
  expect(clashCard({ ...standingLiterals.conflictTold, next }, "dana")).toEqual({
    wrong: "Clashes",
    says: "Lark is asking",
    presses: [],
    working: false,
    face: "lark",
    reply: false,
    waits: false,
  });
  const diverged = {
    ...standingLiterals.sendingDiverged,
    next: { ...next, move: "describe" },
  } as const;
  expect(clashCard(diverged, "dana")).toMatchObject({
    says: "Lark is asking",
    presses: [],
    working: false,
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return notice === "waiting" ? "mate-away" : "mate"; → return "mate";
it("WSA-CLASHAWAY: A clash HQ hands its Mate whose notice still waits for the Mate to take it says the Mate hasn't seen it, its face at rest and nobody asked; a clash HQ names nobody for says only that it clashes, asking nobody to review it; breaks: an offline Mate reads as fixing a clash it never received, or the card tells a reader to review what HQ asked of nobody", () => {
  const conflict = standingLiterals.conflictWaiting;
  expect(clashCard(conflict, "dana")).toEqual({
    wrong: "Clashes",
    says: "Lark hasn’t seen it",
    presses: [],
    working: false,
    face: "lark",
    reply: false,
    waits: false,
  });
  const unnamed = { ...standingLiterals.conflictMerger, next: null };
  const standingReader = { mateName: "Lark", userId: "sam", person: () => "Dana" };
  const change = {
    ...navigationStandingLiteral(15, "Opening hours", unnamed),
    authorUserId: "dana",
  };
  expect(changeWorkStep(change, standingReader).explain).toBe("It clashes with the merged code.");
  expect(clashCard(unnamed, "sam")).toMatchObject({ working: false, waits: false });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | if (work.at !== "draft") return repairsMerge(now) ? "held" : "free"; → if (work.at !== "draft") return work.at === "checking" && !repairsMerge(now) ? "free" : "held";
it("WSA-CLASHPEOPLE: An accepted version that clashes with main, which HQ hands to people because its Mate takes no notice, offers no Merge, asking its Mate the one way on, and says the clash quietly on its line and its folded row, beside the colleague HQ names; breaks: its merger meets a lit Merge that cannot land it and no word of the clash", () => {
  const clashing: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    maySendBack: true,
    step: hq("checked", "clashes with main", { waits: true, cell: "C8" }),
    at: "checked",
    accepted: { by: dana, at: "2026-12-06T16:31:00Z" },
    checkParts: 1,
    merger: { kind: "person", person: dana },
    turn: { kind: "person", person: dana },
    clashes: "people",
  };
  const card = cardSeen(clashing, reader(dana));
  expect({
    presses: card.presses.map(({ act }) => act),
    reply: card.reply,
    wrong: card.wrong,
    says: card.says,
  }).toEqual({
    presses: [],
    reply: true,
    wrong: CLASHES,
    says: undefined,
  });
  const colleague = cardSeen(clashing, reader(rhea));
  expect([colleague.wrong, colleague.says, colleague.face]).toEqual([
    "Clashes",
    "Waits for Dana",
    "dana",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | const state = newerDraft ? "making" : change.step.state; → const state = change.step.state;
it("WSA-DRAFTAHEAD: A change HQ calls checked while a newer Draft beside its accepted version stands ready and HQ asks its author to accept it, as after a failed Rebuild, stands at the Draft with HQ's Accept and no Merge seat; breaks: the author reads Ready to accept beside a dimmed Merge with no Accept anywhere", () => {
  const may = ["review", "accept", "accept-merge", "send-back", "rebuild", "drop"] as const;
  const listed = navigationStandingLiteral(8, "Health", {
    standing: { draft: { kind: "ready" }, change: { kind: "rebuild-failed" } },
    may,
    asks: true,
    next: { who: ["dana"], move: "accept" },
  });
  if (listed.work === undefined) throw new Error("no Work");
  const change = {
    ...listed,
    work: { ...listed.work, state: "checked" as const },
    acceptedVersion: {
      number: 1,
      title: "Health",
      heads: { web: "a".repeat(40) },
      acceptedAt: "2026-01-15T08:15:00.000Z",
    },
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
    { step, people, presses: [...may] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const card = cardSeen(process, reader(people.reader));
  expect([process.at, card.presses.map(({ act }) => act), card.running]).toEqual([
    "draft",
    ["accept-draft", "accept-merge"],
    undefined,
  ]);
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

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |     newer: newerWorkOf(change, reader), →     newer: undefined,
it("WSA-BEHIND-NEWER: A change behind main whose Mate holds newer work not handed over says the Mate HQ asks to describe it holds newer work not handed over and which version this Merge takes, beside the Update and merge HQ offers the merger reading it; breaks: the card says Behind main beside the Mate with no press and no word of the newer work", () => {
  const answer = {
    ...standingLiterals.mainMovedMerger,
    standing: { draft: { kind: "working" }, change: { kind: "main-moved", repo: "api" } },
    next: { who: "mate", move: "describe" },
  } as Parameters<typeof navigationStandingLiteral>[2];
  const listed = navigationStandingLiteral(103, "Opening hours", answer);
  const acceptedVersion = { ...overviewStandingLiterals.author[1]!.acceptedVersion!, number: 4 };
  const detail = { ...overviewStandingLiterals.author[1]!, ...answer, acceptedVersion };
  const change = {
    ...listed,
    acceptedVersion,
    authorUserId: "dana",
    work: { ...listed.work!, detail },
  };
  const standingReader = {
    mateName: "Lark",
    userId: "sam",
    person: (id: string) => (id === "dana" ? "Dana" : "Sam"),
  };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const { process, hold } = changeWorkProcess(
    change,
    { step, people, presses: ["rebuild-merge", "rebuild"] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const row = processSteps(process, reader(people.reader)).steps.find(
    (item) => item.key === "hold",
  );
  expect(hold?.remark).toBe("Lark has newer work not handed over; this Merge takes version 4");
  expect(
    row?.kind === "person"
      ? [row.person.id, row.remark === hold?.remark, row.presses.map(({ act }) => act)]
      : row?.kind,
  ).toEqual(["sam", true, ["update-merge", "update-preview"]]);
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts | step.readyDraft === true ? draftClashes(change) : clashes; → clashes;
it("WSA-CLASHSETTLED: The card of a Draft ready to accept, over an accepted version that clashes with main, says no clash; breaks: its person reads that work which settles the clash clashes, and its sheet says it is ready", () => {
  const listed = navigationStandingLiteral(8, "Health", {
    standing: {
      draft: { kind: "ready" },
      change: { kind: "conflict", repo: "web", repos: ["web"] },
    },
    may: ["review", "accept"],
    next: { who: ["dana"], move: "accept" },
    asks: true,
  });
  const change = { ...listed, authorUserId: "dana" };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: true, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses: ["accept"] },
    { ...standingReader, mate: lark },
  );
  expect([step.readyDraft, process?.process === "work" ? process.clashes : process]).toEqual([
    true,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     change.step.readyDraft === true && →     (change.step.readyDraft === true || newerWork) &&
it("WSA-NEWERBUILDING: A change HQ calls checked whose Mate repairs it under its kept Accept stays at Pull request, accepted, its fix and its check still ahead, with no Merge; breaks: the card falls back to Draft and returns once the repair is handed over, or Checked stands ticked above Merge while the repair is made", () => {
  const may = ["review", "send-back", "drop"] as const;
  const listed = navigationStandingLiteral(8, "Health", {
    standing: { draft: { kind: "working" }, change: { kind: "newer-work" } },
    may,
    asks: false,
  });
  if (listed.work === undefined) throw new Error("no Work");
  const change = {
    ...listed,
    work: { ...listed.work, state: "checked" as const },
    acceptedVersion: {
      number: 1,
      title: "Health",
      heads: { web: "a".repeat(40) },
      acceptedAt: "2026-01-15T08:15:00.000Z",
    },
    authorUserId: "dana",
  };
  const standingReader = { mateName: "Lark", userId: "dana", person: () => "Dana" };
  const step = changeWorkStep(change, standingReader);
  const people = changeWorkPeople(
    change,
    { accept: false, merge: false, waits: step.waits },
    standingReader,
  );
  const { process } = changeWorkProcess(
    change,
    { step, people, presses: [...may] },
    { ...standingReader, mate: lark },
  );
  if (process === null) throw new Error("no moment");
  const card = cardSeen(process, reader(people.reader));
  const steps = processSteps(process, reader(people.reader)).steps.flatMap((row) =>
    row.kind === "step" ? [[row.key, row.mark]] : [],
  );
  expect([step.cell, process.at, card.stop, steps, card.presses, card.says]).toEqual([
    "D10",
    "checked",
    1,
    [
      ["accepted", "done"],
      ["fix", "waiting"],
      ["check", "waiting"],
      ["merge", "waiting"],
    ],
    [],
    "Waits for Lark to finish it",
  ]);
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
  const step = changeWorkStep(change, standingReader);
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

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | return releaseUnread(work) && gateUnsaid(gate) ? { held: REVIEW_RELEASE } : undefined; → return undefined;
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

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (work.at === "checked" && work.mergesItself === true) → if (work.at === "crew")
it("WSA-MERGESALONE: While HQ merges an accepted change by itself, whatever it waits on, Merge's seat and the sheet's Merge step say it merges automatically, its folded row that it then merges, nobody is asked, and merging it sooner is a quiet Merge now only where HQ offers it; without HQ's word the seat stays Merge; breaks: a person finds a plain Merge after their Accept and merge, thinks it was forgotten and presses it", () => {
  const alone = {
    presses: [],
    held: "Merges automatically",
    then: "then merges",
    waits: false,
  };
  const seen = (answer: Parameters<typeof cardFrom>[0]) => {
    const { presses, held, then, waits, mergeNow, sheet } = cardFrom(answer, "dana");
    return { presses, held, then, waits, mergeNow, sheet };
  };
  const { mergeWaitsChecks, mergeWaitsReview, mergeWaitsBase, mergeWaitsSetupWith } =
    standingLiterals;
  const sending = {
    ...mergeWaitsReview,
    standing: { draft: null, change: { kind: "sending", reason: "pending" } },
  } as const;
  const offered = {
    ...mergeWaitsChecks,
    may: ["review", "merge", "not-now", "drop"],
    next: { who: ["dana"], move: "merge" },
  } as const;
  for (const waiting of [mergeWaitsChecks, mergeWaitsReview, mergeWaitsBase, sending])
    expect(seen(waiting), JSON.stringify(waiting.standing)).toEqual({
      ...alone,
      mergeNow: undefined,
      sheet: ["Merges automatically"],
    });
  for (const waiting of [offered, mergeWaitsSetupWith])
    expect(seen(waiting), JSON.stringify(waiting.standing)).toEqual({
      ...alone,
      mergeNow: "Merge now",
      sheet: ["Merges automatically", "quiet Merge now"],
    });
  // Merged by hand only, as before.
  const { automaticMerge: _review, ...byHand } = mergeWaitsReview;
  expect(seen(byHand)).toMatchObject({ held: "Merge", then: undefined });
  const { automaticMerge: _checks, ...pressed } = offered;
  expect(seen(pressed)).toMatchObject({ presses: ["merge"], mergeNow: undefined });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   work.mergesItself === true || work.mateFixes === true; →   work.mergesItself === true;
it("WSA-MERGESTILL: A merger may still merge a change whose Mate repairs a check GitHub doesn’t require, by a quiet Merge now on its card and on the sheet's Merge step, only where HQ offers it, while the card says its Mate is fixing it; breaks: a person who may merge waits for a repair the merge does not need", () => {
  const repaired = (merge: boolean, more: object = {}) => {
    const { presses, held, says, mergeNow, sheet } = cardFrom(
      {
        ...standingLiterals.notMergedCheck,
        may: merge ? ["review", "merge", "drop"] : ["review", "drop"],
        asks: false,
        next: { who: "mate", move: "describe" },
        ...more,
      },
      "dana",
    );
    return { presses, held, says, mergeNow, sheet };
  };
  const said = { presses: [], held: "Merge", says: "Lark is fixing it" };
  expect(repaired(true)).toEqual({
    ...said,
    mergeNow: "Merge now",
    sheet: ["Merge", "quiet Merge now"],
  });
  expect(repaired(false)).toEqual({ ...said, mergeNow: undefined, sheet: ["Merge"] });
  // Its Accept kept for the repair merges it by itself after: sooner is still theirs.
  expect(repaired(true, { acceptWish: "merge" })).toMatchObject({
    presses: [],
    mergeNow: "Merge now",
    sheet: [expect.any(String), "quiet Merge now"],
  });
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts | (change.automaticMerge === true && change.standing?.change?.kind === "mergeable"), → false,
it("WSA-MERGESITSELF: A change HQ merges by itself, unchecked or accepted to merge and checked, says Merging… until it lands, with no Merge and no ask beside it; breaks: a live Merge shows for a second before the change merges alone, and a press on it is refused", () => {
  const seat = (
    standing: object,
    may: ReadonlyArray<string>,
    next: object,
    automaticMerge?: true,
  ) => {
    const change = {
      ...navigationStandingLiteral(15, "Opening hours", {
        standing,
        may,
        asks: false,
        next,
      } as never),
      authorUserId: "dana",
      automaticMerge,
    };
    const named = { userId: "dana", person: () => "Dana", mateName: "Lark" };
    const { process } = changeWorkProcess(
      change as never,
      {
        step: changeWorkStep(change as never, named as never),
        people: changeWorkPeople(
          change as never,
          { accept: false, merge: may.includes("merge"), waits: false },
          named,
        ),
        // What a surface draws of HQ's offers never holds its “not now”.
        presses: may.filter((press) => press !== "not-now") as never,
      },
      { ...named, mate: lark },
    );
    if (process === null) throw new Error("no moment");
    const { running, held, presses, reply } = cardSeen(process, reader(dana));
    return [running ?? held ?? presses.map(({ label }) => label), reply];
  };
  const mergeable = { draft: null, change: { kind: "mergeable" } };
  const merges = { who: ["dana"], move: "merge" };
  expect({
    unchecked: seat({ draft: null, change: null }, ["review", "not-now"], {
      who: null,
      move: "wait-merge",
    }),
    checked: seat(mergeable, ["review", "merge", "not-now", "send-back"], merges, true),
    reader: seat(mergeable, ["review"], merges, true),
    asked: seat(mergeable, ["review", "merge", "send-back"], merges),
  }).toEqual({
    unchecked: ["Merging…", false],
    checked: ["Merging…", false],
    reader: ["Merging…", false],
    asked: [["Merge"], true],
  });
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts | ...(work.unchecked === true ? [] : [checked(work.checkParts, work.checkTookMs)]), → checked(work.checkParts, work.checkTookMs),
it("WSA-UNCHECKED: A change merged unchecked draws no Check step while it merges, as once it has merged, and a checked one keeps its; breaks: a passed check nobody ran shows for the seconds of the merge, and the sheet grows a row and loses it again", () => {
  const steps = (state: "skipped" | "passed") => {
    const previewBuild = { ...cutoverPreviewBuild, state, steps: [] } as never;
    const process = workMoment(
      { mate: lark, owner: dana },
      {
        number: 23,
        step: { ...hq("checked"), cell: "C11" },
        record: {
          standing: { draft: null, change: { kind: "merging" } },
          previewBuild,
        },
        check: previewCheck(previewBuild),
        merger: { kind: "person", person: dana },
      },
    );
    if (process === null) throw new Error("no moment");
    return processSteps(process, reader(dana), { sheet: true }).steps.map(({ key }) => key);
  };
  expect([steps("skipped"), steps("passed")]).toEqual([
    ["accepted", "merge"],
    ["accepted", "check", "merge"],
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

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (work.at === "checking" && hold === undefined) return checkNow(work); → if (work.at === "checking" && hold === undefined) return { is: "pressed", press: "merge" };
it("WSA-SEATAHEAD: Before any Draft and while the accepted version builds nothing is the reader's to press and no press stands; breaks: a dimmed Accept or Merge invites a press that does nothing", () => {
  const facts = {};
  const making: WorkProcess = { process: "work", mate: lark, owner: dana, at: "building" };
  const checking: WorkProcess = {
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
    return [card.running, card.presses.map(({ act }) => act)];
  };
  expect([seen(making), seen(checking)]).toEqual([
    [undefined, []],
    [undefined, []],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | toward: 2, press: { running: "Merging…" } → toward: 1, press: { running: "Merging…" }
it("WSA-MOVING: A pressed Accept draws the card's path on to In review and a pressed Merge on to Merged while each runs in its seat, and a release on its way draws it on to Live; a card nothing moves draws none; breaks: the press only dims and nothing says where it goes for the seconds until HQ's record moves", () => {
  const facts = {};
  const checked: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("checked", "accepted by Dana", { waits: true }),
    at: "checked",
    accepted: { by: dana, at: "2026-12-06T16:31:00Z" },
    checkParts: 1,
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

// witness: packages/client-runtime/src/zerops/work/changeNow.ts | if (trouble?.is === "failed") return { is: "worked-on", does: "fixing", trouble }; → if (trouble?.is === "failed") return { is: "worked-on", does: "changing", trouble };
it("WSA-QUIETFAIL: A failed check says its cause after one cross in the line's own words, never as an alarm on its stop; where its fix is the reader's to ask, Ask Lark to fix it is the one press and Ask Lark to change it steps away; where Lark is fixing it, the cause, then Lark at work; breaks: two Ask presses stand side by side, or the stop and the sentence turn red", () => {
  const failed = (hold: Partial<ProcessHold>, changing = false): WorkProcess => ({
    process: "work",
    mate: lark,
    owner: dana,
    maySendBack: true,
    step: hq("checked", "Preview build failed", { tone: "failed", waits: !changing }),
    at: "checking",
    accepted: { by: dana, at: "2026-12-06T16:31:00Z" },
    check: [{ name: "web", state: "failed" }],
    hold: {
      word: "Preview build failed",
      failed: true,
      who: { kind: "person", person: dana },
      reason: "2 tests failed",
      ...hold,
    },
    ...(changing ? { changing: true } : {}),
  });
  const seen = (process: WorkProcess) => {
    const card = cardSeen(process, reader(dana));
    return [card.wrong, card.says, card.working, card.presses.map(({ label }) => label)];
  };
  expect([
    seen(failed({ press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" } })),
    seen({
      ...failed({ press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" } }),
      clashes: "people",
    }),
    seen(failed({}, true)),
  ]).toEqual([
    ["2 tests failed", undefined, false, ["Ask Lark to fix it"]],
    [CLASHES, undefined, false, ["Ask Lark to fix it"]],
    ["2 tests failed", "Lark is fixing it", true, []],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | .sort((a, b) => (a.toward ?? 0) - (b.toward ?? 0)); → .sort(() => 0);
it("WSA-MAINMOVEDPRESS: A change behind main offers its merger one press: Update Preview leads toward In review, Update and merge under it toward Merged, beside why; breaks: Update and merge leads, so the first press merges a version nobody looked at on today's main", () => {
  const behind: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("checked", "behind main", { waits: true, cell: "C10-main-moved" }),
    at: "checked",
    accepted: { by: dana },
    checkParts: 1,
    merger: { kind: "person", person: dana },
    hold: {
      word: "behind main",
      failed: false,
      who: { kind: "person", person: dana },
      press: { act: "update-merge", label: "Update and merge", look: "primary" },
      also: { act: "update-preview", label: "Update Preview", look: "secondary" },
    },
  };
  const card = cardSeen(behind, reader(dana));
  expect([card.says, card.presses.map(({ act, toward }) => [act, toward])]).toEqual([
    "Behind merged code",
    [
      ["update-preview", 1],
      ["update-merge", 2],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | hold.github === undefined || hold.who.kind === "mate" → true
it("WSA-GITHUBWHOM: A change GitHub's lost connection holds says it needs GitHub beside the reader's Reconnect where HQ asks them, else whom to ask; breaks: a member reads Can't merge with nobody named and nothing to do", () => {
  const blocked = standingLiterals.blockedGitHubDisconnected;
  const heldCard = (asks: boolean) => {
    const change = navigationStandingLiteral(22, "Show opening hours", { ...blocked, asks });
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
    const card = cardSeen(process, reader(named.reader));
    return [card.says, card.presses.map(({ act }) => act)];
  };
  expect([heldCard(true), heldCard(false)]).toEqual([
    ["Needs GitHub", ["reconnect-github"]],
    ["Needs GitHub · ask an Owner", []],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeNow.ts |   if (turn?.kind === "role") return turn.words; →   if (turn?.kind === "role") return undefined;
it("WSA-MERGERROLE: A checked change for a reader who may not merge, where HQ names a role and no person, says it waits for that role; breaks: the card says who accepted it, as if nothing waited on anyone", () => {
  const checked: WorkProcess = {
    process: "work",
    mate: lark,
    owner: dana,
    step: hq("checked", "accepted by Dana", { cell: "C3" }),
    at: "checked",
    accepted: { by: dana },
    checkParts: 1,
    merger: { kind: "role", words: "a merger" },
    turn: { kind: "role", words: "a merger" },
  };
  const card = cardSeen(checked, reader(dana));
  expect([card.says, card.presses.map(({ act }) => act)]).toEqual(["Waits for a merger", []]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts |     (press?.id === "open-review" || press?.id === "open-pr") && "url" in press.action →     press?.id === "open-review" && "url" in press.action
it("WSA-C6B-PR: A change GitHub holds for an approving review (C6b) names the pull request where it is reviewed beside its wait; breaks: the card says Waits for a GitHub review with no way to the review (repo-intake G12)", () => {
  const url = "https://github.com/krls2020/ri-trunk/pull/3";
  const step = {
    cell: "C6b",
    word: "waits for a GitHub review",
    explain: "GitHub needs an approving review first.",
    tone: "quiet",
    waits: false,
    primary: { id: "open-pr", label: "Open the pull request", action: { kind: "open", url } },
  } as unknown as Parameters<typeof workHold>[0];
  const hold = workHold(step, null, { mateName: "Ada", who: { kind: "mate" } as never });
  expect({ failed: hold?.failed, also: hold?.also }).toEqual({
    failed: false,
    also: { act: "open-review", label: "Open the pull request", look: "secondary", url },
  });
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

// witness: packages/client-runtime/src/zerops/work/changeNow.ts |   if (work.step.cell === "D7") return { is: "rule-stopped" }; →   if (work.step.cell === "D8") return { is: "rule-stopped" };
it("WSA-RULESTOP: A Draft its rule stopped trying keeps the reader's Accept with Let it try again beside it, and one held by another Draft waits for that Draft with no press; breaks: the way to start it again is gone, or a held Draft offers an Accept HQ refuses", () => {
  const stopped = cardSeen(
    {
      ...draft,
      step: hq("making", "ready", { cell: "D7", waits: true }),
      mayTryAgain: true,
    } as WorkProcess,
    reader(dana),
  );
  const held = cardSeen({ ...draft, accepts: [], heldBy: 9 } as WorkProcess, reader(dana));
  expect([
    stopped.is,
    stopped.says,
    stopped.presses.map(({ act }) => act),
    [held.is, held.drafts, held.presses],
  ]).toEqual([
    "yours",
    "Its rule didn’t accept it",
    ["accept-draft", "try-again"],
    ["waits-for", [9], []],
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
    const step = changeWorkStep(change, who);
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

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   return turn?.kind === "person" && !whoIsReader(turn, reader) ? turn : { kind: "nobody" }; →   return { kind: "person", person: work.owner };
it("WSA-ONEANSWER: For every open change, its card and its standing line name the same person HQ names for its next move, and nobody where HQ names nobody; breaks: the card waits for the author while the Board waits for a merger", () => {
  const draft = { draft: { kind: "ready" }, change: null } as const;
  const change = { draft: null, change: { kind: "mergeable" } } as const;
  const judging = { draft: null, change: null } as const;
  const people = (id: string) => (id === "dana" ? "Dana" : "Sam");
  const cells = [
    [draft, { who: ["dana"], move: "accept" }, "Dana"],
    [draft, { who: ["dana", "kim"], move: "review" }, "Dana or Sam"],
    [draft, { who: null, move: "wait-core" }, undefined],
    [draft, null, undefined],
    [change, { who: ["dana"], move: "merge" }, "Dana"],
    [change, { who: "mergers", move: "merge" }, "a merger"],
    [change, null, undefined],
    [judging, { who: null, move: "wait-core" }, undefined],
    [judging, { who: null, move: "wait-merge" }, undefined],
  ] as const;
  for (const [standing, next, named] of cells) {
    const answer = { standing, next, may: ["review"], asks: false } as never;
    const says = cardFrom(answer, "sam").says ?? "";
    const { holder } = changeWorkPeople(
      { ...navigationStandingLiteral(15, "Opening hours", answer), authorUserId: "dana" },
      { accept: false, merge: false, waits: false },
      { mateName: "Lark", userId: "sam", person: people },
    );
    const lineNames =
      holder.kind === "person"
        ? holder.person.name
        : holder.kind === "role"
          ? holder.words
          : undefined;
    expect(
      [lineNames, says.startsWith("Waits for") ? says : undefined],
      JSON.stringify(next),
    ).toEqual([named, named === undefined ? undefined : `Waits for ${named}`]);
  }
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
