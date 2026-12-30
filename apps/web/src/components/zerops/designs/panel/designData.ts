/**
 * Where the panel reads a Mate's designs and writes a new one: the Mate's data layer
 * (`useDesigns`, `useDesign`, `useDesignHands`), in the shapes the panel and the canvas take.
 */
import { accountMemory } from "~/zerops/accountMemory";
import { useMateRestarting } from "~/zerops/useMateMoments";
import { useAtomValue } from "@effect/atom-react";
import { type MateDesigns, mateDesignsAtom } from "@t3tools/client-runtime/data";
import {
  designListView,
  designStillComing,
  standingDesignList,
  type DesignListView,
  type StandingDesignList,
} from "@t3tools/client-runtime/zerops/designList";
import type {
  DesignCarried,
  DesignHistory,
  DesignList,
  EnvironmentId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { MANIFEST_FILE, neighbourPath, readManifest } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { failureWords } from "@t3tools/shared/failureWords";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import {
  type DesignRead,
  useDesign,
  useDesignAppWrites,
  useDesignAssetUrls,
  useDesignHands,
  useDesignWriting,
  useDesignMaking,
  useDesigns,
  useDesignRoot,
  useDesignsRead,
  useDesignWriter,
  useDrawnBy,
  useTurnDesignFolders,
} from "~/zerops/designs/useDesign";
import { useMateReach } from "~/zerops/useMateReadOnly";
import { useMateAwayRead, type MateAwayRead } from "~/zerops/designs/useMateAway";
import { useSavedDesign, useSavedList } from "~/zerops/designs/useSavedDesigns";

import { useDesignDoor } from "../people/useDesignDoor";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { noticeDoor } from "~/lib/notices";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";

import { designLinkOf } from "../app/designLink";
import type { DesignCanvasProps } from "../canvas/DesignCanvas";

import type { DesignSessionStore } from "../designSession";
import type {
  DesignEdit,
  DesignLastSave,
  DesignLibrary,
  DesignSource,
  DesignWriteAnswer,
} from "../source";
import { designMadeHere } from "./designMadeHere";
import {
  designMentions,
  MENTIONS_SHOWN,
  type DesignMention,
  type MentionedDesign,
} from "./designMentions";

/**
 * The Mate's designs; until it holds every design of the project, the project's as HQ holds them
 * stand with them (`standingDesignList`): while it is away or has not listed them, those alone, to
 * open and look at (`home` null: nothing starts there).
 */
export function useDesignList(environmentId: EnvironmentId): StandingDesignList {
  const read = useDesigns(environmentId);
  const named = useDrawnBy(environmentId);
  const own = useMemo(() => designListView(read, named), [named, read]);
  const mate = useMateAwayRead(environmentId);
  const wanted = mate.readable && !(own.state === "known" && own.whole);
  const saved = useSavedList(mate.appId, wanted);
  return useMemo(
    () => standingDesignList(own, wanted ? saved : null, named),
    [named, own, saved, wanted],
  );
}

type KnownSave = Extract<ReturnType<typeof useSavedDesign>, { readonly state: "known" }>;

/**
 * The last save of HQ's that was read whole for a design (by its Mate and path), while the Mate's
 * own read is waited for. It stands until that read takes over: the link coming up, HQ answering
 * anew or a newer save that is still being read never takes the pages off the canvas, and neither
 * does the panel mounted anew as the conversation takes over from its stand-in: the save is the
 * account's, not one panel's (it was a panel's state, and the canvas stood empty there until the
 * Mate answered). Let go once that read has answered.
 */
const standingSaves = accountMemory<string, KnownSave>(8);

/** A design's files as they stand, read where a person sees its names; empty while they are read. */
export function useDesignFiles(
  environmentId: EnvironmentId,
  path: string | null,
): DesignSource["files"] {
  return useDesign(environmentId, path).files;
}

/**
 * A screen's file as the canvas's menu offers it: opened in the conversation's Files tab (its path
 * under the Mate's root), or a link copied that opens the conversation with the screen in view.
 */
export function useScreenFileActs(
  threadRef: ScopedThreadRef,
  design: string | null,
): DesignCanvasProps["hostActs"] {
  const root = useDesignRoot(threadRef.environmentId);
  return useMemo(
    () =>
      design === null
        ? undefined
        : {
            ...(root === null
              ? {}
              : {
                  openFile: (file: string) =>
                    useRightPanelStore
                      .getState()
                      .openFile(threadRef, `${root.replace(/\/+$/u, "")}/${design}/${file}`),
                }),
            copyLink: (file: string) => {
              void writeTextToClipboard(
                designLinkOf(window.location.href, design, file),
                "link",
              ).then(
                () => noticeDoor.add({ type: "success", title: "Link copied" }),
                () => noticeDoor.add({ type: "error", title: "The link could not be copied" }),
              );
            },
          },
    [design, root, threadRef],
  );
}

/**
 * The Mate's designs with their files: what the composer's `@` and Search find among
 * (`designMentions`). `reading` says whose files are read: none, only those of the designs `@`
 * shows with nothing typed (`shown`), or all of them. Files are empty while they are read.
 */
export function useMentionedDesigns(
  environmentId: EnvironmentId | null,
  reading: "none" | "shown" | "all",
): { readonly designs: ReadonlyArray<MentionedDesign>; readonly guide: string | null } {
  const read = useDesigns(reading === "none" ? null : environmentId);
  const list = useMemo(() => designListView(read), [read]);
  const known = list.state !== "known" ? NO_DESIGNS : list.designs;
  const paths = useMemo(
    () =>
      (reading === "shown" ? known.slice(0, MENTIONS_SHOWN) : known).map((design) => design.path),
    [known, reading],
  );
  const files = useDesignsRead(environmentId, paths);
  const designs = useMemo(
    () =>
      known.map((design, index) => ({
        path: design.path,
        name: design.name,
        files: files[index]?.files ?? NO_FILES,
        assets: files[index]?.assets ?? NO_ASSETS,
      })),
    [files, known],
  );
  return { designs, guide: list.state === "known" ? list.guide : null };
}

/**
 * What the composer's `@` offers of the Mate's designs for what is typed after it (`designMentions`);
 * `query` null while no `@` is open, which reads nothing. With nothing typed only the designs it
 * shows are read, for their pictures: an `@` left in the box never reads a project's every design
 * at its Mate. Their screens and components come with the first letter.
 */
export function useDesignMentions(
  environmentId: EnvironmentId,
  query: string | null,
): { readonly mentions: ReadonlyArray<DesignMention>; readonly guide: string | null } {
  const { designs, guide } = useMentionedDesigns(
    environmentId,
    query === null ? "none" : query.trim() === "" ? "shown" : "all",
  );
  const mentions = useMemo(
    () => (query === null ? NO_MENTIONS : designMentions(designs, query)),
    [designs, query],
  );
  return { mentions, guide };
}

const NO_DESIGNS: ReadonlyArray<DesignList["designs"][number]> = [];
const NO_MENTIONS: ReadonlyArray<DesignMention> = [];
const NO_FILES: DesignSource["files"] = new Map();
const NO_ASSETS: ReadonlyMap<string, { readonly url: string }> = new Map();

export function useDesignSource(
  environmentId: EnvironmentId,
  path: string | null,
  thread?: ThreadId,
  /** The folder the conversation's code is in: the app the design reads beside it. */
  codeFolder: string | null = null,
): DesignSource | null {
  const mate = useMateAwayRead(environmentId);
  const { read, saved, comes } = useStandingDesign(environmentId, path, mate, thread, codeFolder);
  const hands = useDesignHands(environmentId, path);
  const writing = useDesignWriting(environmentId, path);
  const making = useDesignMaking(environmentId, path);
  const appWrites = useDesignAppWrites(environmentId, thread);
  // Only the person using the Mate changes its designs; anyone who reads it looks (`designDoor`).
  const reach = useMateReach(environmentId);
  const door = useDesignDoor(environmentId);
  const mayEdit = reach.work && door.kind === "use" && read.state !== "saved";
  // The library its design.json names is read beside it, as it stands.
  const manifestText = read.files.get(MANIFEST_FILE)?.text ?? null;
  const libraryName = useMemo(() => readManifest(manifestText).library, [manifestText]);
  const libraryPath =
    path === null || libraryName === null ? null : neighbourPath(path, libraryName);
  const libraryRead = useStandingDesign(
    environmentId,
    libraryPath === path ? null : libraryPath,
    mate,
  ).read;
  const library = useMemo(
    (): DesignLibrary | null =>
      libraryName === null || libraryPath === null || libraryPath === path
        ? null
        : {
            name: libraryName,
            path: libraryPath,
            state: libraryRead.state,
            files: libraryRead.files,
            assets: libraryRead.assets,
          },
    [libraryName, libraryPath, libraryRead.assets, libraryRead.files, libraryRead.state, path],
  );
  const lastSave = useDesignLastSave(environmentId, path);
  return useMemo(
    () =>
      path === null
        ? null
        : {
            ...read,
            path,
            mayEdit,
            hands,
            ...(writing === undefined ? {} : { writing }),
            ...(making === null ? {} : { making }),
            library,
            appWrites,
            ...(lastSave === undefined ? {} : { lastSave }),
            ...(saved === null ? {} : { saved }),
            ...(comes ? { comes: true as const } : {}),
          },
    [appWrites, comes, hands, lastSave, library, making, mayEdit, path, read, saved, writing],
  );
}

/**
 * A design as the panel draws it: the Mate's own read; while the Mate is away before that read
 * came, or has not brought the design in yet, the project's last save of it (`saved`), which stands
 * until the Mate's read takes over.
 * `saved`: how far that is, null while the Mate's own read is the one drawn.
 */
function useStandingDesign(
  environmentId: EnvironmentId,
  path: string | null,
  mate: MateAwayRead,
  thread?: ThreadId,
  codeFolder: string | null = null,
): {
  readonly read: DesignRead;
  readonly saved: NonNullable<DesignSource["saved"]> | null;
  /** What stands is the save while the Mate, up, reads the design (`DesignSource.comes`). */
  readonly comes: boolean;
} {
  const read = useDesign(environmentId, path, thread, codeFolder);
  const key = `${environmentId}\n${path ?? ""}`;
  const waiting = read.state === "reading";
  const held = waiting ? (standingSaves.get(key) ?? null) : null;
  // A design the Mate has not brought in yet is brought in first; what HQ holds of it shows meanwhile.
  const bringing = designStillComing(useDesigns(environmentId), path);
  const wanted =
    path !== null &&
    read.state === "reading" &&
    mate.readable &&
    (mate.away || held !== null || bringing);
  const fromHq = useSavedDesign(mate.appId, path, wanted);
  const known = wanted && fromHq.state === "known" ? fromHq : null;
  useEffect(() => {
    if (!waiting) standingSaves.delete(key);
    else if (known !== null) standingSaves.set(key, known);
  }, [key, known, waiting]);
  const stands = known ?? held;
  // The Mate is up and reading it: its own read takes over from the save in one step.
  const comes = stands !== null && !mate.away;
  return useMemo(() => {
    if (stands !== null)
      return {
        read: { ...read, state: "saved", files: stands.files, assets: stands.assets },
        saved: "read",
        comes,
      };
    if (!wanted) return { read, saved: null, comes: false };
    return { read, saved: fromHq.state === "reading" ? "reading" : "none", comes: false };
  }, [comes, fromHq.state, read, stands, wanted]);
}

/**
 * When a design was last saved; while another save is under way, the one before.
 * Undefined until it is known, null for one never saved.
 */
function useDesignLastSave(
  environmentId: EnvironmentId,
  path: string | null,
): DesignLastSave | null | undefined {
  // The list as it stands: the project's own as HQ holds it while the Mate is away.
  const list = useDesignList(environmentId);
  const saved =
    list.state === "known"
      ? [...list.designs, ...list.elsewhere].find((design) => design.path === path)?.saved
      : undefined;
  const now = path !== null && saved?._tag === "saved" ? saved.at : null;
  const [held, hold] = useState<{ readonly path: string; readonly at: string } | null>(null);
  if (path !== null && now !== null && (held?.path !== path || held.at !== now))
    hold({ path, at: now });
  // The save the list says, else the one before while another is under way: never "none" for the
  // render that only holds it, which a reply would take for a design never saved.
  const at = now ?? (held !== null && held.path === path ? held.at : null);
  const unknown = list.state === "reading" || saved?._tag === "saving";
  return useMemo(() => (at === null ? (unknown ? undefined : null) : { at }), [at, unknown]);
}

const NOT_CONNECTED: DesignWriteAnswer = {
  kind: "failed",
  message: "The Mate is not connected, so nothing was written.",
};

/** Writes a new design's first files into its folder, which nothing reads yet. */
export function useWriteDesign(
  environmentId: EnvironmentId,
  thread: ThreadId,
): (path: string, edits: ReadonlyArray<DesignEdit>) => Promise<DesignWriteAnswer> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (path, edits) =>
      host === null
        ? Promise.resolve(NOT_CONNECTED)
        : host.write({ environmentId, path }, edits, writer, thread),
    [environmentId, host, thread, writer],
  );
}

