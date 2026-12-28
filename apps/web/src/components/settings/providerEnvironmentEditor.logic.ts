/**
 * One coding agent's variables while a person edits them. The editor knows one base, what the
 * settings last said. While a save runs the base stands still: settings that arrive wait for the
 * answer, since only the answer tells whether a secret in them is this save's or another person's.
 *
 * Replacing or removing a stored secret destroys it, and its mask does not tell one secret from
 * another. So the press on its own row is the act: it is sent at once, alone and once, behind a
 * save under way at most. With no answer the row is as stored again. How the rows differ from the
 * base says only plain variables and new names, which go out again by themselves.
 *
 * @module components/settings/providerEnvironmentEditor.logic
 */
import type { ProviderInstanceEnvironmentVariable } from "@t3tools/contracts";
import { changedEnvironment, isStoredSecret } from "@t3tools/shared/serverSettingsEdits";

import {
  asksValue,
  asStored,
  editedRow,
  environmentRowBlocksPublish,
  environmentToPublish,
  isPlainOrNew,
  type EnvironmentDraftRow,
  nextRowId,
  rowsAfterSave,
  rowsAfterSettings,
  rowsDiffer,
  sameVariables,
  sharedEnvironmentName,
  sharedNameWords,
  storedRows,
  withStoredSecret,
} from "./providerEnvironment.logic";
import { type AgentChange, environmentChange, secretChange } from "./providerInstanceChange.logic";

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

/** A person's press on the row of a stored secret, by its name. */
interface SecretAct {
  readonly secret: string;
  readonly removed: boolean;
}

/** One save: the act it is, or `null` for plain variables and new names, and the rows it stores. */
interface Save {
  readonly act: SecretAct | null;
  readonly sent: ReadonlyArray<EnvironmentDraftRow>;
  readonly change: NonNullable<ReturnType<typeof environmentChange>>;
}

/**
 * Whether the settings show that an act with no answer was applied. It is one write, so the secret
 * gone and what it stores there tells; a secret replaced looks as before.
 */
