/**
 * What a code repository on GitHub stands at: where its code goes and whether it moves, or why it
 * stopped (diverged, its token refused, the app it went through gone), in the one vocabulary the
 * project page's rows, the connect dialog and the ask card share. `repositoryLines` words it for a
 * project's list.
 *
 * @module zerops/repoState
 */
import { connectionOffers, connectionState, type ConnectionAct } from "./repoConnection.ts";
export {
  CONNECTION_STOPPED,
  connectionOffers,
  connectionMirrors,
  remoteStop,
  FIX_WORDS,
  type ConnectionAct,
} from "./repoConnection.ts";
import { dayWords } from "@t3tools/shared/dateWords";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";

/** The repository as its page showed it, which a press that changes what stands there says to HQ. */
export type ShownRepo = Pick<RepoListEntry, "name" | "remote" | "follows" | "createdAt">;

/** Where a repository's code goes, or came from once, with HQ's word of its connection. */
export type RepoAtHost = Pick<RepoListEntry, "remote" | "follows" | "connection">;

/** Whether the repository still goes to the same one on its host, whoever connected it since. */
export function sameRepoAddress(shown: ShownRepo, entry: ShownRepo) {
  return (
    shown.name === entry.name &&
    shown.createdAt === entry.createdAt &&
    shown.remote?.url === entry.remote?.url &&
    shown.remote?.repositoryId === entry.remote?.repositoryId
  );
}

export function sameRepoConnection(shown: ShownRepo, entry: ShownRepo) {
  return sameRepoAddress(shown, entry) && shown.remote?.keptAt === entry.remote?.keptAt;
}

/** A repository kept on GitHub, and GitHub's default branch there, which HQ's `main` follows. */
export interface MainBranch {
  readonly repo: string;
  readonly branch: string;
}

/**
 * The GitHub branch each repository's `main` follows, as HQ names it (`main.branch`), by
 * repository name; none where no repository is kept on GitHub.
 */
export function mainBranchesOf(
  repos:
    | ReadonlyArray<{
        readonly name: string;
        readonly mirror?: object | null;
        readonly main: { readonly branch: string };
      }>
    | undefined,
): ReadonlyArray<MainBranch> {
  return (repos ?? [])
    .flatMap(({ name, mirror, main }) =>
      mirror == null ? [] : [{ repo: name, branch: main.branch }],
    )
    .sort((left, right) => left.repo.localeCompare(right.repo));
}

/**
 * Which GitHub branch Mate's `main` is, said the same wherever `main` is set up or followed: the
 * connect sheet and a repository's line. HQ follows GitHub's default branch, so a push
 * there moves `main` as a merge does (`zeropsio/mate-hq:spec/github.md`).
 */
export const MAIN_BRANCH_WORDS = {
  /** The sentence, by the branches HQ names; before HQ names one, the rule alone. */
  follows: (branches: ReadonlyArray<MainBranch>) =>
    branches.length === 0
      ? "Mate follows GitHub's default branch: merges go there, and a push there counts as a merge."
      : `Mate follows ${oneOrMany(
          branches.length,
          `GitHub's default branch: ${branches[0]?.branch ?? ""}`,
          `each repository's default branch on GitHub: ${listWords(branches.map(({ repo, branch }) => `${repo}'s ${branch}`))}`,
        )}. Merges go there; a push there counts as a merge.`,
  /** A repository's calm line, its branch named: "In sync with trunk". */
  inSync: (branch: string | undefined) =>
    branch === undefined ? "In sync" : `In sync with ${branch}`,
} as const;

/** `owner/name` of a GitHub address, as the app's repositories name it; null for any other. */
export function githubName(url: string): string | null {
  const address = new URL(url);
  if (address.hostname !== "github.com") return null;
  const [owner, name] = address.pathname
    .replace(/^\/+|\/+$/gu, "")
    .replace(/\.git$/u, "")
    .split("/");
  return owner && name ? `${owner}/${name}` : null;
}

/** A remote's address as people read it: `github.com/acme/tea-shop`. */
function remoteLabel(url: string): string {
  const address = new URL(url);
  return `${address.host}${address.pathname.replace(/\.git\/?$/u, "").replace(/\/$/u, "")}`;
}

/** Where a remote goes, as a row names it: `acme/tea-shop` on GitHub, else its whole address. */
function remoteDestination(url: string, name: string | null) {
  const label = name ?? remoteLabel(url);
  return {
    label,
    href: name === null ? url.replace(/\.git\/?$/u, "") : `https://github.com/${name}`,
  };
}