/** Moves a design found outside the project into it; answers its path there, or fails with why. */
export function useMoveDesign(environmentId: EnvironmentId): (path: string) => Promise<string> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (path) =>
      host === null
        ? Promise.reject(new Error("The Mate is not connected, so nothing was moved."))
        : host.move({ environmentId, path }, writer),
    [environmentId, host, writer],
  );
}

/**
 * The presses that take a design of the project further: into the merged code, its newest save into
 * the Draft it goes with, or what is merged into it. Each fails with why it could not.
 */
export function useCarryDesign(environmentId: EnvironmentId): {
  readonly merge: (path: string) => Promise<DesignCarried>;
  readonly addToDraft: (path: string) => Promise<DesignCarried>;
  readonly bringIn: (path: string) => Promise<DesignCarried>;
} {
  const host = useAtomValue(mateDesignsAtom);
  return useMemo(() => {
    const away = () => Promise.reject(new Error("The Mate is not connected, so nothing was done."));
    return {
      merge: (path) => (host === null ? away() : host.merge({ environmentId, path })),
      addToDraft: (path) => (host === null ? away() : host.addToDraft({ environmentId, path })),
      bringIn: (path) => (host === null ? away() : host.bringIn({ environmentId, path })),
    };
  }, [environmentId, host]);
}

