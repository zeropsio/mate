/**
 * What the GitHub connect picker shows, from the organization's apps (`useGitMirrorApps`): the
 * accounts its repositories can go to, yours first, each listed once through one app; each
 * account's repositories with the one whose name matches suggested and the ones another code
 * repository uses visible but not pickable, and one HQ creates where the account lets it and has
 * none named like the code (`newRepositoryOffer`); and how the person looking adds an account
 * (`githubTrip`).
 */
import type { RepoGovernanceRead } from "@t3tools/client-runtime/data";
import type {
  ProjectRepositories,
  RepositoryLine,
} from "@t3tools/client-runtime/data/projections/project";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import type {
  GitMirrorAppEntry,
  GitMirrorApps,
  GitMirrorInstallation,
  GitMirrorRepository,
} from "~/zerops/useGitMirrorApps";

import { APP_NAME_MAX, defaultAppName } from "../../settings/automationSettings.logic";
import {
  remoteGithubAppId,
  repoRelationship,
  type RepoAtHost,
} from "@t3tools/client-runtime/zerops/repoState";

/**
 * The repository the picker was opened for, among every one HQ holds but the setup one: a Mate may
 * ask for a utility's copy, which the project's code list leaves out. `"reading"` until HQ said
 * them, `"gone"` once it holds none of the name.
 */
export function pickerRepository({ all }: ProjectRepositories, repo: string) {
  if (all === undefined) return "reading";
  return all.find(({ name, role }) => name === repo && role !== "setup") ?? "gone";
}

/** A repository's name, its `owner/` aside, lowercased: what "named like the code" compares. */
const nameOf = (fullName: string) => fullName.split("/")[1]?.toLowerCase();

/** A repository an account's installation reaches, and the app it goes through there. */
interface PickerReach {
  readonly repository: GitMirrorRepository;
  readonly installation: GitMirrorInstallation;
  readonly app: GitMirrorAppEntry;
}

/**
 * One GitHub account the picker offers: the app it leads with (whose access page "Not listed?"
 * opens) and every repository any of its installations reaches, each through its own app.
 */
export interface PickerAccount {
  readonly account: string;
  readonly installation: GitMirrorInstallation;
  readonly app: GitMirrorAppEntry;
  readonly reach: ReadonlyArray<PickerReach>;
  /** One of its installations was added by the person looking. */
  readonly mine: boolean;
  /** Who added it: the person looking where they did, else its leading installation's adder. */
  readonly addedBy: string | null;
  /** The installation, and its app, HQ creates repositories on the account through; `null`: none may. */
  readonly creates: PickerCreator | null;
}

/** An installation HQ may create repositories through, and the app it is of. */
export interface PickerCreator {
  readonly installation: GitMirrorInstallation;
  readonly app: GitMirrorAppEntry;
}

/**
 * The accounts with an accepted installation of any of the organization's apps, yours first. An
 * account two apps reach is listed once; a repository both reach goes through the app ranked
 * first: a sealed app before one nobody sealed, then the app the project's other
 * repositories go through, then one you set up, then the oldest.
 */
export function pickerAccounts(
  apps: Extract<GitMirrorApps, { readonly kind: "ready" }>,
  viewerId: string | null,
  usedAppIds: ReadonlyArray<number>,
): ReadonlyArray<PickerAccount> {
  const rank = (app: GitMirrorAppEntry) => {
    const confirmed = app.setUpBy === null ? 1_000 : 0;
    const used = usedAppIds.indexOf(app.appId);
    if (used >= 0) return confirmed + used;
    if (viewerId !== null && app.setUpBy === viewerId) return confirmed + usedAppIds.length;
    return confirmed + usedAppIds.length + 1 + apps.apps.indexOf(app);
  };
  const byAccount = new Map<
    string,
    Array<{ readonly installation: GitMirrorInstallation; readonly app: GitMirrorAppEntry }>
  >();
  for (const installation of apps.installations) {
    if (installation.standing !== "accepted") continue;
    const app = apps.apps.find((each) => each.appId === installation.appId);
    if (app === undefined) continue;
    const key = installation.account.toLowerCase();
    byAccount.set(key, [...(byAccount.get(key) ?? []), { installation, app }]);
  }
  const accounts = [...byAccount.values()].flatMap((held): ReadonlyArray<PickerAccount> => {
    const ranked = held.toSorted((a, b) => rank(a.app) - rank(b.app));
    const lead = ranked[0];
    if (lead === undefined) return [];
    const reach = new Map<string, PickerReach>();
    for (const { installation, app } of ranked)
      for (const repository of installation.repositories) {
        const key = repository.fullName.toLowerCase();
        if (!reach.has(key)) reach.set(key, { repository, installation, app });
      }
    const mine = viewerId !== null && held.some((each) => each.installation.addedBy === viewerId);
    return [
      {
        account: lead.installation.account,
        installation: lead.installation,
        app: lead.app,
        reach: [...reach.values()],
        mine,
        addedBy: mine ? viewerId : lead.installation.addedBy,
        creates: ranked.find((each) => each.installation.createsRepositories) ?? null,
      },
    ];
  });
  return accounts.toSorted(
    (a, b) => Number(b.mine) - Number(a.mine) || a.account.localeCompare(b.account),
  );
}

