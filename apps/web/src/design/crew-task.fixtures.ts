/**
 * A task a crew takes, for `crew-task.flow.tsx`: the made-up Mate, reader and crew of the crew run
 * fixtures (`crew-run-card.fixtures.ts`: Juno's crew on a shop's catalogue), the crews a card
 * proposes, the copies a set-up makes, and the Draft the task's work ends in. Data only: the
 * stills that draw it are `CrewTaskStill` and `CrewTaskScene`.
 */
import type { CrewLineUpSeat } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CrewSpend } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import type { CrewValues } from "@t3tools/client-runtime/zerops/crew/crewValues";
import type { ChangePart, ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import type { ChangeCardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type {
  ProcessMate,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { ThreadId } from "@t3tools/contracts";

import type {
  CrewTaskCardState,
  CrewTaskFrame,
  CrewTaskTabCrew,
} from "~/components/ask/__fixtures__/crewTask";
import type { CrewTaskChange } from "~/components/ask/CrewChangeCard";
import type { CrewCardJob } from "~/components/ask/crewCard.logic";
import type { CrewCopy, CrewProposal } from "~/components/ask/crewOnCard.logic";

import { CREW_RUN_CARD_STATES } from "./crew-run-card.fixtures";
import { hqStep } from "./work.fixtures";

const JUNO: ProcessMate = { id: "juno", name: "Juno", tint: "slate" };
const DANA = { id: "dana", name: "Dana Novak" };
const at = (time: string) => `2026-09-27T${time}:00.000Z`;
/** The fixtures' now: the run started two hours before. */
const NOW = Date.parse(at("10:00"));
const READER: ProcessReader = {
  person: DANA,
  now: NOW,
  clock: (iso) => iso.slice(11, 16),
};
export const CREW_NAME = "Catalogue crew";
/** The task, in its goal's own first words. */
export const TASK = "Build the shop's catalogue";

/** Who and what every state is about. */
export const FRAME: CrewTaskFrame = {
  mate: JUNO,
  reader: READER,
  app: "Plant shop",
  crewName: CREW_NAME,
  task: TASK,
  brief:
    "Build the shop's catalogue: a grid of every product with filters, a page per product with its pictures and zoom, and search.\n\n## Binding decisions\n- Products come from the existing products table.\n\n## Done when\n- A shopper finds a product by filter or by name and opens its page on the preview.",
  you: { name: DANA.name, picture: null },
  // Each crewmate with a conversation of its own, so Ask … to change it stands as it does in one.
  faces: (CREW_RUN_CARD_STATES.working.input.crew?.crewmates ?? []).map((crewmate) => ({
    handle: crewmate.handle,
    displayName: crewmate.displayName,
    tint: crewmate.tint,
    working: false,
    chat: ThreadId.make(`chat-${crewmate.handle}`),
  })),
};

const seat = (
  handle: string,
  name: string,
  tint: CrewLineUpSeat["tint"],
  kind: CrewLineUpSeat["kind"],
  note?: string,
): CrewLineUpSeat => ({
  handle,
  name,
  tint,
  kind,
  state: "idle",
  ...(note === undefined ? {} : { note }),
});

/**
 * The crew the Mate proposes: Nell and Theo sit in another of its crews; Pax, Edda and Vale, who
 * reviews, are new to it.
 */
const NEW_SEATS: ReadonlyArray<CrewLineUpSeat> = [
  seat("lead", "Nell", "violet", "lead"),
  seat("backend", "Theo", "sky", "writer"),
  seat("frontend", "Pax", "coral", "writer", "New"),
  seat("erik", "Edda", "amber", "writer", "New"),
  seat("vale", "Vale", "rose", "reader", "New"),
];
/** The same crew, standing. */
const STANDING_SEATS: ReadonlyArray<CrewLineUpSeat> = NEW_SEATS.map(
  ({ note: _note, ...rest }) => rest,
);

const job = (text: string, runsOn: string): CrewCardJob => ({ text, driver: undefined, runsOn });
const JOBS: ReadonlyMap<string, CrewCardJob> = new Map([
  [
    "lead",
    job("Plans the catalogue and reviews each finished piece.", "Claude Code · Opus 5.5 · High"),
  ],
  ["backend", job("Builds the catalogue's API and its tests.", "Claude Code · Opus 5.5 · High")],
  ["frontend", job("Builds the catalogue's pages.", "Codex · GPT-6 Sol")],
  ["erik", job("Builds the product pictures and their zoom.", "Codex · GPT-6 Sol")],
  ["vale", job("Reviews each finished piece against the goal.", "Claude Code · Sonnet 5.5")],
]);

const VALUES: CrewValues = { budgetUsd: 20, timeLimitHours: 2, asksFirst: true };
const PICK: CrewSpend = { kind: "pick" };
/** A crew on plans alone: money means nothing to it. */
const ON_PLAN: CrewSpend = { kind: "none" };
/** A crewmate on an agent that reports no spend: no budget can be kept. */
const UNKEPT: CrewSpend = {
  kind: "unkept",
  why: "Grok Build doesn't report what it spends, so this crew can't keep a budget.",
};
const pick = () => {};

const proposal = (fields: Partial<CrewProposal> = {}): CrewProposal => ({
  name: CREW_NAME,
  kind: "create",
  atWork: false,
  seats: NEW_SEATS,
  you: FRAME.you,
  jobs: JOBS,
  limits: { values: VALUES, spend: PICK, onPick: pick },
  held: null,
  where: null,
  missing: [],
  signIns: [],
  mateName: JUNO.name,
  acts: true,
  ...fields,
});

export const PROPOSALS = {
  /** A new crew, its agents metered: the task's spend is picked. */
  metered: proposal(),
  /** A new crew on plans: hours and the lead's asking, no dollars. */
  plan: proposal({ limits: { values: VALUES, spend: ON_PLAN, onPick: pick } }),
  /** A new crew with a builder on Grok Build: no spend picker, and no sentence about it. */
  grok: proposal({
    name: "Gate test crew",
    seats: [seat("lead", "Nell", "violet", "lead"), seat("gil", "Gil", "sky", "writer", "New")],
    jobs: null,
    limits: { values: { ...VALUES, timeLimitHours: 8 }, spend: UNKEPT, onPick: pick },
  }),
  /** A crew of a lead alone: nobody builds, so it is offered no task. */
  leadOnly: proposal({
    name: "Gate test crew",
    seats: [seat("lead", "Gil", "violet", "lead", "New")],
    jobs: null,
    limits: { values: { ...VALUES, timeLimitHours: 8 }, spend: ON_PLAN, onPick: pick },
  }),
  /** Several dev services: the person places each builder in the Crew tab first. */
  held: proposal({ held: "Choose where each builder works: Edit crew" }),
  /** The Mate isn't signed in to an agent a crewmate runs on. */
  signIn: proposal({
    missing: ["Sign in to Codex first, or Pax and Edda start on Claude Code."],
    signIns: [{ agentId: "codex", name: "Codex" }],
  }),
  /** One of the Mate's crews stands: it is offered for the task. */
  standing: proposal({
    kind: "use",
    seats: STANDING_SEATS,
    jobs: null,
    limits: { values: VALUES, spend: ON_PLAN, onPick: pick },
  }),
  /** The standing crew works on another task: this one waits its turn. */
  busy: proposal({
    kind: "use",
    atWork: true,
    seats: STANDING_SEATS.map((each) =>
      each.kind === "writer" ? { ...each, state: "working" as const } : each,
    ),
    jobs: null,
    limits: { values: VALUES, spend: ON_PLAN, onPick: pick },
  }),
  /** The work lives on an open Draft: the card says where it builds. */
  inDraft: proposal({
    kind: "use",
    seats: STANDING_SEATS,
    jobs: null,
    limits: { values: VALUES, spend: ON_PLAN, onPick: pick },
    where: "Builds in Draft · First page",
  }),
  /** While the Crew tab holds the crew, the card offers nothing the tab offers. */
  edited: proposal({ acts: false, jobs: null }),
} as const;

const copy = (
  handle: string,
  name: string,
  state: CrewCopy["state"],
  reason?: string,
): CrewCopy => ({
  handle,
  name,
  state,
  ...(reason === undefined ? {} : { reason }),
});

export const COPIES = {
  coming: {
    rows: [
      copy("backend", "Theo", "done"),
      copy("frontend", "Pax", "running"),
      copy("erik", "Edda", "queued"),
    ],
    since: "2026-09-27T09:59:28.000Z",
  },
  failed: {
    rows: [
      copy("backend", "Theo", "done"),
      copy(
        "frontend",
        "Pax",
        "failed",
        "npm ci stopped: the lockfile names a package that is gone.",
      ),
      copy("erik", "Edda", "done"),
    ],
  },
} as const;

/** A fixture run's input by its state's name: the card reads it as a conversation would. */
export const run = (id: keyof typeof CREW_RUN_CARD_STATES) => CREW_RUN_CARD_STATES[id].input;

const work = {
  process: "work",
  mate: JUNO,
  owner: DANA,
  crew: {
    name: CREW_NAME,
    lead: { id: "lead", name: "Nell", tint: "violet" },
    builders: [
      { id: "backend", name: "Theo", tint: "sky" },
      { id: "frontend", name: "Pax", tint: "coral" },
      { id: "erik", name: "Edda", tint: "amber" },
    ],
  },
} as const;
const NUMBER = 12;
const FACTS: ChangeCardFacts = {
  number: NUMBER,
  app: FRAME.app,
  production: true,
  checkUsualMs: 300_000,
};
const you = { kind: "person", person: DANA } as const;

/** The Draft the task's work ends in, at each stop of its way to Live. */
export const CHANGES = {
  draft: {
    ...work,
    step: hqStep("making", "ready to accept", { waits: true }),
    at: "draft",
    draft: NUMBER,
    tookMs: 7_440_000,
    accepts: [
      { act: "accept-draft", label: "Accept" },
      { act: "accept-merge", label: "Accept and merge" },
    ],
  },
  checking: {
    ...work,
    step: hqStep("checked", "checking", { tone: "busy" }),
    at: "checking",
    accepted: { by: DANA, at: at("09:56") },
    check: [
      { name: "api", state: "done", tookMs: 95_000 },
      { name: "web", state: "running" },
    ],
    checkFrom: at("09:56"),
    mayStop: true,
  },
  checked: {
    ...work,
    step: hqStep("checked", "ready to merge", { waits: true }),
    at: "checked",
    accepted: { by: DANA, at: at("09:40") },
    checkParts: 2,
    checkTookMs: 250_000,
    merger: you,
    mayMerge: true,
  },
  merging: {
    ...work,
    step: hqStep("checked", "merging", { tone: "busy" }),
    at: "checked",
    accepted: { by: DANA, at: at("09:40") },
    checkParts: 2,
    checkTookMs: 250_000,
    merger: you,
    merging: true,
  },
  merged: {
    ...work,
    step: hqStep("merged", "merged"),
    at: "merged",
    inMainAt: at("09:50"),
    release: { tag: "v1.5.0", state: "ready" },
  },
  live: {
    ...work,
    step: hqStep("live", "live"),
    at: "live",
    inMainAt: at("09:50"),
    live: { tag: "v1.5.0", at: at("09:58") },
  },
} as const satisfies Record<string, WorkProcess>;

/** Where a part runs for it, at a made-up address of its Mate's. */
const part = (name: string, host: string): ChangePart => ({
  key: `${name}:${host}`,
  name,
  mark: "running",
  words: "Running",
  address: { url: `https://${host}`, host, groupId: "plant-shop", mateProjectId: JUNO.id },
});

/**
 * Where the change runs right now, as its card is handed it (`ChangeCardFacts.sites`): the card
 * only keeps the place for it, under the crew's line, and draws what it is given.
 */
export const SITES = {
  /** Before Accept: its Draft's dev copy. */
  dev: {
    place: "draft",
    changed: [part("web", "webpool-2-1df2-3000.prg1.zerops.app")],
    unchanged: [],
  },
  /** After a passing Accept: its preview. */
  preview: {
    place: "preview",
    changed: [
      part("api", "apic12-1df2-3000.prg1.zerops.app"),
      part("web", "webc12-1df2-3000.prg1.zerops.app"),
    ],
    unchanged: [],
  },
} as const satisfies Record<string, ChangeSites>;

const press = () => {};
export const changeOf = (
  process: WorkProcess,
  waits = false,
  sites?: ChangeSites,
): CrewTaskChange => ({
  process,
  number: NUMBER,
  facts: sites === undefined ? FACTS : { ...FACTS, sites },
  waits,
  onPress: press,
});

/** The card's states the Crew tab and the side panel stand beside. */
export const CARD = {
  planning: { run: run("planning") },
  plan: { run: run("plan") },
  building: { run: run("working") },
  review: { run: run("review") },
  stopped: { run: run("stopped"), endedWhen: "11:42 AM" },
  setup: { proposal: PROPOSALS.metered, copies: COPIES.coming },
  setupFailed: { proposal: PROPOSALS.metered, copies: COPIES.failed },
  /** Every piece in and its run over: what the Draft's stops stand on. */
  built: { run: run("added") },
} as const satisfies Record<string, CrewTaskCardState>;

/** The Mate's other crew, which stands free in the tab whatever this task does. */
export const GUESTBOOK: CrewTaskTabCrew = {
  name: "Guestbook crew",
  line: { kind: "give", off: null, need: null },
  seats: [
    { handle: "ines", name: "Ines", tint: "coral", kind: "lead", state: "idle" },
    { handle: "rui", name: "Rui", tint: "olive", kind: "writer", state: "idle" },
  ],
  you: true,
};

/** The proposed crew as the Crew tab holds it once Edit crew wrote it there: not made yet. */
export const WRITTEN: CrewTaskTabCrew = {
  name: CREW_NAME,
  line: { kind: "create", missing: [] },
  seats: NEW_SEATS,
};
