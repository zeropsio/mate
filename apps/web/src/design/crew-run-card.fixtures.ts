/**
 * The crew run's card in each state of its life, over the crew fixture (`crewSnapshotFixture`) with
 * made-up names: a lead, three builders and a reviewer on a shop's catalogue. Each state is the
 * literal input `crewRunCard` reads, so the harness draws what a conversation would. Reached only
 * by the asks harness (`?crewRun=`, `?crew=`).
 */
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  crewSnapshotFixture,
  withCrewWork,
} from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type {
  CrewAttention,
  CrewRun,
  CrewRunEndReceipt,
  CrewSnapshot,
  CrewTask,
  Crewmate,
} from "@t3tools/contracts";

import type { CrewRunCardInput, CrewRunViewer } from "~/components/ask/crewRunCard.logic";

const FIXTURE = crewSnapshotFixture();
const CREW_RUN_CARD_KEY = "card-catalogue";
const at = (time: string) => `2026-09-27T${time}:00.000Z`;
/** The harness's now: the run started two hours before. */
const NOW = Date.parse(at("10:00"));

/** The fixture's crew under made-up names, and a reviewer beside them. */
const named: Readonly<Record<string, Pick<Crewmate, "displayName" | "jobFirstLine">>> = {
  lead: {
    displayName: "Nell",
    jobFirstLine: "Plans the catalogue and reviews each finished piece.",
  },
  backend: { displayName: "Theo", jobFirstLine: "Builds the catalogue's API and its tests." },
  frontend: { displayName: "Pax", jobFirstLine: "Builds the catalogue's pages." },
  erik: { displayName: "Edda", jobFirstLine: "Builds the product pictures and their zoom." },
};
const CREWMATES: ReadonlyArray<Crewmate> = [
  ...FIXTURE.crewmates.map((crewmate) => ({ ...crewmate, ...named[crewmate.handle] })),
  {
    ...FIXTURE.crewmates[0]!,
    handle: "vale",
    displayName: "Vale",
    tint: "rose",
    kind: "reader",
    jobFirstLine: "Reviews each finished piece against the goal.",
    currentThreadId: null,
    stints: [],
  },
];

/** The crew as its start makes its builders' copies: Theo's stands, the others' are on their way. */
const MAKING: ReadonlyArray<Crewmate> = CREWMATES.map((crewmate) =>
  crewmate.lane === null
    ? crewmate
    : {
        ...crewmate,
        lane: {
          ...crewmate.lane,
          state: crewmate.handle === "backend" ? ("ready" as const) : ("creating" as const),
          startedAt: "2026-09-27T09:59:28.000Z",
          ...(crewmate.handle === "backend" ? { stoodAt: "2026-09-27T09:59:50.000Z" } : {}),
        },
      },
);

/** The catalogue's pieces, in their plan's order, each with whose it is. */
const PIECES: ReadonlyArray<readonly [string, string]> = [
  ["Catalogue API: list, filter and page the products", "backend"],
  ["Product grid: the catalogue's main page", "frontend"],
  ["Thumbnails: every picture in three sizes", "erik"],
  ["Filters: size, colour and price", "frontend"],
  ["Product page: one product with its pictures", "frontend"],
  ["Image zoom: a closer look on the product page", "erik"],
  ["Search box: find a product by its name", "backend"],
  ["Sort: by price and by what is new", "backend"],
  ["Stock badges: sold out and the last few", "frontend"],
  ["Related products: three more under each product", "backend"],
  ["Category pages: one per category", "frontend"],
  ["Breadcrumbs: where in the catalogue you are", "frontend"],
  ["Empty states: nothing found, nothing in stock", "frontend"],
  ["Sitemap: every product for search engines", "backend"],
  ["Structured data: products as search engines read them", "backend"],
  ["Prices: in the shopper's currency", "backend"],
  ["Wish list: keep a product for later", "frontend"],
];

const TEMPLATE = FIXTURE.board.tasks.find((task) => task.id === "task-12")!;