const fromRepo = Symbol();

interface RepoSource<Remote = { readonly url: string }> {
  readonly remote?: Remote | null | undefined;
  readonly follows?: string | undefined;
}

function relationship<
  Kind extends "unknown" | "local" | "imported" | "connected",
  Address extends string | undefined,
  Remote,
>(kind: Kind, address: Address, remote: Remote) {
  const github = address === undefined ? null : githubName(address);
  return {
    [fromRepo]: kind,
    kind,
    address,
    remote,
    github,
    connectedGithub: kind === "connected" ? github : null,
  } as const;
}

/** HQ keeps the source of a one-time import when the repository connects and disconnects. */
export function repoRelationship<Remote extends { readonly url: string }>(
  repo: RepoSource<Remote> | undefined,
) {
  if (repo === undefined) return relationship("unknown", undefined, null);
  if (repo.remote != null) return relationship("connected", repo.remote.url, repo.remote);
  if (repo.follows !== undefined) return relationship("imported", repo.follows, null);
  return relationship("local", undefined, null);
}

/** The page of a repository's remote, else of what it follows, on its host; none while in Mate alone. */
export function remotePageOf(repo: RepoSource | undefined): string | undefined {
  const { address, github } = repoRelationship(repo);
  return address === undefined ? undefined : remoteDestination(address, github).href;
}

/**
 * The org app a remote goes through, by its GitHub app id; `null` for a token or an app HQ no
 * longer holds.
 */
export const remoteGithubAppId = (remote: NonNullable<RepoListEntry["remote"]>): number | null =>
  remote.githubAppId;

/**
 * Whether HQ keeps the remote's main in step with Mate's: only one a working app connected. To one
 * a token connected, only a Git Stage or Production pushes.
 */
export const hqMirrors = <
  Remote extends { readonly via: string; readonly invalidSince: string | null },
>(
  remote: Remote | null | undefined,
): remote is Remote => remote != null && remote.via === "app" && remote.invalidSince === null;

/**
 * When HQ last pushed the repository's main to its remote: `null` before it ever has, `undefined`
 * with no mirrored remote.
 */
export const remoteSyncedAt = (
  repo: Pick<RepoListEntry, "remote" | "mirror">,
): string | null | undefined =>
  hqMirrors(repo.remote) ? (repo.mirror?.syncedAt ?? null) : undefined;

/** Since when GitHub's main and Mate's split, as the remote or the mirror's record says it. */
export const mirrorDivergedSince = (
  repo: Pick<RepoListEntry, "remote" | "mirror"> | undefined,
): string | undefined => repo?.remote?.divergedSince ?? repo?.mirror?.divergedSince ?? undefined;

/** A remote's host as a line names it: GitHub, GitLab, else its address's host. */
export function hostWords(url: string): string {
  const host = new URL(url).hostname;
  return host === "github.com" ? "GitHub" : host === "gitlab.com" ? "GitLab" : host;
}

/** "Nov 3", in the reader's own calendar. */
const shortDay = (iso: string) => dayWords(iso, "day");

const TWO_WEEKS = 14 * 24 * 60 * 60 * 1_000;

/**
 * GitHub's answer about the repository a remote records (HQ's `githubState`), where it holds the
 * code no longer: archived, gone, or a class this client does not know, never "In sync".
 */
function githubLost(state: string | undefined): string | undefined {
  switch (state) {
    case undefined:
    case "present":
      return undefined;
    case "archived":
      return "Archived on GitHub · Mate can't push or merge there. Unarchive it on GitHub, or disconnect and keep working in Mate";
    case "gone":
      return "GitHub repo gone · deleted, or out of the app's reach: give the app access to it again, or disconnect it and keep working in Mate";
    default:
      return "GitHub no longer takes Mate's pushes here · disconnect it and keep working in Mate";
  }
}

/**
 * Why HQ's mirror stands still without diverged mains (HQ's `pauseReason`), with its fix; a reason
 * this client does not know still says the mirror stopped. `main_diverged` is said from its since.
 */
