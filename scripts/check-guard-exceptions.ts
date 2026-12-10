#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off -- This host CLI discovers ledgers before Effect runs.

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  formatReconcileReport,
  loadCompletedPhases,
  loadExceptionLedger,
  parseFindingMessage,
  normalizeFingerprint,
  type ExceptionEntry,
  reconcileExceptions,
  type ExceptionFinding,
} from "@t3tools/oxlint-plugin-t3code/exceptions";
import * as Clock from "effect/Clock";
import * as Console from "effect/Console";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import * as NodeURL from "node:url";
import {
  isKitModule,
  isSurfaceModule,
  webModulePaths,
} from "@t3tools/oxlint-plugin-t3code/kitModules";

import { decodeGitHubEvent, githubRatchetRevision, ratchetGrowth } from "./lib/github-ratchet.ts";
import {
  guardCacheKey,
  hashGuardContext,
  hashGuardGraphSources,
  hashGuardSource,
  isGraphGuardRule,
  makeGuardSourceHasher,
  openGuardCacheContext,
  readGuardCache,
  writeGuardCache,
  type CachedGuardFinding,
} from "./lib/guard-cache.ts";

export { guardScopePaths as GUARD_SCOPE_PATHS } from "./gate-input-scopes.ts";
import {
  failureEnrollmentSnapshots,
  guardScopePaths as GUARD_SCOPE_PATHS,
} from "./gate-input-scopes.ts";

const DEFAULT_REPO_ROOT = NodePath.resolve(
  NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)),
  "..",
);

const OxlintOutputSchema = Schema.Struct({
  diagnostics: Schema.Array(
    Schema.Struct({
      message: Schema.String,
      code: Schema.optional(Schema.String),
      filename: Schema.String,
    }),
  ),
});
const decodeOxlintOutput = Schema.decodeUnknownSync(Schema.fromJsonString(OxlintOutputSchema));

/** Everything the injectable lint runner needs to execute one isolated rule scan. */
export interface GuardLintRequest {
  readonly cwd: string;
  readonly args: ReadonlyArray<string>;
  readonly env: Readonly<Record<string, string>>;
}

/** Captured process output returned by real and fixture lint runners. */
export interface GuardLintOutput {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** The reports and process status produced after all requested ledgers are reconciled. */
export interface GuardExceptionCheckResult {
  readonly reports: ReadonlyArray<string>;
  readonly problemCount: number;
  readonly exitCode: 0 | 1;
}

interface GuardCacheCounts {
  readonly hits: number;
  readonly misses: number;
  readonly notStored: number;
}

interface RatchetBaseline {
  readonly ledgers: ReadonlyMap<string, ReadonlyArray<ExceptionEntry>>;
  readonly changedPaths: ReadonlySet<string>;
  readonly surfaceEntriesAtHead: ReadonlyArray<ExceptionEntry>;
}

type GuardExceptionCheckOptions<E, R> = {
  readonly cwd: string;
  readonly directory: string;
  readonly ruleNames?: ReadonlyArray<string>;
  readonly baseline?: RatchetBaseline;
  readonly onCache?: (counts: GuardCacheCounts) => void;
  readonly runLint: (request: GuardLintRequest) => Effect.Effect<GuardLintOutput, E, R>;
} & (
  | { readonly cacheDirectory?: undefined; readonly now?: undefined }
  // The cache root, and the run's clock that marks the run's context directory in use.
  | { readonly cacheDirectory: string; readonly now: number }
);

class GuardExceptionDriverError extends Data.TaggedClass("GuardExceptionDriverError")<{
  readonly ruleName: string;
  readonly detail: string;
  readonly cause?: unknown;
}> {
  readonly name = "GuardExceptionDriverError";

  get message(): string {
    return `${this.ruleName}: ${this.detail}`;
  }
}

const tryDriverOperation = <A>(
  ruleName: string,
  detail: string,
  operation: () => A,
): Effect.Effect<A, GuardExceptionDriverError> =>
  Effect.try({
    try: operation,
    catch: (cause) =>
      cause instanceof GuardExceptionDriverError
        ? cause
        : new GuardExceptionDriverError({ ruleName, detail, cause }),
  });

const collectStreamAsString = <E>(stream: Stream.Stream<Uint8Array, E>): Effect.Effect<string, E> =>
  stream.pipe(
    Stream.decodeText(),
    Stream.runFold(
      () => "",
      (acc, chunk) => acc + chunk,
    ),
  );

const spawnGuardLint = Effect.fn("spawnGuardLint")(function* (request: GuardLintRequest) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const child = yield* spawner.spawn(
    ChildProcess.make("vp", request.args, {
      cwd: request.cwd,
      env: request.env,
      extendEnv: true,
    }),
  );
  const [stdout, stderr, exitCode] = yield* Effect.all(
    [
      collectStreamAsString(child.stdout),
      collectStreamAsString(child.stderr),
      child.exitCode.pipe(Effect.map(Number)),
    ],
    { concurrency: "unbounded" },
  );
  return { stdout, stderr, exitCode };
}, Effect.scoped);

