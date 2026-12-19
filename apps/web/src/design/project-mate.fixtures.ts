/**
 * A Mate's page's answers for the design flow: each state's Mate as `mateCards` and
 * `mateCardState` answer it, its menu as `matePageMenu` groups it, and its own Drafts and
 * Previews as `devWork` answers them for one Mate. From the production projects read on
 * 2026-12-09 (`project-mates.fixtures`, `project-work.fixtures`).
 */
import type { DevWorkRead } from "@t3tools/client-runtime/data/devWork";
import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";
import type { ObserveCredentialRead } from "@t3tools/client-runtime/data";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

import type { MateBackupStatus } from "~/components/settingsNext/mates/mateBackup.logic";
import type { MateVersionRow } from "~/components/settingsNext/mates/mateLead.logic";

import { devWorkFixtures } from "./project-work.fixtures";

export type MenuVerb = "stop" | "rename" | "face" | "handOver" | "delete";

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
  readonly work: DevWorkRead;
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
  /** Its Daily backup row: the switch and what its server answers of the backup; absent: no row. */
  readonly backup?: { readonly on: boolean; readonly status?: MateBackupStatus };
  /** Observe as HQ's metadata answers it; absent: authorized, read as Jonah. */
  readonly observe?: Extract<ObserveCredentialRead["metadata"], { state: "known" }>["value"];
}

const RUNNING: MateCardState = {
  word: "Running",
  tone: "success",
  cause: undefined,
  fix: undefined,
};
const ADMIN: ReadonlyArray<MenuVerb> = ["stop", "rename", "face", "handOver", "delete"];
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

const NO_WORK: DevWorkRead = {
  line: "1 Mate · No Draft open",
  drafts: [],
  started: [],
  previews: [],
  together: { state: undefined, noAddress: false },
};

/** One Mate's own work out of its project's: its Drafts and Previews, nothing shared. */
const workOf = (record: keyof typeof devWorkFixtures, name: string): DevWorkRead => {
  const all = devWorkFixtures[record];
  return {
    ...NO_WORK,
    drafts: all.drafts.filter(({ mate }) => mate.name === name),
    previews: all.previews.filter(({ mate }) => mate.name === name),
  };
};

const dax = {
  name: "Dax",
  face: { tint: "olive", shape: "clover" },
  automated: false,
  state: workStopped("Dax", true),
  whose: "Jan Saidl’s",
  readsConversation: false,
  menu: ADMIN,
  held: ["face"],
  work: NO_WORK,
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
  | "p2git-mate-move-stopped"
  | "p2git-mate-handover-failed"
  | "mateweb-mate-dax-observe-stopped"
  | "mateweb-mate-dax-loader-zcp"
  | "mateweb-mate-dax-loader-held"
  | "mateweb-mate-dax-loader-waiting"
  | "mateweb-mate-dax-loader-mark"
  | "mateweb-mate-dax-loader-part-failed"
  | "mateweb-mate-dax-backup-taken"
  | "mateweb-mate-dax-backup-first"
  | "mateweb-mate-dax-backup-off"
  | "mateweb-mate-dax-backup-failed"
  | "mateweb-mate-dax-backup-waiting";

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
  // Its daily backup: the copy of this morning, 142 MB in a 1 GB bucket.
  "mateweb-mate-dax-backup-taken": {
    ...dax,
    state: RUNNING,
    backup: {
      on: true,
      status: { kind: "taken", at: "2026-12-19T03:12:00Z", bytes: 142_400_000 },
    },
  },
  // Switched on and no copy yet (a new Mate, or on again after off).
  "mateweb-mate-dax-backup-first": {
    ...dax,
    state: RUNNING,
    backup: { on: true, status: { kind: "first" } },
  },
  "mateweb-mate-dax-backup-off": { ...dax, state: RUNNING, backup: { on: false } },
  // zcp could not grow the bucket before today's copy: yesterday's stays the last good one.
  "mateweb-mate-dax-backup-failed": {
    ...dax,
    state: RUNNING,
    backup: {
      on: true,
      status: {
        kind: "failed",
        lastAt: "2026-12-18T03:12:00Z",
        why: { kind: "grow-failed", targetGb: 3 },
        retryAt: "2026-12-19T04:12:00Z",
      },
    },
  },
  // The disk was lost and the backup storage does not answer: Dax takes no message until it is read.
  "mateweb-mate-dax-backup-waiting": {
    ...dax,
    state: RUNNING,
    backup: { on: true, status: { kind: "waiting", why: "unreachable" } },
  },
  "mateweb-developer-mate-dax": { ...dax, menu: ["stop"], held: [] },
  // Jan handed Dax over: HQ ended Observe (stopped: owner_changed) until someone starts it again.
  "mateweb-mate-dax-observe-stopped": {
    ...dax,
    observe: { authorized: false, userId: null, expiresAt: null, stopped: "owner_changed" },
  },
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
  // The Mate said not now to 0.16.112: its words name the crewmate's turn, and the press stops it.
  "mateweb-mate-dax-update-held": {
    ...dax,
    version: {
      title: "Mate 0.16.111",
      line: "Not updated: Theo's turn hasn't finished",
      tone: "update",
      press: "stop-held",
    },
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
    work: workOf("xyz", "Toby"),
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
    work: workOf("kanboard", "Tam"),
    costCents: 2140,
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
    work: workOf("mosaic", "Lumi"),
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
    work: workOf("mateweb", "Fia"),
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
    work: workOf("xyz", "Gael"),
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
    work: NO_WORK,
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
