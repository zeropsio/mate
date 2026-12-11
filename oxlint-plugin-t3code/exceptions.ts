// @effect-diagnostics nodeBuiltinImport:off -- Oxlint loads ledgers synchronously at module init.
/**
 * Shared exception-ledger support for the design-system guards. Oxlint rules use the AST scope;
 * CSS check scripts produce `css-declaration` findings and reconcile the same rule ledger with
 * the CSS scope. Rules suppress reviewed findings during lint; drivers receive every finding and
 * reconcile them as a multiset, consuming one entry per occurrence.
 */

import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { endedMigrations, MIGRATIONS } from "./migrations.ts";

/** The reviewed metadata stored for one exact guard finding; `path` is repo-relative. */
export interface ExceptionEntry {
  readonly path: string;
  readonly kind: string;
  readonly fingerprint: string;
  readonly owner: string;
  readonly reason: string;
  readonly expires: string;
  readonly class?: "misleading" | "justified" | "review" | undefined;
}

/** Selects AST findings or CSS declarations from a shared per-rule ledger. */
export type ExceptionScope = "ast" | "css";

/** The ledger kind reserved for findings emitted by CSS check scripts. */
export const CSS_KIND = "css-declaration";

/** The complete finding shape passed from guard scanners into reconciliation. */
export interface ExceptionFinding {
  readonly path: string;
  readonly kind: string;
  readonly fingerprint: string;
}

/** The triple a rule uses to decide whether one finding is already reviewed. */
export interface ExceptionKey {
  readonly path: string;
  readonly kind: string;
  readonly fingerprint: string;
}

/** A loaded ledger and its absolute-or-repo-relative matching helper. */
export interface ExceptionLedger {
  readonly entries: ReadonlyArray<ExceptionEntry>;
  readonly has: (key: ExceptionKey) => boolean;
}

/** The categorized outcome consumed by both AST and CSS guard drivers. */
export interface ReconcileResult {
  readonly entryCount: number;
  readonly unlisted: ReadonlyArray<ExceptionFinding>;
  readonly dead: ReadonlyArray<ExceptionEntry>;
  readonly changed: ReadonlyArray<ExceptionEntry>;
  readonly expired: ReadonlyArray<ExceptionEntry>;
}

/** The machine payload embedded in every guard diagnostic. */
export interface FindingMessage {
  readonly ruleName: string;
  readonly summary: string;
  readonly kind: string;
  readonly fingerprint: string;
  readonly ledgered: boolean;
}

const EXPIRY_PATTERN = new RegExp(
  `^(F[0-6][a-c]?|surface:[a-z0-9][a-z0-9-]*|never|${Object.keys(MIGRATIONS).join("|")})$`,
);
const ENTRY_FIELDS = ["path", "kind", "fingerprint", "owner", "reason", "expires"] as const;
const DEFAULT_EXCEPTION_DIRECTORY = NodePath.join(
  NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)),
  "exceptions",
);

const ExceptionEntrySchema = Schema.Struct({
  path: Schema.NonEmptyString,
  kind: Schema.NonEmptyString,
  fingerprint: Schema.NonEmptyString,
  owner: Schema.NonEmptyString,
  reason: Schema.NonEmptyString,
  expires: Schema.NonEmptyString.check(Schema.isPattern(EXPIRY_PATTERN)),
  class: Schema.optional(Schema.Literals(["misleading", "justified", "review"])),
});
const CompletedPhasesSchema = Schema.Struct({
  completed: Schema.Array(Schema.NonEmptyString),
});
const FindingMessageSchema = Schema.Struct({
  ruleName: Schema.NonEmptyString,
  summary: Schema.NonEmptyString,
  kind: Schema.NonEmptyString,
  fingerprint: Schema.NonEmptyString,
  ledgered: Schema.Boolean,
});

const decodeExceptionEntry = Schema.decodeUnknownSync(ExceptionEntrySchema);
const decodeCompletedPhases = Schema.decodeUnknownSync(CompletedPhasesSchema);
const decodeUnknownJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
const decodeFindingMessageJson = Schema.decodeUnknownSync(
  Schema.fromJsonString(FindingMessageSchema),
);
const encodeUnknownJson = Schema.encodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
const encodeFindingMessageJson = Schema.encodeUnknownSync(
  Schema.fromJsonString(FindingMessageSchema),
);

/** The fixed delimiter the driver uses to recover a finding from human-readable diagnostics. */
export const FINDING_MESSAGE_MARKER = "T3CODE_GUARD_FINDING:";