/** These ledgers remain files even at zero; rule discovery must never lose a guard. */
export const RATCHET_RULES = [
  "no-environment-as-project",
  "no-legacy-notice-policy",
  "no-remote-io-outside-data-layer",
  "no-retired-mechanism",
  "no-failure-to-empty",
  "no-frame-per-tick",
  "no-remote-data-in-browser-storage",
  "stored-state-owner",
  "no-raw-controls",
  "prefer-item-grounds",
  "prefer-marks",
  "prefer-text",
  "no-sized-slot-icon",
  "prefer-failure",
  "prefer-code-block",
  "no-hand-popup",
  "no-hand-drawn-box",
  "no-hand-drawn-rules",
  "prefer-meter",
  "page-title-is-page-header",
  "kit-module-shown",
  "surface-in-flow",
  "flow-renders-only",
  "no-infinite-motion",
  "no-legacy-vocabulary",
  "require-static-classes",
  "no-unknown-classes",
  "no-restyle",
  "no-arbitrary-values",
  "no-theme-escape-hatches",
  "reduced-motion-home",
  "protected-roots-render-only",
  "owner-map",
  "zerops-runtime-zones",
] as const;

/**
 * Guards born with findings already in the code. A base from before such a guard holds neither the
 * guard nor a ledger of it, so its first committed ledger is the baseline there. A base that holds the
 * guard is past that: its ledger only shrinks, and a ledger it no longer holds is an empty one, so
 * deleting an emptied ledger never opens the door again.
 */
const BORN_WITH_FINDINGS: ReadonlySet<string> = new Set([
  "stored-state-owner",
  "no-frame-per-tick",
  "no-raw-controls",
  "prefer-item-grounds",
  "prefer-marks",
  "prefer-text",
  "no-sized-slot-icon",
  "prefer-code-block",
  "no-hand-popup",
  "no-hand-drawn-box",
  "no-hand-drawn-rules",
  "page-title-is-page-header",
  "kit-module-shown",
  "surface-in-flow",
  "flow-renders-only",
  "reduced-motion-home",
  "protected-roots-render-only",
  "owner-map",
]);

// The owner map's finding kinds whose fingerprint is the mapped name itself.
const OWNER_MAP_NAMED_KINDS: ReadonlySet<string> = new Set(["input", "derive-define", "family"]);

/**
 * A name the owner map gains (an input, an answer, a derivation) arrives with the code that
 * reads or defines it today: an exception for a name the base map does not hold is that name's
 * seed. The next landing's base map holds the name, so from there its exceptions only shrink.
 */
export const ownerMapSeeds = (
  entries: ReadonlyArray<ExceptionEntry>,
  baseMap: string,
): ReadonlyArray<ExceptionEntry> =>
  entries.filter(
    (entry) =>
      OWNER_MAP_NAMED_KINDS.has(entry.kind) && !baseMap.includes(JSON.stringify(entry.fingerprint)),
  );

const decodeStringLiteral = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.String));

/** The tokens a revision's `retiredMechanisms.ts` retires, as their ledger entries fingerprint them. */
const retiredTokensOf = (list: string): ReadonlySet<string> =>
  new Set(
    Array.from(
      list.matchAll(/\btoken:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/gu),
      ([, literal = ""]) =>
        normalizeFingerprint(
          literal.startsWith('"')
            ? decodeStringLiteral(literal)
            : literal.slice(1, -1).replaceAll("\\'", "'"),
        ),
    ),
  );

/**
 * A token `retiredMechanisms.ts` gains is retired with the code that uses it today: an exception
 * for a token the base list does not retire is that token's seed. The next landing's base list
 * retires it, so from there its exceptions only shrink.
 */
export const retiredTokenSeeds = (
  entries: ReadonlyArray<ExceptionEntry>,
  baseList: string,
): ReadonlyArray<ExceptionEntry> => {
  const retired = retiredTokensOf(baseList);
  return entries.filter((entry) => !retired.has(entry.fingerprint));
};

/** The ledger a guard born with findings holds in the working tree. */
const firstLedger = (cwd: string, ruleName: string): ReadonlyArray<ExceptionEntry> =>
  loadExceptionLedger(ruleName, NodePath.join(cwd, "oxlint-plugin-t3code/exceptions")).entries;

/** Whether a revision already holds the guard itself. */
const guardHeldAt = (cwd: string, revision: string, ruleName: string): boolean =>
  NodeChildProcess.spawnSync(
    "git",
    ["cat-file", "-e", `${revision}:oxlint-plugin-t3code/rules/${ruleName}.ts`],
    { cwd, stdio: "ignore" },
  ).status === 0;

export const ADMISSION_POLICY_BOOTSTRAP: ReadonlyArray<ExceptionEntry> = [
  {
    path: "apps/web/src/zerops/chatChrome.ts",
    kind: "CallExpression",
    fingerprint: "zeropsAgentSignInRequired",
    owner: "admission slice 1",
    reason: "Replaced hosted sign-in derivation",
    expires: "never",
  },
  {
    path: "apps/web/src/components/ChatView.tsx",
    kind: "CallExpression",
    fingerprint: "spentLoginStatusStale",
    owner: "admission slice 1",
    reason: "Replaced hosted sign-in derivation",
    expires: "never",
  },
];

