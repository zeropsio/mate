/**
 * A task a crew takes, for `crew-task.flow.tsx`: the made-up Mate, reader and crew of the crew run
 * fixtures (`crew-run-card.fixtures.ts`: Juno's crew on a shop's catalogue), the crews a card
 * proposes, the copies a set-up makes, and the Draft the task's work ends in. Data only: the
 * stills that draw it are `CrewTaskStill` and `CrewTaskScene`.
 */
import type { CrewLineUpSeat } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CardPart, ChangeCardLinks } from "@t3tools/client-runtime/zerops/changeSites";
import type { CardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ProcessMate, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import { ThreadId } from "@t3tools/contracts";

import type {
  CrewTaskCardState,
  CrewTaskFrame,
  CrewTaskTabCrew,
} from "~/components/ask/__fixtures__/crewTask";
import type { CrewTaskChange } from "~/components/ask/CrewChangeCard";
import type { CrewCardJob } from "~/components/ask/crewCard.logic";
import type { CrewCopy, CrewProposal } from "~/components/ask/crewOnCard.logic";
import type { CrewRunCardInput } from "~/components/ask/crewRunCard.logic";

import { CREW_RUN_CARD_STATES } from "./crew-run-card.fixtures";
import {
  exampleProcess,
  type ExampleWork,
} from "@t3tools/client-runtime/zerops/work/__fixtures__/exampleWork";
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
  notes: {
    lead: "Opus 5.5 High",
    backend: "Opus 5.5 High",
    frontend: "GPT-6 Sol Extra High",
    erik: "GPT-6 Sol Extra High",
    vale: "Sonnet 5.5",
  },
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
 * The crew the Mate proposes, or the same crew standing: under each name what it runs on, the
 * longest of the catalog's names the fixtures have among them.
 */
const SEATS: ReadonlyArray<CrewLineUpSeat> = [
  seat("lead", "Nell", "violet", "lead", FRAME.notes["lead"]),
  seat("backend", "Theo", "sky", "writer", FRAME.notes["backend"]),
  seat("frontend", "Pax", "coral", "writer", FRAME.notes["frontend"]),
  seat("erik", "Edda", "amber", "writer", FRAME.notes["erik"]),
  seat("vale", "Vale", "rose", "reader", FRAME.notes["vale"]),
];

const job = (text: string, runsOn: string): CrewCardJob => ({ text, driver: undefined, runsOn });
const JOBS: ReadonlyMap<string, CrewCardJob> = new Map([
  [
    "lead",
    job("Plans the catalogue and reviews each finished piece.", "Claude Code · Opus 5.5 · High"),
  ],
  ["backend", job("Builds the catalogue's API and its tests.", "Claude Code · Opus 5.5 · High")],
  ["frontend", job("Builds the catalogue's pages.", "Codex · GPT-6 Sol · Extra High")],
  ["erik", job("Builds the product pictures and their zoom.", "Codex · GPT-6 Sol · Extra High")],
  ["vale", job("Reviews each finished piece against the goal.", "Claude Code · Sonnet 5.5")],
]);

const proposal = (fields: Partial<CrewProposal> = {}): CrewProposal => ({
  name: CREW_NAME,
  kind: "create",
  atWork: false,
  behind: null,
  seats: SEATS,
  you: FRAME.you,
  jobs: JOBS,
  held: null,
  where: null,
  missing: [],
  signIns: [],
  mateName: JUNO.name,
  acts: true,
  ...fields,
});

export const PROPOSALS = {
  /** A new crew, as the Mate proposes it for the task. */
  fresh: proposal(),
  /** A crew of a lead alone: nobody builds, so it is offered no task. */
  leadOnly: proposal({
    name: "Gate test crew",
    seats: [seat("lead", "Gil", "violet", "lead", "GPT-6 Sol")],
    jobs: null,
  }),
  /** Several dev services: the person places each builder in the Crew tab first. */
  held: proposal({ held: { words: "Choose where each builder works: Edit crew", edit: true } }),
  /** Its Draft holds code in several repositories: no crew starts in it. */
  acrossRepos: proposal({
    held: {
      words: "That Draft has code in several repositories. A crew works in a Draft of one.",
      edit: false,
    },
  }),
  /** The Mate isn't signed in to an agent a crewmate runs on: they say what they start on. */
  signIn: proposal({
    seats: SEATS.map((each) =>
      each.handle === "frontend" || each.handle === "erik"
        ? { ...each, note: "Claude Code" }
        : each,
    ),
    missing: ["Sign in to Codex first, or Pax and Edda start on Claude Code."],
    signIns: [{ agentId: "codex", name: "Codex" }],
  }),
  /** One of the Mate's crews stands: it is offered for the task. */
  standing: proposal({
    kind: "use",
    seats: SEATS,
    jobs: null,
  }),
  /** The standing crew works on another task: this one waits its turn. */
  busy: proposal({
    kind: "use",
    atWork: true,
    behind: null,
    seats: SEATS.map((each) =>
      each.kind === "writer" ? { ...each, state: "working" as const } : each,
    ),
    jobs: null,
  }),
  /** Another of the Mate's crews works: this new one waits its turn, said before the press. */
  behind: proposal({ behind: "Checkout crew" }),
  /** The work lives on an open Draft: the card says where it builds. */
  inDraft: proposal({
    kind: "use",
    seats: SEATS,
    jobs: null,
    where: "Builds in Draft · First page",
  }),
  /** While the Crew tab holds the crew, the card offers nothing the tab offers. */
  edited: proposal({ acts: false, inCrewTab: true, jobs: null }),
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

const COPIES = {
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
      copy("frontend", "Pax", "failed", "npm install failed: no package.json in this copy"),
      copy("erik", "Edda", "done"),
    ],
  },
} as const;