/** Collapses source whitespace so formatting-only edits do not invalidate reviewed findings. */
export const normalizeFingerprint = (text: string): string => text.replace(/\s+/gu, " ").trim();

/** Builds the canonical selector/property/value fingerprint emitted by CSS guard scanners. */
export const cssDeclarationFingerprint = ({
  selector,
  property,
  value,
}: {
  readonly selector: string;
  readonly property: string;
  readonly value: string;
}): string => normalizeFingerprint(`${selector}{${property}:${value}}`);

const invalidEntryField = (input: unknown): string => {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return "entry";

  const candidate = input as Readonly<Record<string, unknown>>;
  if (
    candidate.class !== undefined &&
    !["misleading", "justified", "review"].includes(String(candidate.class))
  )
    return "class";
  for (const field of ENTRY_FIELDS) {
    if (typeof candidate[field] !== "string" || candidate[field].length === 0) return field;
  }
  return EXPIRY_PATTERN.test(candidate.expires as string) ? "entry" : "expires";
};

const readJsonFile = (filePath: string): unknown => {
  let text: string;
  try {
    text = NodeFS.readFileSync(filePath, "utf8");
  } catch (cause) {
    throw new Error(`Failed to read exception ledger ${filePath}.`, { cause });
  }

  try {
    return decodeUnknownJson(text.replace(/^\uFEFF/u, ""));
  } catch (cause) {
    throw new Error(`Invalid JSON in exception ledger ${filePath}.`, { cause });
  }
};

const normalizePath = (path: string): string => path.replaceAll("\\", "/");

const pathMatchesEntry = (path: string, entryPath: string): boolean => {
  const normalizedPath = normalizePath(path);
  return normalizedPath === entryPath || normalizedPath.endsWith(`/${entryPath}`);
};

/**
 * Loads and validates one rule ledger. The optional directory lets tests and external scanners
 * use fixtures; production rules resolve the adjacent `exceptions` directory from `import.meta.url`.
 */
export const loadExceptionLedger = (
  ruleName: string,
  directory: string = DEFAULT_EXCEPTION_DIRECTORY,
): ExceptionLedger => {
  const filePath = NodePath.join(directory, `${ruleName}.json`);
  if (!NodeFS.existsSync(filePath)) return { entries: [], has: () => false };

  const input = readJsonFile(filePath);
  if (!Array.isArray(input)) {
    throw new Error(
      `Invalid exception ledger ${filePath} at index 0, field entries: expected an array.`,
    );
  }

  const entries: Array<ExceptionEntry> = [];
  for (const [index, value] of input.entries()) {
    try {
      const entry = decodeExceptionEntry(value);
      if (ruleName === "no-failure-to-empty" && entry.class === undefined) {
        throw new Error("failure-to-empty exceptions require a class");
      }
      if (entry.expires in MIGRATIONS && entry.expires !== ruleName)
        throw new Error(`a row ends only by its own ledger's migration, ${ruleName}`);
      entries.push(entry);
    } catch (cause) {
      const field =
        ruleName === "no-failure-to-empty" &&
        typeof value === "object" &&
        value !== null &&
        !("class" in value)
          ? "class"
          : invalidEntryField(value);
      throw new Error(`Invalid exception ledger ${filePath} at index ${index}, field ${field}.`, {
        cause,
      });
    }
  }

  return {
    entries,
    has({ path, kind, fingerprint }) {
      return entries.some(
        (candidate) =>
          pathMatchesEntry(path, candidate.path) &&
          kind === candidate.kind &&
          fingerprint === candidate.fingerprint,
      );
    },
  };
};

/**
 * The ended `expires` values: the completed phases, the migrations whose day has come, and `never`,
 * which names no end (a base from before the migrations still decodes).
 */
/** Today's UTC day, read once by a check's entry point and passed to `loadCompletedPhases`. */
export const todayUtc = (): string => DateTime.formatIsoDateUtc(DateTime.nowUnsafe());

export const loadCompletedPhases = (directory: string, today: string): ReadonlySet<string> => {
  const filePath = NodePath.join(directory, "phases.json");
  const ended = ["never", ...endedMigrations(today)];
  if (!NodeFS.existsSync(filePath)) return new Set(ended);

  try {
    return new Set([...decodeCompletedPhases(readJsonFile(filePath)).completed, ...ended]);
  } catch (cause) {
    throw new Error(`Invalid completed phases file ${filePath}.`, { cause });
  }
};