const encodeIdentity = Schema.encodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));

const identityOf = (entry: ExceptionEntry): string =>
  encodeIdentity([
    entry.path.replaceAll("\\", "/"),
    entry.kind,
    normalizeFingerprint(entry.fingerprint),
  ]);

const movedKeyOf = (entry: ExceptionEntry): string =>
  encodeIdentity([entry.kind, normalizeFingerprint(entry.fingerprint)]);

const formatAddition = (entry: ExceptionEntry): string =>
  `${entry.path}:${entry.kind} ${normalizeFingerprint(entry.fingerprint)}`;

const unmatched = (
  entries: ReadonlyArray<ExceptionEntry>,
  baseline: ReadonlyArray<ExceptionEntry>,
): ReadonlyArray<ExceptionEntry> => {
  const counts = new Map<string, number>();
  for (const entry of baseline) {
    const identity = identityOf(entry);
    counts.set(identity, (counts.get(identity) ?? 0) + 1);
  }
  const additions: Array<ExceptionEntry> = [];
  for (const entry of entries) {
    const identity = identityOf(entry);
    const remaining = counts.get(identity) ?? 0;
    if (remaining === 0) additions.push(entry);
    else counts.set(identity, remaining - 1);
  }
  return additions;
};

/** Metadata edits cannot buy another identity or another occurrence of the same identity. */
export const ratchetAdditions = (
  entries: ReadonlyArray<ExceptionEntry>,
  baseline: ReadonlyArray<ExceptionEntry>,
): ReadonlyArray<string> => unmatched(entries, baseline).map(formatAddition);

/**
 * The additions a landing makes to a ledger, less the exceptions that only moved: an entry that left one
 * path and an entry that arrived at another with the same kind and fingerprint are one exception whose
 * code moved to another file in the same change (one for one), so the ledger does not grow.
 */
export const ratchetAdditionsAfterMoves = (
  entries: ReadonlyArray<ExceptionEntry>,
  baseline: ReadonlyArray<ExceptionEntry>,
): ReadonlyArray<string> => {
  const left = new Map<string, number>();
  for (const entry of unmatched(baseline, entries)) {
    const key = movedKeyOf(entry);
    left.set(key, (left.get(key) ?? 0) + 1);
  }
  return unmatched(entries, baseline).flatMap((entry) => {
    const key = movedKeyOf(entry);
    const remaining = left.get(key) ?? 0;
    if (remaining === 0) return [formatAddition(entry)];
    left.set(key, remaining - 1);
    return [];
  });
};

export function changedSurfacesWithoutFlow(
  entries: ReadonlyArray<Pick<ExceptionEntry, "path" | "expires">>,
  changedPaths: ReadonlySet<string>,
): ReadonlyArray<string> {
  const paths = new Set<string>();
  for (const { path, expires } of entries) {
    if (expires !== "never" && changedPaths.has(path)) paths.add(path);
  }
  return [...paths];
}

