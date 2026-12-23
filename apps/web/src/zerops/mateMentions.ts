/**
 * A person's other Mates, named with `@` in a Mate's conversation: the composer offers them, the
 * message's context tells the Mate which Mate is meant and how to reach it (`zerops_message_mate`,
 * whose `to` is a projectId), and the person's bubble draws each name as that Mate.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  mateFaces,
  mentionableMates,
  type MateDrawnFace,
  type MentionableMate,
} from "@t3tools/client-runtime/data/projections/mate";
import {
  mateMessageNamesOf,
  type EnvironmentId,
  type ZeropsMatePeersResult,
} from "@t3tools/contracts";
import { standsAsWord } from "@t3tools/shared/proseWord";
import { AsyncResult, Atom } from "effect/reactivity";
import { useContext, useEffect, useMemo } from "react";

import {
  composerDraftWords,
  type ComposerThreadTarget,
  useComposerDraftStore,
} from "../composerDraftStore";
import { workspaceQuery } from "../state/workspace";
import { useAccountOrgId, useProjection } from "./accountData";
import { peerAskWhy } from "./peerAskWords";

export type { MentionableMate };

const NONE: ReadonlyArray<MentionableMate> = [];
const NO_WORDS: ReadonlyArray<string> = [];
const NO_MATES = Atom.make(NONE);

type Faces = Readonly<Record<string, MateDrawnFace>>;
const NO_FACES = Atom.make<Faces>({});
const matePeers = workspaceQuery("matePeers");
const NO_PEERS = Atom.make<ZeropsMatePeersResult>({ read: "silent" });
/** Whether a Mate's colleagues are needed: somebody types, or a message names a stranger. */
const peersWanted = Atom.family((environmentId: EnvironmentId) =>
  Atom.make(false).pipe(Atom.keepAlive, Atom.withLabel(`mate-peers-wanted:${environmentId}`)),
);

/** A colleague's Mate HQ names without a face here: neutral until navigation places it. */
const UNKNOWN_FACE = { tint: "slate", shape: "squircle" } as const satisfies Pick<
  MentionableMate,
  "tint" | "shape"
>;

/**
 * The person's own Mates, then the colleagues' Mates the conversation's Mate may name (HQ's
 * `/api/mate/peers`, Karel 12-21 22:13): asked straight, after a Send, or not at all with HQ's
 * reason. One already the person's own stays theirs; none but its own Mates while HQ is silent.
 */
export function withPeers(
  own: ReadonlyArray<MentionableMate>,
  peers: ZeropsMatePeersResult,
  faces: Faces,
): ReadonlyArray<MentionableMate> {
  if (peers.read !== "answered") return own;
  const held = new Set(own.map((mate) => mate.projectId));
  const colleagues: MentionableMate[] = [];
  const add = (peer: (typeof peers.mates)[number], waits: MentionableMate["waits"]) => {
    // HQ names a Mate by its project's whole name ("Billing - Vera"): the menu says each apart.
    const names = mateMessageNamesOf(peer);
    if (held.has(peer.projectId) || names.mate === "") return;
    held.add(peer.projectId);
    colleagues.push({
      projectId: peer.projectId,
      name: names.mate,
      project: names.project === "" ? undefined : names.project,
      appId: undefined,
      tint: (faces[peer.projectId] ?? UNKNOWN_FACE).tint,
      shape: (faces[peer.projectId] ?? UNKNOWN_FACE).shape,
      owner: peer.ownerName,
      waits,
    });
  };
  for (const peer of peers.mates) add(peer, undefined);
  for (const peer of peers.unreached) add(peer, { reason: peer.reason, words: peer.words });
  // Those it asks straight first, then after a Send, then the ones it cannot ask; by name.
  const rank = (mate: MentionableMate) =>
    mate.waits === undefined ? 0 : mate.waits.reason === "send" ? 1 : 2;
  colleagues.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return colleagues.length === 0 ? own : [...own, ...colleagues];
}

