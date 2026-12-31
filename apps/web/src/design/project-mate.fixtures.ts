/**
 * A Mate's page's answers for the design flow: each state's Mate as `mateCards` and
 * `mateCardState` answer it, and its menu as `matePageMenu` groups it. From the production
 * projects read on 2026-12-09 (`project-mates.fixtures`).
 */
import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

import type { MateVersionRow } from "~/components/settingsNext/mates/mateLead.logic";
import type { BandServiceRow } from "~/components/settingsNext/places/places.logic";

export type MenuVerb = "restart" | "stop" | "rename" | "face" | "handOver" | "delete";

export interface MatePageRecord {
  readonly name: string;
  readonly face: { readonly tint: MateTintId; readonly shape: MateShapeId };
  readonly automated: boolean;
  readonly state: MateCardState;
  readonly whose: string | undefined;
  readonly readsConversation: boolean;
  /** The verbs its ⋯ offers this reader; held ones are drawn and not pressable. */
  readonly menu: ReadonlyArray<MenuVerb>;
  readonly held: ReadonlyArray<MenuVerb>;
  readonly costCents: number | undefined;
  readonly version: MateVersionRow;
  /** Its How it works rows open: a Reader's tab does not reach the Mate. */
  readonly reached: boolean;
  /**
   * Its stopped or failed operation's line, drawn in its alert with what HQ offers for it: End and
   * Continue for a stopped one, Hand over again for a failed hand-over (`again`).
   */
  readonly operation?: {
    readonly cause: string;
    readonly presses: ReadonlyArray<{
      readonly id: string;
      readonly word: "End" | "Continue" | "Hand over again";
    }>;
  };
  /** Both its Claude logins failed to sign out (`signOutLeft`). */
  readonly signOutLeft?: true;
  /** Its Claude token came with the project from another organization (`tokenLeftOut`). */
  readonly tokenLeftOut?: true;
  /** Its access to Stage and Production is missing (`observeMissing`); absent: it has it. */
  readonly access?: { readonly ownerChanged: boolean };
  /** Its own project's services with their use and cost, where the reader's role reads them. */
  readonly services?: {
    readonly rows: ReadonlyArray<BandServiceRow>;
    readonly cents: number | undefined;
  };
}

/** A day's use, hour by hour: `base` with `swing` laid over it in the shape `wave` names. */
const day = (base: number, swing: number, wave: "calm" | "busy" | "flat"): ReadonlyArray<number> =>
  Array.from({ length: 24 }, (_, hour) =>
    wave === "flat"
      ? base
      : wave === "calm"
        ? base + swing * Math.abs(Math.sin(hour / 3.2))
        : base + (hour % 7 === 3 ? swing : swing * 0.15),
  );

/**
 * One service of a Mate's own project as `mateServiceLines` names it: its role, its technical name
 * after it, how it stands, and where it runs its use now and over the last day.
 */
const service = (
  row: Pick<BandServiceRow, "serviceId" | "name" | "mark" | "detail" | "cents">,
  standing: "running" | "asleep",
  use?: {
    readonly now: readonly [number, number, number];
    readonly held: readonly [number, number, number];
    readonly wave: "calm" | "busy";
  },
): BandServiceRow => ({
  ...row,
  kind: row.detail,
  stopped: standing !== "running",
  scaling: standing === "running" ? "1 container" : undefined,
  standing: { mark: standing, words: standing === "running" ? "Running" : "Asleep" },
  usage:
    use === undefined
      ? undefined
      : {
          containers: 1,
          cores: { used: use.now[0], limit: use.held[0] },
          memoryGb: { used: use.now[1], limit: use.held[1] },
          diskGb: { used: use.now[2], limit: use.held[2] },
        },
  trend:
    use === undefined
      ? undefined
      : {
          cores: day(use.now[0] * 0.4, use.now[0] * 1.6, use.wave),
          memoryGb: day(use.now[1] * 0.8, use.now[1] * 0.3, use.wave),
          diskGb: day(use.now[2], 0, "flat"),
        },
});

const RUNNING: MateCardState = {
  word: "Running",
  tone: "success",
  cause: undefined,
  fix: undefined,
};
const ADMIN: ReadonlyArray<MenuVerb> = ["restart", "stop", "rename", "face", "handOver", "delete"];
const UP_TO_DATE: MateVersionRow = { title: "Mate 0.16.111", line: "Up to date", press: "check" };

const workStopped = (name: string, offered: boolean): MateCardState => ({
  word: "Work stopped",
  tone: "danger",
  cause: `${name} restarted and lost its work in progress`,
  fix: {
    verb: "restart",
    label: "Restart",
    offered,
    who: offered ? undefined : "A Developer, Admin or Owner fixes it",
  },
});