/** A design's history, and the last save that touched each file. */
export type DesignHistoryRead =
  | { readonly state: "reading" }
  /** `behind`: read before the design's last save, and being read again. */
  | ({ readonly state: "known"; readonly behind?: boolean } & DesignHistory)
  | { readonly state: "failed"; readonly message: string };

const HISTORY_UNREAD: DesignHistoryRead = { state: "reading" };

const HISTORIES_HELD = 20;

/**
 * Each design's history as it was last asked for, by its last save, and its answer once it came:
 * one asking serves every reply and card that shows it, and one drawn again shows it at once.
 */
const HISTORY_ASKED = accountMemory<
  string,
  {
    readonly savedAt: string | null;
    readonly asked: Promise<DesignHistory>;
    answered?: DesignHistory;
  }
>(HISTORIES_HELD);

const historyKey = (environmentId: EnvironmentId, path: string) => `${environmentId} ${path}`;

function askHistory(
  host: MateDesigns,
  environmentId: EnvironmentId,
  path: string,
  savedAt: string | null,
): Promise<DesignHistory> {
  const key = historyKey(environmentId, path);
  const held = HISTORY_ASKED.get(key);
  if (held !== undefined && held.savedAt === savedAt) return held.asked;
  const asked = host.history({ environmentId, path });
  const entry: { savedAt: string | null; asked: Promise<DesignHistory>; answered?: DesignHistory } =
    { savedAt, asked };
  HISTORY_ASKED.set(key, entry);
  asked.then(
    (history) => {
      entry.answered = history;
    },
    // One that failed is asked again by the next that needs it.
    () => {
      if (HISTORY_ASKED.get(key)?.asked === asked) HISTORY_ASKED.delete(key);
    },
  );
  return asked;
}

