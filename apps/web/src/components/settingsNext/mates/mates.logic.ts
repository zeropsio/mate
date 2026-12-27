import type { MenuGroup, MenuMate, MenuTree } from "@t3tools/client-runtime/data";
import { mateWhose, type MateCardState, type MateFix } from "@t3tools/client-runtime/data/mateCard";
import type { MateReachReading } from "@t3tools/client-runtime/data/projections/mate";
import type { MateChip, MateListLine } from "@t3tools/client-runtime/data/mateStatus";
import type { McpServerEntry } from "@t3tools/contracts";

import { mateOperationPresses } from "~/components/zerops/mateActions/mateMenu.logic";
import type { ZeropsMenuEntry, ZeropsMenuSeparator } from "~/components/zerops/ZeropsProjectMenu";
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

/**
 * Where a Mate's Voice opens from its conversation: its settings page, or, for a Mate no project
 * lists (the reader's Chief, a Mate in no project), the same page over the conversation.
 */
export function mateVoiceDoor(settings: ReturnType<typeof mateSettingsLocation> | null) {
  return settings === null
    ? ({ kind: "here" } as const)
    : ({
        kind: "page",
        page: { ...settings, search: { ...settings.search, sub: "voice" } },
      } as const);
}

/**
 * A saved link follows a Mate whose current application HQ names to this reader. An open page also
 * follows the Mate it showed (`shownProject`): Set up Mate opens a new birth for the same project,
 * which HQ lists by that birth's key until it ends, so a key gone from HQ's lists finds its Mate by
 * that project instead of saying it is not here.
 */
export function mateSettingsTarget(
  tree: Pick<MenuTree, "state" | "groups">,
  groupId: string,
  key: string,
  shownProject: string | null = null,
) {
  if (tree.state === "loading") return { kind: "loading" } as const;
  if (tree.state !== "known") return { kind: "unavailable" } as const;
  const listedBy = (field: "key" | "projectId", value: string) => {
    for (const group of tree.groups) {
      const member = group.members.find(
        (row): row is MenuMate => row.kind === "mate" && row[field] === value,
      );
      if (member !== undefined) return { group, member };
    }
    return undefined;
  };
  const found =
    listedBy("key", key) ??
    (shownProject === null ? undefined : listedBy("projectId", shownProject));
  if (found === undefined) return { kind: "missing" } as const;
  const { group, member } = found;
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
  /** Its menu's words, which the page says as they are where it has none of its own (the stage's). */
  readonly label?: string;
  readonly why?: string | undefined;
}

/** What a verb says while the read that decides it is still out. */
const VERB_READING = "Reading…";

/**
 * The page's entries while a read that decides some of them is still out: the ones known as they
 * are, and each other held and saying so — Restart, Stop and Rename, which its project and
 * container decide, to who may have them (`waits`), and Change face and Delete, which the person's right to its record decides.
 */
export function matePageReadingEntries(
  {
    setupOnly,
    entries,
  }: { readonly setupOnly: boolean; readonly entries: ReadonlyArray<ZeropsMenuEntry> },
  waits: { readonly stop: boolean; readonly rename: boolean; readonly record: boolean },
): ReadonlyArray<ZeropsMenuEntry> {
  if (setupOnly) return entries;
  const held = (id: string, label: string): ZeropsMenuEntry => ({
    id,
    label,
    disabled: true,
    why: VERB_READING,
    onSelect: () => undefined,
  });
  const reading = [
    ...(waits.stop ? [held("restart", "Restart"), held("stop", "Stop")] : []),
    ...(waits.rename ? [held("rename-agent", "Rename Mate")] : []),
    ...(waits.record ? [held("face", "Change face"), held("delete", "Delete")] : []),
  ];
  return [...reading, ...entries.filter(({ id }) => reading.every((one) => one.id !== id))];
}