/** Read the ledger baseline and changed paths against the same comparison revision. */
export const loadRatchetBaseline = (cwd: string, base: string): RatchetBaseline => {
  const git = (args: ReadonlyArray<string>): string => {
    const result = NodeChildProcess.spawnSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    if (result.status !== 0) throw new Error(result.stderr || `git ${args.join(" ")} failed`);
    return result.stdout;
  };
  const head = git(["rev-parse", "HEAD"]).trim();
  let comparison = base;
  if (process.env.GITHUB_ACTIONS === "true" && base === "origin/main") {
    const eventPath = process.env.GITHUB_EVENT_PATH;
    if (eventPath === undefined)
      throw new Error("GitHub ratchet needs its push or PR event baseline.");
    comparison = githubRatchetRevision(
      decodeGitHubEvent(NodeFS.readFileSync(eventPath, "utf8")),
      base,
    );
    const fetchComparison =
      comparison === "origin/main" ? "refs/heads/main:refs/remotes/origin/main" : comparison;
    // Checkouts may contain only HEAD. Load both ancestry chains before computing their merge-base.
    if (git(["rev-parse", "--is-shallow-repository"]).trim() === "true") {
      git(["fetch", "--no-tags", "--unshallow", "origin", head, fetchComparison]);
    } else if (
      NodeChildProcess.spawnSync("git", ["cat-file", "-e", `${comparison}^{commit}`], { cwd })
        .status !== 0
    ) {
      git(["fetch", "--no-tags", "origin", fetchComparison]);
    }
  }
  const ancestor = git(["merge-base", comparison, head]).trim();
  const revision =
    process.env.CI === "true" && process.env.GITHUB_ACTIONS !== "true" && ancestor === head
      ? git(["rev-parse", `${head}^`]).trim()
      : ancestor;
  const changedPaths = new Set(
    git(["diff", "--name-only", "-z", revision, head]).split("\0").filter(Boolean),
  );
  const ledgerPaths = RATCHET_RULES.map(
    (ruleName) => `oxlint-plugin-t3code/exceptions/${ruleName}.json`,
  );
  // Read all immutable ledger objects in one Git process.
  const objects = NodeChildProcess.spawnSync("git", ["cat-file", "--batch"], {
    cwd,
    input: ledgerPaths.map((ledgerPath) => `${revision}:${ledgerPath}`).join("\n") + "\n",
    maxBuffer: ledgerPaths.length * 1024 * 1024,
  });
  if (objects.error || objects.status !== 0) {
    throw new Error(objects.stderr?.toString() || "git cat-file --batch failed", {
      cause: objects.error,
    });
  }
  const contents = new Map<string, Buffer>();
  let offset = 0;
  for (const ledgerPath of ledgerPaths) {
    const headerEnd = objects.stdout.indexOf(10, offset);
    const header = objects.stdout.toString("utf8", offset, headerEnd);
    if (header === `${revision}:${ledgerPath} missing`) {
      offset = headerEnd + 1;
      if (ledgerPath.endsWith("/no-legacy-notice-policy.json")) continue;
      const ruleName = NodePath.basename(ledgerPath, ".json");
      if (BORN_WITH_FINDINGS.has(ruleName)) {
        if (guardHeldAt(cwd, revision, ruleName)) continue;
        const introduced = git([
          "log",
          "--reverse",
          "--format=%H",
          "--diff-filter=A",
          `${revision}..${head}`,
          "--",
          ledgerPath,
        ]).split("\n")[0];
        if (introduced !== undefined && introduced !== "") {
          contents.set(ledgerPath, Buffer.from(git(["show", `${introduced}:${ledgerPath}`])));
        }
        continue;
      }
      // Before a guard existed its baseline was empty. Once introduced, its ledger is required
      // even when every module satisfies the rule.
      if (!guardHeldAt(cwd, revision, ruleName)) {
        contents.set(ledgerPath, Buffer.from("[]"));
        continue;
      }
      if (
        ledgerPath.endsWith("/no-environment-as-project.json") &&
        git(["ls-tree", "--name-only", revision, "--", ledgerPath]) === ""
      )
        continue;
      throw new Error(`Missing Git ledger ${revision}:${ledgerPath}`);
    }
    const size = Number(/^[a-f0-9]+ \S+ (\d+)$/u.exec(header)?.[1]);
    const start = headerEnd + 1;
    const end = start + size;
    if (
      headerEnd < 0 ||
      !Number.isSafeInteger(size) ||
      end >= objects.stdout.length ||
      objects.stdout[end] !== 10
    ) {
      throw new Error(`Failed to read Git ledger object ${ledgerPath}: ${header}`);
    }
    contents.set(ledgerPath, objects.stdout.subarray(start, end));
    offset = end + 1;
  }
  // A ledger a Ratchet-grows trailer names compares with the commit that carries it.
  for (const [ledgerPath, commit] of ratchetGrowth(cwd, revision, head))
    if (ledgerPaths.includes(ledgerPath))
      contents.set(ledgerPath, Buffer.from(git(["show", `${commit}:${ledgerPath}`])));
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-baseline-"));
  try {
    const ledgers = new Map(
      RATCHET_RULES.map((ruleName) => {
        // The admission guard was bootstrapped with this slice; the frozen AST findings are its first baseline.
        const ledgerPath = `oxlint-plugin-t3code/exceptions/${ruleName}.json`;
        const content = contents.get(ledgerPath);
        if (content === undefined) {
          if (ruleName === "no-environment-as-project") return [ruleName, []];
          if (ruleName === "no-legacy-notice-policy") return [ruleName, ADMISSION_POLICY_BOOTSTRAP];
          if (BORN_WITH_FINDINGS.has(ruleName))
            return [
              ruleName,
              guardHeldAt(cwd, revision, ruleName) ? [] : firstLedger(cwd, ruleName),
            ];
          throw new Error(`Missing Git ledger ${revision}:${ledgerPath}`);
        }
        NodeFS.writeFileSync(NodePath.join(directory, `${ruleName}.json`), content);
        const entries = loadExceptionLedger(ruleName, directory).entries;
        if (ruleName === "owner-map") {
          const baseMap = git(["show", `${revision}:oxlint-plugin-t3code/ownerMap.ts`]);
          return [ruleName, [...entries, ...ownerMapSeeds(firstLedger(cwd, ruleName), baseMap)]];
        }
        if (ruleName === "no-retired-mechanism") {
          const baseList = git(["show", `${revision}:oxlint-plugin-t3code/retiredMechanisms.ts`]);
          return [
            ruleName,
            [...entries, ...retiredTokenSeeds(firstLedger(cwd, ruleName), baseList)],
          ];
        }
        return [
          ruleName,
          ruleName === "no-failure-to-empty"
            ? failureEnrollments.reduce(
                (baseline, enrollment) =>
                  enrollmentBaseline(cwd, revision, baseline, git, enrollment),
                entries,
              )
            : entries,
        ];
      }),
    );
    NodeFS.writeFileSync(
      NodePath.join(directory, "surface-in-flow.json"),
      git(["show", `${head}:oxlint-plugin-t3code/exceptions/surface-in-flow.json`]),
    );
    const surfaceEntriesAtHead = loadExceptionLedger("surface-in-flow", directory).entries;
    return { ledgers, changedPaths, surfaceEntriesAtHead };
  } finally {
    NodeFS.rmSync(directory, { recursive: true });
  }
};