function pausedWords(
  reason: string | null | undefined,
): Pick<RepoState, "line" | "tone" | "fix"> | undefined {
  switch (reason) {
    case undefined:
    case null:
    case "main_diverged":
      return undefined;
    // HQ's own rule, not GitHub's: only a release writes a branch a Git production deploys from.
    case "production_branch":
      return {
        line: "Paused · Production deploys from the branch Mate would push. Release to production to update it",
        tone: "warn",
        fix: null,
      };
    case "main_refused":
      return {
        line: "Paused · GitHub refused Mate's push of main (branch rules). Allow the app on main there, then Check again",
        tone: "warn",
        fix: "check",
      };
    case "github_unreachable":
      return {
        line: "Paused · Can't reach GitHub right now; Mate retries",
        tone: "warn",
        fix: null,
      };
    case "github_refused":
      return {
        line: "Paused · GitHub refused Mate's request. Check the app's access to this repository",
        tone: "warn",
        fix: "reconnect",
      };
    // HQ's Git refused what it fetched: an object it holds broken, or one over the limit.
    case "content_refused":
      return {
        line: "Paused · Mate can't take in the code on GitHub: a file there is too large or damaged",
        tone: "warn",
        fix: "check",
      };
    default:
      return { line: "Paused · Mate stopped pushing to GitHub", tone: "warn", fix: null };
  }
}

/** What a row's one button does for its state: the fix for it, or nothing. */
export type RepoFix = ConnectionAct | null;

/** A code repository's state as its row, the dialog and the ask card say it. */
export interface RepoState {
  /** Where its code goes; `null` while it goes nowhere. */
  readonly destination: { readonly label: string; readonly href: string } | null;
  readonly line: string;
  /** The recorded push, for rows whose calm state is implicit. */
  readonly syncDetail?: string | undefined;
  /** `busy`: a press is on its way; `ok`, `warn`, `bad`: the mark beside the line; `quiet`: none. */
  readonly tone: "ok" | "warn" | "bad" | "busy" | "quiet";
  readonly fix: RepoFix;
  readonly connection?: ReturnType<typeof connectionState> & { readonly withDestination: string };
  readonly offers?: ReturnType<typeof connectionOffers>;
}

/** Whether the repository goes to GitHub, not to another host. */
export const onGithub = (state: Pick<RepoState, "destination">) =>
  state.destination?.href.startsWith("https://github.com/") === true;

/**
 * Whether the link to GitHub stopped and waits for a reconnect or a new token. A token that
 * still works and only expires soon is quiet: a new one is offered, nothing is disconnected.
 * Another host's stop is said by its own line.
 */
export const githubDisconnected = (state: Pick<RepoState, "destination" | "fix" | "tone">) =>
  state.fix === "reconnect" ||
  (state.fix === "replace-token" && state.tone !== "quiet" && onGithub(state));

/** A press this tab sent for a repository that HQ's record does not show yet. */
export type RepoPress = "connecting" | "disconnecting" | null;

/** The organization's apps as a repository's state reads them: by id, with their installations. */
export interface RepoStateApps {
  readonly apps: ReadonlyArray<{ readonly appId: number; readonly name: string }>;
  readonly installations: ReadonlyArray<{
    readonly appId: number;
    readonly account: string;
    readonly standing: string;
    /** The repositories GitHub lets the installation see, as HQ listed them. */
    readonly repositories?: ReadonlyArray<{ readonly fullName: string }>;
  }>;
}

/**
 * A repository's one line and its one fix: nothing on GitHub, a press on its way, in sync, paused
 * on diverged mains, stopped because its app left the organization or its account, or because the
 * remote refused its token, and one a token connected, which HQ does not keep in step. `apps` `null`: not read, so an app's
 * stop is said without naming why.
 */
export function repoState(
  repo: Pick<RepoListEntry, "remote" | "follows" | "mirror" | "main" | "connection"> & {
    readonly name?: string;
  },
  context: {
    readonly apps: RepoStateApps | null;
    readonly orgName: string | undefined;
    readonly now: number;
    readonly press?: RepoPress;
  },
): RepoState {
  return (
    pressedState(repo, context.press) ?? repoAnswer(repo, context) ?? legacyRepoState(repo, context)
  );
}

/** A connection being made or taken away says so, whatever HQ last said of it. */
function pressedState(
  repo: Parameters<typeof repoState>[0],
  press: RepoPress | undefined,
): RepoState | undefined {
  const { kind, address, github } = repoRelationship(repo);
  if (press == null || (press === "disconnecting" && kind !== "connected")) return undefined;
  return {
    destination: kind === "connected" ? remoteDestination(address, github) : null,
    line: press === "connecting" ? "Connecting…" : "Disconnecting…",
    tone: "busy",
    fix: null,
  };
}

