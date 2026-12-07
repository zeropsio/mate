import type { MenuGroup, MenuMate, MenuTree } from "@t3tools/client-runtime/data";
import type { currentWorkLine } from "@t3tools/client-runtime/zerops";
import { mateConversationOffers } from "@t3tools/client-runtime/zerops/mateAccess";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import type { MateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import {
  DROPPED_WORD,
  showsWorkNumber,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { statusLabel } from "@t3tools/client-runtime/zerops/statusPresentation";
import type { HqCurrentWork, HqMateEntry } from "@t3tools/shared/hqStream";
import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";
import { agentNameOf } from "@t3tools/shared/threadStatus";

import { MATE_STOP_WORDS, type MateRowSecond } from "~/components/zerops/SidebarMateRow.logic";
import type { ZeropsMenuSeparator } from "~/components/zerops/ZeropsProjectMenu";
import type { AddMateDoor } from "~/zerops/addMateDoor";
import { automatedMateOutOfCredit } from "~/zerops/automatedMate.logic";
import { mateFailureWords } from "~/zerops/noticeWords";

/** A section keeps its application's HQ rows in HQ order, including open births. */
export function projectMates(
  groups: ReadonlyArray<MenuGroup>,
  groupId: string,
): ReadonlyArray<MenuMate> | undefined {
  return groups
    .find((group) => group.id === groupId)
    ?.members.filter((member) => member.kind === "mate");
}

export function mateSettingsLocation(groupId: string, mate: string) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "mates", mate },
  } as const;
}

/**
 * A Mate's settings page from where only its project is known (its chat): the page finds a Mate
 * by its menu key, its birth's id while it has one, so the project's Mate is looked up by its
 * project; `null` while the project's Mates do not list it.
 */
export function mateSettingsOf(
  groups: ReadonlyArray<MenuGroup>,
  groupId: string,
  projectId: string,
) {
  const member = projectMates(groups, groupId)?.find((mate) => mate.projectId === projectId);
  return member === undefined ? null : mateSettingsLocation(groupId, member.key);
}

/** A saved link follows a Mate whose current application HQ names to this reader. */
export function mateSettingsTarget(
  tree: Pick<MenuTree, "state" | "groups">,
  groupId: string,
  key: string,
) {
  if (tree.state === "loading") return { kind: "loading" } as const;
  if (tree.state !== "known") return { kind: "unavailable" } as const;
  for (const group of tree.groups) {
    const member = group.members.find(
      (row): row is MenuMate => row.kind === "mate" && row.key === key,
    );
    if (member === undefined) continue;
    if (member.visibility === "listed") {
      return { kind: group.id === groupId ? "no-access" : "missing" } as const;
    }
    const coming = member.birth !== null && member.placement?.mate == null;
    if (!coming && member.visibility === "unknown") return { kind: "loading" } as const;
    if (group.id !== groupId) return { kind: "moved", groupId: group.id } as const;
    if (coming) return { kind: "coming", member } as const;
    if (member.projectId !== null && member.placement?.mate != null) {
      return { kind: "mate", member, projectId: member.projectId } as const;
    }
    break;
  }
  return { kind: "missing" } as const;
}

/** An open birth uses its plan until HQ places the Mate. */
export function isAutomatedMate(member: MenuMate): boolean {
  return (member.placement?.mate?.automated ?? member.intent?.automated) === true;
}

export function mateTabOffers(
  addDoor: AddMateDoor["kind"],
  managesOrganization: boolean,
  hasAutomated = false,
) {
  const addMate = addDoor === "offered";
  return {
    addMate,
    addAutomatedMate: managesOrganization && addMate,
    showAutomated: hasAutomated || managesOrganization,
  };
}

interface OfferedAction {
  readonly id: string;
  readonly disabled?: boolean;
}

