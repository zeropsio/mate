/**
 * CrewIntegration - taking the head into a lane, landing a lane into the
 * person's tree, and policing refs (CONCEPT §3.2).
 *
 * **Merge-in.** H is `/var/www`'s HEAD. Unless H is already an ancestor of
 * `crew/<crew>-<handle>`, the lane runs `git merge --no-edit H`. A conflict leaves
 * the merge open and the task goes back as rework; an empty merge-base means
 * the integration history was rewritten, and the lane waits for triage. The
 * check then runs on exactly the tree that will land.
 *
 * **Landing** runs under the host's landing lock and re-reads H:
 * - a task whose `Crew-Assignment:` trailer is already in H's first-parent
 *   history has landed - a restart mid-landing lands once;
 * - if H is no longer an ancestor of the lane, H moved: merge in again;
 * - otherwise one script: `S = commit-tree crew/<crew>-<handle>^{tree} -p H` with
 *   the title and both trailers, `update-ref refs/t3/crew/landing/<task> S`,
 *   `merge --ff-only S`, drop the anchor. The anchor keeps S alive through
 *   the bare `git prune` zcli's archiver runs. The squash is correct only
 *   because merge-in made H an ancestor; without it the tree would silently
 *   revert integration work.
 *
 * A refusal is classified from git's stderr (`classifyLandingRefusal`); a
 * fast-forward never writes the person's index beyond the paths it lands, so
 * their unrelated edits - staged or not - stay as they were.
 *
 * **Ref policing.** At dispatch a lane's policed refs are snapshotted; at
 * turn end a change nobody explains parks the lane. Other lanes' branches are
 * explained by their recorded tips, the engine's own writes by the caller.
 * The integration branch is the person's and is not policed; whether a task
 * landed is read when asked, from its trailer in the first-parent history of
 * its base, or of every branch but the copies' own (`landingEvidence`).
 *
 * @module CrewIntegration
 */
import { CREW_LANE_BRANCH_PREFIX } from "@t3tools/shared/crewBranches";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";

import type { GitFetchResult } from "../ZeropsCli.ts";
import { MAIN_BRANCH } from "../ZeropsRepositorySource.ts";
import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import { classifyLandingRefusal, type LandingRefusal } from "./classifyLandingRefusal.ts";
import {
  decideDraft,
  type CatchUpAnswer,
  type PlaceDraftAnswer,
  type TreeMerge,
  type TreeMove,
  type TreeRead,
} from "./crewDraft.ts";
import { putTreeBack, wayClear } from "./crewKeeps.ts";
import { laneBranch, seatOfLane } from "./crewLanes.ts";
import {
  CREW_GIT_IDENTITY,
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
  statusOf,
  type CrewShellError,
  type ShellVariable,
} from "./CrewShell.ts";
import {
  CrewStore,
  type CrewLaneNotRecorded,
  type CrewLaneRow,
  type CrewStoreError,
} from "./CrewStore.ts";
import { ASSIGNMENT_TRAILER, landingMessage, operationMessage } from "./crewTrailers.ts";
import { EXCLUDE_LINE, type LaneKey } from "./CrewWorkspace.ts";

export type CrewIntegrationError =
  | CrewShellError
  | CrewGitError
  | CrewStoreError
  | CrewLaneNotRecorded;

/** Lockfiles whose change after a merge-in means the lane's setup runs again. */
const LOCKFILES = [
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
] as const;

const INTEGRATION_SCRIPT_TIMEOUT = Duration.minutes(2);

/**
 * Sets `settled` to `yes` where your tree holds nothing the origin's main lacks, as the tree's own
 * remote-tracking main holds it (no fetch): no uncommitted change to a tracked file (untracked
 * files go along with a checkout), and HEAD's tree is that main's or HEAD is in its history. A
 * squash-merged Draft leaves the Mate's working branch at such a commit. With no remote-tracking
 * main, `no`.
 */
export const SETTLED_SCRIPT =
  `settled=no\n` +
  `if main_tree=$(${git("integration", ["rev-parse", "-q", "--verify", `refs/remotes/origin/${MAIN_BRANCH}^{tree}`])}) && tracked=$(${statusOf("integration", "no")}) && [ -z "$tracked" ]; then\n` +
  `  if [ "$(${git("integration", ["rev-parse", "HEAD^{tree}"])})" = "$main_tree" ] || ${git("integration", ["merge-base", "--is-ancestor", "HEAD", `refs/remotes/origin/${MAIN_BRANCH}`])}; then settled=yes; fi\n` +
  `fi\n`;

const H = shellVariable("H");
const S = shellVariable("S");

export type MergeOutcome =
  | { readonly _tag: "current"; readonly head: string }
  | {
      readonly _tag: "merged";
      readonly head: string;
      readonly tip: string;
      /** The copy's own commit the merge was made onto. */
      readonly onto: string | null;
      readonly lockfileChanged: boolean;
    }
  /** The merge is left open; the task goes back as rework naming the files. */
  | { readonly _tag: "conflict"; readonly head: string; readonly paths: ReadonlyArray<string> }
  /** No merge-base: the integration history was rewritten. */
  | { readonly _tag: "unrelated"; readonly head: string }
  | LaneNotReady;

/** Shared refusals before any git write. */
export type LaneNotReady =
  | { readonly _tag: "frozen" }
  | { readonly _tag: "lane-missing" }
  | { readonly _tag: "uncommitted" }
  | { readonly _tag: "unknown-tip"; readonly tip: string };

export interface LandInput extends LaneKey {
  readonly assignment: string;
  /** The task's title; its first line is the landing's subject. */
  readonly title: string;
  /** The copy's tip its check passed on: any other tip is refused `unchecked`. */
  readonly checkedTip?: string | undefined;
  /**
   * The branch it lands into, its run's base: checked out, the landing moves your tree as ever;
   * else the branch alone moves, so your tree on another branch keeps what it holds. Absent: the
   * branch your tree has checked out.
   */
  readonly base?: string | undefined;
}