/**
 * The Mates a conversation of the Mate of `ownProjectId` names: the person's own, then its
 * colleagues' Mates as that Mate's server hears them from HQ (`environmentId`, the conversation's
 * Mate) once somebody types or `words` name somebody else; none where `offered` is false.
 */
export function useMentionableMates(
  ownProjectId: string | undefined,
  offered: boolean,
  environmentId?: EnvironmentId | null,
  words: ReadonlyArray<string> = NO_WORDS,
): ReadonlyArray<MentionableMate> {
  const orgId = useAccountOrgId();
  const mates = useProjection(mentionableMates, orgId, NO_MATES);
  const identities = useProjection(mateFaces, orgId, NO_FACES);
  const strangerNamed = useMemo(() => {
    const matcher = mateMentionMatcher(mates);
    return offered && words.some((text) => namesUnknownMate(text, matcher));
  }, [mates, offered, words]);
  useMatePeersFor(environmentId, strangerNamed);
  const peersAtom = useMemo(
    () =>
      !offered || environmentId == null || ownProjectId === undefined
        ? NO_PEERS
        : Atom.make((get) => {
            if (!get(peersWanted(environmentId))) return { read: "silent" } as const;
            const result = get(matePeers({ environmentId, input: {} }));
            return AsyncResult.isSuccess(result) ? result.value : ({ read: "silent" } as const);
          }),
    [environmentId, offered, ownProjectId],
  );
  const peers = useAtomValue(peersAtom);
  return useMemo(() => {
    if (!offered) return NONE;
    const others = withPeers(mates, peers, identities).filter(
      (mate) => mate.projectId !== ownProjectId,
    );
    return others.length === 0 ? NONE : others;
  }, [identities, mates, offered, ownProjectId, peers]);
}

/**
 * Asks HQ again who this Mate may name as the `@` menu opens (`open`): an owner's change of who may
 * ask, or an HQ silent a moment ago, reads at the next `@`. The list held stays until it answers;
 * a conversation that reads no colleagues asks nothing. The first ask is the list's own.
 */
export function useMatePeersReadAgain(
  environmentId: EnvironmentId,
  open: boolean,
  draft: ComposerThreadTarget,
): void {
  const registry = useContext(RegistryContext);
  useEffect(() => {
    if (!open) return;
    if (registry.get(peersWanted(environmentId)))
      registry.refresh(matePeers({ environmentId, input: {} }));
    else registry.set(peersWanted(environmentId), true);
  }, [environmentId, open, registry]);
  // Asked with the first word, so the colleagues stand in the list when an `@` follows it.
  const written = useComposerDraftStore((store) => composerDraftWords(store, draft).trim() !== "");
  useMatePeersFor(environmentId, written);
}

/** Has the colleagues' Mates read once they are `needed`. */
function useMatePeersFor(environmentId: EnvironmentId | null | undefined, needed: boolean): void {
  const registry = useContext(RegistryContext);
  useEffect(() => {
    if (needed && environmentId != null) registry.set(peersWanted(environmentId), true);
  }, [environmentId, needed, registry]);
}

/** What the `@` menu says beside a Mate's name: its project; for a colleague's, whose it is and why it waits. */
export function mateMenuDescription(mate: MentionableMate): string {
  if (mate.owner === undefined) return mate.project ?? "";
  const whose = mate.owner.trim() === "" ? "A colleague's" : `${mate.owner.trim()}'s`;
  const where = mate.project === undefined ? whose : `${whose} · ${mate.project}`;
  if (mate.waits === undefined) return where;
  // One line: HQ's words name the Mate in full and run past the row; the Mate itself hears them whole.
  const why =
    mate.waits.reason === "owner_only"
      ? `Only ${ownerOf(mate) === "" ? "its owner" : ownerOf(mate)}'s own Mates can ask it`
      : peerAskWhy(mate.waits.words);
  return `${where} · ${why}`;
}