/** The run's `n`th piece (from 1) in `state`, made after its run started. */
const piece = (n: number, state: CrewTask["state"], fields: Partial<CrewTask> = {}): CrewTask => {
  const [title, owner] = PIECES[(n - 1) % PIECES.length]!;
  return {
    ...TEMPLATE,
    id: `piece-${n}`,
    number: 100 + n,
    title: n > PIECES.length ? `${title.split(":")[0]} ${Math.ceil(n / PIECES.length)}` : title,
    owner,
    state,
    source: "lead",
    createdAt: at("08:05"),
    diffStat: null,
    landedCommit: state === "landed" ? `c0ffee${n}` : null,
    ...fields,
  };
};

/** Pieces `from`..`to` (from 1) in one state. */
const pieces = (from: number, to: number, state: CrewTask["state"]): ReadonlyArray<CrewTask> =>
  Array.from({ length: to - from + 1 }, (_, index) => piece(from + index, state));

const row = (
  kind: CrewAttention["kind"],
  handle: string | null,
  taskId: string | null,
  time: string,
  text: string | null = null,
  ask?: string,
): CrewAttention => ({
  id: `${kind}:${taskId ?? handle ?? "crew"}`,
  kind,
  handle,
  taskId,
  text,
  paths: [],
  host: null,
  ...(ask === undefined ? {} : { ask }),
  at: at(time),
});

/** A login at the run's 80% usage stop, `percent` full, holding `handles`; it renews in six days. */
const atStop = (login: string, handles: ReadonlyArray<string>, percent: number): CrewAttention => ({
  ...row("usage-limit", handles[0] ?? null, null, "09:42"),
  id: `usage-limit:${login}`,
  limit: { login, resetsAt: "2026-10-03T08:00:00.000Z", percent, stop: 80, handles: [...handles] },
});

const RUN: CrewRun = {
  ...FIXTURE.run!,
  id: "run-4",
  state: "running",
  startedAt: at("08:00"),
  ask: CREW_RUN_CARD_KEY,
  elapsedMs: 74 * 60_000,
  spentUsd: 0,
  usagePercent: 23,
  draft: { number: 11, branch: "catalogue" },
  options: { ...FIXTURE.run!.options, landing: "person" },
};

/** An earlier run's pieces: one taken off its plan, one in the code before this run started. */
const EARLIER: ReadonlyArray<CrewTask> = FIXTURE.board.tasks
  .filter((task) => task.createdAt < RUN.startedAt)
  .map((task) => (task.state === "landed" ? { ...task, landedAt: at("07:55") } : task));

/** The crew's frame, its run made of its own pieces: an earlier run's stand on the Board alone. */
const crew = (fields: Partial<CrewSnapshot>): CrewSnapshot => {
  const snapshot = crewSnapshotFixture({
    crewmates: CREWMATES,
    run: RUN,
    attention: [],
    board: { tasks: EARLIER },
    ...fields,
  });
  const ofRun = snapshot.board.tasks.filter((task) => !EARLIER.includes(task));
  return { ...withCrewWork({ ...snapshot, board: { tasks: ofRun } }), board: snapshot.board };
};

const tasks = (...groups: ReadonlyArray<ReadonlyArray<CrewTask> | CrewTask>) => ({
  tasks: [...EARLIER, ...groups.flat()],
});

const late =
  "The crew has waited 15 minutes for its copies: Edda's copy is still busy with earlier work. Stop the start, or wait.";

const OWNER: CrewRunViewer = { kind: "runs" };
const COLLEAGUE: CrewRunViewer = { kind: "reads", lock: "reads-along", owner: "Dana" };

export interface CrewRunCardState {
  readonly label: string;
  readonly title: string;
  readonly input: CrewRunCardInput;
  /** The Board task the proposal's run is for, on its quiet row. */
  readonly forTask?: string;
  /** The fold open from the first frame. */
  readonly unfolded?: boolean;
  /** When its run ended, as its report came: an ended row's time. */
  readonly endedAt?: string;
}