export type LandOutcome =
  | { readonly _tag: "landed"; readonly commit: string }
  | { readonly _tag: "already-landed"; readonly commit: string }
  /** The lane holds nothing of its own: no commit ahead of your tree, or its tree is yours. */
  | { readonly _tag: "nothing" }
  | { readonly _tag: "head-moved"; readonly head: string }
  | { readonly _tag: "refused"; readonly refusal: LandingRefusal }
  /** The copy is not the tree its check passed on. */
  | { readonly _tag: "unchecked"; readonly tip: string }
  /**
   * The copy holds commits your tree lacks that the engine did not make: another branch's work,
   * which would go in with the piece. Nothing landed.
   */
  | { readonly _tag: "foreign"; readonly commits: ReadonlyArray<string> }
  | LaneNotReady;

export interface RefChange {
  readonly ref: string;
  readonly before: string | null;
  readonly after: string | null;
}

export interface CrewIntegrationService {
  /**
   * The branch your tree is on; `null` while it is on none. At a run's start (`run`), a tree on
   * another branch that is settled (`SETTLED_SCRIPT`) is switched to the run's branch first, under
   * its landing lock: on main, its local main, else one made from the origin's; in a Draft, a local
   * branch of the Draft's name set to the origin's as the start fetched it, unless that local
   * branch holds commits the origin's lacks. The branch it left stays as it is, and a switch Git
   * refuses, or one onto files the tree lacks, leaves it there.
   */
  readonly treeBranch: (
    host: string,
    run: { readonly kind: "main" } | { readonly kind: "draft"; readonly branch: string },
  ) => Effect.Effect<string | null, CrewIntegrationError>;
  /** The origin's `branch` as a tree's remote-tracking ref holds it; `null` where it holds none. */
  readonly originHead: (
    host: string,
    branch: string,
  ) => Effect.Effect<string | null, CrewIntegrationError>;
  /**
   * A builder's own tree moved to a Draft's head its objects hold, under its landing lock; a tree
   * holding work no branch of the origin has is left as it is. File contents of the head the tree's
   * partial clone lacks come first, in one call of `fetchContents`.
   */
  readonly placeTree: (
    host: string,
    input: {
      readonly draft: { readonly branch: string; readonly head: string };
      readonly landed: ReadonlyArray<string>;
    },
    fetchContents: (objects: ReadonlyArray<string>) => Effect.Effect<GitFetchResult>,
  ) => Effect.Effect<PlaceDraftAnswer, CrewIntegrationError>;
  /**
   * A dev service's checked-out main brought to the origin's main its fetch brought (`head`), under
   * its landing lock, at a run's start on main: commits a branch of the origin holds (the last
   * run's work, shipped to its branch of its own) leave it; one holding commits no branch holds is
   * left as it is. The person's edits stay, or Git names them in the way.
   */
  readonly mainTree: (
    host: string,
    head: string,
    fetchContents: (objects: ReadonlyArray<string>) => Effect.Effect<GitFetchResult>,
  ) => Effect.Effect<PlaceDraftAnswer, CrewIntegrationError>;
  /**
   * The Mate's own copy of a Draft, its lease of the Draft's branch, moved to the head the fetch
   * brought, under its landing lock: only as a fast-forward of a clean tree, so a copy holding edits
   * or commits the head lacks, or standing past it, is left as it is. File contents of the head the
   * copy's partial clone lacks come first, in one call of `fetchContents`.
   */
  readonly followCopy: (
    host: string,
    head: string,
    fetchContents: (objects: ReadonlyArray<string>) => Effect.Effect<GitFetchResult>,
  ) => Effect.Effect<PlaceDraftAnswer, CrewIntegrationError>;
  /**
   * A builder's own tree takes in the head of its Draft's branch the fetch just brought
   * (`FETCH_HEAD`), under its landing lock: merged over the run's `landed` commits the Draft lacks,
   * a merge that clashes undone. A tree holding anything else is left as it is. File contents of
   * the head the tree's partial clone lacks come first, in one call of `fetchContents`.
   */
  readonly catchUpTree: (
    host: string,
    input: { readonly branch: string; readonly landed: ReadonlyArray<string> },
    fetchContents: (objects: ReadonlyArray<string>) => Effect.Effect<GitFetchResult>,
  ) => Effect.Effect<CatchUpAnswer, CrewIntegrationError>;
  /**
   * A tree whose merge of its Draft's new head did not reach the Draft goes back to where it stood,
   * under its landing lock, so it holds only its landings again; a tree that moved since stays.
   */
  readonly undoCatchUp: (
    host: string,
    moved: { readonly from: string; readonly head: string },
  ) => Effect.Effect<void, CrewIntegrationError>;
  /** A named integration branch pinned at a head containing every given commit on this host. */
  readonly pieceHead: (
    host: string,
    commits: ReadonlyArray<string>,
  ) => Effect.Effect<
    { readonly branch: string; readonly head: string } | null,
    CrewIntegrationError
  >;
  /**
   * The commit that landed the assignment on `base`, or on any branch but the copies' own where
   * there is no base or its branch is gone. A look Git cannot make fails; it is never "not there".
   */
  readonly landingEvidence: (
    host: string,
    assignment: string,
    base?: string | null,
  ) => Effect.Effect<string | null, CrewIntegrationError>;
  readonly dropLandingAnchor: (
    host: string,
    assignment: string,
  ) => Effect.Effect<void, CrewIntegrationError>;
  /**
   * `operation` names the merge commit's `Crew-Operation:` trailer; `base`, the branch the copy
   * takes in (its run's base), else your tree as it stands.
   */
  readonly mergeIn: (
    key: LaneKey,
    operation?: string,
    base?: string,
  ) => Effect.Effect<MergeOutcome, CrewIntegrationError>;
  readonly land: (input: LandInput) => Effect.Effect<LandOutcome, CrewIntegrationError>;
  /** Dispatch: record the lane's policed refs. */
  readonly snapshotRefs: (
    key: LaneKey,
  ) => Effect.Effect<Readonly<Record<string, string>>, CrewIntegrationError>;
  /**
   * Turn end: policed refs that changed since the snapshot and are not
   * explained; any parks the lane. `explained` are refs the engine wrote.
   */
  readonly police: (
    key: LaneKey,
    explained?: ReadonlyArray<string>,
  ) => Effect.Effect<ReadonlyArray<RefChange>, CrewIntegrationError>;
}

