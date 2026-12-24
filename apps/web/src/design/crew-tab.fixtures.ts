/**
 * The Crew tab's page of crews as the board draws it: Opal's crews on a guestbook app, each state
 * of `/design-crew.html` a crop of the board names (`three`, `six`, `work`, `give`, `edit`,
 * `seat-menu`, `remove`, `new-empty`, `new-filled`, `created`, `written` (a home a proposal's
 * Edit wrote, never made), `empty`, and the `states` sheet), `waits` (crews not at work that wait
 * on the reader), `edit-six` (a crew of six edited) and `edit-asks-on` (a crew edited whose lead
 * asks before building).
 * Every crew is its snapshot as the Mate's feed carries it and its home as its files hold it.
 */
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import {
  ThreadId,
  type CrewAttention,
  type CrewLaneState,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import type { CrewCardRun } from "~/components/chat/appBar/CrewsCard";

import type { CrewDefinition, CrewMemberSpec } from "@t3tools/shared/crewHome";

/** The Mate the crews are of. */
export const OPAL = { name: "Opal", tint: "violet" as MateTintId };

interface Person {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
}

const person = (displayName: string, tint: MateTintId): Person => ({
  handle: displayName.toLowerCase(),
  displayName,
  tint,
});

const INES = person("Ines", "coral");
const THEO = person("Theo", "amber");
const MIRA = person("Mira", "olive");
const PAX = person("Pax", "sky");
const NELL = person("Nell", "rose");
const RUI = person("Rui", "sky");
const KIT = person("Kit", "coral");
const EDDA = person("Edda", "amber");
const MOSS = person("Moss", "sand");
const VALE = person("Vale", "olive");
const ODO = person("Odo", "violet");
const TAM = person("Tam", "rose");
const WREN = person("Wren", "amber");
/** A crewmate named in fourteen characters. */
const SERAPHINA = person("Seraphina-Rose", "coral");

/** One seat: who, where, and what its copy and its work are at. */
interface Seat {
  readonly who: Person;
  readonly kind: Crewmate["kind"];
  readonly lane?: CrewLaneState;
  readonly openTaskId?: string;
}

const lead = (who: Person): Seat => ({ who, kind: "lead" });
const builds = (who: Person, fields: Partial<Seat> = {}): Seat => ({
  who,
  kind: "writer",
  ...fields,
});
const reviews = (who: Person): Seat => ({ who, kind: "reader" });

const BASE = crewSnapshotFixture().crewmates.find((row) => row.kind === "writer")!;

function crewmateOf(crewId: string, seat: Seat): Crewmate {
  const writer = seat.kind === "writer";
  return {
    ...BASE,
    handle: seat.who.handle,
    displayName: seat.who.displayName,
    tint: seat.who.tint,
    kind: seat.kind,
    jobFirstLine: "",
    jobVersion: 1,
    promptVersions: { running: { brief: 1, job: 1 }, current: { brief: 1, job: 1 } },
    model: writer ? "claude-sonnet-5-5" : "claude-opus-5-5",
    effort: null,
    readOnly: !writer,
    host: writer ? "appdev" : null,
    currentThreadId: ThreadId.make(`thread-${crewId}-${seat.who.handle}`),
    stints: [],
    context: null,
    compactions: 0,
    memory: { entries: 0, unfiled: 0 },
    openTaskId: seat.openTaskId ?? null,
    queuedTaskIds: [],
    lane: writer
      ? {
          branch: `crew/${crewId}-${seat.who.handle}`,
          ahead: 0,
          insertions: 0,
          deletions: 0,
          dirty: false,
          check: null,
          state: seat.lane ?? "ready",
          detail: seat.lane === "failed" ? "npm ci stopped: the lock file is missing." : null,
        }
      : null,
    app: writer ? { state: "stopped", port: null, url: null } : null,
  };
}

const memberOf = (seat: Seat): CrewMemberSpec => ({
  handle: seat.who.handle,
  displayName: seat.who.displayName,
  kind: seat.kind,
  readOnly: seat.kind !== "writer",
  tint: seat.who.tint,
  ...(seat.kind === "writer" ? { host: "appdev", setup: "npm ci", check: "npm test" } : {}),
  restartAfterMerge: false,
  afterLandRestart: false,
  login: "claudeAgent",
  env: {},
  migrations: [],
  job: "",
});

/** A crew as its home holds it. */
const homeOf = (crewId: string, name: string, seats: ReadonlyArray<Seat>): CrewDefinition => ({
  crew: crewId,
  name,
  brief: { title: "Guestbook", text: "", doneWhen: [] },
  members: seats.map(memberOf),
});

/** A crew as the tab is handed it: its snapshot, and its home. */
export interface TabCrew {
  readonly snapshot: CrewSnapshot;
  readonly home: CrewDefinition;
  /** Its card as a new crew, before Create crew or pressed (`creating`); absent: it stands. */
  readonly made?: "new" | "creating";
  /** A colleague's crew: the reader may only read along. */
  readonly reads?: true;
}

const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

function crewOf(
  crewId: string,
  name: string,
  seats: ReadonlyArray<Seat>,
  fields: Partial<CrewSnapshot> = {},
): TabCrew {
  return {
    home: homeOf(crewId, name, seats),
    snapshot: crewSnapshotFixture({
      crewId,
      status: "applied",
      seq: 1,
      crew: { name, briefTitle: "", briefVersion: 1, briefExcerpt: "", createdAt: at(60) },
      crewmates: seats.map((seat) => crewmateOf(crewId, seat)),
      hosts: [],
      board: { tasks: [] },
      run: null,
      attention: [],
      devHosts: [{ host: "appdev", database: false }],
      landedNotDelivered: 0,
      lastError: null,
      ...fields,
    }),
  };
}

const BASE_TASK = crewSnapshotFixture().board.tasks[0]!;

/** A piece of the run, made after it started: landed, built or still to come. */
const piece = (id: string, number: number, owner: string, state: CrewTask["state"]): CrewTask => ({
  ...BASE_TASK,
  id,
  number,
  title: id,
  owner,
  state,
  source: "lead",
  createdAt: at(30),
  dependsOn: [],
  landedAt: state === "landed" ? at(5) : null,
});

const HEART = "Show a heart button beside each entry";
const run = (task: string, pieces: ReadonlyArray<CrewTask>): Partial<CrewSnapshot> => ({
  run: {
    ...crewSnapshotFixture().run!,
    state: "running",
    startedAt: at(45),
    from: { conversationId: "conversation-opal", task },
  },
  board: { tasks: pieces },
});

/** Mira's question, waiting on the reader. */
const MIRA_ASKS: CrewAttention = {
  id: "question:piece-3",
  kind: "question",
  handle: MIRA.handle,
  taskId: "piece-3",
  text: "Should a heart be undone with a second press?",
  paths: [],
  host: null,
  at: at(2),
};

/** The lead's plan of a run that was stopped, still waiting on the reader: it names nobody. */
const PLAN_WAITS: CrewAttention = {
  id: "plan:task-heart",
  kind: "plan",
  handle: null,
  taskId: null,
  text: null,
  paths: [],
  host: null,
  at: at(12),
};

/** Theo's question, left from a run that was stopped. */
const THEO_ASKS: CrewAttention = {
  ...MIRA_ASKS,
  id: "question:piece-7",
  handle: THEO.handle,
  taskId: "piece-7",
  text: "Should the README list every setting?",
};

/** A run that was stopped, for `task`. */
const stopped = (task: string): Partial<CrewSnapshot> => ({
  run: {
    ...crewSnapshotFixture().run!,
    state: "stopped",
    startedAt: at(50),
    from: { conversationId: "conversation-opal", task },
  },
});

const GUESTBOOK = crewOf("guestbook", "Guestbook crew", [lead(INES), builds(THEO), reviews(MIRA)]);
const DOCS = crewOf("docs", "Docs crew", [lead(INES), builds(THEO)]);
const CHECK = crewOf("check", "Check crew", [lead(INES), builds(THEO)]);

const WORKING = crewOf(
  "guestbook",
  "Guestbook crew",
  [lead(INES), builds(THEO, { openTaskId: "piece-2" }), reviews(MIRA)],
  {
    ...run("task-heart", [
      piece("piece-1", 1, THEO.handle, "landed"),
      piece("piece-4", 2, THEO.handle, "landed"),
      piece("piece-2", 3, THEO.handle, "working"),
      piece("piece-3", 4, THEO.handle, "queued"),
    ]),
    crew: { name: "Guestbook crew", briefTitle: HEART, briefVersion: 1, briefExcerpt: "" },
    attention: [MIRA_ASKS],
  },
);
const DOCS_UP_NEXT = crewOf("docs", "Docs crew", [lead(INES), builds(THEO)], {
  upNext: {
    at: at(3),
    task: "Write the README",
    from: { conversationId: "conversation-opal", task: "task-readme" },
  },
});

/** `waits`: Docs crew's task up next, with Theo's question and the lead's plan waiting. */
const DOCS_UP_NEXT_WAITS = crewOf("docs", "Docs crew", [lead(INES), builds(THEO)], {
  ...stopped("task-readme"),
  upNext: {
    at: at(3),
    task: "Write the README",
    from: { conversationId: "conversation-opal", task: "task-readme" },
  },
  attention: [THEO_ASKS, { ...PLAN_WAITS, id: "plan:task-readme" }],
});
/** `waits`: Check crew free, its run stopped, its lead's plan still waiting. */
const CHECK_PLAN_WAITS = crewOf("check", "Check crew", [lead(INES), builds(THEO)], {
  ...stopped("task-newest"),
  attention: [PLAN_WAITS],
});

/** `start-waits`: Docs crew's task taken, its start held by work Theo's copy still holds. */
const DOCS_START_WAITS = crewOf("docs", "Docs crew", [lead(INES), builds(THEO)], {
  run: null,
  starting: {
    run: "run-docs",
    ask: "task-search",
    draft: { number: 11 },
    waiting: 1,
    held: [
      {
        handle: THEO.handle,
        text: "Waits for your Mate to land or discard Theo's work (edits not committed).",
      },
    ],
  },
  crew: {
    name: "Docs crew",
    briefTitle: "Add search to the docs and its index page",
    briefVersion: 1,
    briefExcerpt: "",
  },
});
const RELEASE_COPY_FAILED = crewOf("release", "Release crew", [
  lead(INES),
  builds(THEO),
  builds(PAX, { lane: "failed" }),
]);

/** A crew of six: one lead, four builders, one reviewer. */
const SIX = crewOf("main", "Crew", [
  lead(NELL),
  builds(RUI),
  builds(KIT),
  builds(EDDA),
  builds(MOSS),
  reviews(VALE),
]);

const RELEASE_SEATS = [lead(INES), builds(THEO), builds(PAX)];
const RELEASE_SETTING_UP = crewOf("release", "Release crew", [
  lead(INES),
  builds(THEO),
  builds(PAX, { lane: "creating" }),
]);

/** The page as a state opens it, and the press it makes once drawn (a popover, a menu). */
export interface CrewTabState {
  readonly crews: ReadonlyArray<TabCrew>;
  readonly opened?: {
    readonly editing?: string;
    readonly removing?: string;
    readonly draft?: { readonly id: string; readonly definition: CrewDefinition | null };
  };
  readonly press?: string;
  /** Each crew's run as the crews card lists it: its pieces under way on its card. */
  readonly runs?: Readonly<Record<string, CrewCardRun>>;
}

const THREE = [GUESTBOOK, DOCS, CHECK];

const pieceNow = (
  taskId: string,
  handle: string,
  title: string,
  moves: boolean,
  why: string | null,
) => ({ taskId, title, handle, moves, why, time: { since: at(4) } });
/**
 * Guestbook crew at work: two pieces moving, one waiting on the person, three more up next; its
 * card draws them between its line and its people.
 */
const RUNS: Readonly<Record<string, CrewCardRun>> = {
  guestbook: {
    pieces: [
      pieceNow("t8", "theo", "Seed packets on the product page", true, null),
      pieceNow("t9", "mira", "Delivery estimates by postcode", true, null),
      pieceNow("t10", "ines", "A photo for every repotting step", false, "Waits for you"),
    ],
    now: {
      theo: { words: null, since: at(4) },
      mira: { words: null, since: at(4) },
    },
    next: [],
    still: null,
    upNext: null,
    runsOn: {},
  },
};

export const CREW_TAB_STATES: Readonly<Record<string, CrewTabState>> = {
  three: { crews: THREE },
  six: { crews: [SIX] },
  "edit-six": { crews: [SIX], opened: { editing: "main" } },
  work: { crews: [WORKING, DOCS_UP_NEXT, CHECK] },
  now: { crews: [WORKING, DOCS_UP_NEXT], runs: RUNS },
  "start-waits": { crews: [DOCS_START_WAITS, CHECK] },
  "copy-failed": { crews: [RELEASE_COPY_FAILED] },
  waits: { crews: [WORKING, DOCS_UP_NEXT_WAITS, CHECK_PLAN_WAITS] },
  edit: { crews: THREE, opened: { editing: "guestbook" } },
  "edit-work": { crews: [WORKING], opened: { editing: "guestbook" } },
  "edit-asks-on": {
    crews: [
      {
        home: { ...GUESTBOOK.home, leadAsksFirst: true },
        snapshot: {
          ...GUESTBOOK.snapshot,
          crew:
            GUESTBOOK.snapshot.crew === null
              ? null
              : { ...GUESTBOOK.snapshot.crew, leadAsksFirst: true },
        },
      },
      DOCS,
      CHECK,
    ],
    opened: { editing: "guestbook" },
  },
  "seat-menu": {
    crews: THREE,
    opened: { editing: "docs" },
    press: '[data-crew-id="docs"] button[data-crew-line-up-ghost="reader"]',
  },
  remove: { crews: THREE, opened: { removing: "guestbook" } },
  "new-empty": { crews: THREE, opened: { draft: { id: "crew2", definition: null } } },
  "new-filled": {
    crews: THREE,
    opened: {
      draft: { id: "crew2", definition: homeOf("crew2", "Release crew", RELEASE_SEATS) },
    },
  },
  created: { crews: [...THREE, RELEASE_SETTING_UP] },
  // A crew whose home a proposal's Edit wrote, never made: the same New crew card, from its home.
  written: {
    crews: [
      ...THREE,
      {
        home: homeOf("release", "Release crew", RELEASE_SEATS),
        snapshot: {
          ...crewOf("release", "Release crew", []).snapshot,
          status: "none",
          crew: null,
        },
      },
    ],
  },
  empty: {
    crews: [
      {
        home: homeOf("main", "", []),
        snapshot: crewSnapshotFixture({
          crewId: "main",
          crews: [],
          status: "none",
          crew: null,
          crewmates: [],
          board: { tasks: [] },
          run: null,
          attention: [],
          devHosts: [{ host: "appdev", database: false }],
          landedNotDelivered: 0,
        }),
      },
    ],
  },
};

/** `give`: the three crews, Give it a task pressed on the first, the Board's backlog in it. */
export const GIVE_CREWS = THREE;
export const GIVE_TASKS = [
  { id: "task-heart", title: HEART },
  { id: "task-newest", title: "Newest entries first" },
  { id: "task-readme", title: "Write the README" },
];

/** `states`: the sheet of a card's harder cases, each under its caption. */
export const STATE_SHEET: ReadonlyArray<{ readonly caption: string; readonly crew: TabCrew }> = [
  {
    caption: "No lead: an empty seat, nothing to give it",
    crew: crewOf("docs", "Docs crew", [builds(THEO), reviews(MIRA)]),
  },
  {
    caption: "Set-up failed: the failed mark on Pax",
    crew: crewOf("release", "Release crew", [
      lead(INES),
      builds(THEO),
      builds(PAX, { lane: "failed" }),
    ]),
  },
  {
    caption: "Nine crewmates",
    crew: crewOf("shop", "Shop crew", [
      lead(NELL),
      ...[RUI, KIT, EDDA, MOSS, ODO, TAM, WREN].map((who) => builds(who)),
      reviews(VALE),
    ]),
  },
  {
    caption: "A crewmate named 14 characters",
    crew: crewOf("guestbook", "Guestbook crew", [
      lead(INES),
      builds(SERAPHINA),
      builds(THEO),
      reviews(MIRA),
    ]),
  },
  {
    caption: "A crew named 28 characters, a task title of 90",
    crew: crewOf(
      "analytics",
      "Guestbook and analytics crew",
      [lead(INES), builds(THEO, { openTaskId: "piece-2" }), reviews(MIRA)],
      {
        ...run("task-long", [
          piece("piece-1", 1, THEO.handle, "landed"),
          piece("piece-2", 2, THEO.handle, "working"),
          piece("piece-3", 3, THEO.handle, "queued"),
          piece("piece-4", 4, THEO.handle, "queued"),
        ]),
        crew: {
          name: "Guestbook and analytics crew",
          briefTitle:
            "Show a heart button beside each entry and keep its count when the page is reloaded later",
          briefVersion: 1,
          briefExcerpt: "",
        },
      },
    ),
  },
  {
    caption: "A colleague's crew at work, read along",
    crew: {
      ...crewOf(
        "search",
        "Search crew",
        [lead(INES), builds(THEO, { openTaskId: "piece-2" }), reviews(MIRA)],
        {
          ...run("task-search", [
            piece("piece-1", 1, THEO.handle, "landed"),
            piece("piece-2", 2, THEO.handle, "working"),
            piece("piece-3", 3, THEO.handle, "queued"),
          ]),
          crew: {
            name: "Search crew",
            briefTitle: "Find an entry by its words",
            briefVersion: 1,
            briefExcerpt: "",
          },
        },
      ),
      reads: true,
    },
  },
  {
    caption: "A new crew with nobody leading: its name's row ends in its presses",
    crew: { ...crewOf("fresh", "", [builds(THEO)]), made: "new" },
  },
  {
    caption: "A new crew pressed: Creating… until it sets up",
    crew: { ...crewOf("fresh", "Signup crew", [lead(INES), builds(THEO)]), made: "creating" },
  },
  {
    caption: "A crew's name longer than its line",
    crew: crewOf(
      "campaigns",
      "Guestbook, newsletter, analytics and seasonal campaigns crew",
      [lead(INES), builds(THEO), reviews(MIRA)],
      {
        upNext: {
          at: at(3),
          task: "Show a heart button beside each entry and keep its count when the page is reloaded later",
          from: { conversationId: "conversation-opal", task: "task-long" },
        },
      },
    ),
  },
];
