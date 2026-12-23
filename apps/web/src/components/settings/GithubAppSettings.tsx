/**
 * Settings › Automation › GitHub: the GitHub accounts Mate works in, which is what people come
 * here for, as rows — each its name, the repositories Mate may use there and how many of Mate's
 * code repositories are connected to one, and the way to its repositories on GitHub. Mate works
 * on GitHub as a bot (a GitHub app the organization made); an organization may have several, so
 * the accounts stand under one quiet line per bot: its name, the login it writes as, whose it is
 * where it is a person's own account (it leaves with them), who set it up. What is done to a bot
 * is behind its menu: add an account with it, open it on GitHub, remove it — *Remove…* names every
 * Mate repository that stops before HQ forgets it.
 *
 * The accounts and bots open in place under GitHub's *Manage*; what needs a person about them
 * stands on the page itself, a row each under GitHub's: an account added on GitHub waits for the
 * Owner's or an Admin's Accept or Suspend, and Mate uses none of its repositories meanwhile; a bot
 * nobody set up is used for nothing until an Owner or Admin removes it and adds it again; a bot on
 * a person's own account leaves with them; an account GitHub suspended it on, with its Resume.
 *
 * *Add a GitHub account* is the one press, and which bot the account goes on is decided, never
 * asked (`addingApp`): the one the person set up, else the organization's; with none of its own
 * it opens the form that makes one from HQ's manifest — GitHub's own "new app" page in this tab,
 * back here after (`?github=connected`) — which never replaces another. *Add another bot* opens
 * that form outright.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  shownHqListNavigationAtom,
  type TaskSourceSettingValue,
} from "@t3tools/client-runtime/data";
import type { HqGithubManifestRequest, HqGithubManifestView } from "@t3tools/shared/hqGithub";
import { GithubIcon, MoreHorizontalIcon } from "lucide-react";
import { useCallback, useState } from "react";

import { appBasePath } from "~/basePath";
import { originTripBack } from "~/components/zerops/github/githubTripPress";
import { postManifest } from "~/zerops/githubManifestPost";
import { useBackOnPage } from "~/zerops/useBackOnPage";
import { useGithubApp } from "~/zerops/useTaskSourceSettings";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Button, InlineButton } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { OutLink, settingDay } from "./automationParts";
import { ConnectCard, ConnectStep, KeyField } from "./ConnectFlow";
import {
  addingApp,
  appNameProblem,
  appOwner,
  appSetUpWords,
  defaultAppName,
  GITHUB_ONE_LINE,
  githubConnected,
  githubInstallReturnTo,
  type GithubAppRow,
  githubReturnLine,
  githubReturnTo,
  type GithubReturn,
  githubSection,
  githubStatus,
  type NameOf,
  NOBODY_NAMED,
} from "./automationSettings.logic";
import { IntegrationAction, IntegrationProblem, IntegrationRow } from "./IntegrationRow";
import { searchableSetting } from "./settingsSearch";
import { taskSourceProblem, workingWords } from "./taskSourcesSettings.logic";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";

interface GithubAppControls {
  readonly read: TaskSourceSettingValue<"hqGithub">;
  /** Reads the apps again, where HQ's answer failed. */
  readonly again: () => void;
  readonly manifest: (request: HqGithubManifestRequest) => Promise<HqGithubManifestView | null>;
  /** GitHub's install page for an app, with a one-time state from HQ, or `null` where HQ refused. */
  readonly install: (githubAppId: number, returnTo: string) => Promise<string | null>;
  /** HQ forgets an app and its installations. */
  readonly forget: (githubAppId: number) => void;
  /** Mate acts on a waiting installation's repositories. */
  readonly accept: (installationId: number) => void;
  /** GitHub suspends an installation. */
  readonly suspend: (installationId: number) => void;
  /** GitHub resumes an installation an app suspended. */
  readonly resume: (installationId: number) => void;
}

/** An HQ application's name by its id, as HQ's structure names it. */
type ApplicationNameOf = (applicationId: string) => string | undefined;
const NO_APPLICATIONS: ApplicationNameOf = () => undefined;