/** A fixture run's input by its state's name: the card reads it as a conversation would. */
export const run = (id: keyof typeof CREW_RUN_CARD_STATES) => CREW_RUN_CARD_STATES[id].input;

/** The same run built on main: no Draft holds its work. */
export const withNoDraft = (id: keyof typeof CREW_RUN_CARD_STATES): CrewRunCardInput => {
  const input = run(id);
  if (input.crew === null || input.crew.run === null) return input;
  const { draft: _draft, ...built } = input.crew.run;
  return { ...input, crew: { ...input.crew, run: built } };
};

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
const FACTS: CardFacts = {
  app: FRAME.app,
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
    merger: you,
    mayMerge: true,
  },
  merging: {
    ...work,
    step: hqStep("checked", "merging", { tone: "busy" }),
    at: "checked",
    accepted: { by: DANA, at: at("09:40") },
    checkParts: 2,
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
} as const satisfies Record<string, ExampleWork>;

/** Where a part runs for it, at a made-up address of its Mate's. */
const part = (name: string, host: string): CardPart => ({
  key: `${name}:${host}`,
  name,
  changed: true,
  mark: "running",
  words: "Running",
  address: { url: `https://${host}`, host, groupId: "plant-shop", mateProjectId: JUNO.id },
});

/**
 * Where the change runs right now, as its card and its sheet are handed it
 * (`CardFacts.links`): its tiles on the card, its rows in the sheet.
 */
export const SITES = {
  /** Before Accept: its Draft's dev copy. */
  dev: {
    kind: "copy",
    place: "draft",
    parts: [part("web", "webpool-2-a001-3000.prg1.zerops.app")],
  },
  /** After a passing Accept: its preview. */
  preview: {
    kind: "copy",
    place: "preview",
    parts: [
      part("api", "apic12-a001-3000.prg1.zerops.app"),
      part("web", "webc12-a001-3000.prg1.zerops.app"),
    ],
  },
} as const satisfies Record<string, ChangeCardLinks>;

const press = () => {};
export const changeOf = (
  process: ExampleWork,
  waits = false,
  links?: ChangeCardLinks,
  number = NUMBER,
): CrewTaskChange => ({
  process: exampleProcess(process),
  number,
  facts: { ...FACTS, ...(links === undefined ? {} : { links }) },
  waits,
  onPress: press,
});

/** The Board task a chapter is of, whose one card the crew's is there. */
export const BOARD_TASK = "Let shoppers save a cart for later";

/** The task's ways behind the crew card's ···, as its chapter's heading offered them. */
const WAYS = [
  { label: "Put back", way: { kind: "release" } },
  { label: "Open on the Board", way: { kind: "board" } },
  { label: "Open the chat", way: { kind: "chat" } },
] as const;

/** A taken Board task's head on the crew's card: done by hand or not. */
export const CHAPTER = {
  working: { done: false, ways: WAYS },
  done: { done: true, ways: WAYS },
} as const;

/** The Mate's crews, where the card cannot tell which one a task is for. */
export const CREWS = [
  { crewId: "crew5", name: CREW_NAME },
  { crewId: "crew6", name: "Guestbook crew" },
] as const;

const proposed = CREW_RUN_CARD_STATES.proposed.input;

