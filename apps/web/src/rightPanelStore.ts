/**
 * The side panel beside each conversation, as the person left it: whether it stands open, the
 * place it shows, the set-up page it visits over that place, the version the person chose to head
 * it, and what each place holds open (the App's page, a file, a database, the shells). Each
 * feature keeps its own durable state; this keeps only where the panel stands.
 *
 * A panel saved by the build that kept tabs reads as its open state alone: its tabs are extra keys
 * the schema passes over, so it opens on its first place.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { AddressCopy } from "@t3tools/client-runtime/zerops/addressFirst";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import {
  ForwardCompatibleRecord,
  NonNegativeInt,
  PositiveInt,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import {
  MATE_PLACES,
  PANEL_VISITS,
  type ChosenSubject,
  type PanelPlace,
  type PanelVisit,
} from "./components/sidePanel/sidePanel.logic";
import { storedStore } from "./lib/storedState";

const Place = Schema.Literals([...MATE_PLACES, "overview"]);
const Visit = Schema.Literals(PANEL_VISITS);

/**
 * A visit: the set-up page, whether it was opened from the chat with the panel shut (on a phone
 * its way back is the chat), and the visit it was opened from (Crew's key goes to the Vault).
 */
const PanelVisitState = Schema.Struct({
  kind: Visit,
  fromChat: Schema.optionalKey(Schema.Literal(true)),
  back: Schema.optionalKey(Visit),
});

/** A change of the application by its number: a chosen Draft's, the copy the App was opened on. */
const ChangeNumber = PositiveInt;

const Chosen = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("draft"), number: ChangeNumber }),
  Schema.Struct({ kind: Schema.Literals(["main", "stage", "site"]) }),
]);

/**
 * The App's page: its address, and the Draft copy it was opened on, which it follows once that copy
 * no longer serves it (`copyFollow`).
 */
const Site = Schema.Struct({
  url: Schema.String.check(Schema.makeFilter(isBrowsableUrl)),
  copy: Schema.optionalKey(
    Schema.Struct({
      number: ChangeNumber,
      acquiredAt: Schema.optionalKey(Schema.String),
      part: Schema.optionalKey(Schema.String),
    }),
  ),
});

/** A file open under Files, and the line it was opened at until the person moves on. */
const OpenFile = Schema.Struct({
  relativePath: Schema.NonEmptyString,
  revealLine: Schema.NullOr(PositiveInt),
  revealRequestId: NonNegativeInt,
});

/** One group of shells side by side; a group's id is its first shell's. */
const TerminalGroup = Schema.Struct({
  id: Schema.NonEmptyString,
  terminalIds: Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),
  splitDirection: Schema.optionalKey(Schema.Literals(["horizontal", "vertical"])),
});

const Terminals = Schema.Struct({
  groups: Schema.Array(TerminalGroup).check(Schema.isMinLength(1)),
  activeTerminalId: Schema.NonEmptyString,
}).check(
  Schema.makeFilter(({ groups, activeTerminalId }) =>
    groups.some((group) => group.terminalIds.includes(activeTerminalId)),
  ),
);
export type PanelTerminals = typeof Terminals.Type;
export type PanelTerminalGroup = typeof TerminalGroup.Type;

const ThreadPanel = Schema.Struct({
  isOpen: Schema.Boolean,
  place: Schema.optionalKey(Place),
  visit: Schema.optionalKey(PanelVisitState),
  subject: Schema.optionalKey(Chosen),
  site: Schema.optionalKey(Site),
  file: Schema.optionalKey(OpenFile),
  data: Schema.optionalKey(Schema.Struct({ service: Schema.NonEmptyString })),
  terminals: Schema.optionalKey(Terminals),
});

export type ThreadRightPanelState = typeof ThreadPanel.Type;
export type PanelVisitOpen = typeof PanelVisitState.Type;

const ThreadPanels = ForwardCompatibleRecord(ThreadPanel);
type ThreadPanels = typeof ThreadPanels.Type;

