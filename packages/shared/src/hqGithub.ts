/**
 * The organization's GitHub apps, as HQ makes and keeps them, and the pull requests they mirror
 * Mate's changes to: the wire between HQ and the client.
 *
 * An organization holds any number of apps, each made with GitHub's manifest flow, so each is its
 * own (`<name>[bot]`), its private key sealed in HQ and its webhook pointed at HQ. A repository
 * connects through one of them; every comment, reaction, branch and pull request HQ writes there is
 * that app's, never a person's.
 *
 * - `GET /api/org/github` → {@link HqGithubView}, any member;
 * - `GET /api/org/github/reach?repository=owner/name` → {@link HqGithubReachView}, any member: each
 *   app's reach of that one repository as GitHub answers it now, nothing kept;
 * - `POST /api/org/github/manifest` {@link HqGithubManifestRequest} → {@link HqGithubManifestView},
 *   owner or admin: the browser posts `manifest` to `postUrl` as a form, and GitHub's page creates
 *   the app; GitHub sends the browser back to HQ, which adds it (never replacing another) and sends
 *   it on to install it;
 * - `POST /api/org/github/apps/:appId/install` {@link HqGithubInstallRequest} →
 *   {@link HqGithubInstallView}, owner or admin: GitHub's install page with a one-time state, so
 *   what is installed from it comes back accepted and added by the caller;
 * - `DELETE /api/org/github/apps/:appId` → 204, owner or admin: HQ forgets that app and its
 *   installations (deleting it is GitHub's); remotes through it read invalid;
 * - `POST /api/org/github/installations/:id/accept` | `…/suspend` | `…/resume` → 204, owner or
 *   admin: HQ acts on a waiting installation's repositories, or GitHub suspends or resumes it;
 * - `POST /api/apps/:appId/repos/:repo/connects` {@link StartConnectRequest} → 202, a structure
 *   writer: HQ's operation `id` mirrors the repository to one an app is installed on, or to an
 *   empty private one it creates there first, with no token; the application's detail (`connects`,
 *   {@link HqConnecting}) says how far it is;
 * - `POST /api/apps/:appId/changes/:number/github-sends` {@link StartGithubSendRequest} → 202, a
 *   structure writer who may read the change: HQ's operation `id` pushes the change's commit `seen`
 *   in `repo` to `branch` of a GitHub repository and opens a pull request from it into that
 *   repository's default branch, once; nothing stays connected. The application's detail
 *   (`githubSends`, {@link HqGithubSend}) and the Mate's own change row say how far it is.
 *
 * @module hqGithub
 */
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

/** A repository an app is installed on. */
export const HqGithubRepository = Schema.Struct({
  /** GitHub's repository id. */
  id: Schema.Number,
  /** `owner/name`. */
  fullName: Schema.String,
  private: Schema.Boolean,
  defaultBranch: Schema.String,
  /** GitHub's own flag: archived, it takes no push. */
  archived: Schema.Boolean,
  /**
   * The Mate code repository whose remote (through any app, or a token) is this GitHub repository:
   * its HQ application id and repository name, and the organization's app its remote goes through
   * (`null` for a token); `null` while none is.
   */
  usedBy: Schema.NullOr(
    // Application and repo both null: an application the caller may not read uses it — taken,
    // never named. `githubAppId` is said to every member.
    Schema.Struct({
      application: Schema.NullOr(Schema.String),
      repo: Schema.NullOr(Schema.String),
      githubAppId: Schema.NullOr(Schema.Number),
    }),
  ),
});
export type HqGithubRepository = typeof HqGithubRepository.Type;

const InstallationId = Schema.Union([Schema.String, Schema.Int]).pipe(
  Schema.decodeTo(
    Schema.String.check(Schema.isPattern(/^[1-9]\d*$/)),
    SchemaTransformation.transform<string, string | number>({ decode: String, encode: (id) => id }),
  ),
);

/** Where an app is installed, as GitHub answered HQ's read: an account and the repositories it may reach there. */
export const HqGithubReadInstallation = Schema.Struct({
  id: InstallationId,
  account: Schema.String,
  accountType: Schema.Literals(["Organization", "User"]),
  repositorySelection: Schema.Literals(["all", "selected"]),
  repositories: Schema.Array(HqGithubRepository),
  suspended: Schema.Boolean,
  /**
   * `accepted`: HQ acts on its repositories; `waiting`: nobody here started it, and HQ acts on none
   * of them until an Owner or Admin accepts it; `suspended`: GitHub suspended it.
   */
  state: Schema.Literals(["accepted", "waiting", "suspended"]),
  /** GitHub's page to change which repositories it reaches. */
  manageUrl: Schema.String,
  /** The Zerops user id whose install trip added it; `null` when it was added on GitHub. */
  addedBy: Schema.NullOr(Schema.String),
  /**
   * GitHub granted the app repository creation (or administration) at write on this account, so
   * HQ can create a repository there (`POST …/connects`).
   */
  createsRepositories: Schema.Boolean,
});
export type HqGithubReadInstallation = typeof HqGithubReadInstallation.Type;

