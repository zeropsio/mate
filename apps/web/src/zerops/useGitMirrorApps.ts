/**
 * The organization's GitHub apps as Git's surfaces read them: every app HQ holds for the
 * organization, and every installation of each, read while shown. `null` while HQ is still asked.
 *
 * A repository connects through one app; an account may have more than one app installed on it,
 * so the picker reads installations, each naming its app.
 */
import { appName, type HqGithubReach, installationStanding } from "@t3tools/shared/hqGithub";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";

import { postManifest } from "./githubManifestPost";
import { useZeropsSessionOptional } from "./ZeropsSessionProvider";
import { useGithubApp, useRepoTaskSource } from "./useTaskSourceSettings";

export interface GitMirrorRepository {
  /** GitHub's repository id. */
  readonly id: number;
  /** `owner/name`. */
  readonly fullName: string;
  readonly private: boolean;
  readonly defaultBranch: string;
  /** Archived on GitHub: it takes no push, so no connect. */
  readonly archived: boolean;
  /**
   * The Mate code repository already connected to it (any app or a token), else `null`; both
   * names `null` where it is an application the viewer may not read. `githubAppId`: the org app
   * its remote goes through, `null` for a token.
   */
  readonly usedBy: {
    readonly application: string | null;
    readonly repo: string | null;
    readonly githubAppId: number | null;
  } | null;
}

export interface GitMirrorInstallation {
  readonly installationId: number;
  /** The org app this installation is of. */
  readonly appId: number;
  readonly account: string;
  readonly accountType: "Organization" | "User";
  readonly standing: "accepted" | "waiting" | "suspended";
  /** Zerops user id of the person whose install trip added it; `null` when added on GitHub. */
  readonly addedBy: string | null;
  readonly manageUrl: string;
  /** HQ can create a repository on this account through the app. */
  readonly createsRepositories: boolean;
  readonly repositories: ReadonlyArray<GitMirrorRepository>;
}

export interface GitMirrorAppEntry {
  readonly appId: number;
  /** GitHub's name for the app, else its slug. */
  readonly name: string;
  readonly slug: string;
  /** The GitHub account that owns the app on GitHub. */
  readonly owner: string;
  readonly ownerType: "Organization" | "User" | null;
  readonly botLogin: string;
  /** Zerops user id of the person who set it up (sealed it); `null` while it waits to be remade. */
  readonly setUpBy: string | null;
  readonly setUpAt: string | null;
  /** Whether others can install it on their accounts; `null` where GitHub did not say. */
  readonly public: boolean | null;
  readonly installUrl: string;
  readonly appUrl: string;
  /**
   * Whether this person installs it through HQ's trip, which only an Owner or Admin may start (and
   * whose installation comes back accepted); anyone else installs it on GitHub's own page, and
   * what they add waits for an Owner or Admin's OK.
   */
  readonly installTrip: boolean;
  /** Installations GitHub did not answer about. */
  readonly unanswered: number;
}

export type GitMirrorApps =
  | {
      readonly kind: "ready";
      /** Oldest first; empty when the organization has no app. */
      readonly apps: ReadonlyArray<GitMirrorAppEntry>;
      /** Every answered installation of every app. */
      readonly installations: ReadonlyArray<GitMirrorInstallation>;
    }
  /**
   * HQ's answer could not be read: nothing is said of apps that may be there. `words`: what failed,
   * as HQ or the read said it (its 20 s bound: "Mate is taking long to answer."), where known.
   */
  | { readonly kind: "unknown"; readonly words?: string };

/** Where this person's last install trip stands: asked, or refused in HQ's words. */
export type GitMirrorInstallAction =
  | { readonly kind: "idle" }
  | { readonly kind: "working" }
  | { readonly kind: "refused"; readonly words: string };