/** Place actions admitted by the Mate's role and lifecycle in their one spot on the page. */
export function matePageOffers<Action extends OfferedAction>(
  entries: ReadonlyArray<Action | ZeropsMenuSeparator>,
) {
  const actions = entries.filter((entry): entry is Action => !("separator" in entry));
  const action = (id: string) => actions.find((entry) => entry.id === id);
  const offered = (id: string) => actions.find((entry) => entry.id === id && !entry.disabled);
  return {
    restart: action("restart"),
    start: action("start"),
    rename: offered("rename-agent"),
    face: offered("face"),
    stop: offered("stop"),
    handOver: offered("assign"),
    access: offered("access"),
    move: offered("move"),
    delete: offered("delete"),
    // End, then Continue: the version row's pair ends on its primary.
    recovery: actions
      .filter(
        (entry) =>
          !entry.disabled && (entry.id.startsWith("continue-") || entry.id.startsWith("end-")),
      )
      .sort(
        (left, right) =>
          Number(left.id.startsWith("continue-")) - Number(right.id.startsWith("continue-")),
      ),
  };
}

export type MateChip = {
  readonly label: string;
  readonly tone: "neutral" | "info" | "success" | "warning" | "danger";
  readonly kind?: "needs-you" | "waits-on" | "stopped" | "not-answering" | "restart-failed";
  readonly powerDisabled?: true;
  readonly changeLine?: string;
  readonly detail?: string;
  readonly needsAttention?: true;
  readonly stoppedReason?: string;
  readonly reportedError?: string;
  /** The Mates list's one ranked line; absent while the Mate is calm with no change. */
  readonly row?: MateListLine;
};

type MateListMark =
  | { readonly kind: "dot"; readonly tone: "warning" | "danger" | "neutral" }
  | {
      readonly kind: "change";
      readonly stop: WorkStop | null;
      readonly tone: "own" | "attention" | "failed";
      readonly dropped: boolean;
    };

export interface MateListLine {
  readonly text: string;
  readonly mark?: MateListMark;
}

export type MateConnection = "connecting" | "not-answering" | "online" | "updating";

/**
 * The Mate's page reads its link as this tab sees it: "Updating…" while this tab's link says so,
 * "Connecting…" until linked and within an absence's grace. A list row says only an absence past its
 * grace, from HQ's presence (the caller passes that `offlineSince` for a row): a tab-only fact on a
 * list would show on some rows and not others, so a row never trades its Work for either word.
 */
export function mateConnection({
  page,
  open,
  connected,
  updating,
  offlineSince,
  settling,
}: {
  readonly page: boolean;
  readonly open: boolean;
  readonly connected: boolean;
  readonly updating: boolean;
  readonly offlineSince: string | undefined;
  readonly settling: boolean;
}): MateConnection | undefined {
  if (page && updating) return "updating";
  if (!open) return undefined;
  if (offlineSince !== undefined && !settling) return "not-answering";
  if (!page) return undefined;
  return offlineSince === undefined && connected ? "online" : "connecting";
}

export interface AutomatedMateKey {
  readonly organization: string | undefined;
}

export function automatedMateKeyLine({ organization }: AutomatedMateKey): string {
  const agent = agentNameOf("opencode") ?? "opencode";
  return `${agent} on ${organization ?? "the organization"}’s key`;
}

/** Versions compared within this project, from HQ's own reported identities. */
export function projectMateVersionsBehind(
  members: ReadonlyArray<MenuMate>,
  versions: Readonly<Record<string, string | undefined>>,
): ReadonlyMap<string, string> {
  const known = new Map<string, string>();
  let latest: string | undefined;
  for (const { projectId } of members) {
    if (projectId === null) continue;
    const version = versions[projectId];
    if (version === undefined || parseSemver(version) === null) continue;
    known.set(projectId, version);
    if (latest === undefined || compareSemverVersions(version, latest) > 0) latest = version;
  }
  if (latest === undefined) return known;
  return new Map([...known].filter(([, version]) => compareSemverVersions(version, latest) < 0));
}

export function settingsMateRowReading(
  chip: MateChip,
  visibility: MenuMate["visibility"],
  owner:
    | {
        readonly mine: boolean | undefined;
        readonly owner: { readonly called: string } | null;
      }
    | undefined,
  automated: boolean,
) {
  // The page refuses only a Mate HQ lists to this viewer; an unjudged one is never closed on a guess.
  const opens = visibility !== "listed";
  if (!opens) return { opens, line: { text: "You have no access to it" }, owner: undefined };
  const reason =
    automated && chip.reportedError !== undefined
      ? automatedFailureLine(chip.reportedError, chip.stoppedReason)
      : undefined;
  return {
    opens,
    line:
      reason === undefined || chip.row === undefined
        ? chip.row
        : { ...chip.row, text: `${chip.label} · ${reason}` },
    owner:
      !automated && owner?.mine === false && owner.owner !== null
        ? `${owner.owner.called}’s`
        : undefined,
  };
}

