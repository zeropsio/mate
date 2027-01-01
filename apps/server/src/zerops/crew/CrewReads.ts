/**
 * CrewReads - what the engine reads off a dev service, over `CrewShell`, to
 * record for the snapshot and to fill a card: at a moment the engine already
 * works on the service (Apply, turn end, a landing, a press), and whether
 * landed work went out when the crew's landed work is read (its boot, a feed
 * opened, *Ask to ship*), bounded and kept per landing.
 *
 * - **Topology** at Apply: the service's `zerops.yaml` (its crew ports) and
 *   whether its ssh environment reaches a database. The environment never
 *   leaves the service: the check runs there and prints one word.
 * - **Your tree**: its branch and HEAD (*Changes* diffs `<head>..crew/<crew>-<handle>`), and
 *   whether it holds nothing the origin's main lacks (where a start in no Draft lands).
 * - **A lane against your tree**: commits ahead, insertions and deletions
 *   (`HEAD...crew/<crew>-<handle>`), whether the copy holds uncommitted work, and the
 *   lane's commits since its task started, for a new stint's seed.
 * - **Your tree**: its dirty paths (*Deliver*'s draft names them) and which
 *   landings went out: a landing commit whose patch is on a branch of the
 *   tree's origin (HQ, which every push goes through), by patch identity, so
 *   work rebased or cherry-picked onto a branch of the Mate's own counts.
 * - **A crewmate's changes** for `crew_diff`, cut to what a tool answer carries.
 * - **A page of a writer's own app** for `crew_open_app`, fetched on the writer's service.
 *
 * @module CrewReads
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import { SETTLED_SCRIPT } from "./CrewIntegration.ts";
import { laneBranch, unlandedCount, type CrewSeat } from "./crewLanes.ts";
import { PIECE_DIFF_MAX_BYTES } from "./crewPieceDiff.ts";
import {
  CrewGitError,
  CrewShell,
  field,
  fields,
  fieldsOf,
  git,
  laneStands,
  readStatus,
  runFields,
  script,
  shellVariable,
  type CrewShellError,
} from "./CrewShell.ts";

type CrewReadError = CrewShellError | CrewGitError;

/** Your tree on a service: its branch (`null` when detached) and HEAD. */
interface Integration {
  readonly branch: string | null;
  readonly head: string;
}

/** Your tree as a start in no Draft judges where it lands (`landsVerdict`). */
interface IntegrationRead extends Integration {
  /** It holds nothing the origin's main lacks (`SETTLED_SCRIPT`). */
  readonly settled: boolean;
}

interface LaneStats {
  readonly ahead: number;
  readonly insertions: number;
  readonly deletions: number;
  /** The copy holds work no commit has yet: what a lane commit would take, or an open merge. */
  readonly dirty: boolean;
  /** Your tree as the figures were read against it. */
  readonly integration: Integration;
}

/** What a `crew_diff` answer carries at most. */
const DIFF_MAX_CHARS = 40_000;

/** What a diff runs between: the branch the piece lands into, and its version's commit. */
interface DiffRange {
  /** Absent: your tree's head. */
  readonly base?: string | undefined;
  /** Absent: the copy as it stands. */
  readonly tip?: string | undefined;
  /** An earlier commit of the piece: what it changed from there to `tip`, in its own files alone. */
  readonly since?: string | undefined;
}

const baseRef = (base: string | undefined): string =>
  base === undefined ? "HEAD" : `refs/heads/${base}`;

/**
 * A piece's version, or a crewmate's copy as it stands now, against the branch it lands into. The
 * copy's own edits and new files, which its branch holds only once the turn ends, are read into a
 * scratch index, so the copy and its index stay as they were.
 */
