import * as Schema from "effect/Schema";

import { storedValue } from "~/lib/storedState";

import { accountLocalStorage } from "./accountLifetime";

interface DraftStorage {
  getItem(key: string): string | null;
  /** Whether the value landed. */
  setItem(key: string, value: string): boolean;
  removeItem(key: string): void;
  keys(): string[];
}

export interface PersistedValue {
  state: Record<string, unknown>;
  version: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseEntry(json: string | null): unknown {
  if (json === null) return undefined;
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

function serializeEntries(name: string, state: Record<string, unknown>): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [field, fieldValue] of Object.entries(state)) {
    if (fieldValue === undefined) continue;
    if (!isRecord(fieldValue)) {
      entries.set(`${name}:${field}`, JSON.stringify(fieldValue));
      continue;
    }
    for (const [key, entry] of Object.entries(fieldValue)) {
      entries.set(`${name}:${field}:${key}`, JSON.stringify(entry));
    }
  }
  return entries;
}

/**
 * A persisted state kept one key per entry: `name` holds the version, `name:field` a field that is
 * not a record and `name:field:key` one entry of a record field. Writes compare against what the
 * store hydrated or this tab last saved, so editing one draft leaves the other keys intact.
 */
function createEntryStorage(storage: DraftStorage) {
  /** The stored version marker and the last persisted projection of the store's entries. */
  const known = new Map<string, string>();
  const owns = (name: string, key: string) => key === name || key.startsWith(`${name}:`);
  const forget = (name: string) => {
    for (const key of known.keys()) if (owns(name, key)) known.delete(key);
  };
  /** Whether every changed entry landed; one that did not is written again next time. */
  const setItem = (name: string, value: PersistedValue): boolean => {
    const next = serializeEntries(name, value.state);
    const version = String(value.version);
    let landed = true;
    for (const [key, json] of next) {
      if (known.get(key) === json) continue;
      if (known.get(name) !== version) {
        if (!storage.setItem(name, version)) return false;
        known.set(name, version);
      }
      if (storage.setItem(key, json)) known.set(key, json);
      else landed = false;
    }
    for (const key of known.keys()) {
      if (key === name || !owns(name, key) || next.has(key)) continue;
      storage.removeItem(key);
      known.delete(key);
    }
    return landed;
  };
  return {
    getItem(name: string): PersistedValue | null {
      forget(name);
      const version = storage.getItem(name);
      if (version === null) return null;
      known.set(name, version);
      const state: Record<string, unknown> = Object.create(null);
      for (const key of storage.keys()) {
        if (!key.startsWith(`${name}:`)) continue;
        const value = parseEntry(storage.getItem(key));
        if (value === undefined) continue;
        const path = key.slice(name.length + 1);
        const colon = path.indexOf(":");
        if (colon === -1) {
          state[path] = value;
          continue;
        }
        const field = path.slice(0, colon);
        const record = isRecord(state[field])
          ? state[field]
          : (state[field] = Object.create(null) as Record<string, unknown>);
        record[path.slice(colon + 1)] = value;
      }
      return { state, version: Number(version) };
    },
    /** After a read, remember the store's hydrated projection before it can write. */
    baseline(name: string, state: Record<string, unknown>): void {
      for (const [key, json] of serializeEntries(name, state)) known.set(key, json);
    },
    knownEntry(name: string, field: string, key: string): unknown {
      return parseEntry(known.get(`${name}:${field}:${key}`) ?? null);
    },
    /** Another page wrote or removed one entry: `entry` is this tab's projection of it now, if any. */
    follow(name: string, field: string, key: string, entry: unknown): void {
      const stored = `${name}:${field}:${key}`;
      if (entry === undefined) known.delete(stored);
      else known.set(stored, JSON.stringify(entry));
    },
    setItem,
    /** Writes a value taken from elsewhere whole, over what this tab knew; removes nothing. */
    adopt(name: string, value: PersistedValue): boolean {
      forget(name);
      return setItem(name, value);
    },
    removeItem(name: string): void {
      forget(name);
      for (const key of storage.keys()) if (owns(name, key)) storage.removeItem(key);
    },
    /** One entry of a record field as stored now. */
    readEntry(name: string, field: string, key: string): unknown {
      return parseEntry(storage.getItem(`${name}:${field}:${key}`)) ?? null;
    },
  };
}

/**
 * Until October 2026 every page load kept a whole copy of a key under `key:tab:<id>`, with
 * `key:latest` naming the copy written last. `land` takes that copy's value; every copy goes once it
 * landed (or when there is none to keep).
 */