/**
 * The name a message gives `mate` among `mates`: its own, or with its project, then its owner, where
 * another is named the same ("Vera (Billing)"), so the one picked is the one asked. Its own name
 * again where nothing tells the two apart.
 */
export function mateMentionName(
  mate: MentionableMate,
  mates: ReadonlyArray<MentionableMate>,
): string {
  const namesakes = mates.filter((other) => sameName(other.name, mate.name));
  if (namesakes.length < 2) return mate.name;
  for (const tells of [[projectOf], [ownerOf], [projectOf, ownerOf]]) {
    const said = tells.map((tell) => tell(mate));
    if (said.includes("")) continue;
    const alike = namesakes.filter((other) =>
      tells.every((tell, index) => sameName(tell(other), said[index]!)),
    );
    if (alike.length === 1) return `${mate.name} (${said.join(", ")})`;
  }
  return mate.name;
}

const projectOf = (mate: MentionableMate) => mate.project?.trim() ?? "";
const ownerOf = (mate: MentionableMate) => mate.owner?.trim() ?? "";
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** What a pick writes: `@Name`, or `@"Two Words"` where a name holds a space, as a mention token reads. */
export function mateMentionText(name: string): string {
  return /\s/u.test(name) ? `@"${name}"` : `@${name}`;
}