/** Settings › Automation's GitHub rows, read and wired. */
export function GithubAppSettings({
  admin,
  returned,
  returnedApp = null,
}: {
  readonly admin: boolean;
  /** How GitHub brought the person back here, if it did. */
  readonly returned: GithubReturn;
  /** The app whose install trip brought the person back, if one did. */
  readonly returnedApp?: number | null;
}) {
  const { read, write, manifest, install, again, forget } = useGithubApp();
  const [question] = useState(() => originTripBack());
  const { activeOrganization, user } = useZeropsSession();
  const nameOf = usePersonNames(activeOrganization?.id);
  const navigation = useAtomValue(shownHqListNavigationAtom);
  const applicationOf = useCallback<ApplicationNameOf>(
    (applicationId) => navigation.structure?.apps.find((app) => app.id === applicationId)?.name,
    [navigation],
  );
  return (
    <GithubAppView
      admin={admin}
      applicationOf={applicationOf}
      nameOf={nameOf}
      controls={{
        read,
        manifest,
        install,
        again,
        forget,
        accept: (installationId) => {
          write({ kind: "github-accept", installationId });
        },
        suspend: (installationId) => {
          write({ kind: "github-suspend", installationId });
        },
        resume: (installationId) => {
          write({ kind: "github-resume", installationId });
        },
      }}
      onOpen={(url) => {
        window.location.assign(url);
      }}
      onPost={(view) => {
        postManifest(document, view);
      }}
      organization={activeOrganization?.name ?? null}
      returnTo={githubReturnTo(window.location.origin, appBasePath())}
      returned={returned}
      returnedApp={returnedApp}
      question={returned === null ? null : question}
      viewerId={user?.id ?? null}
    />
  );
}

/** The press under way, and the bot it is for: its words show on that bot's group alone. */
interface Pressed {
  readonly appId: number;
  readonly verb: "github-install" | "github-forget" | "github-resume";
}

/**
 * GitHub's row, its accounts and bots opened in place under Manage, and under it a row for each
 * thing about them that needs a person: an account waiting for an OK, one GitHub suspended, a bot
 * nobody set up, a bot on a person's own account.
 */
