/**
 * Repository upkeep and the steps for connecting a repository to GitHub.
 * The default view shows a diverged mirror. Use `?upkeep=` to select a different upkeep state.
 *
 * Served by the dev server at `/design-github.html` (`?theme=dark`; `?dialog=` one of `today`,
 * `two-apps`, `back`, `explain`, `explain-two` (as a member), `no-app`, `create` (the account lets
 * Mate create one named like the code), `create-refused`, `token`, `unanswered`, `requested`,
 * `refused`, `connecting`, `pushing`, `rules`, `done` opens the dialog in that step). Open it at the
 * owner's 1786 × 1000.
 *
 * Fixtures only. Nothing here ships — `design-github.html` is not `index.html`, and no route
 * imports this module.
 */
import { repositoryLinesOf } from "@t3tools/client-runtime/data/repositoryLines";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { connectLeadLine } from "~/components/zerops/gitMirror.logic";
import {
  GithubConnectPickerView,
  type GithubConnectPickerViewProps,
} from "~/components/zerops/github/GithubConnectPicker";
import { RepositoryUpkeepView } from "~/components/zerops/github/RepositoryUpkeep";
import {
  GitRepoFacts,
  GitRepoHeading,
  RepoStandingRow,
} from "~/components/zerops/gitBrowser/GitRepoFrame";
import { PageRows } from "~/components/settingsNext/pageRows";
import { GitStorageFigure } from "~/components/zerops/gitBrowser/GitStorageFigure";
import { Button } from "~/components/ui/button";
import type {
  GitMirrorAppEntry,
  GitMirrorApps,
  GitMirrorInstallation,
  GitMirrorRepository,
} from "~/zerops/useGitMirrorApps";
import "../index.css";

const params = new URLSearchParams(location.search);
const DIALOG = params.get("dialog");
const UPKEEP = params.get("upkeep") ?? "diverged";
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const nothing = () => {};
const never = () => new Promise<never>(() => {});

const VIEWER = "user-me";
const PEOPLE: Record<string, string> = { "user-dana": "Dana K.", "user-me": "Alex R." };
const PROJECTS: Record<string, string> = { notes: "Notes", shop: "Demo Shop", tea: "Tea Shop" };

const app = (appId: number, name: string, owner: string, extra: Partial<GitMirrorAppEntry>) =>
  ({
    appId,
    name,
    slug: name.toLowerCase().replace(/ /gu, "-"),
    owner,
    ownerType: "Organization",
    botLogin: `${name.toLowerCase().replace(/ /gu, "-")}[bot]`,
    setUpBy: "user-dana",
    setUpAt: ago(60 * 24 * 30),
    public: true,
    installUrl: `https://github.com/apps/${name.toLowerCase().replace(/ /gu, "-")}/installations/new`,
    appUrl: `https://github.com/apps/${name.toLowerCase().replace(/ /gu, "-")}`,
    installTrip: true,
    unanswered: 0,
    ...extra,
  }) satisfies GitMirrorAppEntry;

const ACME_MATE = app(101, "Acme Mate", "acme", {});
const OCTO_MATE = app(202, "Octo Mate", "octo-dev", { ownerType: "User", setUpBy: VIEWER });

const repository = (
  fullName: string,
  usedBy: GitMirrorRepository["usedBy"] = null,
): GitMirrorRepository => ({
  id: fullName.length,
  fullName,
  private: true,
  defaultBranch: "main",
  usedBy,
  archived: false,
});

const installation = (
  installationId: number,
  appId: number,
  account: string,
  addedBy: string | null,
  repositories: ReadonlyArray<GitMirrorRepository>,
  createsRepositories = false,
): GitMirrorInstallation => ({
  installationId,
  appId,
  account,
  accountType: "Organization",
  standing: "accepted",
  addedBy,
  manageUrl: `https://github.com/organizations/${account}/settings/installations/${String(installationId)}`,
  createsRepositories,
  repositories,
});

const OTHERS = [
  installation(1, ACME_MATE.appId, "acme", "user-dana", [
    repository("acme/notes-app", {
      application: "notes",
      repo: "appdev",
      githubAppId: ACME_MATE.appId,
    }),
  ]),
  installation(2, ACME_MATE.appId, "studio-x", null, [
    repository("studio-x/docs", {
      application: "shop",
      repo: "docsdev",
      githubAppId: ACME_MATE.appId,
    }),
  ]),
];
const MINE = installation(3, OCTO_MATE.appId, "octo-dev", VIEWER, [
  repository("octo-dev/tea-shop"),
  repository("octo-dev/demo-site", {
    application: "shop",
    repo: "appdev",
    githubAppId: OCTO_MATE.appId,
  }),
  repository("octo-dev/dotfiles"),
]);
// The same account through the older app too: listed once, through the one the viewer set up.
const MINE_TWICE = installation(4, ACME_MATE.appId, "octo-dev", VIEWER, MINE.repositories);