export class CrewIntegration extends Context.Service<CrewIntegration, CrewIntegrationService>()(
  "t3/zerops/crew/CrewIntegration",
) {}

/**
 * The commits a copy holds that your tree lacks and the engine did not make, from `git log`'s
 * `<sha> <committer email>` lines: every turn's save and merge-in is committed as the crew, so any
 * other is another branch's work that would go in with the piece.
 */
export const foreignCommits = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
  lines.flatMap((line) => {
    const [sha = "", committer = ""] = line.split(" ");
    return sha === "" || committer === CREW_GIT_IDENTITY.email ? [] : [sha];
  });

/**
 * The other crewmates' copies on the host, by the ref each stands on: two crews may name their
 * crewmate alike, so a copy is another's by its crew and handle both.
 */
export const otherLanesByRef = (
  own: Pick<CrewLaneRow, "crew" | "lane">,
  onHost: ReadonlyArray<CrewLaneRow>,
): ReadonlyMap<string, CrewLaneRow> =>
  new Map(
    onHost
      .filter((lane) => lane.crew !== own.crew || lane.lane !== own.lane)
      .map((lane) => [`refs/heads/${lane.branch}`, lane]),
  );

/** The refs a lane's turn has no business moving (CONCEPT §3.2 *Ref policing*). */
const POLICED_PREFIXES = ["refs/heads/", "refs/t3/crew/", "refs/t3/crew-state/", "refs/tags/"];

/** `git reset --keep`'s own words for files in its way: it changed nothing. */
const RESET_KEPT_FILES = /not uptodate\. Cannot merge|ntracked working tree file .* would be/u;

