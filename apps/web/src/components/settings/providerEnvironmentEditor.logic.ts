/**
 * One coding agent's variables while a person edits them. The editor knows one base, what the
 * settings last said, and sends only how its rows differ from it. While a save runs the base
 * stands still: settings that arrive wait for the answer, since only the answer tells whether a
 * secret in them is this save's or another person's.
 *
 * @module components/settings/providerEnvironmentEditor.logic
 */
import type { ProviderInstanceEnvironmentVariable } from "@t3tools/contracts";

import {
  afterSave,
  environmentToPublish,
  type EnvironmentDraftRow,
  rowsAfterSettings,
  rowsDiffer,
  sameVariables,
  storedRows,
} from "./providerEnvironment.logic";
import { type AgentChange, environmentChange } from "./providerInstanceChange.logic";

/** The variables as the settings say them. */
export interface StoredEnvironment {
  readonly shown: ReadonlyArray<ProviderInstanceEnvironmentVariable>;
  /** Names set on the instance that the editor's rows leave out: each has its own key line. */
  readonly keyNames: ReadonlyArray<string>;
}

/** How a save ended. An answer that never came is neither a yes nor a refusal. */
export type EnvironmentSaved =
  | { readonly kind: "saved"; readonly stored: StoredEnvironment }
  | { readonly kind: "refused"; readonly reason: string }
  | { readonly kind: "unanswered" };

/** How the editor reaches the Mate. */
export interface EnvironmentDoor {
  readonly save: (change: AgentChange) => Promise<EnvironmentSaved>;
  /** The settings as they are after any save the Mate still has in hand; `null` with no answer. */
  readonly read: () => Promise<StoredEnvironment | null>;
  /** Resolves when the `attempt`th unanswered save or read may be followed by another. */
  readonly pause: (attempt: number) => Promise<void>;
  /** A save was refused while no editor is on screen to say so. */
  readonly refusedUnseen: (reason: string) => void;
}

interface EditorState {
  readonly rows: ReadonlyArray<EnvironmentDraftRow>;
  /** Why what is typed is not saved, or `null`. */
  readonly reason: string | null;
}

const NOT_ANSWERED =
  "Not saved yet. The Mate has not answered, so this is sent again once it does.";

const sameStored = (left: StoredEnvironment, right: StoredEnvironment) =>
  sameVariables(left.shown, right.shown) &&
  left.keyNames.length === right.keyNames.length &&
  left.keyNames.every((name) => right.keyNames.includes(name));

export type EnvironmentEditor = ReturnType<typeof makeEnvironmentEditor>;

/** `changed` hears every change, also once no section listens. */
export function makeEnvironmentEditor(stored: StoredEnvironment, changed = () => {}) {
  let base = stored;
  let state: EditorState = { rows: storedRows(stored.shown), reason: null };
  let saving = false;
  /** Moves on once nothing typed so far may be sent any more: a save under way then ends there. */
  let round = 0;
  /** The settings that arrived while a save ran, oldest first. */
  let arrivals: ReadonlyArray<StoredEnvironment> = [];
  const listeners = new Set<() => void>();

  const set = (next: Partial<EditorState>) => {
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener();
    changed();
  };
  const difference = () => {
    if (!rowsDiffer(state.rows, base.shown)) return null;
    const published = environmentToPublish(state.rows, base.keyNames);
    return published === null ? null : environmentChange(published, base.shown);
  };
  const unsaved = () =>
    saving ||
    difference() !== null ||
    (rowsDiffer(state.rows, base.shown) &&
      environmentToPublish(state.rows, base.keyNames) === null);
  const settle = (next: StoredEnvironment) => {
    const rows = rowsAfterSettings(state.rows, base.shown, next.shown);
    base = next;
    set({ rows });
    if (state.reason !== null && !rowsDiffer(rows, next.shown)) set({ reason: null });
  };

  const send = async (door: EnvironmentDoor) => {
    if (saving) return;
    const started = round;
    let unanswered = 0;
    for (let change = difference(); change !== null; change = difference()) {
      const sent = state.rows;
      saving = true;
      set({});
      const answer = await door.save(change);
      let read: StoredEnvironment | null = null;
      if (answer.kind === "unanswered") {
        set({ reason: NOT_ANSWERED });
        while (started === round && read === null) {
          unanswered += 1;
          await door.pause(unanswered);
          if (started === round) read = await door.read();
        }
      }
      if (started !== round) return;
      const latest = arrivals.at(-1) ?? base;
      // What the Mate answered arrives by itself too: after it, a later arrival is the newer.
      const seen = arrivals;
      const newest = (said: StoredEnvironment) =>
        seen.some((arrived) => sameStored(arrived, said)) ? latest : said;
      const typedSince = state.rows !== sent;
      saving = false;
      arrivals = [];
      if (answer.kind === "saved") {
        const after = afterSave(state.rows, sent);
        base = { ...base, shown: after.stored };
        set({ rows: after.rows, reason: null });
        settle(newest(answer.stored));
      } else if (answer.kind === "refused") {
        settle(latest);
        set({ reason: answer.reason });
        if (listeners.size === 0) door.refusedUnseen(answer.reason);
        if (!typedSince) return;
      } else {
        settle(read === null ? latest : newest(read));
        set({ reason: null });
      }
    }
    set({});
  };

  return {
    state: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    unsaved,
    /** The rows as the person edited them; what may be saved is sent. */
    edit: (rows: ReadonlyArray<EnvironmentDraftRow>, door: EnvironmentDoor) => {
      set(saving ? { rows } : { rows, reason: null });
      return send(door);
    },
    /** What the settings say now. */
    arrived: (next: StoredEnvironment) => {
      // The settings say the same again whenever anything else in them changes.
      if (sameStored(arrivals.at(-1) ?? base, next)) return;
      if (saving) arrivals = [...arrivals, next];
      else settle(next);
    },
    /** Drops what is typed and not saved: the coding agent was reset or removed, or the account closed. */
    drop: () => {
      round += 1;
      saving = false;
      base = arrivals.at(-1) ?? base;
      arrivals = [];
      set({ rows: storedRows(base.shown), reason: null });
    },
  };
}