interface RightPanelStoreState {
  byThreadKey: ThreadPanels;
  /** Shows a place, leaving any visit and any file open under Files. */
  openPlace: (ref: ScopedThreadRef, place: PanelPlace) => void;
  /**
   * Visits a set-up page over the place. `fromChat`: opened from the chat; with the panel shut, its
   * way back on a phone is the chat. Opened from another visit, it goes back to that one.
   */
  openVisit: (
    ref: ScopedThreadRef,
    visit: PanelVisit,
    opening?: { readonly fromChat?: boolean },
  ) => void;
  /** Back from a visit: to the visit it came from, else the place and version under it. */
  back: (ref: ScopedThreadRef) => void;
  /** Heads the panel with a version, without opening it: the App shows that version's own page. */
  choose: (ref: ScopedThreadRef, subject: ChosenSubject) => void;
  /**
   * Shows an address in the App at the page given and focuses it, the version it serves heading
   * the panel; `copy` is the Draft copy it opens on (`linkOpening`).
   */
  openSite: (ref: ScopedThreadRef, url: string, copy?: AddressCopy) => void;
  /**
   * Every App at `url` opened on no copy keeps `copy`, the one its address served when it was
   * shown (`tabCopy`), so it follows that Draft once the copy is gone.
   */
  keepCopy: (url: string, copy: AddressCopy) => void;
  /** Data on one service. */
  openData: (ref: ScopedThreadRef, service: string) => void;
  openFile: (ref: ScopedThreadRef, relativePath: string, line?: number) => void;
  /** Back from a file to the list of files. */
  closeFile: (ref: ScopedThreadRef) => void;
  /** Drops a file's line reveal once the person dismisses it, only while it is still `revealRequestId`. */
  settleFileReveal: (ref: ScopedThreadRef, relativePath: string, revealRequestId: number) => void;
  /** A new shell, in a group of its own, shown. */
  openTerminal: (ref: ScopedThreadRef, terminalId: string) => void;
  /** A new shell beside the shown one, in its group. */
  splitTerminal: (
    ref: ScopedThreadRef,
    terminalId: string,
    direction?: "horizontal" | "vertical",
  ) => void;
  activateTerminal: (ref: ScopedThreadRef, terminalId: string) => void;
  closeTerminal: (ref: ScopedThreadRef, terminalId: string) => void;
  /** Without a workspace there are no files to keep open. */
  reconcileFiles: (ref: ScopedThreadRef, workspaceAvailable: boolean) => void;
  show: (ref: ScopedThreadRef) => void;
  close: (ref: ScopedThreadRef) => void;
  toggleVisibility: (ref: ScopedThreadRef) => void;
  /** Closed, on its first place: where a page that could not draw leaves it. */
  reset: (ref: ScopedThreadRef) => void;
  removeThread: (ref: ScopedThreadRef) => void;
}

const EMPTY_THREAD_STATE: ThreadRightPanelState = { isOpen: false };

const updateThread = (
  byThreadKey: ThreadPanels,
  threadKey: string,
  updater: (current: ThreadRightPanelState) => ThreadRightPanelState,
): ThreadPanels => {
  const current = byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
  const next = updater(current);
  if (next === current) return byThreadKey;
  return { ...byThreadKey, [threadKey]: next };
};

/** `current` without the optional key. */
function without<Key extends keyof ThreadRightPanelState>(
  current: ThreadRightPanelState,
  key: Key,
): ThreadRightPanelState {
  if (!(key in current)) return current;
  const { [key]: _dropped, ...rest } = current;
  return rest as ThreadRightPanelState;
}

/** Shown at a place, no visit over it. */
const atPlace = (current: ThreadRightPanelState, place: PanelPlace): ThreadRightPanelState => ({
  ...without(current, "visit"),
  isOpen: true,
  place,
});

function normalizeRevealLine(line: number | undefined): number | null {
  if (line === undefined || !Number.isFinite(line)) return null;
  return Math.max(1, Math.trunc(line));
}