export const crewDiffScript = (
  seat: CrewSeat,
  path: string | undefined,
  { base, tip, since }: DiffRange = {},
): string => {
  const paths = path === undefined ? [] : ["--", path];
  const shown = tip ?? `refs/heads/${laneBranch(seat)}`;
  const from = `base=$(${git("integration", ["merge-base", baseRef(base), shown])}) || exit 1\n`;
  if (tip !== undefined && since !== undefined) {
    const changed = ["diff", "--stat", "--patch", since, tip];
    if (path !== undefined) return `${git("integration", [...changed, ...paths])}\n`;
    // What others landed meanwhile came into the copy too: only the files the piece itself touches,
    // at either version, are its change.
    const files = (from: string, to: string) =>
      git("integration", ["diff", "--name-only", "-z", shellVariable(from), to]);
    return (
      from +
      `before=$(${git("integration", ["merge-base", baseRef(base), since])}) || exit 1\n` +
      `{ ${files("base", tip)}; ${files("before", since)}; } | sort -zu | xargs -0r env ${git("integration", [...changed, "--"])}\n`
    );
  }
  if (tip !== undefined) {
    return (
      from +
      `${git("integration", ["diff", "--stat", "--patch", shellVariable("base"), tip, ...paths])}\n`
    );
  }
  return (
    from +
    `if ${laneStands(seat)}; then\n` +
    `  scratch=$(mktemp -d) || exit 1\n` +
    `  trap 'rm -r "$scratch"' EXIT\n` +
    `  export GIT_INDEX_FILE="$scratch/index"\n` +
    `  ${git({ lane: seat }, ["read-tree", "HEAD"])} && ${git({ lane: seat }, ["add", "-A"])} && ` +
    `${git({ lane: seat }, ["diff", "--cached", "--stat", "--patch", shellVariable("base"), ...paths])}\n` +
    `else\n` +
    `  ${git("integration", ["diff", "--stat", "--patch", shellVariable("base"), `refs/heads/${laneBranch(seat)}`, ...paths])}\n` +
    `fi\n`
  );
};

/** What a `crew_open_app` answer carries of a page at most. */
const PAGE_MAX_CHARS = 40_000;

/** A page of a writer's own app, as its service fetched it from the app's port. */
interface AppPage {
  /** Its HTTP status; `null` when nothing answered. */
  readonly status: number | null;
  readonly contentType: string;
  /** Its body, cut at {@link PAGE_MAX_CHARS}. */
  readonly body: string;
  /** Why nothing answered, in curl's words; `"curl"` when the service has no curl. */
  readonly failure: string;
}

/** The line between a page's fields and its body. */
const PAGE_BODY = "\n--- page ---\n";

/**
 * Names and values that mean the service's environment reaches a database:
 * a connection URL of a database engine, or a conventional variable.
 */
const DATABASE_ENV_PATTERN =
  "^(DATABASE_URL|DB_URL|DB_HOST|DB_HOSTNAME|POSTGRES_HOST|MYSQL_HOST|MONGO_URL|MONGODB_URI)=|=(postgres|postgresql|mysql|mariadb|mongodb|mongodb\\+srv)://";

const READ_TIMEOUT = Duration.seconds(30);

/** How long a shipped read starts new landings for, inside its {@link READ_TIMEOUT}. */
const SHIPPED_BUDGET = Duration.seconds(20);

/** How many of the origin's branches, newest first, a landing's patch is looked for on. */
const SHIPPED_BRANCHES_MAX = 50;

/** A full commit id, the only thing a shipped read puts in its script. */
const COMMIT_ID = /^[0-9a-f]{40,64}$/u;

export interface CrewReadsService {
  /** `zerops.yaml` (or `zerops.yml`) of the service's tree; undefined when it has none. */
  readonly zeropsYaml: (host: string) => Effect.Effect<string | undefined, CrewReadError>;
  readonly reachesDatabase: (host: string) => Effect.Effect<boolean, CrewReadError>;
  /** Your tree's branch and HEAD, and whether it is settled. */
  readonly integration: (host: string) => Effect.Effect<IntegrationRead, CrewReadError>;
  readonly laneStats: (host: string, seat: CrewSeat) => Effect.Effect<LaneStats, CrewReadError>;
  /** `git log --oneline` of the lane since `since`, newest first, at most 20. */
  readonly laneLog: (
    host: string,
    seat: CrewSeat,
    since: string | null,
  ) => Effect.Effect<ReadonlyArray<string>, CrewReadError>;
  /** Your tree's uncommitted paths, relative to it. */
  readonly dirtyPaths: (host: string) => Effect.Effect<ReadonlyArray<string>, CrewReadError>;
  /**
   * Of the given landing commits, those it could read (`read`), and those whose patch a branch of
   * the tree's origin holds (`shipped`), each with the newest such branch's name: the commit
   * itself, or one with the same patch (`git cherry`) on a branch whose tip is no older than the
   * landing commit — a branch that took the patch moved since it was made — at most
   * {@link SHIPPED_BRANCHES_MAX} of them, newest first. Landings are read in the order given while
   * its budget lasts; one it did not reach, or that the remote timeout cut, is not read.
   */
  readonly shipped: (
    host: string,
    commits: ReadonlyArray<string>,
  ) => Effect.Effect<
    { readonly read: ReadonlySet<string>; readonly shipped: ReadonlyMap<string, string> },
    CrewReadError
  >;
  /**
   * A crewmate's changes, its turn's own edits included, or its piece's version (`range.tip`),
   * against the branch it lands into, optionally one path. A read that fails is never no changes.
   */
  readonly diff: (
    host: string,
    seat: CrewSeat,
    path: string | undefined,
    range: DiffRange,
  ) => Effect.Effect<string, CrewReadError>;
  /**
   * A crewmate's branch, or its piece's version, against the branch it lands into as git's patch,
   * cut at {@link PIECE_DIFF_MAX_BYTES} (`cut`), for *Review* (`parsePieceDiff`).
   */
  readonly patch: (
    host: string,
    seat: CrewSeat,
    range: DiffRange,
  ) => Effect.Effect<{ readonly patch: string; readonly cut: boolean }, CrewReadError>;
  /** A hash of the lockfiles in a lane, so a merge-in that moves one reruns setup. */
  readonly lockfileHash: (host: string, seat: CrewSeat) => Effect.Effect<string, CrewReadError>;
  /**
   * A page of the app a writer runs from its copy, fetched on its own service from the app's port,
   * so it answers wherever the copy lives: a dev service or a pool's lease.
   */
  readonly openApp: (
    host: string,
    port: number,
    path: string,
  ) => Effect.Effect<AppPage, CrewReadError>;
}