/** Accounts GitHub didn't answer about, across the organization's apps. */
export const unansweredCount = (apps: Extract<GitMirrorApps, { readonly kind: "ready" }>) =>
  apps.apps.reduce((sum, app) => sum + app.unanswered, 0);

/**
 * How a press installs `app` on another account: an Owner or Admin through HQ's trip, which comes
 * back accepted; anyone else on GitHub's own page, where what they add waits for an Owner or
 * Admin's OK.
 */
export function installWay(
  app: GitMirrorAppEntry,
): { readonly kind: "trip" } | { readonly kind: "page"; readonly url: string } {
  return app.installTrip ? { kind: "trip" } : { kind: "page", url: app.installUrl };
}

/** Accounts whose installation waits for an Owner or Admin's OK. */
export function waitingAccounts(
  apps: Extract<GitMirrorApps, { readonly kind: "ready" }>,
): ReadonlyArray<string> {
  return [
    ...new Set(
      apps.installations.filter((each) => each.standing === "waiting").map((each) => each.account),
    ),
  ];
}

/** The org apps the project's other code repositories go through, most used first. */
export function usedAppIds(
  repos: ReadonlyArray<RepoListEntry> | undefined,
  repo: string,
): ReadonlyArray<number> {
  const counts = new Map<number, number>();
  for (const entry of repos ?? []) {
    if (entry.name === repo || entry.remote == null) continue;
    const id = remoteGithubAppId(entry.remote);
    if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()].toSorted((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** One repository as the picker lists it. */
export interface PickerRepository {
  readonly repository: GitMirrorRepository;
  /** The app it is connected through, and its installation. */
  readonly app: GitMirrorAppEntry;
  readonly installation: GitMirrorInstallation;
  /** Why it can't be picked: "Archived on GitHub", "Notes · appdev uses it"; `null` where it can. */
  readonly inactive: string | null;
  readonly suggested: boolean;
  readonly nameMatches: boolean;
  /** This code repository goes there now. */
  readonly current: boolean;
  /** It wasn't there before the person last left for GitHub. */
  readonly fresh: boolean;
}

export function pickerRelationship(
  entry: RepoAtHost | undefined,
  accounts: readonly PickerAccount[],
) {
  const relationship = repoRelationship(entry);
  const recorded = entry?.remote?.repositoryId;
  const replaced = entry?.connection?.stands.word === "replaced";
  const original =
    recorded == null
      ? undefined
      : accounts
          .flatMap((account) => account.reach)
          .find(({ repository }) => String(repository.id) === recorded)?.repository.fullName;
  return {
    ...relationship,
    recorded,
    replaced,
    github: original ?? relationship.github,
    connectedGithub: original ?? relationship.connectedGithub,
  };
}

/**
 * An account's repositories: the suggested one first, then the rest by name, the inactive ones last.
 * The remote or import source takes precedence over a name match.
 */
export function pickerRepositories(input: {
  readonly account: PickerAccount;
  readonly project: string;
  readonly repo: string;
  readonly relationship: ReturnType<typeof pickerRelationship>;
  readonly fresh: ReadonlySet<string>;
  readonly projectNameOf: (applicationId: string) => string | undefined;
}): ReadonlyArray<PickerRepository> {
  const { account, project, repo, relationship, fresh, projectNameOf } = input;
  const held = relationship.github?.toLowerCase();
  const connected = relationship.connectedGithub?.toLowerCase();
  const { recorded, replaced } = relationship;
  const anyHeld = account.reach.some(
    ({ repository }) => repository.fullName.toLowerCase() === held,
  );
  const rows = account.reach.map(({ repository, app, installation }): PickerRepository => {
    const key = repository.fullName.toLowerCase();
    const nameMatches = nameOf(repository.fullName) === repo.toLowerCase();
    const usedBy = repository.usedBy;
    const mine = usedBy !== null && usedBy.application === project && usedBy.repo === repo;
    const inactive = repository.archived
      ? "Archived on GitHub"
      : usedBy === null || mine
        ? null
        : usedBy.application === null || usedBy.repo === null
          ? "A project you can't open uses it"
          : `${projectNameOf(usedBy.application) ?? "Another project"} · ${usedBy.repo} uses it`;
    const current =
      recorded != null
        ? String(repository.id) === recorded
        : !replaced &&
          (connected === key ||
            (mine && (relationship.kind === "connected" || relationship.kind === "unknown")));
    // HQ connects another one only once the connection here is gone.
    const different = !current && (replaced || relationship.kind === "connected");
    return {
      repository,
      app,
      installation,
      inactive: inactive ?? (different ? "Disconnect before choosing another repository." : null),
      suggested:
        inactive === null &&
        !different &&
        (recorded != null ? current : anyHeld ? key === held : nameMatches),
      nameMatches,
      current,
      fresh: fresh.has(key),
    };
  });
  const order = (row: PickerRepository) => (row.suggested ? 0 : row.inactive === null ? 1 : 2);
  return rows.toSorted(
    (a, b) => order(a) - order(b) || a.repository.fullName.localeCompare(b.repository.fullName),
  );
}

/**
 * The repository a reconnect is about where none of the accounts' installations reaches it any
 * more (GitHub's lost connection: its account took the app's access away, or never added the app),
 * with the account that holds it where the picker lists that account. The picker says it first,
 * and where to give Mate's app its access again; `null` where nothing is held or a listed account
 * reaches it.
 */
export function heldOutOfReach(
  accounts: ReadonlyArray<PickerAccount>,
  held: string | null,
): { readonly repository: string; readonly account: PickerAccount | null } | null {
  if (held === null) return null;
  const name = held.toLowerCase();
  const reached = accounts.some((each) =>
    each.reach.some(({ repository }) => repository.fullName.toLowerCase() === name),
  );
  if (reached) return null;
  const owner = name.split("/")[0];
  return {
    repository: held,
    account: accounts.find((each) => each.account.toLowerCase() === owner) ?? null,
  };
}

/**
 * The account the picker opens on: the one holding the suggestion, else the account the held
 * repository is on where none reaches it (`heldOutOfReach`), else new arrivals, else the first.
 */
export function openingAccount(
  accounts: ReadonlyArray<PickerAccount>,
  input: {
    readonly repo: string;
    readonly held: string | null;
    readonly fresh: ReadonlySet<string>;
  },
): string | null {
  const has = (test: (repository: GitMirrorRepository) => boolean) =>
    accounts.find((each) => each.reach.some((reached) => test(reached.repository)))?.account;
  return (
    (input.held === null
      ? undefined
      : has((repository) => repository.fullName.toLowerCase() === input.held!.toLowerCase())) ??
    heldOutOfReach(accounts, input.held)?.account?.account ??
    has((repository) => input.fresh.has(repository.fullName.toLowerCase())) ??
    has(
      (repository) =>
        repository.usedBy === null &&
        !repository.archived &&
        nameOf(repository.fullName) === input.repo.toLowerCase(),
    ) ??
    accounts[0]?.account ??
    null
  );
}

/** The picked key of the row for a repository HQ creates: a listed one's `owner/name` always has a slash. */
export const NEW_REPOSITORY = "new";

/**
 * Where the account lets Mate create repositories and has none named like the code, the list offers
 * one that does not exist yet, on top: the installation and app HQ creates it through.
 */
export function newRepositoryOffer(account: PickerAccount, repo: string): PickerCreator | null {
  if (account.creates === null) return null;
  const named = account.reach.some(
    (each) => nameOf(each.repository.fullName) === repo.toLowerCase(),
  );
  return named ? null : account.creates;
}

/** GitHub's rule for a repository's name: 1–100 of letters, digits, `.`, `-` and `_`. */
const REPOSITORY_NAME = /^[A-Za-z0-9._-]{1,100}$/u;

/** Why the new repository can't be created with `name` on `account`, in a short line; `null`: it can. */
export function newRepositoryProblem(account: PickerAccount, name: string): string | null {
  if (name === "") return "Name the new repository.";
  if (name.length > 100) return "GitHub takes names up to 100 characters.";
  if (!REPOSITORY_NAME.test(name)) return "Use letters, digits, dots, dashes and underscores.";
  if (name === "." || name === "..") return "GitHub doesn't accept that name.";
  if (account.reach.some((each) => nameOf(each.repository.fullName) === name.toLowerCase()))
    return `${account.account} already has a repository called ${name}.`;
  return null;
}

/** GitHub's own page for a new repository, filled in: private, on the account, named like the code. */
export const newRepositoryUrl = (account: string, name: string) =>
  `https://github.com/new?${new URLSearchParams({ owner: account, name, visibility: "private" }).toString()}`;

/**
 * Whether the viewer may be sent to install `app`: it is in use, and not another person's own. A
 * personal app's owner holds its key, so nobody else is ever sent to install it, and no step names
 * it (the owner, 2026-11-11, shown a colleague's app by name: "in what case would you ever want to
 * install some random … whatever you have no idea what even is?").
 */
export const mayInstall = (app: GitMirrorAppEntry, viewerId: string | null) =>
  app.setUpBy !== null && (app.ownerType !== "User" || app.setUpBy === viewerId);

/**
 * The app the trip to GitHub installs: the one the viewer set up, else the one the project's
 * other repositories go through, else the oldest — among those the viewer may be sent to
 * (`mayInstall`). The person is never asked which.
 */
function openingApp(
  apps: ReadonlyArray<GitMirrorAppEntry>,
  viewerId: string | null,
  used: ReadonlyArray<number>,
): number | null {
  const own = apps.filter((app) => mayInstall(app, viewerId));
  return (
    own.find((app) => viewerId !== null && app.setUpBy === viewerId)?.appId ??
    used.find((id) => own.some((app) => app.appId === id)) ??
    own[0]?.appId ??
    null
  );
}

/**
 * How this person adds a GitHub account, decided for them: `install` where the organization has an
 * app they may be sent to; `make` where it has none and they are an Owner or Admin — the same trip
 * makes the organization's app first, named `name`, and installs it; `ask` where it has none and
 * they are not: an Owner or Admin sets GitHub up once.
 */
export type GithubTrip =
  | { readonly kind: "install"; readonly app: GitMirrorAppEntry }
  | { readonly kind: "make"; readonly name: string }
  | { readonly kind: "ask" };

export function githubTrip(input: {
  readonly apps: ReadonlyArray<GitMirrorAppEntry>;
  readonly viewerId: string | null;
  readonly used: ReadonlyArray<number>;
  /** An Owner or Admin, where the picker can start HQ's make trip. */
  readonly makes: boolean;
  readonly organization: string | undefined;
}): GithubTrip {
  const id = openingApp(input.apps, input.viewerId, input.used);
  const app = input.apps.find((each) => each.appId === id);
  if (app !== undefined) return { kind: "install", app };
  if (!input.makes) return { kind: "ask" };
  return { kind: "make", name: firstAppName(input.organization, input.apps) };
}

/**
 * The name the organization's app is made with: the organization's ("Acme Mate"), numbered where
 * one of its apps already has that name. GitHub's own page shows it and lets the person change it.
 */
function firstAppName(
  organization: string | undefined,
  apps: ReadonlyArray<GitMirrorAppEntry>,
): string {
  const taken = apps.map((app) => app.name);
  const first = defaultAppName(organization, taken);
  if (first !== "") return first;
  const base = defaultAppName(organization);
  for (let n = 2; n < 10; n += 1) {
    const numbered = `${base.slice(0, APP_NAME_MAX - 2).trimEnd()} ${String(n)}`;
    if (!taken.some((one) => one.toLowerCase() === numbered.toLowerCase())) return numbered;
  }
  return base;
}

/** Said where Connect would act through an app that waits for an Owner or Admin to remake it. */
export const unsealedWords = (app: GitMirrorAppEntry) =>
  `${app.name} waits for an Owner or Admin to remove it and add it again in Settings › Automation before Mate uses it.`;

/** The steps a connect shows, each as HQ's record tells it. */
type ConnectStep = "connect" | "push" | "rules";

/**
 * Once HQ shows the connection, the repository's line (`repositoryLines`, its row's one answer)
 * leads: split mains pause it, and a remote GitHub no longer takes (archived, gone) or one stopped
 * or paused for another reason is stopped, never pushing or in sync. Otherwise the first push takes
 * precedence and a synced app remote waits for its rules reading. Both an answer and a failed read
 * finish that step, so the person can press Done even when GitHub or HQ could not answer.
 */
export function connectProgress(input: {
  readonly answered: boolean;
  readonly entry: RepoListEntry | undefined;
  /** The repository's line as its row says it; `undefined` while it is read. */
  readonly line: RepositoryLine | undefined;
  readonly syncedAt: string | null | undefined;
  readonly rules: RepoGovernanceRead | undefined;
}): ConnectStep | "paused" | "stopped" | "done" {
  const remote = input.entry?.remote;
  if (!input.answered || remote == null || input.line === undefined) return "connect";
  const phase = input.line.connection?.phase;
  if (phase === "copying") return "push";
  if (phase === "paused" || phase === "stopped") return phase;
  if (input.line.tone !== undefined)
    return input.line.fix?.kind === "how-to-fix" ? "paused" : "stopped";
  if (phase === undefined && input.syncedAt === null) return "push";
  if (
    remote.via === "app" &&
    input.syncedAt !== undefined &&
    (input.rules === undefined || input.rules.kind === "reading")
  )
    return "rules";
  return "done";
}

/**
 * What the person saw before leaving for GitHub, so that what came back is told apart: every
 * installation, and every repository name where the page stayed open (a new repository or the
 * app's access in another tab). Back from an install trip the page is new: only the installations
 * it carried back in its address are known, so a whole new account reads as new.
 */
interface SeenBefore {
  readonly installations: ReadonlySet<number>;
  /** Lowercased `owner/name`s; `null` after an install trip. */
  readonly names: ReadonlySet<string> | null;
  /**
   * What GitHub said on the way back (HQ's `github=`): it asked an owner of the account to approve
   * the app first, or installed it where nobody here started it, so it waits for an OK.
   */
  readonly returned?: "requested" | "waiting";
  /** The address parameter it was read from: read once, however often the picker opens. */
  readonly from?: string;
}

const seen = new Map<string, SeenBefore>();
const seenKey = (project: string, repo: string) => JSON.stringify([project, repo]);

/** Notes what is there now, as the person opens GitHub in another tab. */
export function rememberLeaving(project: string, repo: string, apps: GitMirrorApps | null): void {
  if (apps === null || apps.kind !== "ready") return;
  seen.set(seenKey(project, repo), {
    installations: new Set(apps.installations.map((each) => each.installationId)),
    names: new Set(
      apps.installations.flatMap((each) =>
        each.repositories.map((repository) => repository.fullName.toLowerCase()),
      ),
    ),
  });
}

/** The address parameter an install trip carries out and back: `<project>|<repo>|<installation ids>`. */
export const SEEN_PARAM = "connect-seen";

/** `returnTo` carrying the installations there now, so what the trip adds reads as new on return. */
export function returnWithSeen(
  returnTo: string,
  project: string,
  repo: string,
  apps: GitMirrorApps | null,
): string {
  const url = new URL(returnTo, window.location.origin);
  const ids = apps === null || apps.kind !== "ready" ? [] : apps.installations;
  url.searchParams.set(
    SEEN_PARAM,
    [project, repo, ids.map((each) => String(each.installationId)).join(",")].join("|"),
  );
  return url.toString();
}

/**
 * Notes the installations an install trip carried back (`SEEN_PARAM`) and what GitHub said of it
 * (HQ's `github=`); anything else is ignored.
 */
export function rememberSeen(value: string | null | undefined, github?: unknown): void {
  const [project, repo, ids, ...rest] = (value ?? "").split("|");
  if (project === undefined || repo === undefined || ids === undefined || rest.length > 0) return;
  if (project === "" || repo === "") return;
  if (seen.get(seenKey(project, repo))?.from === value) return;
  seen.set(seenKey(project, repo), {
    from: value ?? "",
    installations: new Set(
      ids
        .split(",")
        .map(Number)
        .filter((id) => Number.isSafeInteger(id) && id > 0),
    ),
    names: null,
    ...(github === "requested" || github === "waiting" ? { returned: github } : {}),
  });
}

export const seenBefore = (project: string, repo: string): SeenBefore | null =>
  seen.get(seenKey(project, repo)) ?? null;

/** Repository names (lowercased) in `apps` the person had not seen before leaving. */
export function freshNames(
  apps: GitMirrorApps | null,
  before: SeenBefore | null,
): ReadonlySet<string> {
  if (before === null || apps === null || apps.kind !== "ready") return new Set();
  return new Set(
    apps.installations.flatMap((each) =>
      each.repositories
        .map((repository) => repository.fullName.toLowerCase())
        .filter((name) =>
          before.installations.has(each.installationId)
            ? before.names !== null && !before.names.has(name)
            : true,
        ),
    ),
  );
}