/** The shells left once `terminalId` closes; none once the last does. */
function withoutTerminal(
  terminals: PanelTerminals,
  terminalId: string,
): PanelTerminals | undefined {
  const groups = terminals.groups.flatMap((group) => {
    const terminalIds = group.terminalIds.filter((id) => id !== terminalId);
    return terminalIds.length === 0 ? [] : [{ ...group, terminalIds }];
  });
  const remaining = groups.flatMap((group) => group.terminalIds);
  if (remaining.length === 0) return undefined;
  return {
    groups,
    activeTerminalId: remaining.includes(terminals.activeTerminalId)
      ? terminals.activeTerminalId
      : remaining.at(-1)!,
  };
}

export const useRightPanelStore = create<RightPanelStoreState>()(
  storedStore(
    "t3code:right-panel-state:v3",
    {
      byThreadKey: ThreadPanels,
    },
    (set) => {
      const update = (
        ref: ScopedThreadRef,
        updater: (current: ThreadRightPanelState) => ThreadRightPanelState,
      ) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), updater),
        }));
      return {
        byThreadKey: {},
        openPlace: (ref, place) =>
          update(ref, (current) =>
            place === "files" ? without(atPlace(current, place), "file") : atPlace(current, place),
          ),
        openVisit: (ref, visit, opening) =>
          update(ref, (current) => {
            const from = current.isOpen ? current.visit : undefined;
            const back = from !== undefined && from.kind !== visit ? from.kind : undefined;
            const fromChat = opening?.fromChat === true && !current.isOpen ? true : from?.fromChat;
            return {
              ...current,
              isOpen: true,
              visit: {
                kind: visit,
                ...(fromChat === true ? { fromChat } : {}),
                ...(back === undefined ? {} : { back }),
              },
            };
          }),
        back: (ref) =>
          update(ref, (current) => {
            const visit = current.visit;
            if (visit === undefined) return current;
            if (visit.back !== undefined)
              return {
                ...current,
                visit: { kind: visit.back, ...(visit.fromChat ? { fromChat: true } : {}) },
              };
            return without(current, "visit");
          }),
        choose: (ref, subject) =>
          update(ref, (current) => {
            const kept = current.subject;
            if (
              kept !== undefined &&
              kept.kind === subject.kind &&
              (kept.kind !== "draft" ||
                (subject.kind === "draft" && kept.number === subject.number))
            )
              return current;
            return { ...without(current, "site"), subject };
          }),
        openSite: (ref, url, copy) => {
          if (!isBrowsableUrl(url)) return;
          update(ref, (current) => ({
            ...atPlace(current, "app"),
            subject: { kind: "site" },
            site: { url, ...(copy === undefined ? {} : { copy }) },
          }));
        },
        keepCopy: (url, copy) =>
          set((state) => {
            const keeps = (panel: ThreadRightPanelState) =>
              panel.site !== undefined && panel.site.url === url && panel.site.copy === undefined;
            if (!Object.values(state.byThreadKey).some(keeps)) return state;
            return {
              byThreadKey: Object.fromEntries(
                Object.entries(state.byThreadKey).map(([key, panel]) => [
                  key,
                  keeps(panel) ? { ...panel, site: { url, copy } } : panel,
                ]),
              ),
            };
          }),
        openData: (ref, service) =>
          update(ref, (current) => ({ ...atPlace(current, "data"), data: { service } })),
        openFile: (ref, requestedPath, line) =>
          update(ref, (current) => {
            if (requestedPath === ".") return without(atPlace(current, "files"), "file");
            // Workspace entry paths use '/', including on Windows. A folder link ends in one; the
            // tree names the folder without it.
            const relativePath = /^[A-Za-z]:\/+$/.test(requestedPath)
              ? requestedPath
              : requestedPath.replace(/\/+$/, "") || requestedPath;
            const before = current.file?.relativePath === relativePath ? current.file : undefined;
            return {
              ...atPlace(current, "files"),
              file: {
                relativePath,
                revealLine: normalizeRevealLine(line),
                revealRequestId: (before?.revealRequestId ?? 0) + 1,
              },
            };
          }),
        closeFile: (ref) => update(ref, (current) => without(current, "file")),
        settleFileReveal: (ref, relativePath, revealRequestId) =>
          update(ref, (current) => {
            const file = current.file;
            if (
              file === undefined ||
              file.relativePath !== relativePath ||
              file.revealLine === null ||
              file.revealRequestId !== revealRequestId
            )
              return current;
            return { ...current, file: { ...file, revealLine: null } };
          }),
        openTerminal: (ref, terminalId) =>
          update(ref, (current) => {
            const groups = current.terminals?.groups ?? [];
            const known = groups.some((group) => group.terminalIds.includes(terminalId));
            return {
              ...atPlace(current, "terminal"),
              terminals: {
                groups: known
                  ? groups
                  : [...groups, { id: `terminal:${terminalId}`, terminalIds: [terminalId] }],
                activeTerminalId: terminalId,
              },
            };
          }),
        splitTerminal: (ref, terminalId, direction = "horizontal") =>
          update(ref, (current) => {
            const terminals = current.terminals;
            if (terminals === undefined) return current;
            return {
              ...atPlace(current, "terminal"),
              terminals: {
                groups: terminals.groups.map((group) => {
                  if (!group.terminalIds.includes(terminals.activeTerminalId)) return group;
                  const { splitDirection: _split, ...rest } = group;
                  return {
                    ...rest,
                    terminalIds: group.terminalIds.includes(terminalId)
                      ? group.terminalIds
                      : [...group.terminalIds, terminalId],
                    ...(direction === "vertical" ? { splitDirection: "vertical" as const } : {}),
                  };
                }),
                activeTerminalId: terminalId,
              },
            };
          }),
        activateTerminal: (ref, terminalId) =>
          update(ref, (current) =>
            current.terminals?.groups.some((group) => group.terminalIds.includes(terminalId))
              ? { ...current, terminals: { ...current.terminals, activeTerminalId: terminalId } }
              : current,
          ),
        closeTerminal: (ref, terminalId) =>
          update(ref, (current) => {
            if (current.terminals === undefined) return current;
            const terminals = withoutTerminal(current.terminals, terminalId);
            return terminals === undefined
              ? without(current, "terminals")
              : { ...current, terminals };
          }),
        reconcileFiles: (ref, workspaceAvailable) =>
          update(ref, (current) => (workspaceAvailable ? current : without(current, "file"))),
        show: (ref) =>
          update(ref, (current) => (current.isOpen ? current : { ...current, isOpen: true })),
        close: (ref) =>
          update(ref, (current) => (current.isOpen ? { ...current, isOpen: false } : current)),
        toggleVisibility: (ref) =>
          update(ref, (current) => ({ ...current, isOpen: !current.isOpen })),
        reset: (ref) =>
          update(ref, (current) => ({
            ...without(without(without(current, "visit"), "place"), "file"),
            isOpen: false,
          })),
        removeThread: (ref) =>
          set((state) => {
            const threadKey = scopedThreadKey(ref);
            if (!(threadKey in state.byThreadKey)) return state;
            const { [threadKey]: _removed, ...rest } = state.byThreadKey;
            return { byThreadKey: rest };
          }),
      };
    },
  ),
);

export function selectThreadRightPanelState(
  byThreadKey: ThreadPanels,
  ref: ScopedThreadRef | null | undefined,
): ThreadRightPanelState {
  if (!ref) return EMPTY_THREAD_STATE;
  return byThreadKey[scopedThreadKey(ref)] ?? EMPTY_THREAD_STATE;
}

/** The place a panel shows: the one kept, where this panel holds it, else its first. */
export function shownPlace(
  panel: ThreadRightPanelState,
  places: ReadonlyArray<PanelPlace>,
): PanelPlace {
  return panel.place !== undefined && places.includes(panel.place) ? panel.place : places[0]!;
}