/** The verbs the Mate's menu holds (`mateMenuOffers`), picked for their one spot on its page. */
export function matePageOffers<Action extends OfferedAction>(
  entries: ReadonlyArray<Action | ZeropsMenuSeparator>,
) {
  const actions = entries.filter((entry): entry is Action => !("separator" in entry));
  const action = (id: string) => actions.find((entry) => entry.id === id);
  return {
    restart: action("restart"),
    start: action("start"),
    // The page's menu draws a verb held now (busy, or HQ has not said) disabled, never drops it.
    rename: action("rename-agent"),
    face: action("face"),
    stop: action("stop"),
    handOver: action("assign") ?? action("again-handover"),
    // Whether the Mate rings the reader, a colleague's too.
    bell: action("bell"),
    delete: action("delete"),
    // Its main's preview: Hold, or Update and Keep it on the latest main (`stageMenuOffers`).
    stage: actions.filter((entry) => entry.id.startsWith("stage-")),
    // Its stopped operation's End and Continue, which its alert draws.
    recovery: mateOperationPresses(actions),
  };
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

/**
 * What a Mate's page offers the person, by the Mate's reach (`mateReach`, HQ's entry and role):
 * its rows to whoever it opens for, Update to whom Zerops gives Full access, the
 * Mate's own verbs (agent sign-in, Persona, Tools) to its operator alone; nothing while deleting.
 */
export function matePageReach({ conversation, doors }: MateReachReading, going: boolean) {
  return {
    openConversation: conversation.read && !going,
    update: doors.administer,
    writable: doors.operate && !going,
    readOnly: conversation.read && !doors.operate,
    live: conversation.live && !going,
  };
}

/** One group of the Mate page's ⋯: each verb with its words, and whether it can be pressed now. */
export type MatePageMenuGroup<Action> = ReadonlyArray<{
  readonly action: Action;
  readonly label: string;
  readonly pressable: boolean;
  readonly destructive: boolean;
  /** Why it is held, where it says so. */
  readonly why?: string | undefined;
}>;

/**
 * The Mate page's ⋯ (`MateState.verbs` through `mateMenuOffers`): Restart and Stop, which its menu
 * offers only while it runs; then Rename, Change face and Hand over; then whether it notifies the reader; then its
 * main's preview's presses; then Delete. A verb held now is drawn and not pressable, saying why where it knows; a group with none is left out, and no group draws no ⋯.
 */
export function matePageMenu<Action extends OfferedAction>(
  offers: Pick<
    ReturnType<typeof matePageOffers<Action>>,
    "restart" | "stop" | "rename" | "face" | "handOver" | "delete"
  > & { readonly bell?: Action | undefined; readonly stage?: ReadonlyArray<Action> },
): ReadonlyArray<MatePageMenuGroup<Action>> {
  const entry = (action: Action | undefined, label: string, destructive = false) =>
    action === undefined
      ? []
      : [{ action, label, pressable: action.disabled !== true, destructive }];
  const readable = (action: Action | undefined, label: string, destructive = false) =>
    entry(action, label, destructive).map((one) => ({ ...one, why: action?.why }));
  return [
    [...readable(offers.restart, "Restart…"), ...readable(offers.stop, "Stop…")],
    [
      ...readable(offers.rename, "Rename…"),
      ...readable(offers.face, "Change face…"),
      ...entry(offers.handOver, "Hand over…"),
    ],
    entry(offers.bell, offers.bell?.label ?? "Notifications"),
    (offers.stage ?? []).flatMap((action) => entry(action, action.label ?? action.id)),
    readable(offers.delete, "Delete…", true),
  ].filter((group) => group.length > 0);
}

/**
 * The fix a Mate's page presses beside its cause (`mateCardState`): the reader's own where they may
 * press it, else who may. Sign in is pressed in its Agents row, which names the agent; Open
 * conversation is the page's primary only where it presses no fix.
 */
export function matePageFix(state: MateCardState): {
  readonly press: MateFix | undefined;
  readonly fixedBy: string | undefined;
} {
  const { fix, cause } = state;
  if (cause === undefined || fix === undefined) return { press: undefined, fixedBy: undefined };
  if (!fix.offered) return { press: undefined, fixedBy: fix.who };
  return { press: fix.verb === "signIn" ? undefined : fix, fixedBy: undefined };
}

/** The Tools row names the tools the Mate's person added: not built in, not a repository's, not off. */
export function enabledMateToolNames(servers: ReadonlyArray<McpServerEntry>): string[] {
  return servers
    .filter(
      (server) =>
        !server.managed &&
        server.scope !== "project" &&
        server.agents.some(({ state }) => state !== "disabled"),
    )
    .map(({ name }) => name);
}