function automatedFailureLine(error: string, reason: string | undefined): string {
  if (automatedMateOutOfCredit(error)) {
    return "out of credit";
  }
  return reason !== undefined && reason !== error
    ? reason
    : "Open the Mate’s page for the reported error";
}

export function matePageReach(entry: HqMateEntry | undefined, going: boolean) {
  const reach = mateConversationOffers(entry);
  return {
    openConversation: reach.read && !going,
    canOperate: reach.write,
    writable: reach.write && !going,
    readOnly: reach.read && !reach.write,
    live: reach.live && !going,
  };
}

/** The attention mark of a Mate's state, the same on its page's head and its Mates row. */
function mateStateMark({ kind, tone }: MateChip) {
  return kind === "stopped"
    ? "neutral"
    : tone === "warning" || tone === "danger"
      ? tone
      : undefined;
}

/** A recovery HQ offers takes the primary from the power verb: its Continue sits in the version row. */
export function matePageHeading(
  chip: MateChip,
  owner: string | undefined,
  readOnly: boolean,
  recovering = false,
) {
  const { kind, label } = chip;
  return {
    line: [
      label,
      owner !== undefined && kind !== "waits-on" ? `${owner}’s` : undefined,
      readOnly ? "you can read" : undefined,
    ]
      .filter(Boolean)
      .join(" · "),
    mark: mateStateMark(chip),
    primary:
      kind === "needs-you"
        ? "conversation"
        : !recovering &&
            (kind === "stopped" || kind === "not-answering" || kind === "restart-failed")
          ? "power"
          : undefined,
  } as const;
}

const OPERATION_LABELS: Partial<Record<MateRowSecond["kind"], string>> = {
  deleting: "Deleting…",
  "deletion-failed": "Delete failed",
  moving: "Moving…",
  moved: "Moved",
  "move-failed": "Move failed",
  restarting: "Restarting…",
  "restart-failed": "Restart failed",
  "mate-changing": "Updating settings…",
  "mate-change-failed": "Settings change failed",
  "handing-over": "Handing over…",
  "handover-failed": "Hand over failed",
};

const WORK_FAILURE_WORDS: Record<HqCurrentWork["failed"][number], string> = {
  preview: "Preview check failed",
  stage: "Stage failed",
  release: "Release failed",
  task: "Task failed",
};

/** A state that is not calm: the list's line is its word, its reason, and its page's mark. */
function mateNotice(chip: MateChip, line?: string): MateChip {
  const reason = chip.stoppedReason ?? chip.detail;
  const mark = mateStateMark(chip);
  return {
    ...chip,
    row: {
      text: line ?? (reason === undefined ? chip.label : `${chip.label} · ${reason}`),
      ...(mark !== undefined && { mark: { kind: "dot", tone: mark } }),
    },
  };
}

function mateChangeChip(
  work: NonNullable<ReturnType<typeof currentWorkLine>>,
  number: number,
  waitsOnViewer: boolean,
): MateChip {
  const failed = work.tone === "failed";
  const busy = work.tone === "busy";
  const waits = work.asks && !busy;
  const { stop } = work;
  const text =
    stop === 1 && work.tone === "quiet" && !work.readyDraft && !waits
      ? `Working on #${number}`
      : showsWorkNumber(stop)
        ? `#${number} ${work.phase}`
        : work.phase.charAt(0).toUpperCase() + work.phase.slice(1);
  return {
    label: work.phase,
    tone: failed ? "danger" : busy ? "info" : waits || work.readyDraft ? "warning" : "neutral",
    changeLine: `#${number} ${work.title}`,
    row: {
      text,
      mark: {
        kind: "change",
        stop,
        tone: failed ? "failed" : waits && waitsOnViewer ? "attention" : "own",
        dropped: work.phase === DROPPED_WORD,
      },
    },
    ...((failed || waits) && { needsAttention: true }),
  };
}