const showsAsDone = ({ act, sent }: Save, { shown }: StoredEnvironment) =>
  act !== null &&
  !shown.some((variable) => variable.name === act.secret && isStoredSecret(variable)) &&
  sent.every((row) =>
    shown.some((known) => sameVariables([known], [asStored({ ...row, name: row.name.trim() })])),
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
  let running: Save | null = null;
  /** Presses on stored secrets that wait for the save under way, one a secret. */
  let acts: ReadonlyArray<SecretAct> = [];
  /** The person's edits so far, and how many the last refused save of plain variables knew. */
  let edits = 0;
  let refusedAt = -1;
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
    const published = environmentToPublish(state.rows, base.keyNames);
    return published === null ? null : environmentChange(published, base.shown);
  };
  const unsaved = () =>
    running !== null ||
    state.rows.some((row) => row.secret !== undefined || asksValue(row)) ||
    difference() !== null ||
    (rowsDiffer(state.rows, base.shown) &&
      environmentToPublish(state.rows, base.keyNames) === null);
  const settle = (next: StoredEnvironment) => {
    const rows = rowsAfterSettings(state.rows, base.shown, next.shown);
    base = next;
    set({ rows });
    if (state.reason !== null && !rowsDiffer(rows, next.shown)) set({ reason: again });
  };
  const say = (door: EnvironmentDoor, words: string | null) => {
    if (words !== null && listeners.size === 0) door.refusedUnseen(words);
  };
  const rowOfSecret = (secret: string) => state.rows.find((row) => row.secret === secret);
  /** Shows the secret as stored, whatever was typed over it; `false` if it is stored no more. */
  const giveBack = (secret: string) => {
    const rows = withStoredSecret(state.rows, secret, base.shown);
    if (rows !== null) set({ rows });
    return rows !== null;
  };
  const refuse = (door: EnvironmentDoor, refused: EnvironmentDraftRow, reason: string) => {
    if (!state.rows.includes(refused)) return;
    set({ rows: state.rows.map((row) => (row === refused ? { ...row, refused: reason } : row)) });
    say(door, reason);
  };

  /** The person's edit of a stored secret's row is an act once the row says all it needs. */
  const press = (secret: string, row: EnvironmentDraftRow | null) => {
    acts = acts.filter((act) => act.secret !== secret);
    if (row === null) acts = [...acts, { secret, removed: true }];
    else if (row.value !== "" && row.name.trim() !== "" && !environmentRowBlocksPublish(row))
      acts = [...acts, { secret, removed: false }];
    else if (row.value === "" && row.name.trim() === secret && row.sensitive) giveBack(secret);
  };
  const saveOf = (door: EnvironmentDoor, act: SecretAct): Save | null => {
    const { secret } = act;
    const known = base.shown.some((one) => one.name === secret && isStoredSecret(one));
    if (act.removed)
      return known ? { act, sent: [], change: secretChange(secret, null, base.shown) } : null;
    const row = rowOfSecret(secret);
    if (row === undefined) return null;
    const name = row.name.trim();
    const taken = [
      ...base.keyNames,
      ...[...base.shown, ...state.rows.filter((one) => one !== row)].map((one) => one.name.trim()),
    ];
    if (name !== secret && taken.includes(name)) {
      refuse(
        door,
        row,
        `${name} is already set. Use another name, or free it and enter the value again.`,
      );
      return null;
    }
    return { act, sent: [row], change: secretChange(secret, row, base.shown) };
  };
  const nextSave = (door: EnvironmentDoor): Save | null => {
    while (acts.length > 0) {
      const act = acts[0]!;
      acts = acts.slice(1);
      const save = saveOf(door, act);
      if (save !== null) return save;
    }
    const change = refusedAt === edits ? null : difference();
    return change === null ? null : { act: null, sent: state.rows.filter(isPlainOrNew), change };
  };
  /** The save is stored. What was pressed since on a row it stored is an act on that secret. */
  const stood = ({ act, sent, change }: Save) => {
    const { environment, environmentKept } = change;
    const now = changedEnvironment(base.shown, environment, new Set(environmentKept));
    base = { ...base, shown: now.map(asStored) };
    set({ rows: rowsAfterSave(state.rows, sent) });
    // A press since is on what the save stored, not on the secret it replaced.
    if (act !== null) acts = acts.filter((one) => one.secret !== act.secret);
    for (const row of sent.filter(isStoredSecret)) {
      const secret = row.name.trim();
      const since = state.rows.find(({ id }) => id === row.id);
      if (since?.valueRedacted !== true) press(secret, since ?? null);
    }
  };
  /** After a save with no answer: the secrets it, or a press since, would take are as stored. */
  const askAgain = (lost: ReadonlyArray<SecretAct>) => {
    const words = lost.flatMap(({ secret, removed }) => {
      const renamed = (rowOfSecret(secret)?.name.trim() ?? secret) !== secret;
      if (!giveBack(secret)) return [];
      if (removed) return [`Not removed: ${secret}.`];
      return [renamed ? `Not renamed: ${secret}.` : `Enter the value of ${secret} again.`];
    });
    if (words.length > 0) again = ["The Mate did not answer.", ...words].join(" ");
    return words.length > 0;
  };

  const send = async (door: EnvironmentDoor) => {
    if (running !== null) return;
    const started = round;
    let unanswered = 0;
    for (let save = nextSave(door); save !== null; save = nextSave(door)) {
      const { act, sent, change } = save;
      const knew = edits;
      running = save;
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
      running = null;
      arrivals = [];
      if (answer.kind === "saved") {
        stood(save);
        set({ reason: again });
        settle(newest(answer.stored));
      } else if (answer.kind === "refused") {
        settle(latest);
        const [row] = sent;
        if (act !== null && row !== undefined && state.rows.some(({ id }) => id === row.id))
          refuse(door, row, answer.reason);
        else {
          if (act === null) refusedAt = knew;
          else giveBack(act.secret);
          set({ reason: answer.reason });
          say(door, answer.reason);
        }
      } else {
        const next = read === null ? latest : newest(read);
        const done = showsAsDone(save, next);
        if (done) stood(save);
        settle(next);
        if (act !== null && !done && !acts.some((one) => one.secret === act.secret))
          acts = [act, ...acts];
        const asks = askAgain(acts);
        acts = [];
        set({ reason: again });
        if (asks) say(door, again);
      }
    }
    set({});
    if (unsaved()) say(door, sharedNameWords(sharedEnvironmentName(state.rows, base.keyNames)));
  };
  /** The person's edit left these rows; what may be saved is sent. */
  const edited = (rows: ReadonlyArray<EnvironmentDraftRow>) => {
    const told = running !== null && state.reason !== again ? state.reason : null;
    edits += 1;
    again = null;
    set({ rows, reason: told });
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
    add: () => edited([...state.rows, { id: nextRowId(), name: "", value: "", sensitive: true }]),
    edit: (id: string, patch: Partial<Omit<EnvironmentDraftRow, "id">>, door: EnvironmentDoor) => {
      edited(state.rows.map((row) => (row.id === id ? editedRow(row, patch) : row)));
      const row = state.rows.find((one) => one.id === id);
      if (row?.secret !== undefined) press(row.secret, row);
      return send(door);
    },
    /**
     * Removes a row. An edited secret's row is as stored again: only that one is removed. Once its
     * edit is on its way the row goes, and what that save stores is removed after the answer.
     */
    remove: (id: string, door: EnvironmentDoor) => {
      const row = state.rows.find((one) => one.id === id);
      const others = state.rows.filter((one) => one.id !== id);
      if (row?.secret !== undefined && !running?.sent.some((one) => one.id === id)) {
        const { secret } = row;
        acts = acts.filter((act) => act.secret !== secret);
        edited(withStoredSecret(state.rows, secret, base.shown) ?? others);
      } else {
        edited(others);
        if (row?.valueRedacted === true) press(row.name, null);
      }
      return send(door);
    },
    /** What the settings say now. */
    arrived: (next: StoredEnvironment) => {
      // The settings say the same again whenever anything else in them changes.
      if (sameStored(arrivals.at(-1) ?? base, next)) return;
      if (running !== null) arrivals = [...arrivals, next];
      else settle(next);
    },
    /** Drops what is typed and not saved: the coding agent was reset or removed, or the account closed. */
    drop: () => {
      round += 1;
      running = null;
      base = arrivals.at(-1) ?? base;
      arrivals = [];
      acts = [];
      again = null;
      set({ rows: storedRows(base.shown), reason: null });
    },
  };
}