const dax = {
  name: "Dax",
  face: { tint: "olive", shape: "clover" },
  automated: false,
  state: workStopped("Dax", true),
  whose: "Jan Saidl’s",
  readsConversation: false,
  menu: ADMIN,
  held: ["face"],
  costCents: 1153,
  version: { title: "Mate 0.16.111", line: "0.16.112 available", press: "update", tone: "update" },
  reached: true,
} as const satisfies MatePageRecord;

export type MatePageRecordKey =
  | "mateweb-mate-dax"
  | "mateweb-developer-mate-dax"
  | "xyz-reader-mate-toby"
  | "kanboard-mate-tam"
  | "mosaic-mate-lumi"
  | "mateweb-mate-fia"
  | "xyz-mate-gael"
  | "p2many-mate-bea"
  | "mateweb-mate-dax-rolled-back"
  | "mateweb-mate-dax-update-held"
  | "mateweb-mate-dax-update-ordered"
  | "mateweb-mate-dax-update-waits"
  | "mateweb-mate-dax-nothing-newer"
  | "p2git-mate-move-stopped"
  | "p2git-mate-handover-failed"
  | "mateweb-mate-dax-observe-stopped"
  | "mateweb-mate-dax-sign-out-left"
  | "mateweb-mate-dax-token-left-out"
  | "mateweb-mate-dax-loader-zcp"
  | "mateweb-mate-dax-loader-held"
  | "mateweb-mate-dax-loader-waiting"
  | "mateweb-mate-dax-loader-mark"
  | "mateweb-mate-dax-loader-part-failed";