const isEntryInScope = (entry: ExceptionEntry, scope: ExceptionScope): boolean =>
  scope === "css" ? entry.kind === CSS_KIND : entry.kind !== CSS_KIND;

const sameFinding = (entry: ExceptionEntry, finding: ExceptionFinding): boolean =>
  pathMatchesEntry(finding.path, entry.path) &&
  entry.kind === finding.kind &&
  entry.fingerprint === finding.fingerprint;

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const compareEntries = (left: ExceptionEntry, right: ExceptionEntry): number =>
  compareText(left.path, right.path) ||
  compareText(left.kind, right.kind) ||
  compareText(left.fingerprint, right.fingerprint) ||
  compareText(left.owner, right.owner) ||
  compareText(left.reason, right.reason) ||
  compareText(left.expires, right.expires);

const compareFindings = (left: ExceptionFinding, right: ExceptionFinding): number =>
  compareText(left.path, right.path) ||
  compareText(left.kind, right.kind) ||
  compareText(left.fingerprint, right.fingerprint);

const compareCandidateEntries = (
  left: ExceptionEntry,
  right: ExceptionEntry,
  finding: ExceptionFinding,
  completedPhases: ReadonlySet<string>,
): number => {
  const normalizedFindingPath = normalizePath(finding.path);
  const leftIsExact = normalizedFindingPath === left.path;
  const rightIsExact = normalizedFindingPath === right.path;
  if (leftIsExact !== rightIsExact) return leftIsExact ? -1 : 1;
  if (left.path.length !== right.path.length) return right.path.length - left.path.length;

  const leftIsExpired = completedPhases.has(left.expires);
  const rightIsExpired = completedPhases.has(right.expires);
  if (leftIsExpired !== rightIsExpired) return leftIsExpired ? 1 : -1;

  return compareEntries(left, right);
};

const findBestEntryIndex = ({
  entries,
  unmatchedEntryIndexes,
  finding,
  completedPhases,
  matches,
}: {
  readonly entries: ReadonlyArray<ExceptionEntry>;
  readonly unmatchedEntryIndexes: ReadonlySet<number>;
  readonly finding: ExceptionFinding;
  readonly completedPhases: ReadonlySet<string>;
  readonly matches: (entry: ExceptionEntry, finding: ExceptionFinding) => boolean;
}): number | undefined => {
  let bestIndex: number | undefined;
  for (const index of unmatchedEntryIndexes) {
    const candidate = entries[index];
    if (candidate === undefined || !matches(candidate, finding)) continue;
    if (
      bestIndex === undefined ||
      compareCandidateEntries(candidate, entries[bestIndex]!, finding, completedPhases) < 0
    ) {
      bestIndex = index;
    }
  }
  return bestIndex;
};

/**
 * Purely reconciles scanner findings with the selected portion of a rule ledger. CSS scripts pass
 * their `css-declaration` findings with `scope: "css"`; the oxlint driver passes AST findings.
 * Findings are visited in stable path/kind/fingerprint order and consume the most-specific matching
 * entry, preferring exact paths, then longer suffixes, then active entries. Specificity-first greedy
 * is a maximum matching because suffix candidates form nested sets: consuming the narrower entry
 * preserves every broader suffix for findings with fewer choices.
 */