export function GithubAppView({
  controls,
  admin,
  organization,
  returnTo,
  returned,
  returnedApp = null,
  onPost,
  onOpen,
  viewerId = null,
  nameOf = NOBODY_NAMED,
  applicationOf = NO_APPLICATIONS,
  defaultOpen = false,
  defaultCreating = false,
  defaultRemoving = null,
  question = null,
}: {
  readonly controls: GithubAppControls;
  /**
   * The origin card a trip to GitHub left from in the last 15 minutes, to go back to: GitHub's own
   * page brings the person here, not to the question it was opened for.
   */
  readonly question?: string | null;
  /** What Manage opens shown from the start: the flow's. */
  readonly defaultOpen?: boolean;
  /** The create form opened from the start: the flow's. */
  readonly defaultCreating?: boolean;
  /** The remove guard of this bot opened from the start: the flow's. */
  readonly defaultRemoving?: number | null;
  readonly admin: boolean;
  /** The Zerops organization's name: a new bot's first name, and what a bot is removed from. */
  readonly organization: string | null;
  readonly returnTo: string;
  readonly returned: GithubReturn;
  /** The bot whose install trip brought the person back, if one did. */
  readonly returnedApp?: number | null;
  /** Hands GitHub the manifest: the page leaves for GitHub's. */
  readonly onPost: (view: HqGithubManifestView) => void;
  /** Opens GitHub's install page in this tab: GitHub brings the person back here. */
  readonly onOpen: (url: string) => void;
  /** The person looking: *Add a GitHub account* uses the bot they set up, where they did. */
  readonly viewerId?: string | null;
  /** A member's name by Zerops user id, as the organization's member list names them. */
  readonly nameOf?: NameOf;
  /** An HQ application's name by its id. */
  readonly applicationOf?: ApplicationNameOf;
}) {
  const { read } = controls;
  const section = githubSection(read.setting, admin);
  const [open, setOpen] = useState(
    defaultOpen || defaultCreating || defaultRemoving !== null || returned !== null,
  );
  const [creating, setCreating] = useState(defaultCreating);
  const [removing, setRemoving] = useState<number | null>(defaultRemoving);
  const [pressed, setPressed] = useState<Pressed | null>(null);
  const working = read.action.kind === "working";
  /** The words of a press under way on this bot, else `null`. */
  const underWay = (appId: number): string | null =>
    read.action.kind === "working" && pressed?.appId === appId && read.action.verb === pressed.verb
      ? workingWords(pressed.verb)
      : null;
  const problem = taskSourceProblem(read.action);
  const back = githubReturnLine(returned, section, returnedApp);
  const apps = section.kind === "apps" ? section.apps : [];
  const manage = section.kind === "apps" && section.manage;
  const connected = read.setting.state === "known" && githubConnected(read.setting.held);
  const install = (appId: number) => {
    setPressed({ appId, verb: "github-install" });
    void controls.install(appId, githubInstallReturnTo(returnTo, appId)).then((url) => {
      if (url !== null) onOpen(url);
    });
  };
  const startCreating = () => {
    setOpen(true);
    setCreating(true);
    setRemoving(null);
  };
  // Which bot a new account goes on is decided here, never asked: no bot of the organization's
  // own, and the press makes it first.
  const adding = addingApp(apps, viewerId);
  // One line, whatever lands: a refusal, the return from GitHub, or where it stands.
  const line =
    problem !== null ? (
      <Text role="alert" variant="error">
        {problem}
      </Text>
    ) : back !== null ? (
      <span role="status">{back}</span>
    ) : section.kind === "reading" ? (
      <Skeleton className="h-4 w-48" />
    ) : section.kind === "apps" && apps.length === 0 && manage ? (
      GITHUB_ONE_LINE
    ) : (
      githubStatus(section)
    );
  const press =
    section.kind === "failed" ? (
      <Button onClick={controls.again} size="sm" variant="secondary">
        Try again
      </Button>
    ) : section.kind !== "apps" || (apps.length === 0 && !manage) ? undefined : apps.length ===
      0 ? (
      // The steps to make Mate's bot carry their own Cancel.
      <IntegrationAction closeWords={null} onToggle={startCreating} open={open}>
        Connect
      </IntegrationAction>
    ) : (
      <IntegrationAction
        closeWords="Close"
        onToggle={() => {
          setOpen(!open);
          setCreating(false);
          setRemoving(null);
        }}
        open={open}
      >
        {manage ? "Manage" : "Show"}
      </IntegrationAction>
    );
  return (
    <>
      <IntegrationRow
        action={press}
        id={searchableSetting("automation-github").id}
        line={line}
        mark={<GithubIcon />}
        name="GitHub"
        open={open && section.kind === "apps"}
        state={
          section.kind === "reading"
            ? { kind: "checking" }
            : connected
              ? { kind: "on", words: "Connected" }
              : { kind: "none" }
        }
        surface="settings-github"
      >
        {section.kind === "apps" ? (
          <>
            {back === null || question === null ? null : (
              <Text data-github-question="" render={<p />} variant="note">
                You came here from a Mate's question about its code.{" "}
                <InlineButton className="inline" render={<a href={question} />}>
                  Back to the question
                </InlineButton>
              </Text>
            )}
            {apps.length === 0 ? null : (
              <ul className="grid gap-5" data-zerops-surface="settings-github-apps">
                {apps.map((app) => (
                  <BotGroup
                    app={app}
                    applicationOf={applicationOf}
                    busy={working}
                    key={app.appId}
                    manage={manage}
                    nameOf={nameOf}
                    onCancelRemove={() => {
                      setRemoving(null);
                    }}
                    onInstall={() => {
                      install(app.appId);
                    }}
                    onRemove={() => {
                      setPressed({ appId: app.appId, verb: "github-forget" });
                      setRemoving(null);
                      controls.forget(app.appId);
                    }}
                    onStartRemove={() => {
                      setRemoving(app.appId);
                      setCreating(false);
                    }}
                    organization={organization}
                    removing={removing === app.appId}
                    underWay={underWay(app.appId)}
                  />
                ))}
              </ul>
            )}
            {!manage ? null : creating ? (
              <CreateApp
                busy={working}
                first={apps.length === 0}
                onCancel={() => {
                  setCreating(false);
                  if (apps.length === 0) setOpen(false);
                }}
                onCreate={async (request) => {
                  const view = await controls.manifest(request);
                  if (view !== null) onPost(view);
                  return view !== null;
                }}
                organization={organization}
                returnTo={returnTo}
                taken={apps.map((app) => app.name)}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button
                  disabled={working}
                  onClick={() => {
                    setRemoving(null);
                    if (adding === null) setCreating(true);
                    else install(adding.appId);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {adding !== null &&
                  underWay(adding.appId) !== null &&
                  pressed?.verb === "github-install" ? (
                    <>
                      <Spinner />
                      Opening GitHub…
                    </>
                  ) : (
                    "Add a GitHub account"
                  )}
                </Button>
                <span className="text-caption">
                  <InlineButton disabled={working} onClick={startCreating} tone="muted">
                    Add another bot
                  </InlineButton>
                </span>
              </div>
            )}
          </>
        ) : null}
      </IntegrationRow>
      {apps.map((app) => (
        <BotProblems
          app={app}
          busy={working}
          key={app.appId}
          manage={manage}
          onAccept={controls.accept}
          onMakeAnother={startCreating}
          onRemove={() => {
            setOpen(true);
            setCreating(false);
            setRemoving(app.appId);
          }}
          onResume={(installationId) => {
            setPressed({ appId: app.appId, verb: "github-resume" });
            controls.resume(installationId);
          }}
          onSuspend={controls.suspend}
          underWay={underWay(app.appId)}
        />
      ))}
    </>
  );
}

/**
 * What about one bot needs a person, a row each under GitHub's: a bot nobody set up, a bot on a
 * person's own account, an account GitHub suspended it on, an account waiting for an OK. Each has
 * its press where the person may give it.
 */
function BotProblems({
  app,
  manage,
  busy,
  underWay,
  onRemove,
  onMakeAnother,
  onAccept,
  onSuspend,
  onResume,
}: {
  readonly app: GithubAppRow;
  readonly manage: boolean;
  readonly busy: boolean;
  readonly underWay: string | null;
  readonly onRemove: () => void;
  readonly onMakeAnother: () => void;
  readonly onAccept: (installationId: number) => void;
  readonly onSuspend: (installationId: number) => void;
  readonly onResume: (installationId: number) => void;
}) {
  return (
    <>
      {app.seal.kind === "needed" ? (
        <IntegrationProblem
          action={
            manage ? (
              <Button disabled={busy} onClick={onRemove} size="sm" variant="secondary">
                Remove…
              </Button>
            ) : undefined
          }
          line={
            manage
              ? "Mate uses it for nothing: remove it and add it again"
              : "Mate uses it for nothing until an Owner or Admin adds it again"
          }
          surface="settings-github-unsealed"
          title={`Nobody is recorded to have set up ${app.name}`}
        />
      ) : null}
      {app.personal ? (
        <IntegrationProblem
          action={
            manage ? (
              <Button disabled={busy} onClick={onMakeAnother} size="sm" variant="secondary">
                Add another bot
              </Button>
            ) : undefined
          }
          line={`It leaves with ${app.owner} if they go`}
          surface="settings-github-personal"
          title={`${app.name} is on ${app.owner}'s own account`}
        />
      ) : null}
      {app.installations
        .filter((installation) => installation.suspended)
        .map((installation) => (
          <IntegrationProblem
            action={
              manage ? (
                <Button
                  disabled={busy}
                  onClick={() => {
                    onResume(installation.id);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {underWay === null ? "Resume" : underWay}
                </Button>
              ) : undefined
            }
            key={installation.id}
            line="Suspended on GitHub: Mate does nothing there"
            surface="settings-github-suspended"
            title={installation.account ?? `Installation ${String(installation.id)}`}
          />
        ))}
      {app.waiting.map((installation) => (
        <IntegrationProblem
          action={
            manage ? (
              <>
                <Button
                  disabled={busy}
                  onClick={() => {
                    onSuspend(installation.id);
                  }}
                  size="sm"
                  variant="ghost"
                >
                  Suspend
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => {
                    onAccept(installation.id);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  Accept
                </Button>
              </>
            ) : undefined
          }
          key={installation.id}
          line={`${manage ? "Waits for your OK" : "Waits for an Owner's or Admin's OK"} · ${
            installation.repositories.length === 0
              ? "no repositories"
              : installation.repositories.join(", ")
          }`}
          surface="settings-github-waiting"
          title={`${installation.account} added ${app.name} on GitHub`}
        />
      ))}
    </>
  );
}

/** An account's face on GitHub: an organization's is a rounded square, a person's a circle. */
function AccountFace({
  account,
  type,
}: {
  readonly account: string | null;
  readonly type: "Organization" | "User" | null;
}) {
  const shape = type === "User" ? "rounded-full" : "rounded-control";
  return account === null ? (
    <span aria-hidden className={`size-5 shrink-0 bg-muted ${shape}`} />
  ) : (
    <img
      alt=""
      className={`size-5 shrink-0 bg-muted ${shape}`}
      height={20}
      src={`https://github.com/${encodeURIComponent(account)}.png?size=40`}
      width={20}
    />
  );
}

/**
 * One bot and the GitHub accounts Mate works in through it. The accounts are the rows — what
 * people come here for: each its name, what Mate may use there and how much of it is connected,
 * and the way to its repositories on GitHub. The bot is one quiet line over them: its name, the
 * login it writes as, whose it is where it is a person's own, who set it up; what is done to the
 * bot itself is behind its menu. What needs a person about them stands on the page itself
 * (`BotProblems`), not here.
 */
function BotGroup({
  app,
  manage,
  busy,
  removing,
  organization,
  nameOf,
  applicationOf,
  underWay,
  onInstall,
  onStartRemove,
  onCancelRemove,
  onRemove,
}: {
  readonly app: GithubAppRow;
  /** This person may add accounts, judge what waits, or remove. */
  readonly manage: boolean;
  readonly busy: boolean;
  /** Its remove guard is open. */
  readonly removing: boolean;
  readonly organization: string | null;
  readonly nameOf: NameOf;
  readonly applicationOf: ApplicationNameOf;
  /** A press under way on this bot, in its words; `null` when none is. */
  readonly underWay: string | null;
  readonly onInstall: () => void;
  readonly onStartRemove: () => void;
  readonly onCancelRemove: () => void;
  readonly onRemove: () => void;
}) {
  const setUp = appSetUpWords(app.seal, nameOf, settingDay);
  const unsealed = app.seal.kind === "needed";
  const rows = app.installations.length;
  return (
    <li className="grid gap-1.5" data-zerops-surface="settings-github-app">
      <div className="flex min-h-7 items-center gap-2">
        <Text className="min-w-0 flex-1" render={<p />} variant="note">
          <span className="font-medium text-foreground">{app.name}</span> · {app.botLogin}
          {setUp === null ? null : ` · ${setUp}`}
        </Text>
        {underWay === null ? null : (
          <Text className="shrink-0" variant="meta" role="status">
            {underWay}
          </Text>
        )}
        {manage ? (
          // The dots end where the rows' links do: the press's own inset is taken back.
          <span className="-me-1.5 flex shrink-0">
            <Menu>
              <MenuTrigger
                aria-label={`More for ${app.name}`}
                render={<Button size="icon-sm" variant="ghost" />}
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </MenuTrigger>
              <MenuPopup align="end" width="fit">
                <MenuItem disabled={busy || unsealed} onClick={onInstall}>
                  Add an account with this bot
                </MenuItem>
                <MenuItem render={<a href={app.appUrl} rel="noreferrer" target="_blank" />}>
                  Open the bot on GitHub ↗
                </MenuItem>
                <MenuSeparator />
                <MenuItem disabled={busy} onClick={onStartRemove} variant="destructive">
                  Remove…
                </MenuItem>
              </MenuPopup>
            </Menu>
          </span>
        ) : (
          <span className="shrink-0 text-caption">
            <OutLink href={app.appUrl}>The bot on GitHub</OutLink>
          </span>
        )}
      </div>
      {rows === 0 ? (
        <List edges>
          <Text className="py-2" render={<p />} variant="note">
            No GitHub account added yet.
          </Text>
        </List>
      ) : (
        <List data-zerops-surface="settings-github-installations" edges render={<ul />}>
          {app.installations.map((installation) => {
            const by = installation.addedBy === null ? undefined : nameOf(installation.addedBy);
            return (
              <li
                className="flex items-center gap-2.5 py-2 text-caption max-sm:flex-wrap"
                key={installation.id}
              >
                <AccountFace account={installation.account} type={installation.accountType} />
                <Text className="max-sm:min-w-0 max-sm:flex-1" variant="heading">
                  {installation.account ?? `Installation ${String(installation.id)}`}
                </Text>
                <span className="min-w-0 flex-1 text-muted-foreground max-sm:order-last max-sm:w-full max-sm:flex-none max-sm:ps-7.5">
                  {installation.line}
                  {by === undefined ? null : ` · added by ${by}`}
                </span>
                {installation.manageUrl === null ? null : (
                  <OutLink href={installation.manageUrl}>Repositories</OutLink>
                )}
              </li>
            );
          })}
        </List>
      )}
      {app.privateTo === null ? null : (
        <Text render={<p />} variant="note">
          This bot can only be added to {app.privateTo.owner}. To add other GitHub accounts,{" "}
          {app.privateTo.settings ? (
            <>
              <OutLink href={app.privateTo.url}>make it public on GitHub</OutLink>.
            </>
          ) : (
            <>
              its owner makes it public in its settings on GitHub, under Advanced:{" "}
              <OutLink href={app.privateTo.url}>the bot on GitHub</OutLink>.
            </>
          )}
        </Text>
      )}
      {removing ? (
        <Card variant="inset">
          <div className="grid gap-2 p-3" data-zerops-surface="settings-github-remove" role="group">
            <Text render={<p />} variant="heading">
              Remove {app.name} from {organization ?? "this organization"}?
            </Text>
            {app.uses.length === 0 ? (
              <Text render={<p />} variant="note">
                No repository in Mate is connected through it.
              </Text>
            ) : (
              <>
                <Text render={<p />} variant="note">
                  These stop until they're connected through another bot or a token:
                </Text>
                <ul className="grid gap-1 text-caption">
                  {app.uses.map((use) => (
                    <li
                      className="text-foreground"
                      key={`${use.application ?? ""}/${use.repo ?? use.fullName}`}
                    >
                      {use.application === null || use.repo === null
                        ? "A project you can't open"
                        : `${applicationOf(use.application) ?? "Another project"} · ${use.repo}`}{" "}
                      → <Text variant="code">{use.fullName}</Text>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <Text render={<p />} variant="note">
              The bot stays on GitHub: delete it in its settings there.
            </Text>
            <div className="flex gap-2">
              <Button disabled={busy} onClick={onRemove} size="sm" variant="destructive">
                Remove bot
              </Button>
              <Button onClick={onCancelRemove} size="sm" variant="ghost">
                Cancel
              </Button>
            </div>
          </div>
        </Card>
      ) : null}
    </li>
  );
}

function CreateApp({
  organization,
  taken,
  returnTo,
  busy,
  first,
  onCancel,
  onCreate,
}: {
  readonly organization: string | null;
  /** The names of the organization's bots: the first name offered is none of them. */
  readonly taken: ReadonlyArray<string>;
  readonly returnTo: string;
  readonly busy: boolean;
  /** The organization has no bot yet: this makes its first, and adds its first account. */
  readonly first: boolean;
  readonly onCancel: () => void;
  /** Whether GitHub's page takes over: false where HQ refused. */
  readonly onCreate: (request: HqGithubManifestRequest) => Promise<boolean>;
}) {
  const [owner, setOwner] = useState("");
  const [name, setName] = useState(() => defaultAppName(organization, taken));
  const [refusal, setRefusal] = useState<string | null>(null);
  // Pressed and GitHub's page not yet here: the press says so until the browser leaves.
  const [leaving, setLeaving] = useState(false);
  useBackOnPage(useCallback(() => setLeaving(false), []));
  return (
    <ConnectCard
      busy={busy || leaving}
      note={
        first
          ? "GitHub brings you back here once the bot is made and its first account is added."
          : "GitHub brings you back here once it is made. The organization's other bots stay as they are."
      }
      onCancel={onCancel}
      onSubmit={() => {
        const problem = appNameProblem(name);
        setRefusal(problem);
        if (problem !== null) return;
        setLeaving(true);
        void onCreate({ owner: appOwner(owner), name: name.trim(), returnTo }).then((left) => {
          if (!left) setLeaving(false);
        });
      }}
      ready
      submit={leaving ? "Opening GitHub…" : "Continue on GitHub"}
    >
      <ConnectStep
        help="Mate works on GitHub as a bot. People see its name on everything Mate writes there."
        n={1}
        title={first ? "Name Mate's bot" : "Name the new bot"}
      >
        <KeyField
          autoFocus
          hint="Up to 34 characters."
          label="Bot name"
          maxLength={34}
          onChange={setName}
          problem={refusal}
          value={name}
        />
        <KeyField
          hint="The GitHub organization the bot belongs to, or empty for your own account. A bot on your own account goes with you if you leave."
          label="GitHub organization"
          onChange={setOwner}
          placeholder="Your own account"
          value={owner}
        />
      </ConnectStep>
      <ConnectStep
        help="Press Create GitHub App on GitHub's page, then pick the account and the repositories Mate may use."
        n={2}
        title="Finish on GitHub"
      />
    </ConnectCard>
  );
}
