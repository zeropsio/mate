/**
 * What the Git page says, from what HQ has answered (SPEC §5.3): every application the person may
 * read the changes of (`read_change`), its repositories as HQ lists them and the changes open on
 * each, as HQ's stream says them (`gitOverview`).
 *
 * Held readable applications stand while other reads are pending. Pending, refused and failed
 * reads each have a visible state; a failed read stands beside whatever else was read.
 */
import {
  gitOverview,
  gitOverviewGroups,
  gitOverviewView,
  type CodeStanding,
  type FlowPullRequest,
  type GitOverviewApp,
  type GitRepositoryFacts,
} from "@t3tools/client-runtime/zerops";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import type { GitSearch } from "~/routes/git";
import { githubName, hostWords } from "./gitMirror.logic";

/** The remote or followed repository's host and path, if HQ has named one. */
export function repositoryWhere(facts: GitRepositoryFacts | undefined): string | undefined {
  if (facts === undefined) return undefined;
  const address = facts.remote?.url ?? facts.follows;
  if (address === undefined) return "Only in Mate";
  const path =
    githubName(address) ??
    new URL(address).pathname.replace(/^\/+|\/+$/gu, "").replace(/\.git$/u, "");
  return `${facts.remote == null ? "Follows " : ""}${hostWords(address)} ${path}`;
}

/** One application, as the page asks about it. */
export interface GitPageApp {
  readonly appId: string;
  readonly name: string;
  /** Whether HQ offers the person its changes (`useChangeOffers`); `undefined` while unsaid. */
  readonly read: boolean | undefined;
  readonly readReason?: string | undefined;
  /** The changes open on it a push reached, as HQ's stream says them; `undefined` until told. */
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  /** Its repositories, as HQ last listed them with its releases; `undefined` until it answered. */
  readonly repositories: ReadonlyArray<{ readonly name: string } & GitRepositoryFacts> | undefined;
  /** Why HQ's last read of its repositories did not answer, beside what it read before. */
  readonly failure: string | undefined;
}

export type GitPageState =
  | { readonly kind: "unread"; readonly failure: string | null }
  | { readonly kind: "refused"; readonly reason: string }
  | {
      readonly kind: "read";
      readonly apps: ReadonlyArray<GitOverviewApp>;
      readonly failure: string | null;
      readonly reading?: boolean;
      readonly refusals?: ReadonlyArray<{
        readonly appId: string;
        readonly name: string;
        readonly reason: string;
      }>;
    };

export function gitPageOverview(
  state: GitPageState,
  search: GitSearch,
  standingOf: (appId: string) => CodeStanding,
  questions: ReadonlyArray<{ readonly appId: string; readonly appName: string }>,
) {
  const tab = search.tab ?? "all";
  const filter = search.filter ?? "";
  const overview = gitOverviewGroups(
    state.kind === "read" ? state.apps : [],
    standingOf,
    questions,
  );
  const shown = gitOverviewView(overview, tab, filter, state.kind === "read" ? state.refusals : []);
  const failure = state.kind === "refused" ? null : state.failure;
  const reading =
    (state.kind === "unread" && failure === null) ||
    (state.kind === "read" && state.reading === true);
  const nothing =
    shown.waiting.length + shown.projects.length + shown.kept.length + shown.refusals.length === 0;
  const needle = filter.trim();
  let empty: "organization" | "filter" | "open" | "kept" | null = null;
  if (nothing && !reading && failure === null && state.kind !== "refused") {
    if (state.kind === "read" && overview.projects === 0 && shown.refusalCount === 0) {
      empty = "organization";
    } else if (needle !== "") {
      empty = "filter";
    } else if (tab !== "all") {
      empty = tab;
    }
  }
  return { tab, filter, needle, overview, shown, failure, reading, empty };
}

export function gitPageState(input: {
  readonly now?: number | undefined;
  /** The organization's applications are known: HQ's structure has answered. */
  readonly appsKnown: boolean;
  /** Why the structure, permission facts or changes could not be read. */
  readonly failure?: string | undefined;
  readonly apps: ReadonlyArray<GitPageApp>;
  /** A Mate's name by its project. */
  readonly mateName: (projectId: string) => string | undefined;
}): GitPageState {
  // Only the applications the page lists: why another was not read is not its to say.
  if (!input.appsKnown) return { kind: "unread", failure: input.failure ?? null };
  const refusals = input.apps.flatMap((app) =>
    app.read === false && app.readReason !== undefined
      ? [{ appId: app.appId, name: app.name, reason: app.readReason }]
      : [],
  );
  const seen = input.apps.filter((app) => app.read === true);
  const reasons = new Set([
    ...(input.failure === undefined ? [] : [input.failure]),
    ...input.apps.flatMap((app) =>
      app.read === false || app.failure === undefined ? [] : [`${app.name}: ${app.failure}`],
    ),
  ]);
  const failure = reasons.size === 0 ? null : [...reasons].join(" ");
  const waiting =
    input.apps.some((app) => app.read === undefined) ||
    seen.some(
      (app) =>
        app.failure === undefined && (app.changes === undefined || app.repositories === undefined),
    );
  const read = seen.flatMap((app) =>
    app.repositories === undefined
      ? []
      : [
          {
            appId: app.appId,
            name: app.name,
            repositories: app.repositories,
            changes: app.changes ?? [],
            coverage:
              app.changes === undefined
                ? ("unread" as const)
                : app.failure !== undefined || input.failure !== undefined
                  ? ("failed" as const)
                  : ("complete" as const),
          },
        ],
  );
  // Nothing read, and something failed: why, never an empty page.
  if (read.length === 0 && (waiting || failure !== null)) return { kind: "unread", failure };
  if (input.apps.length > 0 && seen.length === 0)
    return {
      kind: "refused",
      reason:
        refusals.length > 0
          ? [...new Set(refusals.map(({ reason }) => reason))].join(" ")
          : hqRefusalWords({ code: "forbidden", reason: "changes_not_seen" }),
    };
  return {
    kind: "read",
    apps: gitOverview({ apps: read, mateName: input.mateName, now: input.now }),
    failure,
    ...(waiting ? { reading: true } : {}),
    ...(refusals.length > 0 ? { refusals } : {}),
  };
}