/** An installation GitHub did not answer about at HQ's read: it exists, and nothing else is known. */
export const HqGithubUnreadInstallation = Schema.Struct({
  id: InstallationId,
  state: Schema.Literal("unknown"),
});

export const HqGithubInstallation = Schema.Union([
  HqGithubReadInstallation,
  HqGithubUnreadInstallation,
]);
export type HqGithubInstallation = typeof HqGithubInstallation.Type;

/** Where an installation stands: what HQ says, or `unknown` where GitHub did not answer about it. */
export function installationStanding(
  installation: HqGithubInstallation,
): "accepted" | "waiting" | "suspended" | "unknown" {
  if (installation.state === "unknown") return "unknown";
  if (installation.suspended) return "suspended";
  return installation.state;
}

/** One of the organization's GitHub apps. */
export const HqGithubApp = Schema.Struct({
  /** The app's id on GitHub: what names it on HQ's routes, and the source a ruleset pins `mate/gate` to. */
  appId: Schema.Number,
  /** The app's slug; its bot is `<slug>[bot]`. */
  slug: Schema.String,
  /** The app's name as GitHub shows it ("Acme Mate"); absent from an HQ that keeps none. */
  name: Schema.optionalKey(Schema.String),
  /** What GitHub shows as the author of everything it writes: `<slug>[bot]`. */
  botLogin: Schema.String,
  /** The account that owns the app (an organization or a person). */
  owner: Schema.String,
  /** Whether `owner` is an organization or a person; absent while HQ does not know. */
  ownerType: Schema.optionalKey(Schema.Literals(["User", "Organization"])),
  /** The app's page on GitHub. */
  appUrl: Schema.String,
  /** GitHub's page to install it on more repositories; what is installed from it waits. */
  installUrl: Schema.String,
  /** Whether it installs beyond its owner: `false`, only on `owner`; `null` while GitHub does not say. */
  public: Schema.NullOr(Schema.Boolean),
  /**
   * The Zerops user id of the Owner or Admin who sealed the app's secrets, and when (ISO). Both
   * `null` for an app nobody is recorded to have sealed: HQ acts with it on nothing
   * (`needs_owner_seal`) until an Owner or Admin remakes it from the manifest.
   */
  sealedBy: Schema.NullOr(Schema.String),
  sealedAt: Schema.NullOr(Schema.String),
  installations: Schema.Array(HqGithubInstallation),
});
export type HqGithubApp = typeof HqGithubApp.Type;

/** An app's name as every surface says it: GitHub's, else its slug. */
export function appName(app: Pick<HqGithubApp, "name" | "slug">): string {
  return app.name ?? app.slug;
}

export const HqGithubView = Schema.Struct({
  /** Oldest first; empty while the organization has none. */
  apps: Schema.Array(HqGithubApp),
});
export type HqGithubView = typeof HqGithubView.Type;

/**
 * One app's reach of one repository now: `state` is HQ's standing of the installation that reaches
 * it (`accepted`, `waiting`), `suspended` where GitHub says so, `unrecorded` for an installation HQ
 * holds no record of yet, `not_reached` where no installation of the app reaches it, `unknown`
 * where GitHub did not answer within HQ's bound.
 */
export const HqGithubReach = Schema.Struct({
  appId: Schema.Number,
  reached: Schema.Boolean,
  installationId: Schema.optionalKey(Schema.Number),
  /** The GitHub account the reaching installation is on. */
  account: Schema.optionalKey(Schema.String),
  suspended: Schema.optionalKey(Schema.Boolean),
  state: Schema.Literals([
    "accepted",
    "waiting",
    "suspended",
    "unrecorded",
    "not_reached",
    "unknown",
  ]),
});
export type HqGithubReach = typeof HqGithubReach.Type;

export const HqGithubReachView = Schema.Struct({
  /** Per app, oldest first; empty while the organization has none. */
  apps: Schema.Array(HqGithubReach),
});
export type HqGithubReachView = typeof HqGithubReachView.Type;

export const HqGithubManifestRequest = Schema.Struct({
  /** The GitHub organization that will own the app; `null`: the person's own account. */
  owner: Schema.NullOr(Schema.String.check(Schema.isMinLength(1))),
  /** The app's name, unique across GitHub, at most 34 characters. */
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(34)),
  /** Where HQ sends the browser once the app is installed: a Mate page. */
  returnTo: Schema.String,
});
export type HqGithubManifestRequest = typeof HqGithubManifestRequest.Type;

export const HqGithubManifestView = Schema.Struct({
  /** GitHub's "new app" page the browser posts the manifest to. */
  postUrl: Schema.String,
  /** The app's definition, as GitHub reads it from the form's `manifest` field. */
  manifest: Schema.String,
  /** One-time state binding GitHub's return to this request. */
  state: Schema.String,
});
export type HqGithubManifestView = typeof HqGithubManifestView.Type;