export const make = Effect.gen(function* () {
  const shell = yield* CrewShell;
  const store = yield* CrewStore;

  const landingLocks = new Map<string, Semaphore.Semaphore>();
  const landingLock = (host: string) => {
    const existing = landingLocks.get(host);
    if (existing !== undefined) return existing;
    const created = Semaphore.makeUnsafe(1);
    landingLocks.set(host, created);
    return created;
  };

  const run = (host: string, operation: string, body: string) =>
    runFields(shell, host, operation, body, INTEGRATION_SCRIPT_TIMEOUT);

  /**
   * Refuses a frozen, missing, dirty or foreign-tipped lane before any write.
   * A merge and a landing take the committed tree alone, so untracked files are left out.
   * The tip must be the recorded one, never one past it (`takeMovedTip`): a landing is the tree its
   * check ran on, and a merge-in that took a moved copy would leave the recorded tip, which its
   * check is asked for, behind the copy.
   */
  const laneReady = (row: CrewLaneRow): string =>
    `${laneStands(seatOfLane(row))} || { printf 'status\\tlane-missing\\n'; exit 0; }\n` +
    `tip=$(${git({ lane: seatOfLane(row) }, ["rev-parse", "HEAD"])}) || exit 1\n` +
    `[ "$tip" = ${shellQuote(row.recordedTip ?? "")} ] || { printf 'status\\tunknown-tip\\ntip\\t%s\\n' "$tip"; exit 0; }\n` +
    readStatus("changes", { lane: seatOfLane(row) }, "no") +
    `[ -z "$changes" ] || { printf 'status\\tuncommitted\\n'; exit 0; }\n`;

  const notReady = (
    status: string | undefined,
    out: ReadonlyArray<readonly [string, string]>,
  ): LaneNotReady | undefined =>
    status === "lane-missing"
      ? { _tag: "lane-missing" }
      : status === "uncommitted"
        ? { _tag: "uncommitted" }
        : status === "unknown-tip"
          ? { _tag: "unknown-tip", tip: field(out, "tip") ?? "" }
          : undefined;

  const mergeIn: CrewIntegrationService["mergeIn"] = (key, operation, base) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      if (row.frozenSince !== null) return { _tag: "frozen" } satisfies MergeOutcome;
      const lg = (args: ReadonlyArray<string | ShellVariable>) =>
        git({ lane: seatOfLane(row) }, args);
      const out = yield* run(
        row.host,
        "mergeIn",
        laneReady(row) +
          // The run's base, whatever branch your tree stands on meanwhile.
          `H=$(${git("integration", ["rev-parse", "--verify", `${base === undefined ? "HEAD" : `refs/heads/${base}`}^{commit}`])}) || exit 1\n` +
          `printf 'head\\t%s\\n' "$H"\n` +
          `${lg(["merge-base", H, "HEAD"])} >/dev/null || { printf 'status\\tunrelated\\n'; exit 0; }\n` +
          `if ${lg(["merge-base", "--is-ancestor", H, "HEAD"])}; then printf 'status\\tcurrent\\n'; exit 0; fi\n` +
          `${wayClear({ lane: seatOfLane(row) }, H, "merge")} || exit 1\n` +
          `if said=$(${lg(["merge", "-q", "--no-verify", "-m", operationMessage("Merge your tree", operation), H])} 2>&1); then\n` +
          `  printf 'status\\tmerged\\ntip\\t%s\\n' "$(${lg(["rev-parse", "HEAD"])})"\n` +
          `  ${lg(["diff", "--name-only", shellVariable("tip"), "HEAD", "--", ...LOCKFILES.map((name) => `:(glob)**/${name}`)])} | sed 's/^/lockfile\t/'\n` +
          `elif ${lg(["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null; then\n` +
          `  printf 'status\\tconflict\\n'\n` +
          `  ${lg(["diff", "--name-only", "--diff-filter=U"])} | sed 's/^/path\t/'\n` +
          `else\n` +
          `  printf '%s\\n' "$said" >&2; exit 1\n` +
          `fi\n`,
      );
      const status = field(out, "status");
      const refused = notReady(status, out);
      if (refused !== undefined) return refused;
      const head = field(out, "head") ?? "";
      switch (status) {
        case "unrelated":
          return { _tag: "unrelated", head } satisfies MergeOutcome;
        case "current":
          return { _tag: "current", head } satisfies MergeOutcome;
        case "conflict":
          return { _tag: "conflict", head, paths: fieldsOf(out, "path") } satisfies MergeOutcome;
        default: {
          const tip = field(out, "tip") ?? "";
          yield* store.updateLane(row.crew, row.lane, (lane) => ({ ...lane, recordedTip: tip }));
          return {
            _tag: "merged",
            head,
            tip,
            onto: row.recordedTip,
            lockfileChanged: fieldsOf(out, "lockfile").length > 0,
          } satisfies MergeOutcome;
        }
      }
    });

  /**
   * Where a landing with no base may have gone. A copy's own branch is left out: it is moved onto
   * its landing, and would name one that no other branch holds any more.
   */
  const ANY_BRANCH = ["HEAD", `--exclude=${CREW_LANE_BRANCH_PREFIX}*`, "--branches"];

  /** The first-parent commit of `revisions` whose trailer names `assignment`, as `landed-commit`. */
  const findLanding = (assignment: string, revisions: ReadonlyArray<string | ShellVariable>) =>
    `matches=$(${git("integration", [
      "log",
      "--first-parent",
      "--fixed-strings",
      `--grep=${ASSIGNMENT_TRAILER}: ${assignment}`,
      `--format=%H %(trailers:key=${ASSIGNMENT_TRAILER},valueonly,separator=%x20)`,
      ...revisions,
    ])}) || exit 1\n` +
    `printf '%s\\n' "$matches" | awk -v a=${shellQuote(assignment)} '{ for (i = 2; i <= NF; i++) if ($i == a) { print "landed-commit\\t" $1; exit } }'\n`;

  const landingAnchor = (assignment: string) => `refs/t3/crew/landing/${assignment}`;
  const dropLandingAnchor: CrewIntegrationService["dropLandingAnchor"] = (host, assignment) =>
    run(
      host,
      "land",
      `${git("integration", ["update-ref", "-d", landingAnchor(assignment)])}\n`,
    ).pipe(Effect.asVoid);

  const land: CrewIntegrationService["land"] = (input) =>
    Effect.flatMap(store.requireLane(input.crew, input.handle), (recorded) =>
      Semaphore.withPermits(landingLock(recorded.host), 1)(landUnderLock(input)),
    );

  /** The landing proper; the host's lock is held and the lane re-read under it. */
  const landUnderLock = (input: LandInput) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(input.crew, input.handle);
      if (row.frozenSince !== null) return { _tag: "frozen" } satisfies LandOutcome;
      const branch = `refs/heads/${laneBranch(seatOfLane(row))}`;
      // Into its base: the checked-out tree when it stands on it, else the base branch alone.
      const into =
        input.base === undefined
          ? `ref=HEAD\n`
          : `on=$(${git("integration", ["symbolic-ref", "-q", "HEAD"])}) || on=\n` +
            `ref=HEAD; [ "$on" = ${shellQuote(`refs/heads/${input.base}`)} ] || ref=${shellQuote(`refs/heads/${input.base}`)}\n`;
      const head =
        into + `H=$(${git("integration", ["rev-parse", "--verify"])} "$ref^{commit}") || exit 1\n`;
      // A landing carries the copy's own work alone (`foreignCommits`): read before it lands.
      const ahead = yield* run(
        row.host,
        "land",
        head +
          `${git("integration", ["log", "--format=commit\t%H %ce", branch, "--not", H])} 2>/dev/null || true\n`,
      );
      const foreign = foreignCommits(fieldsOf(ahead, "commit"));
      if (foreign.length > 0) return { _tag: "foreign", commits: foreign } satisfies LandOutcome;
      const anchor = landingAnchor(input.assignment);
      const message = landingMessage(input.title, row.lane, input.assignment);
      const out = yield* run(
        row.host,
        "land",
        EXCLUDE_LINE +
          head +
          `landed=$(${findLanding(input.assignment, input.base === undefined ? ANY_BRANCH : [H]).trimEnd()}) || exit 1\n` +
          `[ -z "$landed" ] || { printf '%s\\n' "$landed"; exit 0; }\n` +
          laneReady(row) +
          (input.checkedTip === undefined
            ? ""
            : `[ "$tip" = ${shellQuote(input.checkedTip)} ] || { printf 'status\\tunchecked\\ntip\\t%s\\n' "$tip"; exit 0; }\n`) +
          `ahead=$(${git("integration", ["rev-list", "--count", branch, "--not", H])}) || exit 1\n` +
          `[ "$ahead" != 0 ] && [ "$(${git("integration", ["rev-parse", `${branch}^{tree}`])})" != "$(${git("integration", ["rev-parse"])} "$H^{tree}")" ] || { printf 'status\\tnothing\\n'; exit 0; }\n` +
          `${git("integration", ["merge-base", "--is-ancestor", H, branch])} || { printf 'status\\thead-moved\\nhead\\t%s\\n' "$H"; exit 0; }\n` +
          `errors=$(mktemp) || exit 1\n` +
          `trap 'rm -f "$errors"' EXIT\n` +
          `if S=$(${git("integration", ["commit-tree", `${branch}^{tree}`, "-p", H, "-m", message])} 2>"$errors") &&\n` +
          `  ${git("integration", ["update-ref", anchor, S])} 2>>"$errors" &&\n` +
          `  { if [ "$ref" = HEAD ]; then ${wayClear("integration", S)} 2>>"$errors" && ${git("integration", ["merge", "--ff-only", "-q", S])} >/dev/null 2>>"$errors"; else ${git("integration", ["update-ref"])} "$ref" "$S" "$H" 2>>"$errors"; fi; }; then\n` +
          `  ${git("integration", ["update-ref", "-d", anchor])}\n` +
          `  ${git({ lane: seatOfLane(row) }, ["reset", "-q", "--keep", S])} || exit 1\n` +
          `  printf 'status\\tlanded\\ncommit\\t%s\\n' "$S"\n` +
          `else\n` +
          `  ${git("integration", ["update-ref", "-d", anchor])} 2>/dev/null\n` +
          `  printf 'status\\trefused\\n'\n` +
          `  sed 's/^/stderr\t/' "$errors"\n` +
          `fi\n`,
      );
      const landed = field(out, "landed-commit");
      if (landed !== undefined) {
        yield* dropLandingAnchor(row.host, input.assignment);
        return { _tag: "already-landed", commit: landed } satisfies LandOutcome;
      }
      const status = field(out, "status");
      const refused = notReady(status, out);
      if (refused !== undefined) return refused;
      switch (status) {
        case "nothing":
          return { _tag: "nothing" } satisfies LandOutcome;
        case "head-moved":
          return { _tag: "head-moved", head: field(out, "head") ?? "" } satisfies LandOutcome;
        case "unchecked":
          return { _tag: "unchecked", tip: field(out, "tip") ?? "" } satisfies LandOutcome;
        case "refused":
          return {
            _tag: "refused",
            refusal: classifyLandingRefusal(fieldsOf(out, "stderr").join("\n")),
          } satisfies LandOutcome;
        default: {
          const commit = field(out, "commit") ?? "";
          yield* store.updateLane(row.crew, row.lane, (lane) => ({
            ...lane,
            recordedTip: commit,
            lastLanding: commit,
          }));
          return { _tag: "landed", commit } satisfies LandOutcome;
        }
      }
    });

  const readPoliced = (row: CrewLaneRow) =>
    run(
      row.host,
      "police",
      `integration=$(${git("integration", ["symbolic-ref", "-q", "HEAD"])}) || integration=\n` +
        `${git("integration", ["for-each-ref", "--format=%(refname) %(objectname)", ...POLICED_PREFIXES])} |\n` +
        `  while read -r ref sha; do\n` +
        `    [ "$ref" = "$integration" ] || [ "$ref" = ${shellQuote(`refs/heads/${laneBranch(seatOfLane(row))}`)} ] || printf 'ref\\t%s %s\\n' "$ref" "$sha"\n` +
        `  done\n`,
    ).pipe(
      Effect.map((out) =>
        Object.fromEntries(
          fieldsOf(out, "ref").map((value) => {
            const space = value.lastIndexOf(" ");
            return [value.slice(0, space), value.slice(space + 1)] as const;
          }),
        ),
      ),
    );

  const snapshotRefs: CrewIntegrationService["snapshotRefs"] = (key) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      const refs = yield* readPoliced(row);
      yield* store.updateLane(row.crew, row.lane, (lane) => ({ ...lane, refSnapshot: refs }));
      return refs;
    });

  const police: CrewIntegrationService["police"] = (key, explained = []) =>
    Effect.gen(function* () {
      const row = yield* store.requireLane(key.crew, key.handle);
      const before = row.refSnapshot ?? {};
      const after = yield* readPoliced(row);
      const otherLanes = otherLanesByRef(row, yield* store.lanesOnHost(row.host));
      const explainedByRecord = (ref: string, sha: string | null) => {
        const lane = otherLanes.get(ref);
        return (
          lane !== undefined &&
          sha !== null &&
          (sha === lane.recordedTip || sha === lane.lastLanding)
        );
      };
      const changes = [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .sort()
        .map((ref): RefChange => ({ ref, before: before[ref] ?? null, after: after[ref] ?? null }))
        .filter(
          (change) =>
            change.before !== change.after &&
            !explained.includes(change.ref) &&
            !explainedByRecord(change.ref, change.after),
        );
      return changes;
    });

  const landingEvidence: CrewIntegrationService["landingEvidence"] = (host, assignment, base) =>
    run(
      host,
      "landingEvidence",
      base === undefined || base === null
        ? findLanding(assignment, ANY_BRANCH)
        : `ref=${shellQuote(`refs/heads/${base}`)}\n` +
            // Only this read tells a branch that is gone (nothing said) from a broken one (a warning).
            `seen=$(${git("integration", ["for-each-ref", "--format=%(refname)", shellVariable("ref")])} 2>&1) || { printf '%s\\n' "$seen" >&2; exit 1; }\n` +
            // The pattern also lists the branches under it (`piece/next`), which are not it.
            `seen=$(printf '%s\\n' "$seen" | while IFS= read -r line; do case "$line" in (*"$ref"/*) ;; (*) printf '%s\\n' "$line" ;; esac; done)\n` +
            `[ -z "$seen" ] || [ "$seen" = "$ref" ] || { printf '%s\\n' "$seen" >&2; exit 1; }\n` +
            `if [ -n "$seen" ]; then\n${findLanding(assignment, [shellVariable("ref")])}else\n${findLanding(assignment, ANY_BRANCH)}fi\n`,
    ).pipe(Effect.map((out) => field(out, "landed-commit") ?? null));

  const pieceHead: CrewIntegrationService["pieceHead"] = (host, commits) =>
    run(
      host,
      "pieceHead",
      `ref=$(${git("integration", ["symbolic-ref", "-q", "HEAD"])}) || { status=$?; [ "$status" -eq 1 ] && exit 0; exit "$status"; }\n` +
        `H=$(${git("integration", ["rev-parse", "--verify", shellVariable("ref")])}) || exit 1\n` +
        `for commit in ${commits.map(shellQuote).join(" ")}; do\n` +
        `  ${git("integration", ["merge-base", "--is-ancestor", shellVariable("commit"), H])} || { status=$?; [ "$status" -eq 1 ] && exit 0; exit "$status"; }\n` +
        `done\n` +
        `printf 'branch\\t%s\\nhead\\t%s\\n' "\${ref#refs/heads/}" "$H"\n`,
    ).pipe(
      Effect.map((out) => {
        const branch = field(out, "branch");
        const head = field(out, "head");
        return branch && head ? { branch, head } : null;
      }),
    );
  const treeBranch: CrewIntegrationService["treeBranch"] = (host, onRun) => {
    const local = `refs/heads/${MAIN_BRANCH}`;
    const origin = `refs/remotes/origin/${MAIN_BRANCH}`;
    const keep = `{ printf 'branch\\t%s\\n' "$branch"; exit 0; }`;
    // Git switching onto contents the tree lacks deletes files before it finds them missing.
    const switchTo = (ref: string, args: ReadonlyArray<string>) =>
      `  if [ "$(${git("integration", ["rev-parse", "HEAD^{tree}"])})" != "$(${git("integration", ["rev-parse", `${ref}^{tree}`])})" ] && ${git("integration", ["rev-list", "--objects", "--missing=print", `${ref}^{tree}`])} | grep -q '^?'; then ${keep}; fi\n` +
      `  { ${wayClear("integration", ref)}; } >/dev/null 2>&1 || ${keep}\n` +
      `  ${git("integration", ["switch", "-q", ...args])} >/dev/null 2>&1 || ${keep}\n`;
    const toMain =
      SETTLED_SCRIPT +
      `[ "$settled" = yes ] || ${keep}\n` +
      `if ${git("integration", ["rev-parse", "-q", "--verify", local])} >/dev/null; then\n` +
      switchTo(local, [MAIN_BRANCH]) +
      `else\n` +
      switchTo(origin, ["-c", MAIN_BRANCH, origin]) +
      `fi\n` +
      `branch=${MAIN_BRANCH}\n`;
    // A local branch of the Draft's name moves to the origin's head only as a fast-forward.
    const toDraft = (draft: string) => {
      const ownDraft = `refs/heads/${draft}`;
      const originDraft = `refs/remotes/origin/${draft}`;
      return (
        SETTLED_SCRIPT +
        `[ "$settled" = yes ] || ${keep}\n` +
        `${git("integration", ["rev-parse", "-q", "--verify", `${originDraft}^{commit}`])} >/dev/null || ${keep}\n` +
        `if ${git("integration", ["rev-parse", "-q", "--verify", ownDraft])} >/dev/null; then\n` +
        `  ${git("integration", ["merge-base", "--is-ancestor", ownDraft, originDraft])} || ${keep}\n` +
        `fi\n` +
        switchTo(originDraft, ["-C", draft, originDraft]) +
        `branch=${shellQuote(draft)}\n`
      );
    };
    return Semaphore.withPermits(
      landingLock(host),
      1,
    )(
      run(
        host,
        "treeBranch",
        `ref=$(${git("integration", ["symbolic-ref", "-q", "HEAD"])}) || { status=$?; [ "$status" -eq 1 ] && exit 0; exit "$status"; }\n` +
          `branch="\${ref#refs/heads/}"\n` +
          (onRun.kind === "main"
            ? `if [ "$branch" != ${MAIN_BRANCH} ]; then\n${toMain}fi\n`
            : `if [ "$branch" != ${shellQuote(onRun.branch)} ]; then\n${toDraft(onRun.branch)}fi\n`) +
          `printf 'branch\\t%s\\n' "$branch"\n`,
      ).pipe(Effect.map((out) => field(out, "branch") ?? null)),
    );
  };

  const originHead: CrewIntegrationService["originHead"] = (host, branch) =>
    run(
      host,
      "originHead",
      `D=$(${git("integration", ["rev-parse", "-q", "--verify", `refs/remotes/origin/${branch}^{commit}`])}) || exit 0\n` +
        `printf 'head\\t%s\\n' "$D"\n`,
    ).pipe(Effect.map((out) => field(out, "head") ?? null));

  const readTree = (host: string, head: string) => {
    const listed = (name: string, args: ReadonlyArray<string>) =>
      `out=$(${git("integration", args)}) || exit 1\n` +
      `[ -z "$out" ] || printf '%s\\n' "$out" | sed 's/^/${name}\t/'\n`;
    return run(
      host,
      "readTree",
      `T=$(${git("integration", ["rev-parse", "--verify", "HEAD^{commit}"])}) || exit 1\n` +
        `printf 'tree\\t%s\\n' "$T"\n` +
        `${git("integration", ["cat-file", "-e", `${head}^{commit}`])} 2>/dev/null || { printf 'head\\tmissing\\n'; exit 0; }\n` +
        readStatus("out", "integration", "no") +
        `[ -z "$out" ] || printf 'dirty\\tyes\\n'\n` +
        `if ${git("integration", ["merge-base", "--is-ancestor", head, shellVariable("T")])}; then printf 'contains\\tyes\\n'; else status=$?; [ "$status" -eq 1 ] || exit "$status"; fi\n` +
        listed("outside", ["rev-list", "--max-count=1", "HEAD", "--not", head]) +
        listed("unsaved", ["rev-list", "HEAD", "--not", head, "--remotes=origin"]),
    ).pipe(
      Effect.map((out): Exclude<TreeRead, { readonly kind: "classic" }> => {
        const tree = field(out, "tree") ?? "";
        if (field(out, "head") === "missing")
          return { kind: "pool", fetched: false, detail: `Its branch does not hold ${head}.` };
        return {
          kind: "pool",
          fetched: true,
          tree,
          dirty: field(out, "dirty") === "yes",
          contains: field(out, "contains") === "yes",
          outside: fieldsOf(out, "outside"),
          unsaved: fieldsOf(out, "unsaved"),
        };
      }),
    );
  };

  /**
   * Moves a tree from the commit it was read at to `head`. A pool's tree is a blobless partial
   * clone, and Git checking out contents it lacks first deletes the files `head` drops and only
   * then fetches the rest, so a fetch that fails leaves the tree half moved; and the crew's own
   * ssh session reaches no HQ origin (`zeropsio/zcp:docs/spec-mate.md`: a dev service's git
   * reaches HQ only through a relayed call). The move therefore runs with lazy fetching off, as
   * every crew script does, and only once `head`'s tree lacks nothing; otherwise it names what is
   * missing and changes nothing.
   */
  const moveTree = (
    host: string,
    from: string,
    head: string,
    args: ReadonlyArray<string>,
  ): Effect.Effect<TreeMove, CrewIntegrationError> =>
    shell
      .run(
        host,
        script(
          `[ "$(${git("integration", ["rev-parse", "HEAD"])})" = ${shellQuote(from)} ] || { echo 'the tree moved meanwhile' >&2; exit 1; }\n` +
            `objects=$(mktemp) || exit 1\n` +
            `trap 'rm -f "$objects"' EXIT\n` +
            `${git("integration", ["rev-list", "--objects", "--missing=print", `${head}^{tree}`])} >"$objects" || exit 1\n` +
            `if grep -q '^?' "$objects"; then sed -n 's/^?/lacking\t/p' "$objects"; exit 0; fi\n` +
            `if out=$( ${wayClear("integration", head)} 2>&1); then\n` +
            `  printf 'moving\\tyes\\n'\n` +
            `  if out=$(${git("integration", args)} 2>&1); then printf 'moved\\tyes\\n'; exit 0; fi\n` +
            `fi\n` +
            `printf '%s\\n' "$out" | sed 's/^/stderr\t/'\n`,
        ),
        { timeout: INTEGRATION_SCRIPT_TIMEOUT },
      )
      .pipe(
        Effect.flatMap((ran): Effect.Effect<TreeMove, CrewIntegrationError> => {
          const out = fields(ran.stdout);
          // Git was moving it when it stopped: the tree goes back to `from`. Before that nothing was written.
          const stopped = (detail: string) => {
            const failed = Effect.fail(new CrewGitError({ host, operation: "moveTree", detail }));
            return field(out, "moving") === "yes"
              ? Effect.andThen(restoreTree(host, from, head), failed)
              : failed;
          };
          if (ran.code !== 0) return stopped(ran.stderr.trim() || `exit ${ran.code}`);
          if (field(out, "moved") === "yes") return Effect.succeed({ kind: "moved" });
          const lacking = fieldsOf(out, "lacking");
          if (lacking.length > 0) return Effect.succeed({ kind: "lacking", objects: lacking });
          const said = fieldsOf(out, "stderr").join("\n");
          const refusal = classifyLandingRefusal(said);
          if (
            refusal.kind === "dirty" ||
            refusal.kind === "untracked" ||
            RESET_KEPT_FILES.test(said)
          )
            return Effect.succeed({ kind: "kept" });
          // Another git holds the index: it wrote nothing, and the tree is that git's to write.
          return refusal.kind === "index-lock"
            ? Effect.fail(new CrewGitError({ host, operation: "moveTree", detail: said }))
            : stopped(said);
        }),
      );

  /** A stopped move's paths back at `from`, whatever stopped Git. */
  const restoreTree = (host: string, from: string, head: string) =>
    run(
      host,
      "moveTree",
      `[ "$(${git("integration", ["rev-parse", "HEAD"])})" = ${shellQuote(from)} ] || exit 0\n` +
        putTreeBack(from, head),
    );

  /**
   * A tree read at `from` moved to `head` as its step decided (`placed`): fast-forwarded, or reset
   * keeping the edits Git can keep. File contents of `head` it lacks come first, in one call of
   * `fetchContents`; their refusal is `refused`'s answer.
   */
  const bringTree = (
    host: string,
    from: string,
    head: string,
    placed: { readonly kind: "fast-forwarded" | "reset" },
    fetchContents: (objects: ReadonlyArray<string>) => Effect.Effect<GitFetchResult>,
    refused: (detail: string) => PlaceDraftAnswer,
  ) =>
    Effect.gen(function* () {
      const moveOnce = () =>
        moveTree(
          host,
          from,
          head,
          placed.kind === "reset"
            ? ["reset", "-q", "--keep", head]
            : ["merge", "-q", "--ff-only", head],
        );
      let move = yield* moveOnce();
      if (move.kind === "lacking") {
        const fetched = yield* fetchContents(move.objects);
        if (fetched.outcome === "refused") return refused(fetched.detail);
        move = yield* moveOnce();
      }
      return decideDraft("move", { placed, move });
    });

  const placeTree: CrewIntegrationService["placeTree"] = (host, { draft, landed }, fetchContents) =>
    Semaphore.withPermits(
      landingLock(host),
      1,
    )(
      Effect.gen(function* () {
        const read = yield* readTree(host, draft.head);
        const placed = decideDraft("place", { draft, landed, read });
        if (placed.kind !== "fast-forwarded" && placed.kind !== "reset") return placed;
        if (read.kind !== "pool" || !read.fetched) return placed;
        const kind = placed.kind;
        return yield* bringTree(host, read.tree, draft.head, { kind }, fetchContents, (detail) =>
          decideDraft("place", {
            draft,
            landed,
            read: { kind: "pool", fetched: false, detail },
          }),
        );
      }),
    );

  const mainTree: CrewIntegrationService["mainTree"] = (host, head, fetchContents) =>
    Semaphore.withPermits(
      landingLock(host),
      1,
    )(
      Effect.gen(function* () {
        const read = yield* readTree(host, head);
        const placed = decideDraft("main", { head, read });
        if (placed.kind !== "fast-forwarded" && placed.kind !== "reset") return placed;
        if (!read.fetched) return placed;
        const kind = placed.kind;
        return yield* bringTree(host, read.tree, head, { kind }, fetchContents, (detail) =>
          decideDraft("main", { head, read: { kind: "pool", fetched: false, detail } }),
        );
      }),
    );

  const followCopy: CrewIntegrationService["followCopy"] = (host, head, fetchContents) =>
    Semaphore.withPermits(
      landingLock(host),
      1,
    )(
      Effect.gen(function* () {
        const read = yield* readTree(host, head);
        const decided = decideDraft("copy", read);
        if (decided.kind !== "fast-forwarded" || !read.fetched) return decided;
        const moveOnce = () => moveTree(host, read.tree, head, ["merge", "-q", "--ff-only", head]);
        let move = yield* moveOnce();
        if (move.kind === "lacking") {
          const fetched = yield* fetchContents(move.objects);
          if (fetched.outcome === "refused") {
            return decideDraft("copy", { kind: "pool", fetched: false, detail: fetched.detail });
          }
          move = yield* moveOnce();
        }
        return decideDraft("move", { placed: { kind: "fast-forwarded" }, move });
      }),
    );

  /**
   * Merges `head` into a tree read at `from`, once the tree holds every file of `head` (lazy
   * fetching is off, as in every crew script); a merge that clashes is aborted, so the tree stands
   * at `from` again, and names the clashing paths.
   */
  const mergeTree = (
    host: string,
    from: string,
    head: string,
    message: string,
  ): Effect.Effect<TreeMerge, CrewIntegrationError> =>
    run(
      host,
      "mergeTree",
      `[ "$(${git("integration", ["rev-parse", "HEAD"])})" = ${shellQuote(from)} ] || { echo 'the tree moved meanwhile' >&2; exit 1; }\n` +
        `objects=$(mktemp) || exit 1\n` +
        `trap 'rm -f "$objects"' EXIT\n` +
        `${git("integration", ["rev-list", "--objects", "--missing=print", `${head}^{tree}`])} >"$objects" || exit 1\n` +
        `if grep -q '^?' "$objects"; then sed -n 's/^?/lacking\t/p' "$objects"; exit 0; fi\n` +
        `if out=$({ ${wayClear("integration", head, "merge")} && ${git("integration", ["merge", "-q", "--no-verify", "--no-edit", "-m", message, head])}; } 2>&1); then\n` +
        `  printf 'merged\\t%s\\n' "$(${git("integration", ["rev-parse", "HEAD"])})"; exit 0\n` +
        `fi\n` +
        `if ${git("integration", ["rev-parse", "-q", "--verify", "MERGE_HEAD"])} >/dev/null; then\n` +
        `  ${git("integration", ["diff", "--name-only", "--diff-filter=U"])} | sed 's/^/path\t/'\n` +
        `  ${git("integration", ["merge", "--abort"])} || exit 1\n` +
        `  printf 'clashes\\tyes\\n'; exit 0\n` +
        `fi\n` +
        `printf '%s\\n' "$out" | sed 's/^/stderr\t/'\n`,
    ).pipe(
      Effect.flatMap((out): Effect.Effect<TreeMerge, CrewIntegrationError> => {
        const merged = field(out, "merged");
        if (merged !== undefined) return Effect.succeed({ kind: "merged", from, head: merged });
        const lacking = fieldsOf(out, "lacking");
        if (lacking.length > 0) return Effect.succeed({ kind: "lacking", objects: lacking });
        if (field(out, "clashes") === "yes") {
          return Effect.succeed({ kind: "clashes", paths: fieldsOf(out, "path") });
        }
        const said = fieldsOf(out, "stderr").join("\n");
        const refusal = classifyLandingRefusal(said);
        return refusal.kind === "dirty" || refusal.kind === "untracked"
          ? Effect.succeed({ kind: "kept" })
          : Effect.fail(new CrewGitError({ host, operation: "mergeTree", detail: said }));
      }),
    );

  const catchUpTree: CrewIntegrationService["catchUpTree"] = (
    host,
    { branch, landed },
    fetchContents,
  ) =>
    Semaphore.withPermits(
      landingLock(host),
      1,
    )(
      Effect.gen(function* () {
        const refused = (detail: string): CatchUpAnswer => ({ kind: "fetch-refused", detail });
        const fetched = yield* run(
          host,
          "catchUpTree",
          `D=$(${git("integration", ["rev-parse", "-q", "--verify", "FETCH_HEAD^{commit}"])}) || exit 0\n` +
            `printf 'draft\\t%s\\n' "$D"\n`,
        );
        const head = field(fetched, "draft");
        if (head === undefined) return refused(`Its branch ${branch} did not arrive.`);
        const read = yield* readTree(host, head);
        const decided = decideDraft("catch-up", { read, landed });
        if (decided.kind !== "merge") return decided;
        if (!read.fetched) return refused(read.detail);
        const message = `Merge ${branch}`;
        let merged = yield* mergeTree(host, read.tree, head, message);
        if (merged.kind === "lacking") {
          const contents = yield* fetchContents(merged.objects);
          if (contents.outcome === "refused") return refused(contents.detail);
          merged = yield* mergeTree(host, read.tree, head, message);
        }
        return decideDraft("merge", merged);
      }),
    );

  const undoCatchUp: CrewIntegrationService["undoCatchUp"] = (host, { from, head }) =>
    Semaphore.withPermits(
      landingLock(host),
      1,
    )(
      run(
        host,
        "undoCatchUp",
        `[ "$(${git("integration", ["rev-parse", "HEAD"])})" = ${shellQuote(head)} ] || exit 0\n` +
          `${wayClear("integration", from)} && ${git("integration", ["reset", "-q", "--keep", from])}\n`,
      ).pipe(Effect.asVoid),
    );

  return CrewIntegration.of({
    pieceHead,
    treeBranch,
    originHead,
    placeTree,
    mainTree,
    followCopy,
    catchUpTree,
    undoCatchUp,
    landingEvidence,
    dropLandingAnchor,
    mergeIn,
    land,
    snapshotRefs,
    police,
  });
});

export const layer = Layer.effect(CrewIntegration, make);
