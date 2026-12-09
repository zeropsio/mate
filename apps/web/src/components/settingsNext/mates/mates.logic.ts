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
 * A colleague's Mate as its row and page say whose it is: by what they are called, and nothing
 * where the Mate bears that name, whose title above already says it.
 */
function colleaguesMate(called: string, name: string | undefined) {
  const same = called.trim().toLocaleLowerCase() === name?.trim().toLocaleLowerCase();
  return same ? undefined : `${called}’s`;
}

/**
 * Whose a Mate is, as its Mates row says it: the viewer's own, a colleague's (`colleaguesMate`),
 * nobody's while HQ names no owner, and an automated Mate as automated, never a person's.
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
  name: string | undefined,
) {
  if (automated) return "Automated";
  if (owner?.mine === true) return "Yours";
  if (owner?.owner != null) return colleaguesMate(owner.owner.called, name);
  return owner?.owned === false ? "No owner" : undefined;
}

/**
 * A Mates row: beside its name whether it can work (`mateStateChip`'s `canWork`, in its ranked line's words,
 * else its one word), under it whose it is (`mateRowOwner`) and its version. `cannotWork` is that
 * same `canWork`'s (`MateChip.cannotWork`) where the row opens: the Overview's Mates door counts it.
 * `line` is what the Mate's menu row says in place of its last message: that state's words where
 * the Mate cannot answer at all (stopped, not answering, signed out, at its limit, its run broken
 * off), else nothing — its Work, a wait on the reader and its work under way are never that line.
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
    mateRowOwner(owner, automated, name),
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

/**
 * A colleague's Mate's page says whose it is (`colleaguesMate`, by what `owner` calls its owner and
 * the Mate's own name). A recovery HQ offers takes the primary from the power verb: its Continue
 * sits in the version row.
 */
export function matePageHeading(
  chip: MateChip,
  owner: { readonly called: string; readonly name: string } | undefined,
  readOnly: boolean,
  recovering = false,
) {
  const { kind, label } = chip;
  return {
    line: [
      label,
      owner !== undefined && kind !== "waits-on"
        ? colleaguesMate(owner.called, owner.name)
        : undefined,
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
