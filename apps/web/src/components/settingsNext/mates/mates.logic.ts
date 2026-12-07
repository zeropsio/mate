import type { MenuGroup, MenuMate, MenuTree } from "@t3tools/client-runtime/data";
import { mateConversationOffers, mateDoors } from "@t3tools/client-runtime/zerops/mateAccess";
import { mateStateMark, type MateChip } from "@t3tools/client-runtime/data/mateStatus";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";

import type { ZeropsMenuSeparator } from "~/components/zerops/ZeropsProjectMenu";
import type { AddMateDoor } from "~/zerops/addMateDoor";
import { automatedMateOutOfCredit } from "~/zerops/automatedMate.logic";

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

/**
 * What a Mate's page offers the person, by the Mate's doors (`mateDoors`) from HQ's entry and their
 * project role: its rows to whoever it opens for, Start, Restart and Update to whom Zerops gives
 * Full access, the Mate's own verbs (agent sign-in, Persona, Tools) to its operator alone.
 */
export function matePageReach(
  entry: HqMateEntry | undefined,
  role: string | undefined,
  going: boolean,
) {
  const conversation = mateConversationOffers(entry);
  const doors = mateDoors(entry, role);
  return {
    openConversation: conversation.read && !going,
    power: doors.work,
    update: doors.administer,
    writable: doors.operate && !going,
    readOnly: conversation.read && !doors.operate,
    live: conversation.live && !going,
  };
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