export const HqGithubInstallRequest = Schema.Struct({
  /** Where HQ sends the browser once GitHub installed it: a Mate page. */
  returnTo: Schema.String,
});
export type HqGithubInstallRequest = typeof HqGithubInstallRequest.Type;

export const HqGithubInstallView = Schema.Struct({
  /** GitHub's install page, carrying a one-time state binding its return to this request. */
  url: Schema.String,
});
export type HqGithubInstallView = typeof HqGithubInstallView.Type;

/** A connection to a repository an app is installed on, as HQ's operation `id` (a UUID). */
const ConnectRepositoryRequest = Schema.Struct({
  id: Schema.String,
  /** `owner/name` of a repository an app is installed on. */
  repository: Schema.String.check(Schema.isMinLength(3)),
  /**
   * The organization's app to go through. Absent: the one app whose accepted installation reaches
   * the repository; with several, HQ refuses `app_ambiguous`.
   */
  githubAppId: Schema.optionalKey(Schema.Number),
});

/** The same, to a repository HQ creates first. */
const ConnectNewRepositoryRequest = Schema.Struct({
  id: Schema.String,
  /** The installation whose account the repository is created on, through its app. */
  installationId: Schema.Number,
  /** The new repository's name on that account: 1–100 of `A-Za-z0-9._-`, never `.` or `..`. */
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(100)),
});

/** The same start again answers as the first. */
export const StartConnectRequest = Schema.Union([
  ConnectRepositoryRequest,
  ConnectNewRepositoryRequest,
]);
export type StartConnectRequest = typeof StartConnectRequest.Type;

/**
 * Where a started connection (`StartConnectRequest`) stands for its repository, the newest start
 * alone: `failed` carries HQ's refusal in `refused`.
 */
export const HqConnecting = Schema.Struct({
  id: Schema.String,
  repo: Schema.String,
  state: Schema.Literals(["running", "done", "failed"]),
  refused: Schema.optionalKey(
    Schema.Struct({ code: Schema.String, reason: Schema.optionalKey(Schema.String) }),
  ),
  by: Schema.String,
  at: Schema.String,
});
export type HqConnecting = typeof HqConnecting.Type;

/** The longest pull request title and description a send carries (mate-hq's bounds). */
export const GITHUB_SEND_TITLE_MAX = 256;
export const GITHUB_SEND_BODY_MAX = 20_000;

/**
 * One change sent to GitHub once (`POST …/changes/:number/github-sends`): the operation's `id`,
 * the code repository `repo` the change touches, the GitHub `repository` (`owner/name`) through
 * the app `githubAppId` names (absent: the one app that reaches it), the `branch` there, the pull
 * request's `title` and `body`, and `seen`, the change's head in `repo` the page showed.
 */
export const StartGithubSendRequest = Schema.Struct({
  id: Schema.String,
  repo: Schema.String,
  repository: Schema.String,
  githubAppId: Schema.optionalKey(Schema.Number),
  branch: Schema.String,
  title: Schema.String,
  body: Schema.String,
  seen: Schema.String,
});
export type StartGithubSendRequest = typeof StartGithubSendRequest.Type;

/**
 * The newest send of a change, in one code repository, to one GitHub repository, as the Mate's own
 * change row carries it: the commit it sent (`head`) and how far it is — `done` with its pull
 * request, `failed` with HQ's refusal.
 */
export const HqGithubSendFields = {
  id: Schema.String,
  change: Schema.Number,
  repo: Schema.String,
  repository: Schema.String,
  branch: Schema.String,
  head: Schema.String,
  state: Schema.Literals(["running", "done", "failed"]),
  pullRequest: Schema.optionalKey(Schema.Struct({ number: Schema.Int, url: Schema.String })),
  refused: Schema.optionalKey(
    Schema.Struct({ code: Schema.String, reason: Schema.optionalKey(Schema.String) }),
  ),
  at: Schema.String,
};
export const MateGithubSend = Schema.Struct(HqGithubSendFields);
export type MateGithubSend = typeof MateGithubSend.Type;

/** A send as the application's detail carries it to a reader who may see the change: who sent it too. */
export const HqGithubSend = Schema.Struct({ ...HqGithubSendFields, by: Schema.String });
export type HqGithubSend = typeof HqGithubSend.Type;

/** The pull request a change is mirrored to on GitHub. */
export const HqPullRequest = Schema.Struct({
  number: Schema.Int,
  url: Schema.String,
  state: Schema.Literals(["open", "merged", "closed"]),
  /** Its head's checks on GitHub; absent while none reported. */
  checks: Schema.optionalKey(Schema.Literals(["pending", "passing", "failing"])),
  /** Since when people's text stands in its title or Mate's section there; HQ no longer edits either. */
  textEditedSince: Schema.optionalKey(Schema.String),
});
export type HqPullRequest = typeof HqPullRequest.Type;