const TODAY: GitMirrorApps = { kind: "ready", apps: [ACME_MATE], installations: OTHERS };
const TWO_APPS: GitMirrorApps = {
  kind: "ready",
  apps: [ACME_MATE, OCTO_MATE],
  installations: [...OTHERS, MINE_TWICE, MINE],
};
// One of the viewer's repositories archived on GitHub: listed, inactive, never pressed.
const WITH_ARCHIVED: GitMirrorApps = {
  kind: "ready",
  apps: [ACME_MATE, OCTO_MATE],
  installations: [
    ...OTHERS,
    {
      ...MINE,
      repositories: [
        ...MINE.repositories,
        { ...repository("octo-dev/tea-shop-2019"), archived: true },
      ],
    },
  ],
};
const NO_APP: GitMirrorApps = { kind: "ready", apps: [], installations: [] };
// The viewer's account lets Mate create repositories, and has none named like the code.
const CREATES: GitMirrorApps = {
  kind: "ready",
  apps: [ACME_MATE, OCTO_MATE],
  installations: [
    ...OTHERS,
    installation(
      3,
      OCTO_MATE.appId,
      "octo-dev",
      VIEWER,
      MINE.repositories.filter((each) => each.fullName !== "octo-dev/tea-shop"),
      true,
    ),
  ],
};

const remote = (url: string, extra: Partial<NonNullable<RepoListEntry["remote"]>> = {}) => ({
  url,
  repositoryId: "7",
  keptAt: ago(60 * 24 * 7),
  keptBy: "Alex R.",
  expiresAt: null,
  invalidSince: null,
  via: "token" as const,
  githubAppId: null,
  ...extra,
});

const entry = (
  name: string,
  rest: Partial<RepoListEntry> = {},
  canDelete = true,
): RepoListEntry => ({
  role: "project",
  name,
  mainHead: null,
  main: { branch: "main", head: null, movedAt: null, movedBy: null },
  updatedAt: ago(30),
  ...(canDelete ? { canDelete: { allow: true } } : {}),
  ...rest,
});

