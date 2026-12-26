/**
 * A scope's values as `.env` text, and back: two sections, plain and sensitive; a sensitive value
 * is written masked, meaning "keep what is stored". What the person changed in the text since they
 * opened it becomes writes — an added line adds, a changed one updates, a deleted one removes —
 * each line marked by what it does, and every line that cannot be applied named with why.
 */
import {
  vaultWrittenAt,
  type VaultScope,
  type VaultValue,
  type VaultWrite,
} from "@t3tools/client-runtime/data";

import { VAULT_MASK } from "./vaultReview.logic";
import { KEY_FORMAT_WORDS, keyProblem, sensitiveWordIn, VAULT_KEY_PATTERN } from "./vault.logic";

export type VaultTextSection = "plain" | "sensitive";

export interface VaultText {
  readonly plain: string;
  readonly sensitive: string;
}

interface VaultTextProblem {
  readonly section: VaultTextSection;
  /** The line's index in its section, from 0. */
  readonly line: number;
  readonly key: string | null;
  readonly message: string;
}

type VaultTextMark = "+" | "~" | "!" | null;

interface VaultTextDiff {
  /** Adds, then updates, then removals. */
  readonly writes: ReadonlyArray<VaultWrite>;
  readonly problems: ReadonlyArray<VaultTextProblem>;
  /** One mark per line of each section. */
  readonly marks: Readonly<Record<VaultTextSection, ReadonlyArray<VaultTextMark>>>;
  /** The keys written here that somebody changed or removed since the text was opened. */
  readonly overtaken: ReadonlyMap<string, "changed" | "removed">;
}

const needsQuotes = (value: string) =>
  /[\n\r]/u.test(value) || value !== value.trim() || /^["']/u.test(value);

const quote = (value: string) =>
  `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n").replaceAll("\r", "\\r")}"`;

const line = (key: string, value: string) => `${key}=${needsQuotes(value) ? quote(value) : value}`;

/** Held empty under a secret's name: plain at Zerops, and hidden once a value is typed. */
const awaitsSecret = (value: { key: string; value: string | null; sensitive: boolean }) =>
  !value.sensitive && value.value === "" && sensitiveWordIn(value.key) !== null;

/** The scope's values as text, each section by key; an empty secret stands with the sensitive. */
export function vaultToText(scope: VaultScope): VaultText {
  const ordered = scope.values.toSorted((a, b) => a.key.localeCompare(b.key));
  return {
    plain: ordered
      .filter((value) => !value.sensitive && !awaitsSecret(value))
      .map((value) => line(value.key, value.value ?? ""))
      .join("\n"),
    sensitive: ordered
      .filter((value) => value.sensitive || awaitsSecret(value))
      .map((value) => line(value.key, value.sensitive ? VAULT_MASK : ""))
      .join("\n"),
  };
}

type ParsedLine =
  | { readonly kind: "empty" }
  | { readonly kind: "bad"; readonly key: string | null; readonly message: string }
  | { readonly kind: "pair"; readonly key: string; readonly value: string };

const unquote = (raw: string): string => {
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1);
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    return raw
      .slice(1, -1)
      .replace(/\\(.)/gu, (_, char: string) => (char === "n" ? "\n" : char === "r" ? "\r" : char));
  }
  return raw;
};

function parseLine(text: string): ParsedLine {
  const trimmed = text.trim();
  if (trimmed === "" || trimmed.startsWith("#")) return { kind: "empty" };
  const match = /^(?:export\s+)?([^=\s]+)\s*=\s*(.*)$/u.exec(trimmed);
  if (match === null) return { kind: "bad", key: null, message: "Write it as KEY=value" };
  const key = match[1] ?? "";
  if (!VAULT_KEY_PATTERN.test(key)) return { kind: "bad", key, message: KEY_FORMAT_WORDS };
  return { kind: "pair", key, value: unquote(match[2] ?? "") };
}

/** A value as the person's edit last knew it. */
interface KnownValue {
  readonly key: string;
  readonly sensitive: boolean;
  /** `null` for a hidden one. */
  readonly value: string | null;
  /** When Zerops had written it; absent for one this edit wrote itself. */
  readonly writtenAt?: string | null;
}

/** A vault edited as text: what it held as the person opened it, and the text now. */
export interface VaultTextEdit {
  readonly opened: ReadonlyArray<KnownValue>;
  readonly text: VaultText;
}

/** An edit of a vault as it stands, started from its own text or from `text`. */
export const openVaultText = (scope: VaultScope, text = vaultToText(scope)): VaultTextEdit => ({
  opened: scope.values.map((value) => ({
    key: value.key,
    sensitive: value.sensitive,
    value: value.value,
    writtenAt: vaultWrittenAt(value),
  })),
  text,
});

const changedSince = (known: KnownValue, now: VaultValue) =>
  known.writtenAt === undefined
    ? !now.sensitive && now.value !== known.value
    : vaultWrittenAt(now) !== known.writtenAt;

/**
 * The writes that make the scope say what the person changed in the text, or why a line cannot.
 * A line is theirs only where it differs from the vault as they opened it: what somebody added,
 * changed or removed meanwhile and they did not touch is never written.
 */