export function repoAnswer(
  repo: RepoSource<{ readonly url: string; readonly expiresAt?: string | null }> &
    Pick<RepoListEntry, "connection"> & { readonly name?: string },
  context: {
    readonly now: number;
    readonly apps?: RepoStateApps | null;
    readonly press?: RepoPress;
  },
): RepoState | undefined {
  const offers = connectionOffers(repo);
  if (repo.connection !== undefined && offers !== undefined) {
    const { address, github } = repoRelationship(repo);
    const destination = address === undefined ? null : remoteDestination(address, github);
    const app = context.apps?.apps.find((each) => each.appId === offers.githubAppId);
    const connection = connectionState(
      repo.connection,
      destination?.label ?? repo.name ?? "this repository",
      app?.name,
      context.now,
    );
    const expires = repo.remote?.expiresAt;
    const word = repo.connection?.stands.word;
    const soon =
      word === "token" &&
      expires != null &&
      Date.parse(expires) > context.now &&
      Date.parse(expires) - context.now <= TWO_WEEKS;
    const line = soon
      ? `${connection.line} The token expires ${shortDay(expires)}.`
      : connection.line;
    const marked = `${connection.label} · ${line}`;
    const withDestination =
      destination && !line.includes(destination.label)
        ? `${destination.label} · ${marked}`
        : marked;
    return {
      destination,
      offers,
      connection: { ...connection, line: marked, withDestination },
      line,
      tone:
        connection.tone === "warning"
          ? "warn"
          : connection.tone === "danger"
            ? "bad"
            : connection.tone === "success"
              ? "ok"
              : connection.phase === "copying"
                ? word === "catching_up"
                  ? "ok"
                  : "busy"
                : soon
                  ? "warn"
                  : "quiet",
      fix: context.press == null ? (offers.acts[0] ?? null) : null,
    };
  }
  return undefined;
}

function legacyRepoState(
  repo: Parameters<typeof repoState>[0],
  context: Parameters<typeof repoState>[1],
): RepoState {
  const { kind, address, github, remote } = repoRelationship(repo);
  const { apps, now } = context;
  const org = context.orgName ?? "The organization";
  if (kind !== "connected") {
    if (kind === "imported")
      return {
        destination: remoteDestination(address, github),
        line: "Brought in from there once · Mate keeps the code",
        tone: "quiet",
        fix: "connect",
      };
    return { destination: null, line: "Not on GitHub", tone: "quiet", fix: "connect" };
  }
  const destination = remoteDestination(address, github);
  const lost = githubLost(remote.githubState);
  if (lost !== undefined) return { destination, line: lost, tone: "bad", fix: "disconnect" };
  const diverged = mirrorDivergedSince(repo);
  if (diverged !== undefined)
    return {
      destination,
      line: `Paused since ${shortDay(diverged)} · GitHub's main has commits Mate's main doesn't`,
      tone: "warn",
      fix: "how-to-fix",
    };
  if (remote.via === "app" && remote.invalidSince !== null) {
    const stopped = `Stopped ${shortDay(remote.invalidSince)}`;
    // `null`: an app HQ no longer holds — said from the start, whatever the app list says.
    if (remote.githubAppId === null)
      return {
        destination,
        line: `${stopped} · the GitHub app it went through is no longer in ${org}`,
        tone: "warn",
        fix: "reconnect",
      };
    // The list unread or unreadable: why is not told yet, rather than told wrong.
    if (apps === null) return { destination, line: stopped, tone: "warn", fix: "reconnect" };
    if (apps.apps.length === 0)
      return {
        destination,
        line: `${stopped} · ${org} has no GitHub app`,
        tone: "warn",
        fix: "setup-github",
      };
    const id = remote.githubAppId;
    const app = apps.apps.find((each) => each.appId === id);
    if (app === undefined)
      return {
        destination,
        line: `${stopped} · the GitHub app it went through is no longer in ${org}`,
        tone: "warn",
        fix: "reconnect",
      };
    const owner = destination.label.split("/")[0] ?? "its account";
    const account = owner.toLowerCase();
    const installed = apps.installations.find(
      (each) =>
        each.appId === app.appId &&
        each.standing === "accepted" &&
        each.account.toLowerCase() === account,
    );
    const wanted = destination.label.toLowerCase();
    // Installed there, but the repository left what GitHub lets the installation see.
    const unseen =
      installed?.repositories !== undefined &&
      !installed.repositories.some((each) => each.fullName.toLowerCase() === wanted);
    return {
      destination,
      line:
        installed === undefined
          ? `${stopped} · ${app.name} isn't installed on ${owner}`
          : unseen
            ? `${stopped} · ${app.name} on ${owner} may no longer see ${destination.label}`
            : `${stopped} · GitHub refused ${app.name}'s access`,
      tone: "warn",
      fix: "reconnect",
    };
  }
  const host = hostWords(remote.url);
  if (remote.invalidSince !== null)
    return {
      destination,
      line: `Stopped ${shortDay(remote.invalidSince)} · ${host} refused the token`,
      tone: "bad",
      fix: "replace-token",
    };
  if (remote.expiresAt != null && Date.parse(remote.expiresAt) <= now)
    return {
      destination,
      line: `Stopped ${shortDay(remote.expiresAt)} · the token expired`,
      tone: "bad",
      fix: "replace-token",
    };
  const paused = pausedWords(remote.pauseReason);
  if (paused !== undefined) return { destination, ...paused };
  const synced = remoteSyncedAt(repo);
  if (synced === undefined) {
    const expires =
      remote.expiresAt != null && Date.parse(remote.expiresAt) - now <= TWO_WEEKS
        ? ` that expires ${shortDay(remote.expiresAt)}`
        : "";
    return {
      destination,
      line: `Connected with a token${expires} · only a Git Stage or Production pushes there`,
      tone: "quiet",
      fix: expires === "" ? null : "replace-token",
    };
  }
  const branch = repo.mirror == null ? undefined : repo.main.branch;
  const inSync = MAIN_BRANCH_WORDS.inSync(branch);
  const branchWords = branch === undefined ? undefined : `follows ${branch}`;
  if (synced === null) return { destination, line: "Pushing main…", tone: "busy", fix: null };
  const age = agoWords(synced, now, { style: "sentence" });
  const pushed = age === undefined ? undefined : `pushed ${age}`;
  return {
    destination,
    line: pushed === undefined ? inSync : `${inSync} · ${pushed}`,
    syncDetail:
      branchWords === undefined ? pushed : [branchWords, pushed].filter(Boolean).join(" · "),
    tone: "ok",
    fix: null,
  };
}

