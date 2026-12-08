import type { MenuGroup, MenuMate, MenuTree } from "@t3tools/client-runtime/data";
import type { MateReachReading } from "@t3tools/client-runtime/data/projections/mate";
import {
  mateStateMark,
  type MateChip,
  type MateListLine,
} from "@t3tools/client-runtime/data/mateStatus";

import type { ZeropsMenuSeparator } from "~/components/zerops/ZeropsProjectMenu";
import type { AddMateDoor } from "~/zerops/addMateDoor";

import type { MateSubPage } from "../settingsNext.logic";

export function mateSettingsLocation(groupId: string, mate: string, sub?: MateSubPage) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "mates", mate, ...(sub === undefined ? {} : { sub }) },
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
  const member = groups
    .find((group) => group.id === groupId)
    ?.members.find((row) => row.kind === "mate" && row.projectId === projectId);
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
    const coming = isComingMate(member);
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

/** A Mate still being born: HQ holds its birth and no Mate stands in its project yet. */
export function isComingMate(member: MenuMate): boolean {
  return member.birth !== null && member.placement?.mate == null;
}

export function mateTabOffers(addDoor: AddMateDoor["kind"]) {
  return { addMate: addDoor === "offered" };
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

/**
 * Whose a Mate is, as its Mates row says it: the viewer's own, a colleague's by what they are
 * called, nobody's while HQ names no owner, and an automated Mate as automated, never a person's.
 * Nothing while HQ has not said, or names an owner the member list does not.
 */
function mateRowOwner(
  owner:
    | {
        readonly mine: boolean | undefined;
        readonly owned?: boolean | undefined;
        readonly owner: { readonly called: string } | null;
      }
    | undefined,
  automated: boolean,
) {
  if (automated) return "Automated";
  if (owner?.mine === true) return "Yours";
  if (owner?.owner != null) return `${owner.owner.called}’s`;
  return owner?.owned === false ? "No owner" : undefined;
}

/**
 * A Mates row: beside its name whether it can work (`mateStateChip`'s `canWork`, in its ranked line's words,
 * else its one word), under it whose it is (`mateRowOwner`) and its version. `line` is the Mate's
 * ranked line with its Work, which its menu row and Overview card say.
 */
export function settingsMateRowReading(
  chip: MateChip,
  visibility: MenuMate["visibility"],
  owner: Parameters<typeof mateRowOwner>[0],
  automated: boolean,
  facts: {
    /** Whether it can work; a Mate still being made has only its one chip. */
    readonly canWork?: typeof chip | undefined;
    readonly version?: string | undefined;
  } = {},
): {
  readonly opens: boolean;
  readonly automated: boolean;
  readonly line: MateListLine | undefined;
  readonly state: MateListLine;
  readonly meta: string | undefined;
} {
  // The page refuses only a Mate HQ lists to this viewer; an unjudged one is never closed on a guess.
  const opens = visibility !== "listed";
  if (!opens) {
    const line = { text: "You have no access to it" };
    return { opens, automated, line, state: line, meta: undefined };
  }
  const { canWork = chip, version } = facts;
  const meta = [
    mateRowOwner(owner, automated),
    version === undefined || version.startsWith("v") ? version : `v${version}`,
  ].filter((part) => part !== undefined);
  return {
    opens,
    automated,
    line: chip.row,
    state: canWork.row ?? { text: canWork.label },
    meta: meta.length === 0 ? undefined : meta.join(" · "),
  };
}

/**
 * What a Mate's page offers the person, by the Mate's reach (`mateReach`, HQ's entry and role):
 * its rows to whoever it opens for, Start, Restart and Update to whom Zerops gives Full access, the
 * Mate's own verbs (agent sign-in, Persona, Tools) to its operator alone; nothing while deleting.
 */
export function matePageReach({ conversation, doors }: MateReachReading, going: boolean) {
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
