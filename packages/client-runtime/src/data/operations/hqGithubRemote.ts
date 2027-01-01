/**
 * A repository mirrored to GitHub through one of the organization's GitHub apps, with no token:
 * HQ's own operation, over once the repository's record shows the remote at that repository through
 * that app, or once the application's detail says it failed and why, so the mirror dialog says
 * *Saving…* until then. One HQ creates on GitHub first ends the same way, at `account/name`. And
 * several whose code HQ keeps while they follow one GitHub repository, with no token: HQ's own
 * operation, which the application's detail shows standing; how each repository ends is its word.
 * Stopping that follow ends once the repository's record no longer follows one. Deleting a
 * repository ends once the application's repository list no longer names it.
 *
 * @module data/operations/hqGithubRemote
 */
import { hqRefusalWords } from "../../zerops/hq/refusals.ts";
import type { ProjectionReads } from "../store.ts";
import type { IntentOf, OperationKind, Settlement } from "./kind.ts";
import { shownInFacts } from "./shownInFacts.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "connect-git-remote-via-app": {
      readonly orgId: string;
      readonly appId: string;
      /** The operation's id, the press's own. */
      readonly id: string;
      /** HQ's repository: `appdev`. */
      readonly repo: string;
      /** The GitHub repository the app is installed on: `owner/name`. */
      readonly repository: string;
      /** The organization's app to go through; absent: the one whose installation reaches it. */
      readonly githubAppId?: number;
      /** When the connection it replaces was kept; absent: the repository had none. */
      readonly keptAt?: string | null;
    };
    readonly "create-git-remote-via-app": {
      readonly orgId: string;
      readonly appId: string;
      /** The operation's id, the press's own. */
      readonly id: string;
      /** HQ's repository: `appdev`. */
      readonly repo: string;
      /** The installation HQ creates the repository through, on its account. */
      readonly installationId: number;
      /** That installation's account, which the new repository's record is told by. */
      readonly account: string;
      /** The new repository's name on `account`. */
      readonly name: string;
    };
    readonly "follow-github-repository": {
      readonly orgId: string;
      readonly appId: string;
      /** The operation's id, the press's own. */
      readonly id: string;
      /** HQ's repositories: `appdev`, brought in one after another. */
      readonly repos: ReadonlyArray<string>;
      /** The GitHub repository's address its Mates fetch: `https://github.com/acme/app`. */
      readonly url: string;
      /** The branch or tag the person asked for, which HQ makes `main`; absent for the default one. */
      readonly ref?: string;
    };
    /** HQ asks GitHub again for the repository's refused pushes (`POST …/remote/check`). */
    readonly "check-github-repository": {
      readonly basis?: string;
      readonly orgId: string;
      readonly appId: string;
      /** HQ's repository: `appdev`. */
      readonly repo: string;
    };
    readonly "stop-following-github-repository": {
      readonly orgId: string;
      readonly appId: string;
      /** HQ's repository: `appdev`. */
      readonly repo: string;
      /** The GitHub address the page showed it following. */
      readonly seen: string;
    };
    readonly "delete-repository": {
      readonly orgId: string;
      readonly appId: string;
      /** HQ's repository: `appdev`. */
      readonly repo: string;
      /** `createdAt` of the repository the page showed. */
      readonly seen: string;
    };
  }
}

/** `owner/name` of a GitHub address, lowercased; null for any other. */
function githubFullName(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname.toLowerCase() !== "github.com") return null;
  const [owner, name] = parsed.pathname
    .replace(/^\/+|\/+$/gu, "")
    .replace(/\.git$/u, "")
    .split("/");
  return owner === undefined || name === undefined || owner === "" || name === ""
    ? null
    : `${owner}/${name}`.toLowerCase();
}

type ConnectIntent = IntentOf<"connect-git-remote-via-app" | "create-git-remote-via-app">;

/** HQ's own word of the connection, by the press's id; undefined while its record names none. */
function connecting(read: ProjectionReads, intent: ConnectIntent) {
  const connects = read.fact("hqAppDetail", `${intent.appId}/connects`);
  return connects.kind === "known" && connects.value.kind === "connects"
    ? connects.value.value.find((each) => each.id === intent.id)
    : undefined;
}

/**
 * The repository's record shows it mirrored to `fullName` through that app, or any for none, and not
 * by the connection the press replaces: that one ends nothing.
 */