const state = (
  label: string,
  crewOf: CrewSnapshot | null,
  fields: Partial<CrewRunCardInput> & {
    readonly forTask?: string;
    readonly unfolded?: boolean;
    readonly title?: string;
    readonly endedAt?: string;
  } = {},
): CrewRunCardState => {
  const { forTask, unfolded, title, endedAt, ...input } = fields;
  return {
    label,
    title: title ?? "Build the shop's catalogue",
    ...(forTask === undefined ? {} : { forTask }),
    ...(unfolded === undefined ? {} : { unfolded }),
    ...(endedAt === undefined ? {} : { endedAt }),
    input: {
      key: CREW_RUN_CARD_KEY,
      proposal: {
        why: "Six pieces can be built at once; with three builders and a reviewer it is a day, not a week.",
        goal: "Build the shop's catalogue: a grid of every product with filters, a page per product with its pictures and zoom, and search.\n\n## Done when\n- A shopper finds a product by filter or by name and opens its page on the preview.",
      },
      crew: crewOf,
      report: null,
      answered: new Set(),
      working: new Set(),
      mateName: "Juno",
      viewer: OWNER,
      ready: true,
      draftHeld: null,
      meter: "plan" satisfies CrewMeter,
      plan: "your Claude plan",
      nowMs: NOW,
      clock: "24-hour",
      opensChanges: true,
      // Codex has room: a crewmate held by Claude's limit can go on with it.
      openLogins: [{ id: "codex", label: "Codex", agent: "codex", tools: true }],
      ...input,
      // A colleague reading along may stop nothing, as the Crew tab's head rules.
      stops: (input.viewer ?? OWNER).kind === "runs",
    },
  };
};

const report = (
  end: CrewRunEndReceipt["end"],
  landed: ReadonlyArray<string>,
): CrewRunEndReceipt => ({
  run: RUN.id,
  ask: CREW_RUN_CARD_KEY,
  end,
  landed,
});

const BUILDERS = new Set(["backend", "frontend", "erik"]);

