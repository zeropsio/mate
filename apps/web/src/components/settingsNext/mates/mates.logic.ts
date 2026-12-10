import type { MenuGroup, MenuMate } from "@t3tools/client-runtime/data";
import { mateConversationOffers } from "@t3tools/client-runtime/zerops/mateAccess";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { MateChip, MateListLine } from "@t3tools/client-runtime/data/mateStatus";
import { mateWhose } from "@t3tools/client-runtime/data/mateCard";
import type { EnvironmentId } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { agentNameOf } from "@t3tools/shared/threadStatus";

import type { ZeropsMenuSeparator } from "~/components/zerops/ZeropsProjectMenu";
import type { AddMateDoor } from "~/zerops/addMateDoor";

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

export type { MateChip };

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
    chip.detail,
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
  if (/^Payment Required: You have exhausted your budget\b/i.test(error)) {
    return "Stopped: the model account is out of credit";
  }
  return reason !== undefined && reason !== error
    ? reason
    : "Open the Mate’s page for the reported error";
}

export function matePageReach(
  entry: HqMateEntry | undefined,
  going: boolean,
  signInNeeded: boolean,
) {
  const reach = mateConversationOffers(entry);
  const openConversation = reach.read && !going;
  const writable = reach.write && !going;
  return {
    openConversation,
    writable,
    readOnly: reach.read && !reach.write,
    live: reach.live && !going,
    signIn: writable && signInNeeded,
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

const AGENT_LIST = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** Which agents the Mate runs on, in the Mates row's words. */
function mateAgentSummary(standing: MateSignInStanding): string | undefined {
  if (
    "signedInAgents" in standing &&
    standing.signedInAgents !== undefined &&
    standing.signedInAgents.length > 0
  ) {
    return `${AGENT_LIST.format(standing.signedInAgents.map((id) => ZEROPS_AGENT_NAMES[id]))} signed in`;
  }
  if (standing.kind === "without-sign-in" && standing.agentReady)
    return "Agent ready without sign-in";
  return undefined;
}

/** A Mate still being born: HQ holds its birth and no Mate stands in its project yet. */
export function isComingMate(member: MenuMate): boolean {
  return member.birth !== null && member.placement?.mate == null;
}

/**
 * A Mates row: beside its name whether it can work (`mateStateChip`'s `canWork`, in its ranked line's words,
 * else its one word), under it whose it is (`mateWhose`) and its version. `cannotWork` is that
 * same `canWork`'s (`MateChip.cannotWork`) where the row opens: the Overview's Mates door counts it.
 * `line` is what the Mate's menu row says in place of its last message: that state's words where
 * the Mate cannot answer at all (stopped, not answering, signed out, at its limit, its run broken
 * off), else nothing — its Work, a wait on the reader and its work under way are never that line.
 */
export function settingsMateRowReading(
  chip: MateChip,
  visibility: MenuMate["visibility"],
  owner: Parameters<typeof mateWhose>[0],
  automated: boolean,
  facts: {
    /** Whether it can work; a Mate still being made has only its one chip. */
    readonly canWork?: typeof chip | undefined;
    readonly version?: string | undefined;
    /** The row's title, which a colleague's Mate named as they are called already says whose it is by. */
    readonly name?: string | undefined;
  } = {},
): {
  readonly opens: boolean;
  readonly automated: boolean;
  readonly line: MateListLine | undefined;
  readonly state: MateListLine;
  readonly meta: string | undefined;
  readonly cannotWork: boolean;
} {
  // The page refuses only a Mate HQ lists to this viewer; an unjudged one is never closed on a guess.
  const opens = visibility !== "listed";
  if (!opens) {
    const line = { text: "You have no access to it" };
    return { opens, automated, line, state: line, meta: undefined, cannotWork: false };
  }
  const { canWork = chip, version, name } = facts;
  const state = canWork.row ?? { text: canWork.label };
  const cannotWork = canWork.cannotWork === true;
  const meta = [
    mateWhose(owner, automated, name),
    version === undefined || version.startsWith("v") ? version : `v${version}`,
  ].filter((part) => part !== undefined);
  return {
    opens,
    automated,
    line: cannotWork ? state : undefined,
    state,
    meta: meta.length === 0 ? undefined : meta.join(" · "),
    cannotWork,
  };
}