/** The same page view, with HQ's offers and repository facts supplied by this flow. */
function Upkeep({ kind }: { readonly kind: string }) {
  const reader = kind === "reader" || kind === "reader-empty";
  const empty = kind === "empty" || kind === "reader-empty";
  const current = empty
    ? entry("tea-shop")
    : kind === "following"
      ? entry("following", { follows: "https://github.com/octo-dev/upstream.git" })
      : kind === "diverged"
        ? entry("docsdev", {
            remote: remote("https://github.com/octo-dev/docs.git", {
              via: "app",
              githubAppId: 202,
              divergedSince: "2026-11-03T10:00:00Z",
            }),
          })
        : reader
          ? entry(
              "appdev",
              {
                remote: remote("https://github.com/octo-dev/tea.git", {
                  via: "app",
                  githubAppId: 202,
                }),
              },
              false,
            )
          : entry("labdev", { remote: remote("https://gitlab.com/octo-dev/lab.git") });
  const held = {
    kind: "disconnect",
    requestId: "request-1",
    target: null,
    via: null,
    appName: null,
    keptAt: null,
  } as const;
  // `storage-near` holds 4.71 GiB of its 5 GiB limit, billed the whole 5 GiB.
  const near = kind === "storage-near";
  const usedBytes = near ? 5_057_323_827 : 110592;
  const figure = {
    usedBytes,
    limitBytes: 5368709120,
    large: near,
    routeBodyLimitBytes: null,
  };
  const opened = useRef({ menu: false, limit: false, save: false });
  useEffect(() => {
    const storage = kind.startsWith("storage");
    if (kind !== "token" && kind !== "empty" && kind !== "reader" && !storage) return;
    // Drive the same trigger and menu item a person uses, as each becomes available.
    const show = () => {
      const trigger = document.querySelector<HTMLButtonElement>(
        `[aria-label="More for ${current.name}"]`,
      );
      if (
        !storage &&
        !opened.current.menu &&
        trigger !== null &&
        trigger.getAttribute("aria-expanded") !== null
      ) {
        opened.current.menu = true;
        trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      }
      if (storage && !opened.current.limit) {
        const press = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
          (each) => each.textContent === "Change limit…",
        );
        if (press) {
          opened.current.limit = true;
          press.click();
        }
      }
      if ((kind === "storage-refused" || kind === "storage-saving") && !opened.current.save) {
        const save = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
        ).find((each) => each.textContent === "Save limit");
        if (save) {
          opened.current.save = true;
          save.click();
        }
      }
      if (
        storage
          ? opened.current.limit &&
            ((kind !== "storage-refused" && kind !== "storage-saving") || opened.current.save)
          : opened.current.menu
      ) {
        observer.disconnect();
      }
    };
    const observer = new MutationObserver(show);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-expanded"],
    });
    show();
    return () => observer.disconnect();
  }, [kind, current.name]);
  return (
    <RepositoryUpkeepView
      entry={current}
      project="tea"
      projectName="Tea Shop"
      orgId="org-acme"
      orgName="Acme Org"
      now={NOW}
      apps={TWO_APPS.kind === "ready" ? TWO_APPS : null}
      writes={!reader}
      admin={!reader}
      dependencies={[]}
      actions={
        reader
          ? {}
          : {
              sendDisconnect: () => ({ requestId: "kit-press", sent: never() }),
              replaceToken: never,
              unfollow: never,
              deleteRepository: never,
            }
      }
      homeStorage={figure}
      storage={{
        view:
          kind === "storage-reading"
            ? { state: "unread", busy: true }
            : kind === "storage-read-refused"
              ? { state: "refused", reason: "role", words: "This read was refused." }
              : kind === "storage-read-failed"
                ? { state: "failed", words: "The storage limit couldn't be read." }
                : kind === "storage-withheld"
                  ? { state: "withheld" }
                  : {
                      state: "known",
                      answer: {
                        capGiB: 5,
                        usedBytes,
                        limitBytes: 5368709120,
                        billedGiB: near ? 5 : 1,
                        priceUsdPer30Days: near ? 0.1 : 0.02,
                      },
                      busy: false,
                      failed: false,
                    },
        offer: reader ? { kind: "refused", reason: "role" } : { kind: "allowed" },
        set: reader
          ? undefined
          : kind === "storage-refused"
            ? async () => {
                throw new Error("This change was refused.");
              }
            : never,
      }}
      pressState={
        kind === "press"
          ? { kind: "working", press: held }
          : kind === "refused"
            ? { kind: "refused", press: held, words: "The disconnect was refused." }
            : kind === "unconfirmed"
              ? {
                  kind: "unconfirmed",
                  press: held,
                  words: "The disconnect wasn't confirmed. Check the row before trying again.",
                }
              : { kind: "none" }
      }
      onSetUpGithub={nothing}
    >
      {({ menu, standing, storage, limit }) => (
        <section className="grid w-180 gap-3 rounded-card border bg-card p-4" data-harness="upkeep">
          <GitRepoHeading
            appId="tea"
            project="Tea Shop"
            repo={current.name}
            actions={
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary">
                  Clone
                </Button>
                {menu}
              </div>
            }
          />
          <GitRepoFacts
            about={null}
            storage={<GitStorageFigure limit={limit} storage={figure} view={storage} />}
          />
          {standing === null ? null : (
            <PageRows>
              <RepoStandingRow openChanges={undefined} standing={standing} />
            </PageRows>
          )}
        </section>
      )}
    </RepositoryUpkeepView>
  );
}

const PICKER: Omit<GithubConnectPickerViewProps, "apps" | "line"> = {
  project: "tea",
  projectName: "Tea Shop",
  repo: "tea-shop",
  entry: entry("tea-shop"),
  rules: undefined,
  usedApps: [],
  viewerId: VIEWER,
  admin: true,
  orgName: "Acme Org",
  nameOf: (id) => PEOPLE[id],
  projectNameOf: (id) => PROJECTS[id],
  authority: null,
  fresh: new Set(),
  returned: null,
  press: { kind: "none" },
  installing: { kind: "idle" },
  density: "full",
  actions: {
    connectViaApp: never,
    createViaApp: never,
    connectToken: never,
    install: never,
    again: nothing,
    checking: false,
    leaving: nothing,
    dismiss: nothing,
    make: async () => false,
    onConnected: nothing,
  },
};

const connected = (synced: string | null): RepoListEntry =>
  entry("tea-shop", {
    remote: remote("https://github.com/octo-dev/tea-shop.git", {
      via: "app",
      githubAppId: 202,
    }),
    mirror: { syncedAt: synced, divergedSince: null },
  });
const SENT = { target: "octo-dev/tea-shop", app: OCTO_MATE } as const;
const PRESS = {
  kind: "connect",
  requestId: "request-1",
  target: "octo-dev/tea-shop",
  via: "app",
  appName: OCTO_MATE.name,
  keptAt: null,
} as const;
/** The same organization as a member sees it: GitHub's own install page, never HQ's trip. */
const AS_MEMBER: GitMirrorApps =
  TWO_APPS.kind === "ready"
    ? { ...TWO_APPS, apps: TWO_APPS.apps.map((app) => ({ ...app, installTrip: false })) }
    : TWO_APPS;