/** Every state of the card, by the `?crewRun=` that shows it. */
export const CREW_RUN_CARD_STATES = {
  proposed: state("Proposed", crew({ run: null })),
  task: state("Proposed, for a Board task", crew({ run: null }), {
    forTask: "Catalogue for the spring sale",
  }),
  colleagueProposed: state("Proposed, a colleague reading", crew({ run: null }), {
    viewer: COLLEAGUE,
  }),
  elsewhere: state("Another run works", crew({ run: { ...RUN, ask: "card-other" } })),
  noLead: state(
    "No lead",
    crew({ run: null, crewmates: CREWMATES.filter((crewmate) => crewmate.kind !== "lead") }),
  ),
  starting: state(
    "Starting",
    crew({
      run: null,
      starting: {
        run: "run-4",
        ask: CREW_RUN_CARD_KEY,
        draft: { number: 11 },
        waiting: 3,
      },
    }),
  ),
  making: state(
    "Starting: one builder's copy is made, two are on their way",
    crew({
      run: null,
      starting: { run: "run-4", ask: CREW_RUN_CARD_KEY, draft: { number: 11 }, waiting: 2 },
      crewmates: MAKING,
      board: { tasks: [] },
    }),
  ),
  late: state(
    "A copy is late",
    crew({
      run: null,
      starting: {
        run: "run-4",
        ask: CREW_RUN_CARD_KEY,
        draft: { number: 11 },
        waiting: 1,
      },
      attention: [row("draft-refused", "erik", null, "09:45", late, CREW_RUN_CARD_KEY)],
    }),
  ),
  withMate: state(
    "Starting: a copy's work waits on the Mate",
    crew({
      run: null,
      starting: {
        run: "run-4",
        ask: CREW_RUN_CARD_KEY,
        draft: { number: 11 },
        waiting: 1,
        held: [
          {
            handle: "erik",
            text: "Waits for your Mate to land or discard Edda's work (edits not committed).",
          },
        ],
      },
    }),
  ),
  refused: state(
    "Could not start: the reason, with the press that clears it",
    crew({
      run: null,
      attention: [
        row(
          "draft-refused",
          "erik",
          null,
          "09:45",
          "Edda's copy holds 2 files the Draft “catalogue” doesn't have. Add or drop them, then start again.",
          CREW_RUN_CARD_KEY,
        ),
      ],
    }),
  ),
  planning: state("Planning: a ring on the lead", crew({}), { working: new Set(["lead"]) }),
  planningNear: state(
    "Planning, near a limit: the limit under what the crew is at",
    crew({ run: { ...RUN, usagePercent: 74 } }),
    { working: new Set(["lead"]) },
  ),
  leadAsks: state(
    "The lead asks you, planning",
    crew({
      attention: [
        row(
          "question",
          "lead",
          null,
          "09:48",
          "Should the catalogue list items that are out of stock?",
        ),
      ],
    }),
  ),
  plannedNothing: state(
    "The lead planned nothing: its last words, your reply",
    crew({
      attention: [
        row(
          "nothing-planned",
          "lead",
          null,
          "09:48",
          "I couldn't verify the README's first heading because the read-only command was denied.",
        ),
      ],
    }),
  ),
  leadPlanUsedUp: state(
    "The lead's Claude plan is used up, planning",
    crew({
      attention: [
        {
          ...row("usage-limit", "lead", null, "09:48"),
          id: "usage-limit:lead",
          limit: { login: "claudeAgent", resetsAt: at("23:00") },
        },
      ],
    }),
  ),
  plan: state(
    "The plan waits on you: open, Accept under its pieces",
    crew({
      board: tasks(pieces(1, 17, "proposed")),
      attention: [row("plan", "lead", null, "09:54")],
    }),
  ),
  accepted: state(
    "The plan accepted: its pieces up next, nothing started yet",
    crew({ board: tasks(pieces(1, 17, "queued")) }),
  ),
  started: state(
    "Each builder on its first piece: a ring on each builder",
    crew({ board: tasks(pieces(1, 3, "working"), pieces(4, 17, "queued")) }),
    { working: BUILDERS },
  ),
  working: state(
    "Building: a ring on each builder, the meter moving",
    crew({
      board: tasks(pieces(1, 2, "landed"), pieces(3, 6, "working"), pieces(7, 17, "queued")),
    }),
    { working: BUILDERS },
  ),
  long: state(
    "A plan of 54: three being built, one waits on you, 21 planned, 29 in the code",
    crew({
      board: tasks(
        pieces(1, 29, "landed"),
        pieces(30, 32, "working"),
        piece(33, "ready"),
        pieces(34, 54, "queued"),
      ),
    }),
    { working: BUILDERS },
  ),
  eleven: state(
    "Eleven pieces, ten in the code",
    crew({ board: tasks(pieces(1, 10, "landed"), piece(11, "working")) }),
    { working: new Set(["frontend"]), title: "Build the shop's catalogue pages" },
  ),
  blocked: state(
    "A piece waits for another",
    crew({
      board: tasks(
        piece(1, "working"),
        piece(2, "working"),
        piece(3, "working", { dependsOn: ["piece-1"] }),
        piece(6, "working", { dependsOn: ["piece-3"] }),
        pieces(7, 17, "queued"),
        pieces(4, 5, "queued"),
      ),
    }),
    { working: new Set(["backend", "frontend"]) },
  ),
  review: state(
    "A piece is ready for you: Review it",
    crew({
      board: tasks(pieces(1, 3, "landed"), pieces(4, 7, "review"), pieces(8, 17, "queued")),
      attention: [4, 5, 6, 7].map((n) =>
        row("ready-to-land", PIECES[n - 1]![1], `piece-${n}`, "09:08"),
      ),
    }),
  ),
  question: state(
    "A question",
    crew({
      board: tasks(
        pieces(1, 2, "landed"),
        piece(3, "working"),
        piece(4, "blocked", {
          question: "Should sold-out sizes still show in the filter, greyed out?",
        }),
        pieces(5, 6, "working"),
        pieces(7, 17, "queued"),
      ),
      attention: [
        row(
          "question",
          "frontend",
          "piece-4",
          "09:42",
          "Should sold-out sizes still show in the filter, greyed out?",
        ),
      ],
    }),
    { working: new Set(["backend", "erik"]) },
  ),
  choice: state(
    "A crewmate's question: its choices as presses",
    crew({
      board: tasks(
        pieces(1, 2, "landed"),
        piece(3, "working"),
        piece(4, "blocked", { question: "Does the $4 fee apply per plant or per order?" }),
        pieces(5, 6, "working"),
        pieces(7, 17, "queued"),
      ),
      attention: [
        {
          ...row(
            "question",
            "frontend",
            "piece-4",
            "09:42",
            "Does the $4 fee apply per plant or per order?",
          ),
          choices: ["Per plant", "Per order"],
        },
      ],
    }),
    { working: new Set(["backend", "erik"]) },
  ),
  answered: state(
    "The crewmate's question answered: its piece goes on",
    crew({
      board: tasks(pieces(1, 2, "landed"), pieces(3, 6, "working"), pieces(7, 17, "queued")),
    }),
    { working: BUILDERS },
  ),
  named: state(
    "A Mate's second crew: its card names it",
    crew({
      crewId: "release",
      crews: ["main", "release"],
      crew: { ...FIXTURE.crew!, name: "Release crew" },
      board: tasks(pieces(1, 2, "landed"), pieces(3, 6, "working"), pieces(7, 17, "queued")),
    }),
    { working: BUILDERS, title: "Ship the spring sale" },
  ),
  allIn: state(
    "Every piece in: its lead finishes",
    crew({ board: tasks(pieces(1, 17, "landed")) }),
    {
      working: new Set(["lead"]),
    },
  ),
  wrappingUp: state(
    "Finished: its work is on the way into its Draft",
    crew({ run: { ...RUN, state: "finishing" }, board: tasks(pieces(1, 17, "landed")) }),
  ),
  finishLeft: state(
    "Every piece in, its finish refused as the code moved on: its last words, Stop keeps its work",
    crew({
      board: tasks(pieces(1, 17, "landed")),
      attention: [
        {
          ...row(
            "finish-left",
            "lead",
            null,
            "10:12",
            "The landed work is no longer on appdev's branch, so I couldn't finish the run.",
          ),
          unverified: true,
        },
      ],
    }),
  ),
  allInNoLead: state(
    "Every piece in, no lead: Finish is the reader's",
    crew({
      crewmates: CREWMATES.filter((crewmate) => crewmate.kind !== "lead"),
      board: tasks(pieces(1, 17, "landed")),
    }),
  ),
  failed: state(
    "A check fails",
    crew({
      board: tasks(
        pieces(1, 3, "landed"),
        piece(4, "working"),
        piece(5, "working"),
        piece(6, "rework"),
        pieces(7, 17, "queued"),
      ),
      attention: [
        row("check-failed", "erik", "piece-6", "09:40", "3 tests fail in thumbnails.test.ts"),
      ],
    }),
    { working: new Set(["frontend"]) },
  ),
  interrupted: state(
    "A piece was interrupted",
    crew({
      board: tasks(
        pieces(1, 3, "landed"),
        piece(4, "working"),
        piece(6, "working"),
        pieces(7, 17, "queued"),
      ),
      attention: [
        row("interrupted", "erik", "piece-6", "09:40", "its turn was cut short by a restart"),
      ],
    }),
    { working: new Set(["frontend"]) },
  ),
  stalled: state(
    "A piece isn't moving",
    crew({
      board: tasks(
        pieces(1, 3, "landed"),
        piece(4, "working"),
        piece(5, "working"),
        piece(6, "working"),
        pieces(7, 17, "queued"),
      ),
      attention: [
        row("stalled", "erik", "piece-6", "09:31", "its last three turns ended with no result"),
      ],
    }),
    { working: new Set(["frontend"]) },
  ),
  leadReviews: state(
    "The lead reviews and adds",
    crew({
      run: { ...RUN, options: { ...RUN.options, landing: "lead" } },
      board: tasks(
        pieces(1, 6, "landed"),
        pieces(7, 8, "working"),
        piece(9, "review"),
        pieces(10, 17, "queued"),
      ),
    }),
    { working: new Set(["lead", "backend", "frontend"]) },
  ),
  paused: state(
    "Paused",
    crew({
      run: { ...RUN, state: "paused", reason: "person" },
      board: tasks(pieces(1, 6, "landed"), pieces(7, 17, "queued")),
    }),
  ),
  held: state(
    "Edda's Codex plan at the crew's stop: the others work on, its row moves or keeps it going",
    crew({
      board: tasks(pieces(1, 4, "landed"), pieces(5, 6, "working"), pieces(7, 17, "queued")),
      attention: [atStop("codex", ["erik"], 84)],
    }),
    {
      working: new Set(["frontend"]),
      openLogins: [
        { id: "claudeAgent", label: "Claude Code", agent: "claude-code", tools: true },
        { id: "codex", label: "Codex", agent: "codex", tools: true },
      ],
    },
  ),
  heldAll: state(
    "Every plan at the crew's stop: nobody works, the crew at its limit, a row per plan",
    crew({
      run: { ...RUN, usagePercent: 82 },
      board: tasks(pieces(1, 4, "landed"), pieces(5, 6, "working"), pieces(7, 17, "queued")),
      attention: [
        atStop("claudeAgent", ["lead", "backend", "frontend", "vale"], 82),
        atStop("codex", ["erik"], 84),
      ],
    }),
  ),
  pastUsage: state(
    "A run paused at its usage stop before stops were each plan's: why, Resume",
    crew({
      run: { ...RUN, state: "paused", reason: "usage", usagePercent: 80, pausedAt: at("09:42") },
      board: tasks(pieces(1, 8, "landed"), pieces(9, 17, "queued")),
    }),
  ),
  stopped: state(
    "Stopped, nothing left for you: one row",
    crew({
      run: { ...RUN, state: "stopped", elapsedMs: 233 * 60_000, usagePercent: 58 },
      board: tasks(pieces(1, 6, "landed"), pieces(7, 17, "queued")),
    }),
    { endedAt: at("09:48") },
  ),
  stoppedOpen: state(
    "Stopped, its row opened: who did what, and what it used",
    crew({
      run: { ...RUN, state: "stopped", elapsedMs: 233 * 60_000, usagePercent: 58 },
      board: tasks(pieces(1, 6, "landed"), piece(7, "discarded"), pieces(8, 17, "queued")),
    }),
    { unfolded: true, endedAt: at("09:48") },
  ),
  stoppedReview: state(
    "Stopped, something left: Review it, Drop it",
    crew({
      run: { ...RUN, state: "stopped", elapsedMs: 233 * 60_000, usagePercent: 58 },
      board: tasks(pieces(1, 6, "landed"), piece(7, "review"), pieces(8, 17, "queued")),
      attention: [row("ready-to-land", PIECES[6]![1], "piece-7", "09:40")],
    }),
    { endedAt: at("09:48") },
  ),
  dev: state(
    "A crewmate asks to show its work: Show it, Not now",
    crew({
      board: tasks(pieces(1, 2, "landed"), pieces(3, 4, "working"), pieces(5, 17, "queued")),
      attention: [{ ...row("show-on-dev", "frontend", null, "09:50"), host: "appdev" }],
    }),
    { working: new Set(["backend"]) },
  ),
  checking: state(
    "The crew's reviewer has it: a ring on the reviewer",
    crew({
      board: tasks(
        pieces(1, 3, "landed"),
        piece(4, "review", { reviewing: ["vale"] }),
        pieces(5, 17, "queued"),
      ),
    }),
    { working: new Set(["vale"]) },
  ),
  sentBack: state(
    "The reviewer sent it back: no press, the builder is on it",
    crew({
      board: tasks(
        pieces(1, 3, "landed"),
        piece(4, "rework", {
          review: { verdict: "reject", note: "The size filter does not clear.", by: "vale" },
        }),
        pieces(5, 17, "queued"),
      ),
    }),
    { working: new Set(["frontend"]) },
  ),
  near: state(
    "Near a limit: that limit comes up, alone",
    crew({
      run: {
        ...RUN,
        usagePercent: 66,
      },
      board: tasks(pieces(1, 9, "landed"), pieces(10, 11, "working"), pieces(12, 17, "queued")),
    }),
    { working: new Set(["backend", "frontend"]) },
  ),
  finishing: state(
    "Started again on what was left",
    crew({
      run: { ...RUN, id: "run-5", startedAt: at("09:30"), elapsedMs: 20 * 60_000 },
      board: tasks(pieces(1, 6, "landed"), piece(7, "working"), pieces(8, 17, "queued")),
    }),
    {
      working: new Set(["backend"]),
      report: report(
        { kind: "not-finished", holding: [] },
        PIECES.slice(0, 6).map(([title]) => title),
      ),
    },
  ),
  added: state(
    "Finished: one row, the Draft it went into",
    crew({ run: { ...RUN, state: "finished" }, board: tasks(pieces(1, 17, "landed")) }),
    {
      report: report(
        {
          kind: "draft",
          drafts: [{ host: "appdev", branch: "catalogue", head: "c".repeat(40) }],
          holding: [],
        },
        PIECES.map(([title]) => title),
      ),
      endedAt: at("09:36"),
    },
  ),
  nothing: state("Ended with nothing to add", crew({ run: { ...RUN, state: "finished" } }), {
    title: "Check the catalogue against the brief",
    report: report({ kind: "no-draft" }, []),
  }),
  replaced: state(
    "A later run replaced it",
    crew({ run: { ...RUN, id: "run-5", ask: "card-other" } }),
    {
      report: report(
        {
          kind: "not-finished",
          holding: [
            { task: PIECES[6]![0], copy: "Theo" },
            { task: PIECES[8]![0], copy: null },
          ],
        },
        PIECES.slice(0, 6).map(([title]) => title),
      ),
    },
  ),
  colleague: state(
    "A colleague reading",
    crew({
      board: tasks(pieces(1, 3, "landed"), pieces(4, 7, "review"), pieces(8, 17, "queued")),
      attention: [4, 5, 6, 7].map((n) =>
        row("ready-to-land", PIECES[n - 1]![1], `piece-${n}`, "09:08"),
      ),
    }),
    // A colleague reading along stops nothing; this page has no conversation panel, so its marks
    // are named on hover and open nothing.
    { viewer: COLLEAGUE },
  ),
  one: state(
    "One piece",
    crew({
      board: tasks(piece(1, "review", { title: "Basket totals: round once, at the end" })),
      attention: [row("ready-to-land", "backend", "piece-1", "09:56")],
    }),
    { title: "Fix the basket's rounding" },
  ),
  oneEnded: state(
    "One piece, finished",
    crew({
      run: { ...RUN, state: "finished" },
      board: tasks(piece(1, "landed", { title: "Basket totals: round once, at the end" })),
    }),
    {
      title: "Fix the basket's rounding",
      report: report(
        {
          kind: "draft",
          drafts: [{ host: "shopdev", branch: "catalogue", head: "c".repeat(40) }],
          holding: [],
        },
        ["Basket totals: round once, at the end"],
      ),
    },
  ),
  many: state(
    "39 pieces",
    crew({
      board: tasks(pieces(1, 4, "review"), pieces(5, 39, "queued")),
      attention: [1, 2, 3, 4].map((n) =>
        row("ready-to-land", PIECES[n - 1]![1], `piece-${n}`, "09:10"),
      ),
    }),
    { title: "Build the shop's design system" },
  ),
} satisfies Readonly<Record<string, CrewRunCardState>>;
