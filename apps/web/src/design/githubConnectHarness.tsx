/**
 * Connecting a code repository to GitHub: the project page's Repositories rows in every state
 * (not on GitHub, pushing, in sync, diverged, app removed, app not on the account, token refused,
 * token running out, disconnecting) and the connect dialog in each of its steps.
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
import { RepoRowsView } from "~/components/zerops/github/GithubRepoRows";
import { RepositoryUpkeepView } from "~/components/zerops/github/RepositoryUpkeep";
import { GitRepoHeading, GitRepoFacts } from "~/components/zerops/gitBrowser/GitRepoFrame";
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
const ROW = params.get("row");
const UPKEEP = params.get("upkeep");
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const inDays = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
const nothing = () => {};
const never = () => new Promise<never>(() => {});

const VIEWER = "user-me";
const PEOPLE: Record<string, string> = { "user-dana": "Dana K.", "user-me": "Ales R." };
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
  keptBy: "Ales R.",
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
  name,
  mainHead: null,
  updatedAt: ago(30),
  ...(canDelete ? { canDelete: { allow: true } } : {}),
  ...rest,
});

const ROWS: ReadonlyArray<RepoListEntry> = [
  entry("tea-shop"),
  entry("pushing", {
    remote: remote("https://github.com/octo-dev/pushing.git", { via: "app", githubAppId: 202 }),
    mirror: { syncedAt: null, divergedSince: null },
  }),
  entry("appdev", {
    remote: remote("https://github.com/octo-dev/tea-api.git", {
      via: "app",
      githubAppId: 202,
    }),
    mirror: { syncedAt: ago(4), divergedSince: null },
  }),
  entry("docsdev", {
    remote: remote("https://github.com/studio-x/docs.git", {
      via: "app",
      githubAppId: 101,
      divergedSince: "2026-11-03T10:00:00Z",
    }),
    mirror: { syncedAt: ago(60 * 24 * 6), divergedSince: "2026-11-03T10:00:00Z" },
  }),
  entry("demodev", {
    remote: remote("https://github.com/octo-dev/demo-site.git", {
      via: "app",
      githubAppId: null,
      invalidSince: "2026-11-08T10:00:00Z",
    }),
  }),
  entry("webdev", {
    remote: remote("https://github.com/octo-dev/web.git", {
      via: "app",
      githubAppId: 101,
      invalidSince: "2026-11-08T10:00:00Z",
    }),
  }),
  entry("labdev", {
    remote: remote("https://gitlab.com/octo-dev/lab.git", {
      via: "token",
      invalidSince: "2026-11-03T10:00:00Z",
    }),
  }),
  entry("appsdev", {
    remote: remote("https://github.com/octo-dev/apps-test.git", {
      via: "token",
      expiresAt: inDays(11),
    }),
    mirror: { syncedAt: ago(90), divergedSince: null },
  }),
  entry("gone", {
    remote: remote("https://github.com/octo-dev/gone.git", { via: "app", githubAppId: 202 }),
    mirror: { syncedAt: ago(60), divergedSince: null },
  }),
];

function Rows() {
  return (
    <section className="grid w-180 gap-1 rounded-card border bg-card p-3" data-harness="rows">
      <h2 className="px-2 text-body font-medium text-muted-foreground">Repositories</h2>
      <RepoRowsView
        admin
        apps={TWO_APPS.kind === "ready" ? TWO_APPS : null}
        authority={null}
        now={NOW}
        onConnect={nothing}
        orgId="org-acme"
        orgName="Acme Org"
        pressOf={(repo) => (repo === "gone" ? "disconnecting" : null)}
        project="tea"
        repos={
          ROW === "connected"
            ? [ROWS[2]!]
            : ROW === "unconnected"
              ? [ROWS[0]!]
              : ROW === "fix"
                ? [ROWS[3]!]
                : ROWS
        }
      />
    </section>
  );
}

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
  } as const;
  const figure = {
    usedBytes: 110592,
    limitBytes: 5368709120,
    large: false,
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
        !opened.current.menu &&
        trigger !== null &&
        trigger.getAttribute("aria-expanded") !== null
      ) {
        opened.current.menu = true;
        trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      }
      if (storage && !opened.current.limit) {
        const item = Array.from(
          document.querySelectorAll<HTMLElement>('[data-slot="menu-item"]'),
        ).find((each) => each.textContent?.includes("Storage limit"));
        if (item) {
          opened.current.limit = true;
          item.click();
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
        opened.current.menu &&
        (!storage ||
          (opened.current.limit &&
            ((kind !== "storage-refused" && kind !== "storage-saving") || opened.current.save)))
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
          : { sendDisconnect: never, replaceToken: never, unfollow: never, deleteRepository: never }
      }
      homeStorage={figure}
      storage={{
        view:
          kind === "storage-reading"
            ? { state: "unread", busy: true }
            : kind === "storage-read-refused"
              ? { state: "refused", reason: "role", words: "HQ refused the storage read." }
              : kind === "storage-read-failed"
                ? { state: "failed", words: "HQ couldn't read the storage limit." }
                : kind === "storage-withheld"
                  ? { state: "withheld" }
                  : {
                      state: "known",
                      answer: { capGiB: 5, usedBytes: 110592, limitBytes: 5368709120 },
                      busy: false,
                      failed: false,
                    },
        offer: reader ? { kind: "refused", reason: "role" } : { kind: "allowed" },
        set: reader
          ? undefined
          : kind === "storage-refused"
            ? async () => {
                throw new Error("HQ refused this change.");
              }
            : never,
      }}
      pressState={
        kind === "press"
          ? { kind: "working", press: held, answered: false }
          : kind === "refused"
            ? { kind: "refused", press: held, words: "HQ refused the disconnect." }
            : kind === "unconfirmed"
              ? {
                  kind: "unconfirmed",
                  press: held,
                  words: "HQ couldn't confirm the disconnect. Check the row before trying again.",
                }
              : { kind: "none" }
      }
      onSetUpGithub={nothing}
    >
      {({ menu, status, storage }) => (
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
            storage={<GitStorageFigure storage={figure} view={storage} />}
          />
          {status}
        </section>
      )}
    </RepositoryUpkeepView>
  );
}

const PICKER: Omit<GithubConnectPickerViewProps, "apps"> = {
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

function pickerFor(dialog: string): GithubConnectPickerViewProps | null {
  switch (dialog) {
    case "today":
      return { ...PICKER, apps: TODAY };
    case "two-apps":
      return { ...PICKER, apps: TWO_APPS };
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
        press: { kind: "working", press: PRESS, answered: false },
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
      {UPKEEP === null ? <Rows /> : <Upkeep kind={UPKEEP} />}
      {picker === null ? null : (
        <Dialog onOpenChange={nothing} open>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Connect tea-shop to GitHub</DialogTitle>
              <DialogDescription>{connectLeadLine("tea-shop")}</DialogDescription>
            </DialogHeader>
            <GithubConnectPickerView {...picker} />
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