export const reconcileExceptions = ({
  ruleName,
  entries,
  findings,
  completedPhases,
  scope,
}: {
  /** The ledger's rule: its migration's day ends every row, whatever finer end a row names. */
  readonly ruleName: string;
  readonly entries: ReadonlyArray<ExceptionEntry>;
  readonly findings: ReadonlyArray<ExceptionFinding>;
  readonly completedPhases: ReadonlySet<string>;
  readonly scope: ExceptionScope;
}): ReconcileResult => {
  const scopedEntries = entries
    .filter((candidate) => isEntryInScope(candidate, scope))
    .toSorted(compareEntries);
  const sortedFindings = findings.toSorted(compareFindings);
  const unmatchedEntryIndexes = new Set(scopedEntries.keys());
  const unlisted: Array<ExceptionFinding> = [];
  for (const finding of sortedFindings) {
    const entryIndex = findBestEntryIndex({
      entries: scopedEntries,
      unmatchedEntryIndexes,
      finding,
      completedPhases,
      matches: sameFinding,
    });
    if (entryIndex === undefined) {
      unlisted.push(finding);
      continue;
    }
    unmatchedEntryIndexes.delete(entryIndex);
  }

  const ledgerEnded = !(ruleName in MIGRATIONS) || completedPhases.has(ruleName);
  const ended = (candidate: ExceptionEntry) =>
    ledgerEnded || completedPhases.has(candidate.expires);
  const expired = scopedEntries.filter(ended);
  const unmatchedActiveEntryIndexes = new Set(
    [...unmatchedEntryIndexes].filter((index) => !ended(scopedEntries[index]!)),
  );
  const changedEntryIndexes = new Set<number>();
  for (const finding of unlisted) {
    const entryIndex = findBestEntryIndex({
      entries: scopedEntries,
      unmatchedEntryIndexes: unmatchedActiveEntryIndexes,
      finding,
      completedPhases,
      matches: (candidate, item) =>
        pathMatchesEntry(item.path, candidate.path) && candidate.kind === item.kind,
    });
    if (entryIndex !== undefined) {
      unmatchedActiveEntryIndexes.delete(entryIndex);
      changedEntryIndexes.add(entryIndex);
    }
  }
  const changed = scopedEntries.filter((_, index) => changedEntryIndexes.has(index));
  const dead = scopedEntries.filter((_, index) => unmatchedActiveEntryIndexes.has(index));

  return {
    entryCount: scopedEntries.length,
    unlisted,
    dead,
    changed,
    expired,
  };
};

const suggestedEntry = ({
  path,
  kind,
  fingerprint,
}: {
  readonly path: string;
  readonly kind: string;
  readonly fingerprint: string;
}) =>
  encodeUnknownJson({
    path,
    kind,
    fingerprint,
    owner: "…",
    reason: "…",
    expires: "…",
  });

/** Formats the human instruction and the final machine marker emitted by AST rules. */
export const formatFindingMessage = (
  finding: FindingMessage,
  { suggestException = true } = {},
): string => {
  const suggestion = suggestException
    ? `\nto except it, add to oxlint-plugin-t3code/exceptions/${finding.ruleName}.json: ${suggestedEntry(
        {
          path: "<repo path>",
          kind: finding.kind,
          fingerprint: finding.fingerprint,
        },
      )}`
    : "";
  return `${finding.summary}${suggestion}\n${FINDING_MESSAGE_MARKER}${encodeFindingMessageJson(finding)}`;
};

/** Recovers a guard finding from its fixed final marker, or returns undefined for other messages. */
export const parseFindingMessage = (message: string): FindingMessage | undefined => {
  const markerIndex = message.lastIndexOf(FINDING_MESSAGE_MARKER);
  if (markerIndex < 0) return undefined;

  try {
    const payload = message.slice(markerIndex + FINDING_MESSAGE_MARKER.length).trim();
    return decodeFindingMessageJson(payload);
  } catch {
    return undefined;
  }
};

/**
 * Tells rules when the reconciliation driver needs suppressed hits. A rule computes its filename,
 * kind, and fingerprint for every finding. It reports nothing when the ledger matches and this is
 * false, reports a `ledgered: true` message when both match and this is true, and otherwise reports
 * a `ledgered: false` message.
 */
export const shouldReportLedgered = (): boolean => process.env.T3CODE_GUARD_REPORT_LEDGERED === "1";

/** Formats one actionable line per reconciliation problem, or a counted success line. */
export const formatReconcileReport = ({
  ruleName,
  result,
  suggestException = true,
}: {
  readonly ruleName: string;
  readonly result: ReconcileResult;
  readonly suggestException?: boolean;
}): string => {
  const lines = [
    ...result.unlisted.map((finding) => {
      const location = `${ruleName}: unlisted ${finding.path}:${finding.kind}`;
      return suggestException
        ? `${location} — add to oxlint-plugin-t3code/exceptions/${ruleName}.json: ${suggestedEntry(finding)}`
        : location;
    }),
    ...result.dead.map(
      (candidate) =>
        `${ruleName}: ${candidate.path}:${candidate.kind} — entry no longer matches anything — delete it`,
    ),
    ...result.changed.map(
      (candidate) =>
        `${ruleName}: ${candidate.path}:${candidate.kind} — the code under this entry changed — re-review, then update the fingerprint or delete`,
    ),
    ...result.expired.map(
      (candidate) =>
        `${ruleName}: ${candidate.path}:${candidate.kind} — its migration has ended (expires ${candidate.expires}) — the exception must go`,
    ),
  ];

  return lines.length > 0
    ? lines.join("\n")
    : `${ruleName}: ledger reconciled (${result.entryCount} entries)`;
};