export function foldDraftBranches(
  storage: DraftStorage,
  key: string,
  land: (value: string) => boolean,
): void {
  const prefix = `${key}:tab:`;
  const pointer = storage.getItem(`${key}:latest`);
  const latest = pointer === null ? null : `${prefix}${pointer}`;
  // The other copies go first: on a full origin they are the room the latest needs to land.
  for (const stored of storage.keys()) {
    if (stored.startsWith(prefix) && stored !== latest) storage.removeItem(stored);
  }
  if (latest === null) return;
  const value = storage.getItem(latest);
  if (value !== null && value !== "" && !land(value)) return;
  storage.removeItem(latest);
  storage.removeItem(`${key}:latest`);
}

export const accountEntryStorage = createEntryStorage(accountLocalStorage);

/**
 * How far the person answered the agent's open question in one conversation
 * (`components/chat/usePendingUserInputDraft.ts`, its files `useQuestionAttachments.ts`), under the signed-in account: raw JSON for its
 * owner to judge; `null` for none or an unreadable one. Storage that throws reads as none, and a
 * write that throws leaves the question working without its answers kept.
 */
type QuestionDraftPart = "answers" | "files";
const QUESTION_DRAFT_KEYS: Record<QuestionDraftPart, string> = {
  answers: "t3code:question-draft:v1",
  files: "mate:question-files",
};
const questionDraftKeyOf = (part: QuestionDraftPart) => (environmentId: string, threadId: string) =>
  `${QUESTION_DRAFT_KEYS[part]}:${environmentId}:${threadId}`;

export function readQuestionDraft(
  part: QuestionDraftPart,
  environmentId: string,
  threadId: string,
): unknown {
  const questionDraftKey = questionDraftKeyOf(part);
  try {
    const raw = accountLocalStorage.getItem(questionDraftKey(environmentId, threadId));
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Keeps `draft` for the conversation, or forgets it with `null`. */
export function writeQuestionDraft(
  part: QuestionDraftPart,
  environmentId: string,
  threadId: string,
  draft: unknown,
): void {
  const key = questionDraftKeyOf(part)(environmentId, threadId);
  try {
    if (draft === null) accountLocalStorage.removeItem(key);
    else accountLocalStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // The question still works without its answers kept.
  }
}

/** Words sent to a Mate it has not taken yet (`heldWords.ts`): unsent text, as a draft is. */
const HeldWords = Schema.Struct({
  projectId: Schema.String,
  /** The Mate's organization; a record from before 2026-12-29 does not say. */
  orgId: Schema.optionalKey(Schema.String),
  name: Schema.String,
  threadId: Schema.String,
  text: Schema.String,
  /** When Enter was pressed, wall ms. */
  at: Schema.Number,
  /** On its way to the Mate; `lost` once a reload took the page that waited for its answer. */
  sending: Schema.Literals(["no", "yes", "lost"]),
  /**
   * The id they went under, kept before they went: what became of them is asked by it. Absent
   * until then, and in a record from before 2026-12-30: those may be there, nobody can tell.
   */
  commandId: Schema.optionalKey(Schema.String),
  /** Why the Mate refused them, as the jump box said it. */
  refused: Schema.optionalKey(Schema.String),
});
export type HeldWords = typeof HeldWords.Type;
export type HeldWordsByProject = Readonly<Record<string, HeldWords>>;

const HELD_WORDS_KEY = "mate:held-words:";
export const HeldWordsOfPage = Schema.Record(Schema.String, HeldWords);

/** The words one page holds, under its own key: they outlive its tab, and no page writes another's. */
export const storedHeldWords = {
  pages: (): string[] =>
    accountLocalStorage
      .keys()
      .filter((key) => key.startsWith(HELD_WORDS_KEY))
      .map((key) => key.slice(HELD_WORDS_KEY.length)),
  read: (page: string): HeldWordsByProject =>
    storedValue(`${HELD_WORDS_KEY}${page}`, HeldWordsOfPage, {}).read(),
  /** Whether they landed: a full storage keeps what it had. */
  write(page: string, byProject: HeldWordsByProject): boolean {
    const key = `${HELD_WORDS_KEY}${page}`;
    if (Object.keys(byProject).length > 0)
      return storedValue(key, HeldWordsOfPage, {}).write(byProject);
    accountLocalStorage.removeItem(key);
    return true;
  },
};
