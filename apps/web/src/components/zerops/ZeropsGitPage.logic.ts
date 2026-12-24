/**
 * What the Git page says, from what HQ has answered (SPEC §5.3): every application the person may
 * read the changes of (`read_change`), its repositories as HQ lists them and the changes open on
 * each, as HQ's stream says them (`gitOverview`).
 *
 * Held readable applications stand while other reads are pending. Pending, refused and failed
 * reads each have a visible state; a failed read stands beside whatever else was read.
 */
import type { HqAppFailure } from "@t3tools/client-runtime/data";
import type { OrganizationRepositoriesRead } from "@t3tools/client-runtime/data/projections/project";
import {
  gitOverview,
  gitOverviewGroups,
  gitOverviewView,
  type CodeStanding,
  type FlowPullRequest,
  type GitOverviewApp,
  type GitRepositoryFacts,
} from "@t3tools/client-runtime/zerops";
import { couldntRead, hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import type { GitSearch } from "~/components/zerops/gitBrowser/gitSearch";
import { githubName, hostWords } from "@t3tools/client-runtime/zerops/repoState";

/** The host and path of the repository's remote, or of the one its code was brought in from once: later pushes there reach Mate only when a Mate brings them in. */
export function repositoryWhere(facts: GitRepositoryFacts | undefined): string | undefined {
  if (facts === undefined) return undefined;
  const address = facts.remote?.url ?? facts.follows;
  if (address === undefined) return "Only in Mate";
  const path =
    githubName(address) ??
    new URL(address).pathname.replace(/^\/+|\/+$/gu, "").replace(/\.git$/u, "");
  return `${facts.remote == null ? "Brought in from " : ""}${hostWords(address)} ${path}`;
}

/** One application, as the page asks about it. */
export interface GitPageApp {
  readonly appId: string;
  readonly name: string;
  /** Whether HQ offers the person its changes; `undefined` until the structure lists it. */
  readonly read: boolean | undefined;
  readonly readReason?: string | undefined;
  /** The changes open on it a push reached, as HQ's stream says them; `undefined` until told. */
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  /** Its repositories, as HQ last listed them with its releases; `undefined` until it answered. */
  readonly repositories: ReadonlyArray<{ readonly name: string } & GitRepositoryFacts> | undefined;
  readonly failure: HqAppFailure | undefined;
}

/** Why an application's repositories could not be read: none of this person's, or a failed read. */
interface RepositoriesFailure {
  readonly kind: "denied" | "failed";
  readonly code?: string;
  readonly message: string;
}

/**
 * An application's repositories: as its own detail says them where the page is open on it
 * (`selected`), else as HQ's one list does. One missing from the whole list is not this person's to
 * see; of the selected one its own detail alone says why it could not be read.
 */
export function gitPageRepositories<Repositories>(input: {
  readonly appId: string;
  readonly selected: boolean;
  readonly detail: {
    readonly repositories: Repositories | undefined;
    readonly failure: RepositoriesFailure | undefined;
  };
  readonly list: OrganizationRepositoriesRead;
}) {
  const { appId, selected, detail, list } = input;
  const repositories = detail.repositories ?? list.apps[appId];
  const failure: RepositoriesFailure | undefined =
    detail.failure ??
    (selected
      ? undefined
      : list.failure !== null
        ? { kind: "failed", message: list.failure }
        : list.complete && repositories === undefined
          ? { kind: "denied", message: "" }
          : undefined);
  return { repositories, failure };
}

export type GitPageState = { readonly deniedAppIds?: ReadonlySet<string> } & (
  | { readonly kind: "unread"; readonly failure: string | null; readonly reading?: boolean }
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
    }
);

export function gitPageOverview(
  state: GitPageState,
  search: GitSearch,
  standingOf: (appId: string) => CodeStanding,
  questions: ReadonlyArray<{ readonly appId: string; readonly appName: string }>,
) {
  const tab: "all" | "open" | "kept" = search.tab ?? "all";
  const filter = search.filter ?? "";
  const overview = gitOverviewGroups(
    state.kind === "read" ? state.apps : [],
    standingOf,
    questions.filter(({ appId }) => !state.deniedAppIds?.has(appId)),
  );
  const shown = gitOverviewView(overview, tab, filter, state.kind === "read" ? state.refusals : []);
  const failure = state.kind === "refused" ? null : state.failure;
  const reading =
    state.kind !== "refused" && (state.reading ?? (state.kind === "unread" && failure === null));
  const lists = [shown.waiting, shown.projects, shown.kept];
  const nothing = lists.every((groups) => groups.length === 0) && shown.refusals.length === 0;
  const showingLastReadList =
    failure !== null && lists.some((groups) => groups.some(({ listed }) => listed));
  const needle = filter.trim();
  let empty: "organization" | "filter" | "all" | "open" | "kept" | null = null;
  if (nothing && !reading && state.kind !== "refused") {
    if (failure === null && overview.projects === 0 && shown.refusalCount === 0) {
      empty = "organization";
    } else if (needle !== "") {
      empty = "filter";
    } else {
      empty = tab;
    }
  }
  return { tab, filter, needle, overview, shown, failure, reading, empty, showingLastReadList };
}

export function gitPageState(input: {
  /** The organization's applications are known: HQ's structure has answered. */
  readonly appsKnown: boolean;
  /** Why the structure or permission facts could not be read, in the web's words. */
  readonly failure?: string | undefined;
  readonly apps: ReadonlyArray<GitPageApp>;
  /** A Mate's name by its project. */
  readonly mateName: (projectId: string) => string | undefined;
}): GitPageState {
  const deniedAppIds = new Set(
    input.apps.flatMap((app) => (app.failure?.kind === "denied" ? [app.appId] : [])),
  );
  const visibility = deniedAppIds.size === 0 ? {} : { deniedAppIds };
  if (!input.appsKnown) return { kind: "unread", failure: input.failure ?? null, ...visibility };
  const apps = input.apps.filter((app) => !deniedAppIds.has(app.appId));
  const refusals = apps.flatMap((app) =>
    app.read === false && app.readReason !== undefined
      ? [{ appId: app.appId, name: app.name, reason: app.readReason }]
      : [],
  );
  const seen = apps.filter((app) => app.read === true);
  const reasons = input.failure === undefined ? [] : [input.failure];
  if (apps.some((app) => app.read !== false && app.failure?.kind === "failed")) {
    reasons.push(couldntRead("repositories and changes"));
  }
  const failure = reasons.length === 0 ? null : reasons.join(" ");
  const waiting = apps.some(
    (app) =>
      app.failure === undefined &&
      (app.read === undefined ||
        (app.read && (app.changes === undefined || app.repositories === undefined))),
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
                : app.failure?.kind === "failed" || input.failure !== undefined
                  ? ("failed" as const)
                  : ("complete" as const),
          },
        ],
  );
  if (read.length === 0 && refusals.length === 0 && (waiting || failure !== null))
    return { kind: "unread", failure, reading: waiting, ...visibility };
  if (apps.length > 0 && seen.length === 0 && !waiting && failure === null)
    return {
      kind: "refused",
      reason:
        refusals.length > 0
          ? [...new Set(refusals.map(({ reason }) => reason))].join(" ")
          : hqRefusalWords({ code: "forbidden", reason: "changes_not_seen" }),
      ...visibility,
    };
  return {
    kind: "read",
    apps: gitOverview({ apps: read, mateName: input.mateName }),
    failure,
    ...(waiting ? { reading: true } : {}),
    ...(refusals.length > 0 ? { refusals } : {}),
    ...visibility,
  };
}