/** GitHub didn't answer about the account the viewer added. */
const SILENT: GitMirrorApps = {
  kind: "ready",
  apps: [ACME_MATE, { ...OCTO_MATE, unanswered: 1 }],
  installations: OTHERS,
};

/** The repository's line as the project's door says it for the fixture's record. */
const lineOf = (record: RepoListEntry | undefined) =>
  record === undefined
    ? undefined
    : repositoryLinesOf([{ ...record, github: null }], {
        now: Date.now(),
        apps: null,
        orgName: undefined,
        offered: true,
      }).lines[0];

function pickerFor(dialog: string): Omit<GithubConnectPickerViewProps, "line"> | null {
  switch (dialog) {
    case "today":
      return { ...PICKER, apps: TODAY };
    case "two-apps":
      return { ...PICKER, apps: TWO_APPS };
    case "archived-repo":
      return { ...PICKER, apps: WITH_ARCHIVED };
    case "back":
      return {
        ...PICKER,
        apps: TWO_APPS,
        fresh: new Set(["octo-dev/tea-shop"]),
      };
    case "explain":
      return { ...PICKER, apps: TODAY, initial: { step: "explain" } };
    case "explain-two":
      return { ...PICKER, apps: AS_MEMBER, admin: false, initial: { step: "explain" } };
    case "unanswered":
      return { ...PICKER, apps: SILENT };
    case "requested":
      return { ...PICKER, apps: TWO_APPS, returned: "requested" };
    case "refused":
      return {
        ...PICKER,
        apps: TWO_APPS,
        press: {
          kind: "refused",
          press: PRESS,
          words:
            "octo-dev/tea-shop is already connected in Demo Shop. Disconnect it there, or pick another repository.",
        },
      };
    case "no-app":
      return { ...PICKER, apps: NO_APP, initial: { step: "explain" } };
    case "create":
      return { ...PICKER, apps: CREATES };
    case "create-refused":
      return {
        ...PICKER,
        apps: CREATES,
        press: {
          kind: "refused",
          press: { ...PRESS, target: "octo-dev/tea-shop" },
          words: "octo-dev hasn't let Mate create repositories yet. Create it on GitHub instead.",
        },
      };
    case "token":
      return { ...PICKER, apps: TWO_APPS, initial: { step: "token" } };
    case "connecting":
      return {
        ...PICKER,
        apps: TWO_APPS,
        press: { kind: "working", press: PRESS },
      };
    case "pushing":
      return {
        ...PICKER,
        apps: TWO_APPS,
        entry: connected(null),
        initial: { sent: SENT },
      };
    case "rules":
      return {
        ...PICKER,
        apps: TWO_APPS,
        entry: connected(ago(0)),
        rules: { kind: "reading" },
        initial: { sent: SENT },
      };
    case "done":
      return {
        ...PICKER,
        apps: TWO_APPS,
        entry: connected(ago(0)),
        rules: { kind: "read", governance: "no_ruleset" },
        initial: { sent: SENT },
      };
    // Connected to a repository archived on GitHub: HQ marks it lost and never pushes there.
    case "archived":
      return {
        ...PICKER,
        apps: TWO_APPS,
        entry: entry("tea-shop", {
          remote: remote("https://github.com/octo-dev/tea-shop.git", {
            via: "app",
            githubAppId: 202,
            invalidSince: ago(0),
            githubState: "archived",
          }),
        }),
        initial: { sent: SENT },
      };
    // Connected to a repository that was ahead: HQ found the mains apart and moves neither.
    case "paused":
      return {
        ...PICKER,
        apps: TWO_APPS,
        recovery: { name: "Nova", ask: nothing },
        entry: {
          ...connected(null),
          mirror: { syncedAt: null, divergedSince: ago(1) },
        },
        initial: { sent: SENT },
      };
    default:
      return null;
  }
}

function Harness() {
  const picker = DIALOG === null ? null : pickerFor(DIALOG);
  return (
    <div className="flex min-h-screen flex-wrap content-start gap-8 bg-background p-8 text-foreground">
      <Upkeep kind={UPKEEP} />
      {picker === null ? null : (
        <Dialog onOpenChange={nothing} open>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Connect tea-shop to GitHub</DialogTitle>
              <DialogDescription>{connectLeadLine("tea-shop")}</DialogDescription>
            </DialogHeader>
            <GithubConnectPickerView {...picker} line={lineOf(picker.entry)} />
          </DialogPopup>
        </Dialog>
      )}
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