export const projectMateFixtures: Readonly<Record<MatePageRecordKey, MatePageRecord>> = {
  // Under the release loader (rows as mateVersionStanding and mateVersionRow answer them over Dax's
  // 0.16.111): Zerops Control Plane 9.428.0 is out and the Mate is current, so it alone is offered.
  "mateweb-mate-dax-loader-zcp": {
    ...dax,
    version: {
      line: "Zerops Control Plane 9.428.0 available",
      tone: "update",
      press: "update",
      busy: false,
      title: "Mate 0.16.111",
    },
  },
  // The organisation holds automatic updates: Update anyway installs past it, once.
  "mateweb-mate-dax-loader-held": {
    ...dax,
    version: {
      line: "Not updated: held by the organisation",
      tone: "muted",
      press: "update-anyway",
      title: "Mate 0.16.111",
    },
  },
  // The next version waits on the Mate's work.
  "mateweb-mate-dax-loader-waiting": {
    ...dax,
    version: {
      line: "Not updated: busy: a turn is running",
      tone: "muted",
      press: "update",
      title: "Mate 0.16.111",
    },
  },
  // 0.16.112 failed its check and the loader went back: no Update beside it.
  "mateweb-mate-dax-loader-mark": {
    ...dax,
    version: {
      line: "0.16.112 failed its check; staying on 0.16.111",
      tone: "failed",
      dot: true,
      title: "Mate 0.16.111",
    },
  },
  // The newest receipt's Zerops Control Plane part failed while the Mate part committed.
  "mateweb-mate-dax-loader-part-failed": {
    ...dax,
    version: {
      line: "Update failed: Zerops Control Plane 9.428.0: selfcheck failed",
      tone: "failed",
      dot: true,
      press: "retry-update",
      title: "Mate 0.16.111",
    },
  },
  "mateweb-mate-dax": dax,
  "mateweb-developer-mate-dax": { ...dax, menu: ["restart", "stop"], held: [] },
  // Dax was handed over: HQ ended its access to Stage and Production until someone allows it again.
  "mateweb-mate-dax-observe-stopped": {
    ...dax,
    access: { ownerChanged: true },
  },
  "mateweb-mate-dax-sign-out-left": { ...dax, signOutLeft: true },
  "mateweb-mate-dax-token-left-out": { ...dax, tokenLeftOut: true },
  // A move HQ stopped when the maker's Zerops sign-in ran out: its alert offers End and Continue.
  "p2git-mate-move-stopped": {
    ...dax,
    name: "Git",
    state: RUNNING,
    operation: {
      cause: "Moving stopped: your Zerops sign-in ran out",
      presses: [
        { id: "end-move", word: "End" },
        { id: "continue-move", word: "Continue" },
      ],
    },
  },
  // Zerops refused the hand-over's service write: HQ offers its Owner or Admin a new start.
  "p2git-mate-handover-failed": {
    ...dax,
    name: "Git",
    state: RUNNING,
    operation: {
      cause: "Hand-over failed · Zerops refused to change the Mate's service",
      presses: [{ id: "again-handover", word: "Hand over again" }],
    },
  },
  // zcp's in-place updater rolled 0.16.112 back: the row as mateVersionStanding answers it.
  "mateweb-mate-dax-rolled-back": {
    ...dax,
    version: {
      title: "Mate 0.16.111",
      line: "Update to 0.16.112 rolled back",
      tone: "failed",
      dot: true,
      press: "check",
    },
  },
  // The loader waits on a conversation's turn (waiting.mate "busy: <id>: active run"): Update stays
  // the press, and Open it in the line opens that conversation.
  "mateweb-mate-dax-update-held": {
    ...dax,
    version: {
      title: "Mate 0.16.111",
      line: "Not updated: a turn hasn't finished",
      tone: "update",
      press: "update",
      opens: "dax-conversation",
    },
  },
  // A person's Update, ordered while that turn runs: it goes once the turn ends.
  "mateweb-mate-dax-update-ordered": {
    ...dax,
    version: {
      title: "Mate 0.16.111",
      line: "Update to 0.16.112 waits: a turn hasn't finished",
      tone: "update",
      press: "update",
      busy: true,
      opens: "dax-conversation",
    },
  },
  // An ordered Update that something other than the Mate's work holds, in the loader's words.
  "mateweb-mate-dax-update-waits": {
    ...dax,
    version: {
      title: "Mate 0.16.111",
      line: "Update waits: no release source answered: HQ timed out",
      tone: "muted",
      press: "update",
      busy: true,
    },
  },
  // This tab's Update ended and the loader had nothing newer to install.
  "mateweb-mate-dax-nothing-newer": {
    ...dax,
    version: { title: "Mate 0.16.111", line: "Nothing newer: it runs 0.16.111" },
  },
  "xyz-reader-mate-toby": {
    name: "Toby",
    face: { tint: "amber", shape: "hexagon" },
    automated: false,
    state: workStopped("Toby", false),
    whose: "Ivan’s",
    readsConversation: true,
    menu: [],
    held: [],
    costCents: 312,
    version: { title: "Mate 0.16.111", compact: true },
    reached: false,
  },
  "kanboard-mate-tam": {
    name: "Tam",
    face: { tint: "sky", shape: "squircle" },
    automated: false,
    state: RUNNING,
    whose: "Yours",
    readsConversation: false,
    menu: ADMIN,
    held: [],
    costCents: 2140,
    services: {
      rows: [
        service(
          {
            serviceId: "zcp",
            name: "Tam's computer",
            mark: "computer",
            detail: "zcp · Mate 0.16.777",
            cents: 826,
          },
          "running",
          { now: [0.05, 0.53, 3.1], held: [2, 2.75, 5], wave: "calm" },
        ),
        service(
          {
            serviceId: "webpool",
            name: "Draft pool",
            mark: "pool",
            detail: "webpool",
            cents: 2149,
          },
          "asleep",
        ),
        service(
          {
            serviceId: "apipool",
            name: "Draft pool",
            mark: "pool",
            detail: "apipool",
            cents: 19,
          },
          "running",
          { now: [0.09, 0.4, 0.9], held: [2, 1, 2], wave: "busy" },
        ),
        service(
          {
            serviceId: "webstage",
            name: "Tam's app",
            mark: "runtime",
            detail: "webstage",
            cents: 321,
          },
          "running",
          { now: [0.09, 0.4, 0.9], held: [2, 2, 5], wave: "busy" },
        ),
        {
          serviceId: "other-spend",
          name: "Other",
          mark: "core",
          kind: undefined,
          stopped: false,
          scaling: undefined,
          usage: undefined,
          cents: 67,
        },
      ],
      cents: 3363,
    },
    version: UP_TO_DATE,
    reached: true,
  },
  "mosaic-mate-lumi": {
    name: "Lumi",
    face: { tint: "slate", shape: "hexagon" },
    automated: false,
    state: RUNNING,
    whose: "Yours",
    readsConversation: false,
    menu: ADMIN,
    held: [],
    costCents: 864,
    version: UP_TO_DATE,
    reached: true,
  },
  "mateweb-mate-fia": {
    name: "Fia",
    face: { tint: "sky", shape: "gem" },
    automated: false,
    state: { word: "Disk nearly full", tone: "warning", cause: undefined, fix: undefined },
    whose: "Alex’s",
    readsConversation: true,
    menu: ADMIN,
    held: [],
    costCents: 8068,
    version: UP_TO_DATE,
    reached: true,
  },
  "xyz-mate-gael": {
    name: "Gael",
    face: { tint: "rose", shape: "seal" },
    automated: true,
    state: RUNNING,
    whose: "Automated",
    readsConversation: true,
    menu: ADMIN,
    held: [],
    costCents: 1277,
    version: UP_TO_DATE,
    reached: true,
  },
  "p2many-mate-bea": {
    name: "Bea",
    face: { tint: "coral", shape: "pentagon" },
    automated: false,
    state: {
      word: "Stopped",
      tone: "neutral",
      cause: undefined,
      fix: { verb: "start", label: "Start", offered: true, who: undefined },
    },
    whose: "Yours",
    readsConversation: false,
    menu: ["rename", "face", "handOver", "delete"],
    held: [],
    costCents: 0,
    version: {
      title: "Mate 0.16.444",
      line: "An update is ready",
      press: "update",
      tone: "update",
    },
    reached: true,
  },
};