/**
 * The history of a design of the project, read while `path` is given and again once `savedAt`, its
 * last save, moves; what was read stands meanwhile, and from the first frame where it was read before.
 */
export function useDesignHistory(
  environmentId: EnvironmentId,
  path: string | null,
  savedAt: string | null,
): DesignHistoryRead {
  const host = useAtomValue(mateDesignsAtom);
  const [read, setRead] = useState<{
    readonly of: string;
    readonly savedAt: string | null;
    readonly history: DesignHistoryRead;
  }>();
  useEffect(() => {
    if (host === null || path === null) return;
    let current = true;
    const answer = (history: DesignHistoryRead) => {
      if (current) setRead({ of: path, savedAt, history });
    };
    askHistory(host, environmentId, path, savedAt).then(
      (history) => answer({ state: "known", ...history }),
      (error: unknown) =>
        answer({ state: "failed", message: failureWords(error, "The Mate didn't answer.") }),
    );
    return () => {
      current = false;
    };
  }, [environmentId, host, path, savedAt]);
  const named = useDrawnBy(environmentId);
  // What an earlier asking answered for this same last save, until this one's answer is in its
  // state: a design saved since is asked again, and nothing of the history before it stands.
  const own = read !== undefined && read.of === path ? read : undefined;
  const before =
    own !== undefined || path === null
      ? undefined
      : HISTORY_ASKED.get(historyKey(environmentId, path));
  const answered = before?.savedAt === savedAt ? before.answered : undefined;
  return useMemo(() => {
    const shown =
      own ??
      (answered === undefined
        ? undefined
        : { savedAt, history: { state: "known", ...answered } as DesignHistoryRead });
    if (shown === undefined) return HISTORY_UNREAD;
    const { history } = shown;
    return history.state !== "known"
      ? history
      : {
          ...history,
          behind: shown.savedAt !== savedAt,
          sittings: history.sittings.map((sitting) => ({ ...sitting, by: named(sitting.by) })),
          last: history.last.map((save) => ({ ...save, by: named(save.by) })),
        };
  }, [answered, named, own, savedAt]);
}

