import type { MenuGroup, MenuMate } from "@t3tools/client-runtime/data";
import { changeNextWords, type currentWorkLine } from "@t3tools/client-runtime/zerops";
import { mateConversationOffers } from "@t3tools/client-runtime/zerops/mateAccess";
import {
  mateAgentSummary,
  type MateSignInStanding,
} from "@t3tools/client-runtime/zerops/mateSignIn";
import type { MateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import { statusLabel } from "@t3tools/client-runtime/zerops/statusPresentation";
import type { EnvironmentId } from "@t3tools/contracts";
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

interface SettingsMateChange {
  readonly repo: string;
  readonly number: number;
  readonly line: string;
}

export function mateChangeReview(
  groupId: string,
  change: SettingsMateChange,
  changes:
    | ReadonlyArray<Parameters<typeof changeNextWords>[0] & { readonly number: number }>
    | undefined,
  reader: Parameters<typeof changeNextWords>[1],
) {
  const named = changes?.find(
    ({ repo, number }) => repo === change.repo && number === change.number,
  );
  const next = named === undefined ? undefined : changeNextWords(named, reader);
  return {
    target: { kind: "change", groupId, repository: change.repo, number: change.number },
    line: [change.line, next].filter(Boolean).join(" · "),
  } as const;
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
  const offered = entries.filter(
    (entry): entry is Action => !("separator" in entry) && !entry.disabled,
  );
  const action = (id: string) => offered.find((entry) => entry.id === id);
  return {
    restart: action("restart"),
    start: action("start"),
    rename: action("rename-agent"),
    face: action("face"),
    access: action("access"),
    handOver: action("assign"),
    move: action("move"),
    delete: action("delete"),
    recovery: offered.filter(
      (entry) => entry.id.startsWith("continue-") || entry.id.startsWith("end-"),
    ),
  };
}

export type MateChip = {
  readonly label: string;
  readonly tone: "neutral" | "info" | "success" | "warning" | "danger";
  readonly press?: "open-change" | "sign-in";
  readonly change?: SettingsMateChange;
  readonly detail?: string;
  readonly needsAttention?: true;
  readonly stoppedReason?: string;
  readonly reportedError?: string;
};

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
    chip.change?.line ?? chip.detail,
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

export function matePageReach(
  entry: HqMateEntry | undefined,
  going: boolean,
  press: MateChip["press"],
) {
  const reach = mateConversationOffers(entry);
  const openConversation = reach.read && !going;
  const writable = reach.write && !going;
  return {
    openConversation,
    writable,
    readOnly: reach.read && !reach.write,
    live: reach.live && !going,
    reviewChange: openConversation && press === "open-change",
    signIn: writable && press === "sign-in",
  };
}

export function matePageRows(
  reach: ReturnType<typeof matePageReach>,
  {
    environmentId,
    orgId,
    projectReadOnly,
    accessOffered,
    people,
    owner,
  }: {
    readonly environmentId: EnvironmentId | undefined;
    readonly orgId: string | null;
    readonly projectReadOnly: boolean;
    readonly accessOffered: boolean;
    readonly people: number | undefined;
    readonly owner: string | undefined;
  },
) {
  const accessLine =
    [
      people === undefined ? undefined : `${people} ${people === 1 ? "person" : "people"}`,
      owner === undefined ? undefined : `${owner} can write`,
    ]
      .filter(Boolean)
      .join(" · ") || undefined;
  const openAccess = reach.writable && accessOffered;
  return {
    controlsEnvironment: reach.writable ? environmentId : undefined,
    vaultOrganization: reach.writable ? orgId : null,
    showAccess: openAccess || accessLine !== undefined,
    openAccess,
    accessLine,
    readOnlyLine: reach.readOnly && !projectReadOnly,
  };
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
  running,
  signIn,
  work,
  working,
  needsInput,
  paused,
  failedRun,
  workFailures,
}: {
  readonly name: string;
  readonly operation: MateRowSecond | undefined;
  readonly stop: MateStopStanding | undefined;
  readonly running: boolean;
  readonly signIn: MateSignInStanding;
  readonly work?: ReturnType<typeof currentWorkLine>;
  readonly working: boolean;
  readonly needsInput: boolean;
  readonly paused?: boolean | undefined;
  readonly failedRun?: { readonly errorLine: string | undefined } | undefined;
  readonly workFailures?: HqCurrentWork["failed"] | undefined;
}): MateChip {
  if (operation?.kind === "move-stopped") {
    return {
      label: "Move stopped",
      tone: "warning",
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
        ...(failed && { needsAttention: true }),
        ...(operation.text !== label && { detail: operation.text }),
      };
    }
  }
  if (stop !== undefined) {
    return {
      label: MATE_STOP_WORDS[stop],
      tone: "neutral",
      ...(stop === "stopped" && { needsAttention: true }),
    };
  }
  if (signIn.kind === "signing-in") return { label: "Signing in", tone: "info" };
  if (signIn.kind === "needs-sign-in") {
    return { label: "Sign in", tone: "warning", ...(signIn.canSignIn && { press: "sign-in" }) };
  }
  if (needsInput) return { label: "Needs you", tone: "warning", needsAttention: true };
  if (paused) return { label: "Paused", tone: "warning", needsAttention: true };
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
      change: { repo: work.repo, number: work.number, line: `#${work.number} ${work.title}` },
      ...(work.readyDraft && { press: "open-change" }),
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