/** A frozen admission snapshot makes this enrollment reviewable once, including multi-commit pushes.
 * Once present in the ancestor, even an empty ledger cannot reopen admission. Later lane commits
 * compare with the first snapshot, not with an editable working copy. Reconciliation still runs.
 */
const FAILURE_RULE = "oxlint-plugin-t3code/rules/no-failure-to-empty.ts";
const FAILURE_LEDGER = "oxlint-plugin-t3code/exceptions/no-failure-to-empty.json";
const serverFailureEntry = (entry: ExceptionEntry) =>
  entry.path.startsWith("apps/server/src/zerops/");
const failureEnrollments = [
  {
    snapshot: failureEnrollmentSnapshots.client,
    declarations: ['"apps/web/src/"', '"packages/client-runtime/src/data/"'],
    scope: () => true,
    admits: (entry: ExceptionEntry) =>
      entry.path.startsWith("packages/client-runtime/src/data/") ||
      (entry.path.startsWith("apps/web/src/") &&
        !entry.path.startsWith("apps/web/src/zerops/") &&
        !entry.path.startsWith("apps/web/src/components/zerops/")),
  },
  {
    snapshot: failureEnrollmentSnapshots.server,
    declarations: ['"apps/server/src/zerops/"'],
    scope: serverFailureEntry,
    admits: (entry: ExceptionEntry) => serverFailureEntry(entry) && entry.class === "review",
  },
] as const;
const enrollmentBaseline = (
  cwd: string,
  revision: string,
  baseline: ReadonlyArray<ExceptionEntry>,
  git: (args: ReadonlyArray<string>) => string,
  { snapshot, declarations, scope, admits }: (typeof failureEnrollments)[number],
): ReadonlyArray<ExceptionEntry> => {
  const existsAt = (ref: string, path: string) =>
    NodeChildProcess.spawnSync("git", ["cat-file", "-e", `${ref}:${path}`], {
      cwd,
      stdio: "ignore",
    }).status === 0;
  if (existsAt(revision, snapshot)) return baseline;
  const file = NodePath.join(cwd, snapshot);
  if (!NodeFS.existsSync(file)) return baseline;
  if (baseline.some(scope))
    throw new Error(`Enrollment scope must have an empty baseline: ${snapshot}`);
  const introduction = git([
    "log",
    "--reverse",
    "--format=%H",
    "--diff-filter=A",
    `${revision}..HEAD`,
    "--",
    snapshot,
  ]).split("\n")[0];
  const before = git(["show", `${revision}:${FAILURE_RULE}`]);
  const after = introduction
    ? git(["show", `${introduction}:${FAILURE_RULE}`])
    : NodeFS.readFileSync(NodePath.join(cwd, FAILURE_RULE), "utf8");
  if (declarations.some((root) => before.includes(root) || !after.includes(root))) {
    throw new Error(`Failure enrollment snapshot must accompany its new roots: ${snapshot}`);
  }
  if (introduction) {
    const parentRule = git(["show", `${introduction}^:${FAILURE_RULE}`]);
    if (declarations.some((root) => parentRule.includes(root))) {
      throw new Error(
        `Failure enrollment snapshot must be committed with root enrollment: ${snapshot}`,
      );
    }
  }
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "failure-enrollment-"));
  try {
    const readAtIntroduction = (path: string) => {
      const source = introduction
        ? git(["show", `${introduction}:${path}`])
        : NodeFS.readFileSync(NodePath.join(cwd, path), "utf8");
      NodeFS.writeFileSync(NodePath.join(directory, "no-failure-to-empty.json"), source);
      return loadExceptionLedger("no-failure-to-empty", directory).entries;
    };
    const entries = readAtIntroduction(snapshot);
    if (entries.some((entry) => !admits(entry)))
      throw new Error(
        `Enrollment may admit only eligible findings under its new roots: ${snapshot}`,
      );
    const admitted = readAtIntroduction(FAILURE_LEDGER).filter(scope);
    if (ratchetAdditions(entries, admitted).length || ratchetAdditions(admitted, entries).length) {
      throw new Error(
        `Enrollment snapshot must match the ledger in the enrollment commit: ${snapshot}`,
      );
    }
    return [...baseline, ...entries];
  } finally {
    NodeFS.rmSync(directory, { recursive: true });
  }
};