export function mateStateChip({
  name,
  operation,
  stop,
  connection,
  running,
  signIn,
  work,
  working,
  needsInput,
  waitsOnViewer,
  owner,
  paused,
  pauseTime,
  failedRun,
  workFailures,
}: {
  readonly name: string;
  readonly operation: MateRowSecond | undefined;
  readonly stop: MateStopStanding | undefined;
  readonly connection?: MateConnection | undefined;
  readonly running: boolean;
  readonly signIn: MateSignInStanding;
  readonly work?: ReturnType<typeof currentWorkLine>;
  readonly working: boolean;
  readonly needsInput: boolean;
  readonly waitsOnViewer?: boolean | undefined;
  readonly owner?: string | undefined;
  readonly paused?: boolean | undefined;
  readonly pauseTime?: string | undefined;
  readonly failedRun?: { readonly errorLine: string | undefined } | undefined;
  readonly workFailures?: HqCurrentWork["failed"] | undefined;
}): MateChip {
  if (operation?.kind === "move-stopped") {
    return mateNotice(
      {
        label: "Move stopped",
        tone: "warning",
        powerDisabled: true,
        needsAttention: true,
        stoppedReason: operation.text,
      },
      operation.text.replace(/^Moving stopped: /u, "Move stopped: "),
    );
  }
  if (operation !== undefined && "text" in operation) {
    const label = OPERATION_LABELS[operation.kind];
    if (label !== undefined) {
      const failed = operation.kind.endsWith("-failed");
      return mateNotice(
        {
          label,
          tone: failed ? "danger" : "info",
          ...(operation.kind === "restart-failed" && { kind: "restart-failed" }),
          ...(!failed && operation.kind !== "moved" && { powerDisabled: true }),
          ...(failed && { needsAttention: true }),
          ...(operation.text !== label && { detail: operation.text }),
        },
        operation.text,
      );
    }
  }
  if (stop !== undefined) {
    return mateNotice({
      label: MATE_STOP_WORDS[stop],
      tone: "neutral",
      ...(stop === "stopped" ? { kind: "stopped", needsAttention: true } : { powerDisabled: true }),
    });
  }
  if (connection === "updating") return { label: "Updating…", tone: "info", powerDisabled: true };
  if (connection === "connecting") return { label: "Connecting…", tone: "info" };
  if (connection === "not-answering") {
    return mateNotice({
      label: "Not answering",
      kind: "not-answering",
      tone: "warning",
      needsAttention: true,
    });
  }
  if (signIn.kind === "signing-in") return mateNotice({ label: "Signing in", tone: "info" });
  if (signIn.kind === "needs-sign-in") {
    return mateNotice({ label: "Needs sign-in", tone: "warning" });
  }
  if (needsInput) {
    return waitsOnViewer
      ? mateNotice({ label: "Needs you", kind: "needs-you", tone: "warning", needsAttention: true })
      : mateNotice({
          label: owner === undefined ? "Waiting for an answer" : `Waits on ${owner}`,
          kind: "waits-on",
          tone: "neutral",
          needsAttention: true,
        });
  }
  if (paused) {
    return mateNotice({
      label: pauseTime === undefined ? "Paused" : `Paused until ${pauseTime}`,
      tone: "warning",
      needsAttention: true,
    });
  }
  if (
    work !== undefined &&
    work.phase !== "" &&
    work.repo !== undefined &&
    work.number !== undefined &&
    (failedRun === undefined || work.readyDraft)
  ) {
    return mateChangeChip(work, work.number, waitsOnViewer === true);
  }
  if (failedRun !== undefined || (workFailures?.length ?? 0) > 0) {
    const reportedError = failedRun?.errorLine;
    const stoppedReason = reportedError
      ? mateFailureWords(reportedError, undefined, name)
      : workFailures?.map((failure) => WORK_FAILURE_WORDS[failure]).join(" · ") ||
        "No reason reported";
    return mateNotice({
      label: "Work stopped",
      tone: "danger",
      needsAttention: true,
      stoppedReason,
      ...(reportedError && { reportedError }),
    });
  }
  if (working) return { label: statusLabel("working"), tone: "info" };
  return running ? { label: "Running", tone: "success" } : { label: "Reading", tone: "neutral" };
}