export function diffVaultText(scope: VaultScope, { opened, text }: VaultTextEdit): VaultTextDiff {
  const held = new Map<string, VaultValue>(scope.values.map((value) => [value.key, value]));
  const known = new Map(opened.map((value) => [value.key, value]));
  const adds: VaultWrite[] = [];
  const updates: VaultWrite[] = [];
  const removes: VaultWrite[] = [];
  const overtaken = new Map<string, "changed" | "removed">();
  const problems: VaultTextProblem[] = [];
  const marks: Record<VaultTextSection, VaultTextMark[]> = { plain: [], sensitive: [] };
  const seen = new Set<string>();
  /** Every key a line names in exactly its case: a held value it names is not removed. */
  const named = new Set<string>();

  for (const section of ["plain", "sensitive"] as const) {
    const sensitive = section === "sensitive";
    const lines = text[section] === "" ? [] : text[section].split("\n");
    lines.forEach((raw, index) => {
      const mark = (value: VaultTextMark) => {
        marks[section][index] = value;
      };
      const refuse = (key: string | null, message: string) => {
        problems.push({ section, line: index, key, message });
        mark("!");
      };
      mark(null);
      const parsed = parseLine(raw);
      if (parsed.kind === "empty") return;
      if (parsed.kind === "bad") return refuse(parsed.key, parsed.message);
      const { key, value } = parsed;
      named.add(key);
      if (seen.has(key.toUpperCase())) return refuse(key, `${key} is on two lines`);
      seen.add(key.toUpperCase());

      const add = (content: string) => {
        const problem = keyProblem(key, scope);
        if (problem !== null) return refuse(key, problem);
        if (content === VAULT_MASK) return refuse(key, `Type a value for ${key}`);
        adds.push({ kind: "add", key, value: content, sensitive });
        mark("+");
      };
      const was = known.get(key);
      if (was === undefined) return add(value);

      const moved = was.sensitive !== sensitive;
      if (was.sensitive) {
        if (value === VAULT_MASK) {
          return moved ? refuse(key, `Type ${key}'s value to make it plain`) : undefined;
        }
      } else if (value === was.value && (!moved || value === "")) return;
      // Only hidden, its value as it was: the value stored now is the one that is hidden.
      const hides = moved && sensitive && (value === VAULT_MASK || value === was.value);

      const now = held.get(key);
      if (now === undefined) {
        overtaken.set(key, "removed");
        return add(hides ? (was.value ?? "") : value);
      }
      if (hides && now.sensitive) return;
      const next = hides ? (now.value ?? "") : value;
      // What somebody hid meanwhile stays hidden under a new value.
      const hidden = sensitive || (!moved && now.sensitive);
      if (!hidden && !now.sensitive && now.value === next) return;
      if (!hides && changedSince(was, now)) overtaken.set(key, "changed");
      const from = vaultWrittenAt(now);
      updates.push({ kind: "update", id: now.id, key, value: next, sensitive: hidden, from });
      mark("~");
    });
  }

  for (const was of opened) {
    const now = held.get(was.key);
    if (named.has(was.key) || now === undefined) continue;
    if (changedSince(was, now)) overtaken.set(was.key, "changed");
    removes.push({ kind: "remove", id: now.id, key: was.key, from: vaultWrittenAt(now) });
  }

  return { writes: [...adds, ...updates, ...removes], problems, marks, overtaken };
}

/**
 * What a review still writes, against the vault as it stands. An added key that is there by now
 * stays in it: Zerops refuses it, or its own unanswered add had landed.
 */
export function reviewedWrites(
  scope: VaultScope,
  review: VaultTextEdit & { readonly writes: ReadonlyArray<VaultWrite> },
): Pick<VaultTextDiff, "writes" | "overtaken"> {
  const { writes, problems, overtaken } = diffVaultText(scope, review);
  const there = review.writes.filter(
    (write) => write.kind === "add" && problems.some(({ key }) => key === write.key),
  );
  return { writes: [...there, ...writes], overtaken };
}

/** The `KEY=value` lines of a pasted `.env` (two lines or more), or null for anything else. */
export function envPasteLines(pasted: string): ReadonlyArray<string> | null {
  const lines = pasted
    .split(/\r?\n/u)
    .map((raw) => raw.trim())
    .filter((raw) => raw !== "" && !raw.startsWith("#"));
  if (lines.length < 2) return null;
  return lines.every((raw) => parseLine(raw).kind === "pair") ? lines : null;
}

/** A pasted `.env` added after the text, each line in its section by its name. */
export function pasteIntoText(text: VaultText, pasted: string): VaultText {
  const lines = envPasteLines(pasted) ?? [];
  const into = (section: string, adding: ReadonlyArray<string>) =>
    adding.length === 0 ? section : [section, ...adding].filter((part) => part !== "").join("\n");
  const sensitiveLine = (raw: string) => {
    const parsed = parseLine(raw);
    return parsed.kind === "pair" && sensitiveWordIn(parsed.key) !== null;
  };
  return {
    plain: into(
      text.plain,
      lines.filter((raw) => !sensitiveLine(raw)),
    ),
    sensitive: into(text.sensitive, lines.filter(sensitiveLine)),
  };
}
