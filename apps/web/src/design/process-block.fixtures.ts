import type {
  ProcessInput,
  ProcessMate,
  ProcessPerson,
  ProcessPiece,
  ProcessReader,
  ProcessSaid,
  ProcessWorkStep,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";

/** One state's block: the facts, who reads them and what the surface's head already names. */
export interface ProcessBlockFixture {
  readonly process: ProcessInput;
  readonly reader: ProcessReader;
  readonly said?: ProcessSaid;
}

export const dana: ProcessPerson = { id: "dana", name: "Dana Novak" };
export const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const nell: ProcessMate = { id: "nell", name: "Nell", tint: "olive" };
export const theo: ProcessMate = { id: "theo", name: "Theo", tint: "sky" };
export const pax: ProcessMate = { id: "pax", name: "Pax", tint: "coral" };
export const eddaMate: ProcessMate = { id: "edda", name: "Edda", tint: "amber" };
export const crew = { name: "Feature crew", lead: nell, builders: [theo, pax, eddaMate] };

/** HQ's Work step of a state's change, for Dana, in the words `workStep` gives it. */
export const hqStep = (
  state: ProcessWorkStep["state"],
  word: string,
  more: Partial<Omit<ProcessWorkStep, "state" | "word">> = {},
): ProcessWorkStep => ({ state, word, tone: "quiet", waits: false, ...more });

/** Dana reads every state at a fixed moment, so waits read the same on every look. */
export const at = (time: string) => `2026-12-06T${time}:00Z`;
export const readerAt = (time: string): ProcessReader => ({
  person: dana,
  now: Date.parse(at(time)),
  clock: (iso) => iso.slice(11, 16),
});
const crewNow = readerAt("14:40");

const work = { process: "work", mate: lark, owner: dana } as const;
const crewWork = { ...work, crew } as const;

const fee = "Does the $4 fee apply per plant or per order?";
const feeAnswered = {
  id: "fee-scope",
  text: fee,
  choices: ["Per plant", "Per order"],
  answer: { choice: "Per order", at: at("14:31") },
};

function building(
  pieces: ReadonlyArray<ProcessPiece>,
  needs: Extract<WorkProcess, { at: "building" }>["needs"] = undefined,
): ProcessBlockFixture {
  return {
    process: {
      ...crewWork,
      at: "building",
      plan: { at: at("14:04") },
      pieces,
      needs,
    },
    reader: crewNow,
    said: { kind: "crew" },
  };
}

const wrap = { id: "wrap", title: "Wrap option in the cart", builder: theo } as const;
const slip = { id: "slip", title: "Wrapped mark on the packing slip", builder: eddaMate } as const;
const total = { id: "fee", title: "$4 fee in the order total", builder: pax } as const;
const tests = { id: "tests", title: "Checkout tests for wrapping", builder: theo } as const;

function setup(
  next: "plan" | "task",
  edda: { readonly state: "running" } | { readonly state: "failed"; readonly reason: string },
): ProcessBlockFixture {
  return {
    process: {
      process: "crew-setup",
      crew,
      mate: lark,
      created: { by: dana, at: at("14:01") },
      builders: [
        { mate: theo, state: "done", tookMs: 38_000 },
        { mate: pax, state: "done", tookMs: 44_000 },
        { mate: eddaMate, ...edda },
      ],
      next,
    },
    reader: readerAt("14:02"),
  };
}

const accepted = { by: dana, at: at("15:02") };
const pullRequest = { number: 58, at: at("15:02") };

const releaseFacts = {
  process: "release",
  tag: "v0.4.2",
  from: "v0.4.1",
  mayRelease: true,
  fixer: lark,
} as const;

export const processBlockStates = {
  "p2-build": {
    process: { ...work, at: "building", tookMs: 40_000 },
    reader: readerAt("14:00"),
    said: { kind: "mate", id: lark.id },
  },
  "p3-draft": {
    process: {
      ...work,
      step: hqStep("making", "ready to accept", { waits: true }),
      at: "draft",
      tookMs: 380_000,
      draft: 11,
      site: "open-draft-site",
    },
    reader: readerAt("14:00"),
  },
  opening: {
    process: { ...work, at: "opening", tookMs: 380_000 },
    reader: readerAt("14:00"),
    said: { kind: "mate", id: lark.id },
  },
  "p8-left": {
    process: { ...work, at: "left", tookMs: 192_000 },
    reader: readerAt("14:00"),
    said: { kind: "mate", id: lark.id },
  },
  "p12-setup-plan": setup("plan", { state: "running" }),
  "p19-setup": setup("task", { state: "running" }),
  "p20-setup-failed": setup("task", {
    state: "failed",
    reason: "npm ci stopped: the lock file is missing.",
  }),
  // Its builders' copies stood from another crew: a set-up that took no time names none.
  "setup-stood": {
    process: {
      process: "crew-setup",
      crew,
      mate: lark,
      created: { by: dana, at: at("09:12") },
      builders: [
        { mate: theo, state: "done", tookMs: 0 },
        { mate: pax, state: "done", tookMs: 0 },
      ],
      next: "plan",
    },
    reader: readerAt("14:02"),
  },
  planning: {
    process: { ...crewWork, at: "planning" },
    reader: crewNow,
    said: { kind: "crew" },
  },
  "planning-asks": {
    process: {
      ...crewWork,
      at: "planning",
      needs: [
        {
          kind: "question",
          id: "wrap-scope",
          asker: nell,
          question: {
            id: "wrap-scope",
            text: "Can a customer wrap single plants, or only the order?",
            choices: [],
          },
          since: at("14:02"),
        },
      ],
    },
    reader: crewNow,
    said: { kind: "crew" },
  },
  "p23-plan": {
    process: { ...crewWork, at: "plan", pieces: [wrap, slip, total, tests] },
    reader: crewNow,
    said: { kind: "crew" },
  },
  // Every piece is in: Build is done and the run waits for its finish, the lead's or the person's.
  "crew-all-in": {
    process: { ...crewWork, at: "opening", plan: { at: at("14:04") }, finish: "lead" },
    reader: crewNow,
    said: { kind: "crew" },
  },
  "crew-all-in-no-lead": {
    process: {
      ...work,
      crew: { ...crew, lead: undefined },
      at: "opening",
      finish: "person",
    },
    reader: crewNow,
    said: { kind: "crew" },
  },
  "p24-build": building([
    { ...wrap, state: "running" },
    { ...slip, state: "running" },
    { ...total, state: "running" },
    { ...tests, state: "queued" },
  ]),
  "p36-asks": building([
    { ...wrap, state: "running" },
    { ...slip, state: "running" },
    {
      ...total,
      state: "asks",
      since: at("14:31"),
      questions: [{ id: "fee-scope", text: fee, choices: ["Per plant", "Per order"] }],
    },
    { ...tests, state: "queued" },
  ]),
  "p39-failed-check": building([
    {
      ...wrap,
      state: "failed",
      since: at("14:36"),
      word: "Check failed",
      reason: "The cart shows the fee twice with two wrapped plants.",
    },
    { ...slip, state: "review", since: at("14:37") },
    { ...total, state: "running", questions: [feeAnswered] },
    { ...tests, state: "queued" },
  ]),
  "p40-piece-accept": building([
    { ...wrap, state: "running" },
    { ...slip, state: "review", since: at("14:34") },
    { ...total, state: "running", questions: [feeAnswered] },
    { ...tests, state: "queued" },
  ]),
  "p44-need": building(
    [
      { ...wrap, state: "done", tookMs: 300_000 },
      { ...slip, state: "done", tookMs: 360_000 },
      { ...total, state: "running", questions: [feeAnswered] },
      { ...tests, state: "running" },
    ],
    [
      {
        kind: "value",
        id: "stripe",
        title: "A value for the Stage vault",
        text: "STRIPE_TEST_KEY, to test checkout on Stage.",
        vault: "Stage",
        key: "STRIPE_TEST_KEY",
        since: at("14:39"),
      },
    ],
  ),
  "p45-two-asks": building([
    { ...wrap, state: "review", since: at("14:35") },
    { ...slip, state: "done", tookMs: 360_000 },
    {
      ...total,
      state: "asks",
      since: at("14:38"),
      questions: [
        feeAnswered,
        {
          id: "fee-line",
          text: "Show the fee on the cart's line, or only in the total?",
          choices: ["On the line", "Only in the total"],
        },
      ],
    },
    {
      ...tests,
      state: "asks",
      since: at("14:39"),
      questions: [
        {
          id: "tests-browser",
          text: "Run the checkout tests in a real browser?",
          choices: ["Yes", "No"],
        },
        {
          id: "tests-cards",
          text: "Test with the sandbox cards only?",
          choices: ["Sandbox only", "Every card"],
        },
      ],
    },
  ]),
  "p58-accepted": {
    process: {
      ...crewWork,
      step: hqStep("making", "checking", { tone: "busy" }),
      at: "checking",
      accepted,
      pullRequest,
      check: [
        { name: "Build", state: "running" },
        { name: "Deploy", state: "queued" },
        { name: "Health check", state: "queued" },
      ],
    },
    reader: readerAt("15:03"),
  },
  "p59-checking": {
    process: {
      ...crewWork,
      step: hqStep("making", "checking", { tone: "busy" }),
      at: "checking",
      accepted,
      pullRequest,
      check: [
        { name: "Build", state: "done", tookMs: 72_000 },
        { name: "Deploy", state: "running" },
        { name: "Health check", state: "queued" },
      ],
    },
    reader: readerAt("15:04"),
  },
  "p60-checked": {
    process: {
      ...crewWork,
      step: hqStep("checked", "accepted by Dana Novak", { summary: "ready to merge", waits: true }),
      at: "checked",
      accepted,
      pullRequest,
      checkTookMs: 250_000,
      checkParts: 3,
      merger: { kind: "person", person: dana },
    },
    reader: readerAt("15:07"),
  },
  "p61-merging": {
    process: {
      ...crewWork,
      step: hqStep("checked", "merging", { tone: "busy" }),
      at: "merging",
      merge: { by: dana, at: at("15:20") },
      githubChecks: [
        { name: "build", state: "done", tookMs: 72_000 },
        { name: "test", state: "done", tookMs: 123_000 },
        { name: "lint", state: "running" },
      ],
    },
    reader: readerAt("15:23"),
  },
  "p62-merged": {
    process: {
      ...crewWork,
      step: hqStep("merged", "in main"),
      at: "merged",
      inMainAt: at("15:26"),
      onGithub: true,
      stage: "done",
      stageBuildMs: 125_000,
      release: { tag: "v0.4.2", state: "ready" },
    },
    reader: readerAt("15:30"),
  },
  "p65-release": {
    process: {
      ...releaseFacts,
      at: "ready",
      steps: [
        { id: "web", kind: "deploy", service: "web", state: "queued" },
        { id: "api", kind: "deploy", service: "api", state: "queued" },
        { id: "live", kind: "live", host: "plantshop.example" },
      ],
    },
    reader: readerAt("16:30"),
  },
  "p66-releasing": {
    process: {
      ...releaseFacts,
      at: "running",
      released: { by: dana, at: at("16:38") },
      steps: [
        { id: "web", kind: "deploy", service: "web", state: "done", tookMs: 104_000 },
        { id: "api", kind: "deploy", service: "api", state: "running", tookMs: 48_000 },
        { id: "live", kind: "live", host: "plantshop.example" },
      ],
    },
    reader: readerAt("16:41"),
  },
  "release-failed": {
    process: {
      ...releaseFacts,
      at: "failed",
      released: { by: dana, at: at("16:38") },
      steps: [
        { id: "web", kind: "deploy", service: "web", state: "done", tookMs: 104_000 },
        {
          id: "api",
          kind: "deploy",
          service: "api",
          state: "failed",
          reason: "Health check: no answer after 60 s",
        },
        { id: "live", kind: "live", host: "plantshop.example" },
      ],
    },
    reader: readerAt("16:41"),
  },
  "release-live": {
    process: {
      ...releaseFacts,
      at: "live",
      released: { by: dana, at: at("16:38") },
      steps: [
        { id: "web", kind: "deploy", service: "web", state: "done", tookMs: 104_000 },
        { id: "api", kind: "deploy", service: "api", state: "done", tookMs: 96_000 },
        { id: "live", kind: "live", host: "plantshop.example", at: at("16:42") },
      ],
    },
    reader: readerAt("16:50"),
  },
  "p68-live": {
    process: {
      ...crewWork,
      step: hqStep("live", "live in v0.4.2"),
      at: "live",
      inMainAt: at("15:26"),
      onGithub: true,
      stage: "done",
      stageBuildMs: 125_000,
      live: { tag: "v0.4.2", at: at("16:42") },
    },
    reader: readerAt("16:50"),
  },
} satisfies Record<string, ProcessBlockFixture>;

/** A crew piece's row by what happened to it, and a run of one piece (`crew-pieces` flow). */
export const crewPieceStates = {
  // A builder whose turn ended without a report: it stopped, and no check ran.
  "piece-stopped": building([
    {
      ...wrap,
      state: "failed",
      since: at("14:36"),
      word: "Stopped mid-way",
      reason: "Its turn ended without a report.",
    },
    { ...slip, state: "running" },
    { ...total, state: "running", questions: [feeAnswered] },
    { ...tests, state: "queued" },
  ]),
  // A run of one piece: its row says where it is, Build counts nothing.
  "one-piece": building([{ ...wrap, state: "running" }]),
  "one-piece-accept": building([{ ...wrap, state: "review", since: at("14:34") }]),
} satisfies Record<string, ProcessBlockFixture>;