const discoverRuleNames = (directory: string): ReadonlyArray<string> => {
  if (!NodeFS.existsSync(directory)) return [];
  return NodeFS.readdirSync(directory, { withFileTypes: true })
    .filter(
      // `raw-reads.json` counts raw names for the owner map check; it is no rule's ledger.
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith(".json") &&
        entry.name !== "phases.json" &&
        entry.name !== "raw-reads.json",
    )
    .map((entry) => entry.name.slice(0, -".json".length))
    .toSorted();
};

const makeLintRequest = (
  cwd: string,
  ruleNames: ReadonlyArray<string>,
  paths: ReadonlyArray<string> = GUARD_SCOPE_PATHS,
): GuardLintRequest => ({
  cwd,
  args: [
    "lint",
    "-f",
    "json",
    "-A",
    "all",
    ...ruleNames.flatMap((ruleName) => ["-D", `t3code/${ruleName}`]),
    ...paths,
  ],
  env: { T3CODE_GUARD_REPORT_LEDGERED: "1" },
});

const toRepoPath = (cwd: string, filename: string): string =>
  (NodePath.isAbsolute(filename) ? NodePath.relative(cwd, filename) : filename).replaceAll(
    "\\",
    "/",
  );

const parseFindings = (
  ruleName: string,
  cwd: string,
  output: GuardLintOutput,
): ReadonlyArray<ExceptionFinding> => {
  let diagnostics: (typeof OxlintOutputSchema.Type)["diagnostics"];
  try {
    diagnostics = decodeOxlintOutput(output.stdout).diagnostics;
  } catch (cause) {
    const stderr = output.stderr.trim();
    throw new GuardExceptionDriverError({
      ruleName,
      detail: `oxlint exited ${output.exitCode} with invalid JSON${stderr.length > 0 ? `: ${stderr}` : ""}`,
      cause,
    });
  }

  return diagnostics
    .filter((diagnostic) => diagnostic.code === `t3code(${ruleName})`)
    .map((diagnostic) => {
      const parsed = parseFindingMessage(diagnostic.message);
      if (parsed === undefined || parsed.ruleName !== ruleName) {
        throw new GuardExceptionDriverError({
          ruleName,
          detail: `diagnostic for ${diagnostic.filename} is missing a valid finding marker`,
        });
      }
      return {
        path: toRepoPath(cwd, diagnostic.filename),
        kind: parsed.kind,
        fingerprint: parsed.fingerprint,
      };
    });
};