/** How long a state read is held: the addresses of its pictures are good for an hour at least. */
const PAST_HELD_MS = 45 * 60_000;
const PASTS_HELD = 40;

/**
 * Each saved state of a design read, by Mate, design and state, and what it answered once it
 * came: a state never changes, so every reply and row that shows it is served by one read, and one
 * drawn again shows it at once.
 */
const PASTS_READ = accountMemory<
  string,
  { readonly at: number; readonly past: Promise<DesignSource>; answered?: DesignSource }
>(PASTS_HELD);

const pastKey = (environmentId: EnvironmentId, path: string, id: string) =>
  `${environmentId} ${path} ${id}`;

/** A saved state of a design as an earlier read answered it, while that read is held; else null. */
export function heldPast(
  environmentId: EnvironmentId,
  path: string,
  id: string,
): DesignSource | null {
  const known = PASTS_READ.get(pastKey(environmentId, path, id));
  return known !== undefined && Date.now() - known.at < PAST_HELD_MS
    ? (known.answered ?? null)
    : null;
}

/**
 * Reads a design of the project as its history holds it, to look at: nothing in it is written. A
 * state never changes, so one read for its row's picture is there at once when it is opened.
 * Fails with why it could not, in words.
 */
export function useReadPast(
  environmentId: EnvironmentId,
  path: string | null,
): (id: string) => Promise<DesignSource> {
  const host = useAtomValue(mateDesignsAtom);
  const loadable = useDesignAssetUrls(environmentId);
  return useMemo(() => {
    const read = async (id: string): Promise<DesignSource> => {
      if (host === null || path === null) throw new Error("The Mate is not connected.");
      const past = await host.past({ environmentId, path }, id).catch((error: unknown) => {
        throw new Error(failureWords(error, "The Mate didn't answer."));
      });
      return {
        path,
        state: "live",
        files: new Map(past.files.map((file) => [file.file, file])),
        assets: loadable(past.assets),
        mayEdit: false,
        order: null,
        hands: [],
        write: () => Promise.resolve(NOT_NOW_THEN),
        putAsset: () => Promise.reject(new Error(NOT_NOW_THEN.message)),
      };
    };
    return (id) => {
      const key = pastKey(environmentId, path ?? "", id);
      const known = PASTS_READ.get(key);
      if (known !== undefined && Date.now() - known.at < PAST_HELD_MS) return known.past;
      const past = read(id);
      const entry: { at: number; past: Promise<DesignSource>; answered?: DesignSource } = {
        at: Date.now(),
        past,
      };
      PASTS_READ.set(key, entry);
      past.then(
        (source) => {
          entry.answered = source;
        },
        // One that failed is asked again.
        () => {
          if (PASTS_READ.get(key)?.past === past) PASTS_READ.delete(key);
        },
      );
      return past;
    };
  }, [environmentId, host, loadable, path]);
}

const NOT_NOW_THEN = {
  kind: "failed",
  message: "This is the design as it was: go back to now to draw.",
} as const satisfies DesignWriteAnswer;

/** Makes a design again what it was, as this person's change; fails with why it could not. */
export function useBringBack(
  environmentId: EnvironmentId,
  thread: ThreadId,
): (path: string, id: string) => Promise<void> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (path, id) =>
      host === null
        ? Promise.reject(new Error("The Mate is not connected, so nothing was brought back."))
        : host.bringBack(
            { environmentId, path },
            { id, thread, ...(writer === undefined ? {} : { writer }) },
          ),
    [environmentId, host, thread, writer],
  );
}

