/**
 * One coding agent's variables while a person edits them. The editor knows one base, what the
 * settings last said, and sends only how its rows differ from it. While a save runs the base
 * stands still: settings that arrive wait for the answer, since only the answer tells whether a
 * secret in them is this save's or another person's.
 *
 * Replacing or removing a stored secret destroys it, and its mask does not tell one secret from
 * another. So that is sent once, by the person's press: with no answer the editor never sends it
 * again but shows the secret as stored, while plain variables and new names go out again.
 *
 * @module components/settings/providerEnvironmentEditor.logic
 */
import type { ProviderInstanceEnvironmentVariable } from "@t3tools/contracts";

import {
  afterSave,
  asStored,
  environmentToPublish,
  type EnvironmentDraftRow,
  rowsAfterSettings,
  rowsDiffer,
  sameVariables,
  sharedEnvironmentName,
  sharedNameWords,
  storedRows,
  withStoredRow,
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
  /** Something typed is not saved while no editor is on screen to say so. */
  readonly refusedUnseen: (reason: string) => void;
}

interface EditorState {
  readonly rows: ReadonlyArray<EnvironmentDraftRow>;
  /** Why what is typed is not saved, or `null`. */
  readonly reason: string | null;
}

const NOT_ANSWERED = "The Mate has not answered yet, so this may not be saved.";

/** The stored secrets a change replaces or removes, by name. */
const takenBy = (change: AgentChange | null) =>
  (change?.environment ?? []).filter((variable) => variable.replaces === true);

/**
 * Whether the settings show that a change with no answer was applied. It is one write, so a secret
 * it removed being gone, and all it added being there, tells; a secret replaced looks as before.
 */
const showsAsDone = (change: AgentChange, { shown, keyNames }: StoredEnvironment) =>
  takenBy(change).some((variable) => "remove" in variable) &&
  (change.environment ?? []).every((variable) =>
    "remove" in variable
      ? !shown.some(({ name }) => name === variable.name)
      : variable.replaces !== true &&
        (keyNames.includes(variable.name) ||
          shown.some((known) => sameVariables([known], [asStored(variable)]))),
  );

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
  /** What the person is asked to do again, until their next edit. */
  let again: string | null = null;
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
    if (state.reason !== null && !rowsDiffer(rows, next.shown)) set({ reason: again });
  };
  /** Shows the secrets as stored, whatever was typed over them; returns those still stored. */
  const giveBack = (taken: ReturnType<typeof takenBy>) =>
    taken.filter(({ name }) => {
      const place = base.shown.findIndex((variable) => variable.name === name);
      if (place < 0) return false;
      set({ rows: withStoredRow(state.rows, base.shown[place]!, place) });
      return true;
    });
  /** After a save with no answer: every secret it, or an edit since, would take is as stored. */
  const askAgain = (taken: ReturnType<typeof takenBy>) => {
    const kept = [...giveBack(taken), ...giveBack(takenBy(difference()))];
    if (kept.length === 0) return;
    const removed = new Set(kept.flatMap((one) => ("remove" in one ? [one.name] : [])));
    const replaced = new Set(kept.flatMap((one) => ("remove" in one ? [] : [one.name])));
    again = [
      "The Mate did not answer.",
      ...(replaced.size > 0 ? [`Enter the value of ${[...replaced].join(", ")} again.`] : []),
      ...(removed.size > 0 ? [`Not removed: ${[...removed].join(", ")}.`] : []),
    ].join(" ");
  };
  /** Those rows are stored now. */
  const stood = (sent: EditorState["rows"]) => {
    const after = afterSave(state.rows, sent);
    base = { ...base, shown: after.stored };
    set({ rows: after.rows });
  };
  const say = (door: EnvironmentDoor, words: string | null) => {
    if (words !== null && listeners.size === 0) door.refusedUnseen(words);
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
        stood(sent);
        set({ reason: again });
        settle(newest(answer.stored));
      } else if (answer.kind === "refused") {
        settle(latest);
        // A secret refused its removal is still stored. A rename keeps its row until it is saved.
        const taken = takenBy(change);
        if (!change.environment?.some((variable) => !("remove" in variable))) giveBack(taken);
        set({ reason: answer.reason });
        say(door, answer.reason);
        const names = new Set(takenBy(difference()).map(({ name }) => name));
        if (!typedSince || taken.some(({ name }) => names.has(name))) return;
      } else {
        const next = read === null ? latest : newest(read);
        const taken = [...takenBy(change), ...takenBy(difference())];
        if (showsAsDone(change, next)) stood(sent);
        settle(next);
        const before = again;
        askAgain(taken);
        set({ reason: again });
        if (again !== before) say(door, again);
      }
    }
    set({});
    if (unsaved()) say(door, sharedNameWords(sharedEnvironmentName(state.rows, base.keyNames)));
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
      const told = saving && state.reason !== again ? state.reason : null;
      again = null;
      set({ rows, reason: told });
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
      again = null;
      set({ rows: storedRows(base.shown), reason: null });
    },
  };
}