function mirroredViaApp(
  read: ProjectionReads,
  intent: ConnectIntent,
  fullName: string,
  githubAppId?: number,
  replacedKeptAt?: string | null,
): boolean {
  const repos = read.fact("hqAppDetail", `${intent.appId}/repos`);
  if (repos.kind !== "known" || repos.value.kind !== "repos") return false;
  const remote = repos.value.value.find((repo) => repo.name === intent.repo)?.remote;
  return (
    remote != null &&
    remote.via === "app" &&
    githubFullName(remote.url) === fullName.toLowerCase() &&
    (replacedKeptAt == null || Date.parse(remote.keptAt) !== Date.parse(replacedKeptAt)) &&
    (githubAppId === undefined || remote.githubAppId === githubAppId)
  );
}

/** A connection HQ carries to its end: over once the record shows it, or HQ says it ended. */
function connection<Intent extends ConnectIntent>(
  shows: (read: ProjectionReads, intent: Intent) => boolean,
) {
  return {
    executor: "hq" as const,
    replayByRequestId: true as const,
    reflected: shows,
    settledBy: (read: ProjectionReads, intent: Intent): Settlement | null => {
      const end = connecting(read, intent);
      if (end?.state === "failed")
        return {
          kind: "failed",
          reason: hqRefusalWords({
            code: end.refused?.code ?? "conflict",
            reason: end.refused?.reason,
          }),
        };
      if (end?.state === "running") return null;
      return end !== undefined || shows(read, intent) ? { kind: "succeeded" } : null;
    },
    effectHandles: (read: ProjectionReads, intent: Intent) =>
      connecting(read, intent) !== undefined || shows(read, intent) ? [intent.id] : [],
    observedIn: (intent: Intent) => ({ family: "hqAppDetail", ownerId: intent.appId }) as const,
  };
}

export const connectGitRemoteViaApp: OperationKind<"connect-git-remote-via-app"> = {
  kind: "connect-git-remote-via-app",
  ...connection((read, intent: IntentOf<"connect-git-remote-via-app">) =>
    mirroredViaApp(read, intent, intent.repository, intent.githubAppId, intent.keptAt),
  ),
};

export const createGitRemoteViaApp: OperationKind<"create-git-remote-via-app"> = {
  kind: "create-git-remote-via-app",
  ...connection((read, intent: IntentOf<"create-git-remote-via-app">) =>
    mirroredViaApp(read, intent, `${intent.account}/${intent.name}`),
  ),
};

export const followGithubRepository: OperationKind<"follow-github-repository"> = {
  kind: "follow-github-repository",
  executor: "hq",
  replayByRequestId: true,
  ...shownInFacts(
    (intent) => intent.appId,
    (read, intent) => {
      const follows = read.fact("hqAppDetail", `${intent.appId}/follows`);
      return (
        follows.kind === "known" &&
        follows.value.kind === "follows" &&
        follows.value.value.some((each) => each.id === intent.id)
      );
    },
  ),
  observedIn: (intent) => ({ family: "hqAppDetail", ownerId: intent.appId }),
};

/** Its answer ends it: HQ queued the follow, whose push moves the change or the row later. */
export const checkGithubRepository: OperationKind<"check-github-repository"> = {
  kind: "check-github-repository",
  executor: "hq",
  reflected: () => true,
};

export const stopFollowingGithubRepository: OperationKind<"stop-following-github-repository"> = {
  kind: "stop-following-github-repository",
  executor: "hq",
  ...shownInFacts(
    (intent) => intent.appId,
    (read, intent) => {
      const repos = read.fact("hqAppDetail", `${intent.appId}/repos`);
      return (
        repos.kind === "known" &&
        repos.value.kind === "repos" &&
        repos.value.value.find((repo) => repo.name === intent.repo)?.follows === undefined
      );
    },
  ),
  observedIn: (intent) => ({ family: "hqAppDetail", ownerId: intent.appId }),
};

export const deleteRepository: OperationKind<"delete-repository"> = {
  kind: "delete-repository",
  executor: "hq",
  ...shownInFacts(
    (intent) => intent.appId,
    (read, intent) => {
      const repos = read.fact("hqAppDetail", `${intent.appId}/repos`);
      return (
        repos.kind === "known" &&
        repos.value.kind === "repos" &&
        !repos.value.value.some((repo) => repo.name === intent.repo)
      );
    },
  ),
  observedIn: (intent) => ({ family: "hqAppDetail", ownerId: intent.appId }),
};