const collectGuardFindings = <E, R>(
  options: GuardExceptionCheckOptions<E, R>,
  ruleNames: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    const parse = (output: GuardLintOutput, lintedRules = ruleNames) =>
      tryDriverOperation("guard exceptions", "failed to parse oxlint findings", () => {
        if (output.exitCode !== 0 && output.exitCode !== 1) {
          throw new Error(`oxlint exited ${output.exitCode}: ${output.stderr.trim()}`);
        }
        return new Map(
          lintedRules.map((ruleName) => [ruleName, parseFindings(ruleName, options.cwd, output)]),
        );
      });
    if (options.cacheDirectory === undefined) {
      return yield* parse(yield* options.runLint(makeLintRequest(options.cwd, ruleNames)));
    }
    const metadataRequest = (args: ReadonlyArray<string>): GuardLintRequest => ({
      cwd: options.cwd,
      args: ["lint", ...args],
      env: { T3CODE_GUARD_REPORT_LEDGERED: "1" },
    });
    const [version, config, selection] = yield* Effect.all(
      [
        options.runLint(metadataRequest(["--version"])),
        options.runLint(metadataRequest(["--print-config"])),
        options.runLint(metadataRequest(["--debug=files", ...GUARD_SCOPE_PATHS])),
      ],
      { concurrency: "unbounded" },
    );
    const context = yield* tryDriverOperation(
      "guard exceptions",
      "failed to identify lint inputs",
      () => {
        for (const output of [version, config, selection]) {
          if (output.exitCode !== 0) throw new Error(output.stderr || output.stdout);
        }
        if (!/^Version: \S+/u.test(version.stdout.trim()))
          throw new Error("Missing oxlint version");
        return hashGuardContext({
          cwd: options.cwd,
          config: config.stdout,
          version: version.stdout.trim(),
          ruleNames,
        });
      },
    );
    const cacheDirectory = openGuardCacheContext(options.cacheDirectory, context, options.now);
    const paths = yield* tryDriverOperation(
      "guard exceptions",
      "failed to read lint selection",
      () =>
        selection.stdout
          .split(/\r?\n/u)
          .filter(Boolean)
          .map((filename) => {
            const path = toRepoPath(options.cwd, filename);
            if (
              !GUARD_SCOPE_PATHS.some((root) => path.startsWith(`${root}/`)) ||
              path.split("/").includes("..")
            ) {
              throw new Error(`Unexpected lint selection ${filename}`);
            }
            return path;
          }),
    );
    const fileRules = ruleNames.filter((rule) => !isGraphGuardRule(rule));
    const graphRules = ruleNames.filter(isGraphGuardRule);
    const scopes = [
      ...(fileRules.length === 0 ? [] : [{ rules: fileRules, paths, graph: false as const }]),
      ...graphRules.map((rule) => ({
        rules: [rule],
        paths: paths.filter(rule === "kit-module-shown" ? isKitModule : isSurfaceModule),
        graph: true as const,
        rule,
      })),
    ];
    const snapshot = () => {
      const hashInputs = makeGuardSourceHasher(options.cwd, paths);
      const content = new Map<string, string>();
      const sourceHash = (path: string) => {
        const existing = content.get(path);
        if (existing !== undefined) return existing;
        const digest = hashGuardSource(NodePath.join(options.cwd, path));
        content.set(path, digest);
        return digest;
      };
      const graphSources = new Map(
        graphRules.length === 0
          ? []
          : webModulePaths(options.cwd).map((path) => [path, sourceHash(path)]),
      );
      return scopes.map((scope) => {
        const graphInputs = scope.graph
          ? hashGuardGraphSources(scope.rule, graphSources)
          : undefined;
        return {
          rules: scope.rules,
          files: scope.paths.map((path) => ({
            path,
            content: sourceHash(path),
            key: guardCacheKey(context, path, hashInputs(path), graphInputs),
          })),
        };
      });
    };
    const inputs = yield* tryDriverOperation(
      "guard exceptions",
      "failed to read selected source files",
      snapshot,
    );
    const scans = yield* Effect.forEach(inputs, ({ rules, files }) =>
      Effect.gen(function* () {
        const cached = files.map((file) => ({
          ...file,
          findings: readGuardCache(cacheDirectory, file.key, rules),
        }));
        const misses = cached.filter((file) => file.findings === undefined);
        const byFile = new Map<string, Array<CachedGuardFinding>>();
        if (misses.length > 0) {
          const fresh = yield* parse(
            yield* options.runLint(
              makeLintRequest(
                options.cwd,
                rules,
                misses.map((file) => file.path),
              ),
            ),
            rules,
          );
          for (const [ruleName, findings] of fresh) {
            for (const { path, kind, fingerprint } of findings) {
              const bucket = byFile.get(path) ?? [];
              bucket.push({ ruleName, kind, fingerprint });
              byFile.set(path, bucket);
            }
          }
        }
        return { files: cached, misses, byFile };
      }),
    );
    const missCount = scans.reduce((total, scan) => total + scan.misses.length, 0);
    if (missCount > 0) {
      const currentConfig = yield* options.runLint(metadataRequest(["--print-config"]));
      yield* tryDriverOperation("guard exceptions", "lint inputs changed during guard scan", () => {
        if (
          currentConfig.exitCode !== 0 ||
          hashGuardContext({
            cwd: options.cwd,
            config: currentConfig.stdout,
            version: version.stdout.trim(),
            ruleNames,
          }) !== context
        ) {
          throw new Error("Guard configuration or implementation changed");
        }
        const after = snapshot();
        for (const [index, scope] of inputs.entries()) {
          for (const [fileIndex, file] of scope.files.entries()) {
            if (after[index]?.files[fileIndex]?.key !== file.key)
              throw new Error(`Source or dependency changed: ${file.path}`);
          }
        }
      });
    }
    const notStored = yield* tryDriverOperation(
      "guard exceptions",
      "failed to publish guard cache",
      () => {
        let count = 0;
        for (const { misses, byFile } of scans) {
          const missingPaths = new Set(misses.map((file) => file.path));
          for (const path of byFile.keys()) {
            if (!missingPaths.has(path)) throw new Error(`Unexpected lint finding ${path}`);
          }
          for (const file of misses) {
            if (hashGuardSource(NodePath.join(options.cwd, file.path)) !== file.content) {
              throw new Error(`Source changed during guard scan: ${file.path}`);
            }
            // Only a scan integrity failure is fatal. An entry we cannot store is linted again.
            if (!writeGuardCache(cacheDirectory, file.key, byFile.get(file.path) ?? [])) count++;
          }
        }
        return count;
      },
    );
    const hits = scans.reduce((total, scan) => total + scan.files.length - scan.misses.length, 0);
    options.onCache?.({ hits, misses: missCount, notStored });
    const findings = new Map<string, Array<ExceptionFinding>>(
      ruleNames.map((ruleName) => [ruleName, []]),
    );
    for (const scan of scans) {
      for (const file of scan.files) {
        for (const finding of file.findings ?? scan.byFile.get(file.path) ?? []) {
          findings
            .get(finding.ruleName)!
            .push({ path: file.path, kind: finding.kind, fingerprint: finding.fingerprint });
        }
      }
    }
    return findings;
  });