export class CrewReads extends Context.Service<CrewReads, CrewReadsService>()(
  "t3/zerops/crew/CrewReads",
) {}

const LOCKFILE_PATHSPECS = [
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "composer.lock",
  "Gemfile.lock",
  "poetry.lock",
  "uv.lock",
  "Pipfile.lock",
  "go.sum",
  "Cargo.lock",
  "mix.lock",
].map((name) => `:(glob)**/${name}`);

export const make = Effect.gen(function* () {
  const shell = yield* CrewShell;
  const read = (host: string, operation: string, body: string) =>
    runFields(shell, host, operation, body, READ_TIMEOUT);

  const zeropsYaml: CrewReadsService["zeropsYaml"] = (host) =>
    shell
      .run(
        host,
        script(`for f in zerops.yaml zerops.yml; do [ -f "$f" ] && exec cat "$f"; done; exit 3\n`),
        {
          timeout: READ_TIMEOUT,
        },
      )
      .pipe(Effect.map((result) => (result.code === 0 ? result.stdout : undefined)));

  const reachesDatabase: CrewReadsService["reachesDatabase"] = (host) =>
    read(
      host,
      "reachesDatabase",
      `if env | grep -qiE ${shellQuote(DATABASE_ENV_PATTERN)}; then printf 'database\\tyes\\n'; else printf 'database\\tno\\n'; fi\n`,
    ).pipe(Effect.map((out) => field(out, "database") === "yes"));

  /** Prints `branch` and `head` of your tree. */
  const INTEGRATION_SCRIPT =
    `printf 'branch\\t%s\\n' "$(${git("integration", ["symbolic-ref", "-q", "--short", "HEAD"])})"\n` +
    `printf 'head\\t%s\\n' "$(${git("integration", ["rev-parse", "HEAD"])})"\n`;

  const integrationOf = (out: ReadonlyArray<readonly [string, string]>): Integration => {
    const branch = field(out, "branch") ?? "";
    return { branch: branch === "" ? null : branch, head: field(out, "head") ?? "" };
  };

  const integration: CrewReadsService["integration"] = (host) =>
    read(
      host,
      "integration",
      INTEGRATION_SCRIPT + SETTLED_SCRIPT + `printf 'settled\\t%s\\n' "$settled"\n`,
    ).pipe(
      Effect.map((out) => ({ ...integrationOf(out), settled: field(out, "settled") === "yes" })),
    );

  const laneStats: CrewReadsService["laneStats"] = (host, seat) => {
    const range = `HEAD...refs/heads/${laneBranch(seat)}`;
    return read(
      host,
      "laneStats",
      INTEGRATION_SCRIPT +
        `ahead=$(${git("integration", unlandedCount(seat))}) || exit 1\n` +
        `printf 'ahead\\t%s\\n' "$ahead"\n` +
        `${git("integration", ["diff", "--numstat", range])} | awk '{ i += $1; d += $2 } END { printf "insertions\\t%d\\ndeletions\\t%d\\n", i, d }'\n` +
        `dirty=no\n` +
        `if ${laneStands(seat)}; then\n` +
        readStatus("changes", { lane: seat }) +
        `  if ${git({ lane: seat }, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null || [ -n "$changes" ]; then dirty=yes; fi\n` +
        `fi\n` +
        `printf 'dirty\\t%s\\n' "$dirty"\n`,
    ).pipe(
      Effect.map((out) => ({
        ahead: Number(field(out, "ahead") ?? 0),
        insertions: Number(field(out, "insertions") ?? 0),
        deletions: Number(field(out, "deletions") ?? 0),
        dirty: field(out, "dirty") === "yes",
        integration: integrationOf(out),
      })),
    );
  };

  const laneLog: CrewReadsService["laneLog"] = (host, seat, since) =>
    read(
      host,
      "laneLog",
      `${git({ lane: seat }, ["log", "--oneline", "-20", since === null ? "HEAD" : `${since}..HEAD`])} | sed 's/^/commit\t/'\n`,
    ).pipe(Effect.map((out) => fieldsOf(out, "commit")));

  const dirtyPaths: CrewReadsService["dirtyPaths"] = (host) =>
    read(
      host,
      "dirtyPaths",
      readStatus("changes", "integration", "all") +
        `[ -z "$changes" ] || printf '%s\\n' "$changes" | cut -c4- | sed 's/^/path\t/'\n`,
    ).pipe(Effect.map((out) => fieldsOf(out, "path").filter((path) => !path.startsWith(".crew/"))));

  const shipped: CrewReadsService["shipped"] = (host, commits) => {
    const landings = commits.filter((commit) => COMMIT_ID.test(commit));
    if (landings.length === 0) return Effect.succeed({ read: new Set(), shipped: new Map() });
    const c = shellVariable("c");
    const ref = shellVariable("ref");
    const seconds = Duration.toSeconds(SHIPPED_BUDGET);
    // Landing by landing, in the order given: each one's verdict is printed once it is whole, and
    // none starts past the budget, so what came before a slow one is kept.
    const body =
      `deadline=$(( $(date +%s) + ${seconds} ))\n` +
      `for c in ${landings.map(shellQuote).join(" ")}; do\n` +
      `  [ "$(date +%s)" -lt "$deadline" ] || break\n` +
      // A commit the tree does not hold is not read: nothing is claimed of it.
      `  made=$(${git("integration", ["log", "-1", "--format=%ct", c])} 2>/dev/null) || continue\n` +
      // The newest branch holding the commit itself, never the origin's HEAD.
      `  on=$(${git("integration", ["for-each-ref", "--sort=-committerdate", "--contains", c, "--format=%(refname)", "refs/remotes/origin"])} 2>/dev/null | grep -v '/HEAD$' | head -n 1)\n` +
      `  if [ -n "$on" ]; then\n` +
      `    printf 'read\\t%s\\nshipped\\t%s\\t%s\\n' "$c" "$c" "\${on#refs/remotes/origin/}"; continue\n` +
      `  fi\n` +
      `  verdict=no; whole=yes\n` +
      `  for ref in $(${git("integration", ["for-each-ref", "--sort=-committerdate", `--count=${SHIPPED_BRANCHES_MAX}`, "--format=%(committerdate:unix) %(refname)", "refs/remotes/origin"])} | awk -v made="$made" '$1 >= made && $2 !~ /\\/HEAD$/ { print $2 }'); do\n` +
      `    if [ "$(date +%s)" -ge "$deadline" ]; then whole=no; break; fi\n` +
      `    out=$(${git("integration", ["cherry", ref, c, shellVariable("c^")])} 2>/dev/null) || continue\n` +
      `    case "$out" in "+"*) ;; *) verdict=yes; on=$ref; break ;; esac\n` +
      `  done\n` +
      `  [ "$whole" = yes ] || break\n` +
      `  printf 'read\\t%s\\n' "$c"\n` +
      `  [ "$verdict" = no ] || printf 'shipped\\t%s\\t%s\\n' "$c" "\${on#refs/remotes/origin/}"\n` +
      `done\n`;
    // What it printed stands whatever its exit: a timeout keeps the landings read before it.
    return shell.run(host, script(body), { timeout: READ_TIMEOUT }).pipe(
      Effect.map((result) => {
        const out = fields(result.stdout);
        const shipped = new Map<string, string>();
        for (const value of fieldsOf(out, "shipped")) {
          const tab = value.indexOf("\t");
          if (tab > 0 && tab < value.length - 1)
            shipped.set(value.slice(0, tab), value.slice(tab + 1));
        }
        return { read: new Set(fieldsOf(out, "read")), shipped };
      }),
    );
  };

  const diff: CrewReadsService["diff"] = (host, seat, path, range) =>
    shell.run(host, script(crewDiffScript(seat, path, range)), { timeout: READ_TIMEOUT }).pipe(
      Effect.flatMap((result) =>
        result.code === 0
          ? Effect.succeed(
              result.stdout.length > DIFF_MAX_CHARS
                ? `${result.stdout.slice(0, DIFF_MAX_CHARS)}\n… cut at ${DIFF_MAX_CHARS} characters; name a path to see the rest.`
                : result.stdout,
            )
          : Effect.fail(
              new CrewGitError({
                host,
                operation: "diff",
                detail: result.stderr.trim() || `exit ${result.code}`,
              }),
            ),
      ),
    );

  const patch: CrewReadsService["patch"] = (host, seat, { base, tip }) => {
    const shown = tip ?? `refs/heads/${laneBranch(seat)}`;
    return shell
      .run(
        host,
        script(
          // Both ends are read first: a failing `git diff` is hidden behind the cut's exit code.
          `base=$(${git("integration", ["merge-base", baseRef(base), shown])}) || exit 1\n` +
            `${git("integration", [
              "diff",
              "--no-color",
              "--no-ext-diff",
              "-M",
              shellVariable("base"),
              shown,
            ])} | head -c ${PIECE_DIFF_MAX_BYTES + 1}\n`,
        ),
        { timeout: READ_TIMEOUT },
      )
      .pipe(
        Effect.flatMap((result) =>
          result.code === 0
            ? Effect.succeed({
                patch: result.stdout.slice(0, PIECE_DIFF_MAX_BYTES),
                cut: result.stdout.length > PIECE_DIFF_MAX_BYTES,
              })
            : Effect.fail(
                new CrewGitError({
                  host,
                  operation: "patch",
                  detail: result.stderr.trim() || `exit ${result.code}`,
                }),
              ),
        ),
      );
  };

  const lockfileHash: CrewReadsService["lockfileHash"] = (host, seat) =>
    read(
      host,
      "lockfileHash",
      `${laneStands(seat)} || { printf 'hash\\t\\n'; exit 0; }\n` +
        `printf 'hash\\t%s\\n' "$(${git({ lane: seat }, ["ls-files", "-s", "--", ...LOCKFILE_PATHSPECS])} | cksum | cut -d' ' -f1)"\n`,
    ).pipe(Effect.map((out) => field(out, "hash") ?? ""));

  const openApp: CrewReadsService["openApp"] = (host, port, path) =>
    shell
      .run(
        host,
        script(
          `command -v curl >/dev/null 2>&1 || { printf 'failure\\tcurl\\n'; exit 0; }\n` +
            `page=$(mktemp) && err=$(mktemp) || exit 1\n` +
            `curl -sS --max-time 20 -o "$page" -w 'status\\t%{http_code}\\ncontent\\t%{content_type}\\n' ${shellQuote(`http://127.0.0.1:${port}${path}`)} 2>"$err"\n` +
            `printf 'failure\\t%s' "$(head -n 1 "$err" | tr '\\t' ' ')"\n` +
            `printf ${shellQuote(PAGE_BODY.replaceAll("\n", "\\n"))}\n` +
            `head -c ${PAGE_MAX_CHARS + 1} "$page"\n` +
            `rm -f "$page" "$err"\n`,
        ),
        { timeout: READ_TIMEOUT },
      )
      .pipe(
        Effect.flatMap((result) => {
          if (result.code !== 0) {
            return Effect.fail(
              new CrewGitError({
                host,
                operation: "openApp",
                detail: result.stderr.trim() || `exit ${result.code}`,
              }),
            );
          }
          const split = result.stdout.indexOf(PAGE_BODY);
          const head = fields(split === -1 ? result.stdout : result.stdout.slice(0, split));
          const body = split === -1 ? "" : result.stdout.slice(split + PAGE_BODY.length);
          const status = Number(field(head, "status") ?? 0);
          return Effect.succeed({
            status: status > 0 ? status : null,
            contentType: field(head, "content") ?? "",
            body:
              body.length > PAGE_MAX_CHARS
                ? `${body.slice(0, PAGE_MAX_CHARS)}\n… cut at ${PAGE_MAX_CHARS} characters.`
                : body,
            failure: field(head, "failure") ?? "",
          });
        }),
      );

  return CrewReads.of({
    openApp,
    zeropsYaml,
    reachesDatabase,
    integration,
    laneStats,
    laneLog,
    dirtyPaths,
    shipped,
    diff,
    patch,
    lockfileHash,
  });
});

export const layer = Layer.effect(CrewReads, make);