/**
 * One design a message points at, as it stands now: its name from the Mate's list and its files,
 * for the pictures a message's attachments draw. Undefined while the list or its files are read;
 * null where it is not there.
 */
export function usePointedDesign(
  environmentId: EnvironmentId | null,
  path: string | null,
): MentionedDesign | null | undefined {
  const read = useDesigns(path === null ? null : environmentId);
  const list = useMemo(() => designListView(read), [read]);
  const listed =
    path === null || list.state !== "known"
      ? undefined
      : [...list.designs, ...list.elsewhere].find((design) => design.path === path);
  const paths = useMemo(() => (listed === undefined ? [] : [listed.path]), [listed]);
  const files = useDesignsRead(environmentId, paths)[0];
  const reading =
    path !== null &&
    environmentId !== null &&
    (list.state === "reading" || files?.reading === true);
  return useMemo(
    () =>
      reading
        ? undefined
        : listed === undefined
          ? null
          : {
              path: listed.path,
              name: listed.name,
              files: files?.files ?? NO_FILES,
              assets: files?.assets ?? NO_ASSETS,
            },
    [files, listed, reading],
  );
}

/** Copies files of one design into another of the Mate's (`into` takes the names it can). */
export function useCopyDesignFiles(
  environmentId: EnvironmentId,
): (into: string, from: string, files: ReadonlyArray<string>) => Promise<unknown> {
  const host = useAtomValue(mateDesignsAtom);
  const writer = useDesignWriter(environmentId);
  return useCallback(
    (into, from, files) =>
      host === null
        ? Promise.reject(new Error("The Mate is not connected, so nothing was copied."))
        : host.copy({ environmentId, path: into }, from, files, writer),
    [environmentId, host, writer],
  );
}

/** Whether the design's Mate restarts just now: what needs it waits, and says so. */
export const useDesignMateRestarting = (environmentId: EnvironmentId | null): boolean =>
  useMateRestarting(environmentId);

/** One design's files as they stand, read while `path` is given. */
export function useDesignFilesOf(
  environmentId: EnvironmentId,
  path: string | null,
): {
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly revision: string; readonly url: string }>;
} | null {
  const paths = useMemo(() => (path === null ? [] : [path]), [path]);
  return useDesignsRead(environmentId, paths)[0] ?? null;
}

/**
 * A design this conversation's own turn works in opens in the panel as a tab of its own, at once,
 * in the window whose words the turn answers (`designMadeHere`): one it makes new, or one that
 * stands, asked for by name. Not while the person
 * is typing in a field or dragging on the open design; those it worked in as the panel first read
 * the list are left to the chat's row.
 */
export function useOpenMadeHere(
  threadRef: ScopedThreadRef,
  list: DesignListView,
  open: string | null,
  session: RefObject<DesignSessionStore | null>,
): void {
  const turn = useTurnDesignFolders(threadRef.environmentId, threadRef.threadId);
  const shown = useRightPanelStore(
    (store) => selectThreadRightPanelState(store.byThreadKey, threadRef).isOpen,
  );
  const decided = useRef<ReadonlySet<string> | null>(null);
  const stood = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (list.state !== "known") return;
    const state = session.current?.getState();
    const focused = document.activeElement;
    const typing =
      focused instanceof HTMLElement &&
      focused.matches("input, textarea, [contenteditable='true']") &&
      focused.closest("[aria-label='Design canvas']") !== null;
    const answer = designMadeHere({
      decided: decided.current ?? new Set(),
      listed: [...list.designs, ...list.elsewhere],
      conversation: threadRef.threadId,
      turn,
      stood: stood.current,
      open,
      shown,
      handsOn:
        typing ||
        (state !== undefined &&
          (state.editingText !== null || state.drag !== null || state.writeNote !== null)),
    });
    // As the panel first reads the list, what the turn works in already is the chat's row's.
    const first = decided.current === null;
    decided.current = new Set(answer.decided);
    stood.current = answer.stood;
    if (!first && answer.open !== null)
      useRightPanelStore.getState().openDesign(threadRef, answer.open);
  }, [list, open, session, shown, threadRef, turn]);
}