/** The organization's GitHub apps as read now, with what may be asked of GitHub about them. */
export interface GitMirror {
  readonly viewerId: string | null;
  readonly apps: GitMirrorApps | null;
  readonly again: () => void;
  /** HQ is asked again (Check again, a reconnect) while `apps` is what it said before. */
  readonly checking: boolean;
  /**
   * Leaves for GitHub's install page of `appId` through HQ's trip, coming back to `returnTo`;
   * resolves `false` where HQ refused or did not answer — its words are `installing`'s.
   */
  readonly install: (appId: number, returnTo?: string) => Promise<boolean>;
  /**
   * Leaves for GitHub to make the organization's app, named `name`, on the person's own account
   * or on the GitHub organization `owner`; HQ adds it and sends the browser on to install it, then
   * back to `returnTo`. Resolves `false` where HQ refused — its words are `installing`'s.
   */
  readonly make: (owner: string | null, name: string, returnTo?: string) => Promise<boolean>;
  readonly installing: GitMirrorInstallAction;
}

export function useGitMirrorApps(shown = true): GitMirror {
  const { read, again, install, manifest } = useGithubApp(shown);
  const session = useZeropsSessionOptional();
  const { connectGithub } = viewerOffers(session);
  const action = read.action;
  const installing: GitMirrorInstallAction =
    action.kind === "working" &&
    (action.verb === "github-install" || action.verb === "github-manifest")
      ? { kind: "working" }
      : action.kind === "failed" || action.kind === "unresolved"
        ? { kind: "refused", words: action.words }
        : { kind: "idle" };
  const setting = read.setting;
  let apps: GitMirrorApps | null;
  if (setting.state === "unread" || setting.state === "reading") apps = null;
  else if (setting.state === "known")
    apps = {
      kind: "ready",
      apps: setting.held.apps.map((app) => ({
        appId: app.appId,
        name: appName(app),
        slug: app.slug,
        owner: app.owner,
        ownerType: app.ownerType ?? null,
        botLogin: app.botLogin,
        setUpBy: app.sealedBy,
        setUpAt: app.sealedAt,
        public: app.public,
        installUrl: app.installUrl,
        appUrl: app.appUrl,
        installTrip: connectGithub,
        unanswered: app.installations.filter((one) => one.state === "unknown").length,
      })),
      installations: setting.held.apps.flatMap((app) =>
        app.installations.flatMap((installation) => {
          if (installation.state === "unknown") return [];
          const installationId = Number(installation.id);
          if (!Number.isSafeInteger(installationId)) return [];
          const standing = installationStanding(installation);
          if (standing === "unknown") return [];
          return [
            {
              installationId,
              appId: app.appId,
              account: installation.account,
              accountType: installation.accountType,
              standing,
              addedBy: installation.addedBy,
              manageUrl: installation.manageUrl,
              createsRepositories: installation.createsRepositories,
              repositories: installation.repositories,
            },
          ];
        }),
      ),
    };
  else
    apps =
      setting.state === "failed" ? { kind: "unknown", words: setting.words } : { kind: "unknown" };
  return {
    viewerId: session?.user?.id ?? null,
    apps,
    again,
    checking: setting.state === "known" && setting.checking,
    install: async (appId, returnTo = window.location.href) => {
      const url = await install(appId, returnTo);
      if (url === null) return false;
      window.location.assign(url);
      return true;
    },
    make: async (owner, name, returnTo = window.location.href) => {
      const view = await manifest({ owner, name, returnTo });
      if (view === null) return false;
      postManifest(document, view);
      return true;
    },
    installing,
  };
}

/**
 * Whether each of the organization's apps reaches one repository now, as GitHub answers it for that
 * repository alone: `reading` while HQ is first asked, `unknown` where it could not say (`words`:
 * what failed, where known), else each app's answer (`checking` while asked again).
 */
export type GithubReach =
  | { readonly kind: "reading" }
  | { readonly kind: "unknown"; readonly words?: string }
  | {
      readonly kind: "known";
      readonly apps: ReadonlyArray<HqGithubReach>;
      readonly checking: boolean;
    };

/** The reach of `repository` (`owner/name`), read while it is given (`null`: not asked). */
export function useGithubReach(repository: string | null): {
  readonly reach: GithubReach;
  readonly again: () => void;
} {
  const { read, again } = useRepoTaskSource("hqGithubReach", repository);
  const setting = read.setting;
  const reach: GithubReach =
    setting.state === "known"
      ? { kind: "known", apps: setting.held.apps, checking: setting.checking }
      : setting.state === "failed"
        ? { kind: "unknown", words: setting.words }
        : setting.state === "unread" || setting.state === "reading"
          ? { kind: "reading" }
          : { kind: "unknown" };
  return { reach, again };
}