/** Reconcile every ledger live, using cached and fresh findings from the current lint scope. */
export const checkGuardExceptions = <E, R>(options: GuardExceptionCheckOptions<E, R>) =>
  Effect.gen(function* () {
    if (options.baseline !== undefined) {
      for (const ruleName of RATCHET_RULES) {
        yield* tryDriverOperation(ruleName, "required ledger file is missing", () => {
          if (!NodeFS.existsSync(NodePath.join(options.directory, `${ruleName}.json`))) {
            throw new Error("Keep the ledger file as [] at zero.");
          }
        });
      }
    }
    const ruleNames = [
      ...new Set(options.ruleNames ?? discoverRuleNames(options.directory)),
    ].toSorted();
    if (ruleNames.length === 0) {
      return {
        reports: ["guard exceptions: nothing to reconcile"],
        problemCount: 0,
        exitCode: 0,
      } satisfies GuardExceptionCheckResult;
    }

    const completedPhases = yield* tryDriverOperation(
      "guard exceptions",
      "failed to load completed phases",
      () => loadCompletedPhases(options.directory),
    );
    const reports: Array<string> = [];
    let problemCount = 0;

    const allFindings = yield* collectGuardFindings(options, ruleNames);
    for (const ruleName of ruleNames) {
      const ledger = yield* tryDriverOperation(ruleName, "failed to load exception ledger", () =>
        loadExceptionLedger(ruleName, options.directory),
      );
      const baseline = options.baseline?.ledgers.get(ruleName);
      if (baseline !== undefined) {
        if (
          ruleName === "no-legacy-notice-policy" &&
          baseline.length > 0 &&
          (ledger.entries.length >= baseline.length ||
            ledger.entries.some((entry) =>
              ADMISSION_POLICY_BOOTSTRAP.some((frozen) => identityOf(frozen) === identityOf(entry)),
            ))
        ) {
          problemCount += 1;
          reports.push(
            `${ruleName}: the admission slice must strictly decrease its frozen baseline`,
          );
        }
        const additions = ratchetAdditionsAfterMoves(ledger.entries, baseline);
        problemCount += additions.length;
        for (const addition of additions)
          reports.push(`${ruleName}: new exception identity/occurrence ${addition}`);
      }
      if (ruleName === "surface-in-flow" && options.baseline !== undefined) {
        const changedSurfaces = changedSurfacesWithoutFlow(
          options.baseline.surfaceEntriesAtHead,
          options.baseline.changedPaths,
        );
        problemCount += changedSurfaces.length;
        for (const path of changedSurfaces) {
          reports.push(`${path} is drawn by no flow: name it in a flow in apps/web/src/design`);
        }
      }
      const findings = allFindings.get(ruleName) ?? [];
      const result = reconcileExceptions({
        entries: ledger.entries,
        findings,
        completedPhases,
        scope: "ast",
      });
      problemCount +=
        result.unlisted.length + result.dead.length + result.changed.length + result.expired.length;
      reports.push(
        formatReconcileReport({ ruleName, result, suggestException: ruleName !== "owner-map" }),
      );
    }

    return {
      reports,
      problemCount,
      exitCode: problemCount > 0 ? 1 : 0,
    } satisfies GuardExceptionCheckResult;
  });

export const checkGuardExceptionsCommand = Command.make(
  "check-guard-exceptions",
  {
    base: Flag.String("base").pipe(Flag.withDefault("origin/main")),
    cache: Flag.Boolean("cache").pipe(Flag.withDefault(true)),
    rule: Flag.String("rule").pipe(
      Flag.atLeast(0),
      Flag.withDescription(
        "Rule ledger to reconcile. Repeat for multiple rules; defaults to every rule ledger.",
      ),
    ),
  },
  ({ rule, base, cache }) =>
    Effect.gen(function* () {
      const directory = NodePath.join(DEFAULT_REPO_ROOT, "oxlint-plugin-t3code", "exceptions");
      const baseline = yield* tryDriverOperation(
        "guard exceptions",
        "failed to load Git ratchet baseline",
        () => loadRatchetBaseline(DEFAULT_REPO_ROOT, base),
      );
      let counts: GuardCacheCounts | undefined;
      const result = yield* checkGuardExceptions({
        cwd: DEFAULT_REPO_ROOT,
        directory,
        baseline,
        ...(cache
          ? {
              cacheDirectory: NodePath.join(NodeOS.homedir(), ".cache", "mate-guard"),
              now: yield* Clock.currentTimeMillis,
            }
          : {}),
        onCache: (value) => {
          counts = value;
        },
        ...(rule.length > 0 ? { ruleNames: rule } : {}),
        runLint: spawnGuardLint,
      });
      if (counts !== undefined)
        yield* Console.log(
          `guard cache: ${counts.hits} hits, ${counts.misses} misses${
            counts.notStored > 0 ? `, ${counts.notStored} not stored` : ""
          }`,
        );
      for (const report of result.reports) {
        yield* Console.log(report);
      }
      if (result.exitCode !== 0) {
        yield* Effect.sync(() => {
          process.exitCode = result.exitCode;
        });
      }
    }).pipe(
      Effect.catch((error) =>
        Effect.gen(function* () {
          yield* Console.error(error.message);
          yield* Effect.sync(() => {
            process.exitCode = 1;
          });
        }),
      ),
    ),
).pipe(
  Command.withDescription(
    "Reconcile design-system guard diagnostics with their fingerprint exception ledgers.",
  ),
);

if (import.meta.main) {
  Command.run(checkGuardExceptionsCommand, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