/** The Mates a typed `@` query names, by name or project, case-insensitively. */
export function mateMenuMatches(
  mates: ReadonlyArray<MentionableMate>,
  query: string,
): ReadonlyArray<MentionableMate> {
  const typed = query.trim().replace(/^"/u, "").toLowerCase();
  if (typed === "") return mates;
  return mates.filter(
    (mate) =>
      mate.name.toLowerCase().includes(typed) ||
      (mate.project?.toLowerCase().includes(typed) ?? false),
  );
}

/** One pattern for a list of Mates, built once per list, read once per piece of text. */
export interface MateMentionMatcher {
  readonly pattern: RegExp;
  readonly byName: ReadonlyMap<string, ReadonlyArray<MentionableMate>>;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** The matcher for `mates`; null where there are none to name. */
export function mateMentionMatcher(
  mates: ReadonlyArray<MentionableMate>,
): MateMentionMatcher | null {
  if (mates.length === 0) return null;
  const byName = new Map<string, MentionableMate[]>();
  for (const mate of mates) {
    const key = mate.name.toLowerCase();
    const held = byName.get(key);
    if (held === undefined) byName.set(key, [mate]);
    else held.push(mate);
    // The name a pick of one of two namesakes writes names that one alone.
    const told = mateMentionName(mate, mates).toLowerCase();
    if (told !== key) byName.set(told, [mate]);
  }
  // The longest name first, so `@Fia Two` is not read as `@Fia`.
  const names = [...byName.keys()]
    .toSorted((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|");
  const pattern = new RegExp(`@(?:"(${names})"|(${names}))`, "giu");
  return { pattern, byName };
}

export interface MateMentionPiece {
  readonly start: number;
  readonly end: number;
  readonly source: string;
  readonly mates: ReadonlyArray<MentionableMate>;
}

/** Each `@Name` in `text` that names one of the matcher's Mates, in order. */
export function findMateMentions(
  text: string,
  matcher: MateMentionMatcher | null,
): ReadonlyArray<MateMentionPiece> {
  if (matcher === null || !text.includes("@")) return [];
  const found: MateMentionPiece[] = [];
  for (const match of text.matchAll(matcher.pattern)) {
    const name = (match[1] ?? match[2] ?? "").toLowerCase();
    const mates = matcher.byName.get(name);
    const start = match.index ?? 0;
    const end = start + match[0].length;
    // The whole name as a word of its own: never inside an address, a path or a longer name.
    if (mates === undefined || !standsAsWord(text, start, end)) continue;
    found.push({ start, end, source: match[0], mates });
  }
  return found;
}

const NAME_TOKEN = /@(?:"[^"\n]+"|[\p{L}\p{N}][\p{L}\p{N}_-]*)/gu;

/** Whether `text` names with `@` somebody `matcher` does not know; a path or an address names nobody. */
export function namesUnknownMate(text: string, matcher: MateMentionMatcher | null): boolean {
  if (!text.includes("@")) return false;
  const known = new Set(findMateMentions(text, matcher).map((piece) => piece.start));
  for (const { index, 0: token } of text.matchAll(NAME_TOKEN))
    if (!known.has(index) && standsAsWord(text, index, index + token.length)) return true;
  return false;
}

/**
 * What the Mate hears of one Mate its person named: who it is, whether it works on the same
 * application as the Mate, and that the person addressed it, so the Mate asks it rather than
 * answering for it.
 */
function mateMentionNote(mate: MentionableMate, ownAppId: string | undefined): string {
  if (mate.owner !== undefined) return colleagueMentionNote(mate);
  const project = mate.project?.trim();
  const where =
    ownAppId !== undefined && mate.appId === ownAppId
      ? ", working on the same app as you"
      : project
        ? `, in the project "${project}"`
        : "";
  return `@${mate.name} is ${mate.name}, another Mate of your person${where} (projectId ${mate.projectId}). Your person addressed ${mate.name}: ask ${mate.name} with zerops_message_mate (to set to that projectId) and tell your person what it answers, rather than answering for it.`;
}

/** What the Mate hears of a colleague's Mate its person named, with why an ask of it may wait. */
function colleagueMentionNote(mate: MentionableMate): string {
  const whose = mate.owner?.trim() ? `${mate.owner.trim()}'s Mate` : "a colleague's Mate";
  const project = mate.project?.trim();
  const who = `@${mate.name} is ${mate.name}, ${whose}${project ? `, in the project "${project}"` : ""} (projectId ${mate.projectId}).`;
  if (mate.waits?.reason === "owner_only")
    return `${who} It cannot be asked: ${mate.waits.words} Tell your person so rather than asking it.`;
  const ask = `Your person addressed ${mate.name}: ask ${mate.name} with zerops_message_mate (to set to that projectId) and tell your person what it answers, rather than answering for it.`;
  return mate.waits?.reason === "send"
    ? `${who} ${ask} The ask waits for a person's Send: ${mate.waits.words} Say so and do not wait for it.`
    : `${who} ${ask}`;
}

/** What the Mate hears where the name its person typed is two Mates': who they are, and to ask which. */
function namesakesNote(mates: ReadonlyArray<MentionableMate>): string {
  const name = mates[0]!.name;
  const who = mates.map((mate) => {
    const whose =
      mate.owner === undefined ? "your person's own" : `${ownerOf(mate) || "a colleague"}'s`;
    const project = projectOf(mate);
    return `${whose}${project === "" ? "" : `, in the project "${project}"`} (projectId ${mate.projectId})`;
  });
  return `@${name} names ${mates.length} Mates: ${who.join("; ")}. Your person did not say which: ask them which one they mean, and message none of these before they answer.`;
}

/**
 * A line for each Mate the person's words name with `@`, each Mate once, in the order named, told
 * whether it shares the application `ownAppId` the conversation's Mate works on. A name two Mates
 * share gets one line naming both: the Mate asks its person which one is meant, and asks neither.
 */
export function mateMentionNotes(
  text: string,
  mates: ReadonlyArray<MentionableMate>,
  ownAppId: string | undefined,
): ReadonlyArray<string> {
  const seen = new Set<string>();
  const notes: string[] = [];
  for (const { mates: named } of findMateMentions(text, mateMentionMatcher(mates))) {
    const key = named.map((mate) => mate.projectId).join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    notes.push(named.length === 1 ? mateMentionNote(named[0]!, ownAppId) : namesakesNote(named));
  }
  return notes;
}