export type RepositoryCopy =
  | { readonly kind: "copying"; readonly line?: string }
  | { readonly kind: "copied" }
  | { readonly kind: "paused"; readonly line?: string }
  | {
      readonly kind: "stopped";
      readonly line: string | null;
      readonly retries: boolean;
      readonly current?: boolean;
    };

export function repositoryCopy(entry: RepoListEntry, now: number): RepositoryCopy {
  const state = repoAnswer(entry, { now });
  if (state !== undefined) {
    const { connection, line } = state;
    switch (connection?.phase) {
      case "complete":
        return { kind: "copied" };
      case "paused":
        return { kind: "paused", line };
      case "copying":
        return { kind: "copying", line };
      default:
        return { kind: "stopped", line, retries: connection?.moving === true, current: true };
    }
  }
  if (entry.remote == null) return { kind: "stopped", line: null, retries: false };
  const { githubState = "present", invalidSince, pauseReason = null } = entry.remote;
  const line = () => legacyRepoState(entry, { apps: null, orgName: undefined, now }).line;
  if (githubState !== "present") return { kind: "stopped", line: line(), retries: false };
  // Without the organization's apps the row says only since when.
  if (invalidSince !== null) return { kind: "stopped", line: null, retries: false };
  // After a dead connection, over which nobody can bring the mains in step; before any other stop,
  // because only the Mate can, so it has to wake.
  if (mirrorDivergedSince(entry) !== undefined) return { kind: "paused" };
  // Also after an earlier copy: main itself is held back, by GitHub or by HQ's production rule.
  const held = pauseReason === "main_refused" || pauseReason === "production_branch";
  if (!held && entry.mirror?.syncedAt != null) return { kind: "copied" };
  if (pauseReason !== null && pauseReason !== "main_diverged")
    return { kind: "stopped", line: line(), retries: pauseReason === "github_unreachable" };
  return { kind: "copying" };
}

export function mirrorNote(entry: RepoListEntry, now: number, mateName: string): string | null {
  const state = repoAnswer(entry, { now });
  if (state !== undefined) return state.offers?.acts.includes("connect") ? null : state.line;
  if (entry.remote == null) return null;
  const diverged = mirrorDivergedSince(entry);
  if (diverged !== undefined)
    return `Paused: its main and Mate's each have commits the other doesn't. ${mateName} can bring them back in step with one change.`;
  const { pauseReason = null } = entry.remote;
  return pauseReason === null || pauseReason === "main_diverged"
    ? null
    : legacyRepoState(entry, { apps: null, orgName: undefined, now }).line;
}