const paused = run("pastUsage");
const building = run("working");
const added = run("added");
const reviewing = run("review");
/** The first piece still to start in the building run, and whose it is. */
const queued = building.crew!.board.tasks.find((task) => task.state === "queued")!;
/** Two pieces of the building run one builder left unfinished. */
const stoppedPieces = building
  .crew!.board.tasks.filter((task) => task.id.startsWith("piece-") && task.owner === queued.owner)
  .slice(-2);
/** The building run as it reports to its card on main: its run in no Draft. */
const { draft: _inDraft, ...onMain } = added.crew!.run!;

/** The task's run as the card reads it where the Mate has no crew yet, or which crew is unknown. */
export const RUNS = {
  noCrew: {
    ...proposed,
    crew: { ...proposed.crew!, status: "none" as const, crew: null, crewmates: [] },
  },
  pick: { ...proposed, crew: null, picks: true as const },
  /** A piece to review on a crew nobody reviews in: the reader sits in Reviews. */
  reviewYours: {
    ...reviewing,
    crew: {
      ...reviewing.crew!,
      crewmates: reviewing.crew!.crewmates.filter((crewmate) => crewmate.kind !== "reader"),
    },
  },
  /** A run started before runs lost their limits, paused at the hours it was given. */
  pastTime: { ...paused, crew: { ...paused.crew!, run: { ...paused.crew!.run!, reason: "time" } } },
  /** A piece that couldn't start: its builder's copy isn't set up. */
  cantStart: {
    ...building,
    crew: {
      ...building.crew!,
      attention: [
        {
          id: `cant-start:${queued.id}`,
          kind: "cant-start" as const,
          handle: queued.owner,
          taskId: queued.id,
          text: "its copy isn't set up (npm install failed: no package.json in this copy)",
          paths: [],
          host: null,
          at: at("09:50"),
        },
      ],
    },
  },
  /** Two pieces of one builder stopped: both are its builder's to try again. */
  twoStopped: {
    ...building,
    crew: {
      ...building.crew!,
      board: {
        tasks: building.crew!.board.tasks.map((task) =>
          stoppedPieces.includes(task) ? { ...task, state: "parked" as const } : task,
        ),
      },
      attention: stoppedPieces.map((task) => ({
        id: `parked:${task.id}`,
        kind: "parked" as const,
        handle: task.owner,
        taskId: task.id,
        text: "the check timed out twice",
        paths: [],
        host: null,
        at: at("09:50"),
      })),
    },
  },
  /**
   * Its run built on main and its report names no Draft: the Mate opened Draft #14 for its work in
   * the turn the report woke.
   */
  onMain: { ...added, crew: { ...added.crew!, run: onMain }, answered: new Set([14]) },
} as const satisfies Record<string, CrewTaskCardState["run"]>;

/** The Mate's words for a start a Mate not yet updated refused. */
export const NEEDS_UPDATE = "Juno needs its update to start this; it updates when idle.";

/** A start on main refused: the crew's last work is in no Draft yet. */
export const UNSHIPPED =
  "The crew's last work isn't in a Draft yet (Pax's copy holds Catalogue grid). Ask your Mate to ship it, then start again.";

/** The crew's word, before any press, that a builder's dev service is off main. */
export const OFF_MAIN = "appdev isn't on main";
/** A builder's dev service the Mate left on a Draft's branch as it shipped the last crew's work. */
export const ON_DRAFT = "appdev is on Draft #12's work";

/** The card's states the Crew tab and the side panel stand beside. */
export const CARD = {
  planning: { run: run("planning") },
  plan: { run: run("plan") },
  accepted: { run: run("accepted") },
  started: { run: run("started") },
  building: { run: run("working") },
  review: { run: run("review") },
  wrappingUp: { run: run("wrappingUp") },
  stopped: { run: withNoDraft("stopped"), endedWhen: "11:42 AM" },
  /** The same stop with its work in a Draft: the row is numbered, and opens while work is left. */
  stoppedInDraft: { run: run("stopped"), endedWhen: "11:42 AM" },
  setup: { proposal: PROPOSALS.fresh, copies: COPIES.coming },
  setupFailed: { proposal: PROPOSALS.fresh, copies: COPIES.failed },
  /** The same set-up as the crew's own feed tells it, which the top bar reads too. */
  making: { run: run("making"), copies: COPIES.coming },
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
  line: { kind: "create", missing: [], placesUnread: false },
  // The tab says no crewmate's agent under its name: its page does.
  seats: SEATS.map(({ note: _note, ...rest }) => rest),
};
