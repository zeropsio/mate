import type { MenuGroup, MenuMate, MenuTree } from "@t3tools/client-runtime/data";
import type { currentWorkLine } from "@t3tools/client-runtime/zerops";
import { mateConversationOffers } from "@t3tools/client-runtime/zerops/mateAccess";
import {
  mateAgentSummary,
  type MateSignInStanding,
} from "@t3tools/client-runtime/zerops/mateSignIn";
import type { MateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import { statusLabel } from "@t3tools/client-runtime/zerops/statusPresentation";
import type { HqCurrentWork, HqMateEntry } from "@t3tools/shared/hqStream";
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
    automationLink: managesOrganization,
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
    recovery: actions.filter(
      (entry) =>
        !entry.disabled && (entry.id.startsWith("continue-") || entry.id.startsWith("end-")),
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
};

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

export function settingsMateRowChip(chip: MateChip, automated: boolean): MateChip | undefined {
  return !automated || chip.needsAttention === true ? chip : undefined;
}

export interface AutomatedMateKey {
  readonly organization: string | undefined;
}

export function automatedMateKeyLine({ organization }: AutomatedMateKey): string {
  const agent = agentNameOf("opencode") ?? "opencode";
  return `${agent} on ${organization ?? "the organization"}’s key`;
}

export interface SettingsMateRowFacts {
  readonly spent?: string | undefined;
  readonly owner?: string | undefined;
  readonly signIn: MateSignInStanding;
  readonly version?: string | undefined;
  readonly automatedKey?: AutomatedMateKey | undefined;
}

export function settingsMateRowLine(
  chip: MateChip,
  { spent, owner, signIn, version, automatedKey }: SettingsMateRowFacts,
): string | { readonly beforeAgents: string; readonly version: string | undefined } | undefined {
  const reason =
    automatedKey !== undefined && chip.reportedError !== undefined
      ? automatedFailureLine(chip.reportedError, chip.stoppedReason)
      : chip.stoppedReason;
  const beforeAgents = [
    chip.changeLine ?? chip.detail,
    spent,
    automatedKey === undefined || reason !== undefined ? owner : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  if (reason === undefined && automatedKey === undefined && signIn.kind === "unknown") {
    return { beforeAgents, version };
  }
  const agents =
    reason ??
    (automatedKey === undefined ? mateAgentSummary(signIn) : automatedMateKeyLine(automatedKey));
  return [beforeAgents, agents, version].filter(Boolean).join(" · ") || undefined;
}

function automatedFailureLine(error: string, reason: string | undefined): string {
  if (automatedMateOutOfCredit(error)) {
    return "Stopped: the model account is out of credit";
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

export function matePageHeading(chip: MateChip, owner: string | undefined, readOnly: boolean) {
  const { kind, tone, label } = chip;
  return {
    line: [
      label,
      owner !== undefined && kind !== "waits-on" ? `${owner}’s` : undefined,
      readOnly ? "you can read" : undefined,
    ]
      .filter(Boolean)
      .join(" · "),
    mark:
      kind === "stopped" ? "neutral" : tone === "warning" || tone === "danger" ? tone : undefined,
    primary:
      kind === "needs-you"
        ? "conversation"
        : kind === "stopped" || kind === "not-answering" || kind === "restart-failed"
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
    return {
      label: "Move stopped",
      tone: "warning",
      powerDisabled: true,
      needsAttention: true,
      stoppedReason: operation.text,
    };
  }
  if (operation !== undefined && "text" in operation) {
    const label = OPERATION_LABELS[operation.kind];
    if (label !== undefined) {
      const failed = operation.kind.endsWith("-failed");
      return {
        label,
        tone: failed ? "danger" : "info",
        ...(operation.kind === "restart-failed" && { kind: "restart-failed" }),
        ...(!failed && operation.kind !== "moved" && { powerDisabled: true }),
        ...(failed && { needsAttention: true }),
        ...(operation.text !== label && { detail: operation.text }),
      };
    }
  }
  if (stop !== undefined) {
    return {
      label: MATE_STOP_WORDS[stop],
      tone: "neutral",
      ...(stop === "stopped" ? { kind: "stopped", needsAttention: true } : { powerDisabled: true }),
    };
  }
  if (connection === "updating") return { label: "Updating…", tone: "info", powerDisabled: true };
  if (connection === "connecting") return { label: "Connecting…", tone: "info" };
  if (connection === "not-answering") {
    return { label: "Not answering", kind: "not-answering", tone: "warning", needsAttention: true };
  }
  if (signIn.kind === "signing-in") return { label: "Signing in", tone: "info" };
  if (signIn.kind === "needs-sign-in") {
    return { label: "Needs sign-in", tone: "warning" };
  }
  if (needsInput) {
    return waitsOnViewer
      ? { label: "Needs you", kind: "needs-you", tone: "warning", needsAttention: true }
      : {
          label: owner === undefined ? "Waiting for an answer" : `Waits on ${owner}`,
          kind: "waits-on",
          tone: "neutral",
          needsAttention: true,
        };
  }
  if (paused) {
    return {
      label: pauseTime === undefined ? "Paused" : `Paused until ${pauseTime}`,
      tone: "warning",
      needsAttention: true,
    };
  }
  if (
    work !== undefined &&
    work.phase !== "" &&
    work.repo !== undefined &&
    work.number !== undefined &&
    (failedRun === undefined || work.readyDraft)
  ) {
    const failed = work.tone === "failed";
    const busy = work.tone === "busy";
    const waits = work.asks && !busy;
    return {
      label: work.phase,
      tone: failed ? "danger" : busy ? "info" : waits || work.readyDraft ? "warning" : "neutral",
      changeLine: `#${work.number} ${work.title}`,
      ...((failed || waits) && { needsAttention: true }),
    };
  }
  if (failedRun !== undefined || (workFailures?.length ?? 0) > 0) {
    const reportedError = failedRun?.errorLine;
    const stoppedReason = reportedError
      ? mateFailureWords(reportedError, undefined, name)
      : workFailures?.map((failure) => WORK_FAILURE_WORDS[failure]).join(" · ") ||
        "No reason reported";
    return {
      label: "Work stopped",
      tone: "danger",
      needsAttention: true,
      stoppedReason,
      ...(reportedError && { reportedError }),
    };
  }
  if (working) return { label: statusLabel("working"), tone: "info" };
  return running ? { label: "Running", tone: "success" } : { label: "Reading", tone: "neutral" };
}
