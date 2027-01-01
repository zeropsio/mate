/** A repository's upkeep, using the same held press and operations as the project row. */
import { GITHUB_DISCONNECTED } from "@t3tools/client-runtime/zerops/standingTable";
import { oneOrMany } from "@t3tools/shared/listWords";
import { OperationStopped } from "@t3tools/client-runtime/data";
import { HqError } from "@t3tools/client-runtime/zerops/hq";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { GitHomeAbout } from "@t3tools/shared/hqGitBrowse/home";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  ArrowUpRightIcon,
  KeyRoundIcon,
  Link2Icon,
  MoreHorizontalIcon,
  Trash2Icon,
  UnlinkIcon,
} from "lucide-react";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Dialog, DialogPopup as StoragePopup } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { Popover, PopoverPopup } from "~/components/ui/popover";
import { useInstallationAction } from "~/zerops/useInstallationAccept";
import { StatusMark } from "~/components/ui/status-mark";
import { installWay, mayInstall } from "./githubConnect.logic";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { type GitMirror, useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNowMs } from "~/zerops/useNowMs";
import { useRepoStorage } from "~/zerops/useRepoStorage";
import { useCompactProjectFlows } from "~/zerops/projectFlows";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { stoppedWords } from "~/zerops/stoppedWords";
import { GitMirrorDialog } from "../GitMirrorDialog";
import { StorageLimit } from "../gitBrowser/GitStorageFigure";
import {
  connectionOffers,
  FIX_WORDS,
  githubDisconnected,
  hostWords,
  repoState,
  sameRepoAddress,
  sameRepoConnection,
  type RepoPress,
  type RepoState,
  type RepoStateApps,
  type ShownRepo,
} from "@t3tools/client-runtime/zerops/repoState";
import { GithubTokenFields } from "./GithubTokenFields";
import { dropPress, holdPress, type HeldPress, type PressState, useRepoPress } from "./repoPress";
import * as upkeep from "./repoUpkeep.logic";
import {
  holdsChanges,
  repositoryUpkeep,
  type RepoRowActions,
  type RepositoryUpkeepEntry,
} from "./repoUpkeep.logic";

/** The same connect dialog serves the first connect on the project and upkeep on the repository. */
export function RepositoryConnectDialog({
  appId,
  project,
  repo,
  onClose,
}: {
  readonly appId: string;
  readonly project: string;
  readonly repo: string | null;
  readonly onClose: () => void;
}) {
  return repo === null ? null : (
    <GitMirrorDialog appId={appId} appName={project} key={repo} onClose={onClose} repo={repo} />
  );
}

/**
 * What the repository's state asks of the person, as a row's parts: its words with their mark, the
 * fix offered (Connect to GitHub where its code is only in Mate), and who can do it or what a press
 * said. None while all is well.
 */
export interface RepoStanding {
  readonly words: ReactNode;
  /** Why, under those words, where they only name the state. */
  readonly line: string | null;
  /** Its link to GitHub stopped: the changes open on it wait for it. */
  readonly holds: boolean;
  readonly fix: ReactNode;
  readonly note: ReactNode;
}

type Slots = {
  readonly menu: ReactNode;
  readonly standing: RepoStanding | null;
  readonly storage: ReturnType<typeof useRepoStorage>["view"];
  /** Change limit…, beside the storage figure, for who HQ lets set the limit; else `null`. */
  readonly limit: ReactNode;
};

/** The page reads its existing application and navigation projections, never a second remote read. */
export function RepositoryUpkeep({
  appId,
  project,
  repo,
  homeStorage,
  children,
}: {
  readonly appId: string;
  readonly project: string;
  readonly repo: string;
  readonly homeStorage?: GitHomeAbout["storage"];
  readonly children: (slots: Slots) => ReactNode;
}) {
  const entry = useHqAppDetail(appId).repos?.find((each) => each.name === repo);
  const git = useGitTargetOperations(appId);
  const session = useZeropsSessionOptional();
  const { flows } = useCompactProjectFlows(useMemo(() => [appId], [appId]));
  const flow = flows.get(appId);
  const storage = useRepoStorage(appId, repo);
  const now = useNowMs();
  const navigate = useNavigate();
  const offers = entry && connectionOffers(entry);
  const needsApps =
    offers === undefined
      ? entry?.remote?.via === "app" && entry.remote.invalidSince !== null
      : offers.acts.includes("install");
  const mirror = useGitMirrorApps(needsApps);
  const pressState = useRepoPress(git.orgId, appId, repo, entry);
  // A GitHub hold sends a person here to disconnect: its Disconnect opens on arrival.
  const arrival = useSearch({
    strict: false,
    select: (search) =>
      "upkeep" in search && search.upkeep === "disconnect" ? "disconnect" : null,
  });
  // Its parts are a hook's, never a component around the page: the page under it stays mounted
  // when the repository's row arrives (a component in its place remounted it, closing an open picker).
  const slots = useRepositoryUpkeepSlots(
    entry === undefined || flow === undefined
      ? null
      : {
          entry,
          project: appId,
          projectName: project,
          orgId: git.orgId,
          orgName: session?.activeOrganization?.name,
          now,
          mirror,
          apps: mirror.apps?.kind === "ready" ? mirror.apps : null,
          writes: git.authority === null,
          authority: git.authority,
          admin: viewerOffers(session).connectGithub,
          dependencies: flow.environments
            .filter((each) => each.target.kind === "git")
            .map((each) => each.name),
          actions: {
            ...git.actions,
            ...(git.send === undefined ? {} : { sendDisconnect: git.send.disconnect }),
          },
          storage,
          homeStorage,
          pressState,
          arrival,
          onSetUpGithub: () => {
            void navigate({ to: "/settings/automation" });
          },
        },
    storage,
  );
  return children(slots);
}

type Panel = "fix" | "disconnect" | "token" | "unfollow" | "limit" | "delete" | null;
const PANEL_LABELS: Record<Exclude<Panel, null | "limit">, (repo: string) => string> = {
  fix: () => "How to fix diverged mains",
  disconnect: (repo) => `Disconnect ${repo}`,
  token: (repo) => `Replace the token for ${repo}`,
  unfollow: (repo) => `Stop reading from GitHub for ${repo}`,
  delete: (repo) => `Delete ${repo} from Mate`,
};

type UpkeepInput = {
  readonly entry: RepoListEntry;
  readonly project: string;
  readonly projectName: string;
  readonly mirror?: GitMirror;
  readonly apps: RepoStateApps | null;
  readonly orgId: string | null;
  readonly orgName: string | undefined;
  readonly now: number;
  readonly writes: boolean;
  /** Who can connect it, for a person HQ refuses it: stands where Connect would. */
  readonly authority?: string | null;
  readonly admin: boolean;
  readonly dependencies: ReadonlyArray<string>;
  readonly actions: RepoRowActions;
  readonly storage: ReturnType<typeof useRepoStorage>;
  readonly homeStorage?: GitHomeAbout["storage"];
  readonly pressState: PressState;
  /** The panel the page opened with, where a link asked for one. */
  readonly arrival?: "disconnect" | null | undefined;
  readonly onSetUpGithub: () => void;
};

/** The repository's heading menu and its standing, drawn where the frame places them. */
export function RepositoryUpkeepView({
  children,
  ...input
}: UpkeepInput & { readonly children: (slots: Slots) => ReactNode }) {
  return children(useRepositoryUpkeepSlots(input, input.storage));
}

/**
 * The upkeep's parts (its menu, standing and limit): while its repository row is read, only its
 * limit's press, held.
 */
function useRepositoryUpkeepSlots(
  input: UpkeepInput | null,
  storage: UpkeepInput["storage"],
): Slots {
  const [panel, setPanel] = useState<Panel>(null);
  // The repository as its panel opened on it: a press names it, never one that took its place since.
  const [shown, setShown] = useState<ShownRepo | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [limitPending, setLimitPending] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const limitFocus = useRef<HTMLElement>(null);
  const latest = useRef<ShownRepo | null>(null);
  useEffect(() => {
    latest.current = input?.entry ?? null;
  });
  // A token's test that ended shows its panel the connection that stands now.
  const showAgain = () => {
    if (shown && latest.current && sameRepoAddress(shown, latest.current)) setShown(latest.current);
  };
  const open = (next: Exclude<Panel, null | "limit">, from: HTMLElement | null) => {
    opener.current = from ?? more.current;
    setAnchor(more.current ?? from);
    setShown(input?.entry ?? null);
    setPanel(next);
  };
  // Opened once on arrival, after its menu is drawn to anchor it.
  const arrived = useRef(false);
  useEffect(() => {
    if (input === null || arrived.current) return;
    if (input.arrival !== "disconnect" || input.entry.remote == null) return;
    if (connectionOffers(input.entry)?.manage === false) return;
    arrived.current = true;
    open("disconnect", null);
  });
  // Who may set the limit is offered its press, and nobody else.
  const limitOffered = storage.offer.kind === "allowed" && storage.set !== undefined;
  // Its limit's press stands where it will, held, while the row its form needs is read: it came
  // 0.8 s late and pushed the storage figure under it down.
  if (input === null)
    return {
      menu: null,
      standing: null,
      storage: storage.view,
      limit: limitOffered ? (
        <Button disabled size="xs" variant="secondary">
          Change limit…
        </Button>
      ) : null,
    };
  const {
    entry,
    project,
    projectName,
    apps,
    orgId,
    orgName,
    now,
    writes,
    authority = null,
    admin,
    dependencies,
    actions,
    homeStorage,
    pressState,
    onSetUpGithub,
  } = input;
  const press: RepoPress =
    pressState.kind === "working"
      ? pressState.press.kind === "connect"
        ? "connecting"
        : "disconnecting"
      : null;
  const state = repoState(entry, { apps, orgName, now, press });
  const remote = entry.remote;
  const disconnect = () => {
    if (actions.sendDisconnect === undefined || shown === null) return;
    setPanel(null);
    setAnswer(null);
    // Its id is the press's own (`press`): pressed again after a lost answer, it asks about it.
    const { requestId, sent } = actions.sendDisconnect(shown);
    const held: HeldPress = {
      kind: "disconnect",
      requestId,
      target: null,
      via: null,
      appName: null,
      keptAt: entry.remote?.keptAt ?? null,
    };
    holdPress(orgId, project, entry.name, held);
    sent.catch((cause: unknown) => {
      dropPress(orgId, project, entry.name, held);
      setAnswer(
        stoppedWords(cause, "The disconnect wasn't confirmed. Check the row before trying again."),
      );
    });
  };
  const said =
    pressState.kind === "refused" || pressState.kind === "unconfirmed"
      ? {
          words: pressState.words,
          dismiss: () => dropPress(orgId, project, entry.name, pressState.press),
        }
      : answer === null
        ? null
        : { words: answer, dismiss: () => setAnswer(null) };
  const offered = repositoryUpkeep({
    remote,
    follows: entry.follows,
    canDelete: entry.canDelete,
    destination: state.destination,
    offers: state.offers,
    writes,
    press,
    actions,
  });
  // A fix the person can press; Disconnect only where nothing else helps, as the menu holds it.
  const helps =
    press !== null ? [] : (state.offers?.acts ?? (state.fix === null ? [] : [state.fix]));
  const others = helps.filter((act) => act !== "disconnect");
  const fixes = others.length > 0 ? others : helps;
  const groups = upkeep.repositoryUpkeepGroups(
    state.offers ? upkeep.repositoryMenu(offered, fixes) : offered,
  );
  // A typed token outlives another person's new token: HQ refuses its press, and the panel says so.
  const panelAllowed =
    panel === "disconnect" || panel === "token"
      ? shown !== null &&
        (busy ||
          ((panel === "token" ? sameRepoAddress : sameRepoConnection)(shown, entry) &&
            offered.includes(panel)))
      : panel !== "fix" || state.fix === "how-to-fix";
  const menuItem = (item: RepositoryUpkeepEntry) => {
    switch (item) {
      case "open":
        return (
          <MenuItem
            render={<a href={state.destination!.href} target="_blank" rel="noopener noreferrer" />}
          >
            <ArrowUpRightIcon aria-hidden="true" />
            Open on {hostWords(remote!.url)}
          </MenuItem>
        );
      case "connect":
        return (
          <MenuItem onClick={() => setConnecting(true)}>
            <Link2Icon aria-hidden="true" />
            Connect to GitHub…
          </MenuItem>
        );
      case "change":
        return (
          <MenuItem onClick={() => setConnecting(true)}>
            <Link2Icon aria-hidden="true" />
            Change repository…
          </MenuItem>
        );
      case "token":
        return (
          <MenuItem onClick={() => open("token", null)}>
            <KeyRoundIcon aria-hidden="true" />
            Replace token…
          </MenuItem>
        );
      case "disconnect":
        return (
          <MenuItem onClick={() => open("disconnect", null)}>
            <UnlinkIcon aria-hidden="true" />
            Disconnect…
          </MenuItem>
        );
      case "unfollow":
        return (
          <MenuItem onClick={() => open("unfollow", null)}>
            <UnlinkIcon aria-hidden="true" />
            Stop reading from it…
          </MenuItem>
        );
      case "delete":
        return (
          <MenuItem onClick={() => open("delete", null)} variant="destructive">
            <Trash2Icon aria-hidden="true" />
            Delete repository…
          </MenuItem>
        );
    }
  };
  const menu = (
    <>
      {groups.length === 0 ? null : (
        <Menu>
          <MenuTrigger
            aria-label={`More for ${entry.name}`}
            ref={more}
            render={<Button size="icon-sm" variant="ghost" />}
          >
            <MoreHorizontalIcon aria-hidden="true" />
          </MenuTrigger>
          <MenuPopup align="end" width="fit">
            {groups.map((group, index) => (
              <Fragment key={group[0]}>
                {index === 0 ? null : <MenuSeparator />}
                {group.map((item) => (
                  <Fragment key={item}>{menuItem(item)}</Fragment>
                ))}
              </Fragment>
            ))}
          </MenuPopup>
        </Menu>
      )}
      <Popover
        onOpenChange={(open) => {
          if (!open && !busy) setPanel(null);
        }}
        open={panel !== null && panel !== "limit"}
      >
        <PopoverPopup
          align="end"
          anchor={anchor}
          aria-label={
            panel === null || panel === "limit" ? undefined : PANEL_LABELS[panel](entry.name)
          }
          finalFocus={opener}
          width="md"
        >
          {!panelAllowed ? (
            <Text variant="note">
              {state.offers?.denial ?? "This action is no longer available."}
            </Text>
          ) : panel === "fix" ? (
            <HowToFix />
          ) : panel === "disconnect" && remote != null ? (
            <Confirm
              action="Disconnect"
              onCancel={() => setPanel(null)}
              onConfirm={dependencies.length > 0 ? undefined : disconnect}
              title={`Disconnect ${entry.name} from ${state.destination?.label ?? "its remote"}?`}
            >
              {dependencies.length > 0
                ? `${dependencies.join(", ")} ${oneOrMany(dependencies.length, "delivers", "deliver")} through it. Remove ${oneOrMany(dependencies.length, "that Git environment", "those Git environments")} first.`
                : remote.via === "app"
                  ? "Mate stops pushing; nothing on GitHub changes."
                  : `Mate stops pushing and forgets the token; nothing on ${new URL(remote.url).host} changes. Revoke the token there if nothing else uses it.`}
            </Confirm>
          ) : panel === "token" && remote != null && shown !== null ? (
            <ReplaceToken
              actions={actions}
              busy={busy}
              onDone={() => setPanel(null)}
              onRefused={showAgain}
              projectName={projectName}
              setBusy={setBusy}
              shown={shown}
              url={remote.url}
            />
          ) : panel === "unfollow" ? (
            <Confirm
              action="Stop reading"
              busy={busy}
              onCancel={() => setPanel(null)}
              onConfirm={async () => {
                if (actions.unfollow === undefined || shown === null) return;
                setBusy(true);
                try {
                  await actions.unfollow(shown);
                  setPanel(null);
                } catch (cause) {
                  setAnswer(
                    stoppedWords(
                      cause,
                      "Stopping it wasn't confirmed. Check it before trying again.",
                    ),
                  );
                  setPanel(null);
                } finally {
                  setBusy(false);
                }
              }}
              title={`Stop reading from ${state.destination?.label ?? "it"}?`}
            >
              Its Mates can no longer bring in new commits from it, and Mate alone keeps the code.
              The repository stays on GitHub.
            </Confirm>
          ) : panel === "delete" ? (
            <DeleteFromMate
              busy={busy}
              keeps={upkeep.deleteFromMateKeeps(entry, state.destination)}
              onCancel={() => setPanel(null)}
              onDelete={async () => {
                if (actions.deleteRepository === undefined || shown === null) return;
                setBusy(true);
                try {
                  await actions.deleteRepository(shown);
                  setPanel(null);
                } catch (cause) {
                  setAnswer(
                    cause instanceof OperationStopped
                      ? cause.message
                      : "The deletion wasn't confirmed. Check the repository list before trying again.",
                  );
                  setPanel(null);
                } finally {
                  setBusy(false);
                }
              }}
              repo={entry.name}
            />
          ) : null}
        </PopoverPopup>
      </Popover>
      <Dialog
        open={panel === "limit"}
        onOpenChange={(isOpen) => {
          if (!isOpen && !limitPending) setPanel(null);
        }}
      >
        <StoragePopup initialFocus={limitFocus}>
          {panel === "limit" && storage.set !== undefined ? (
            <StorageLimit
              repo={entry.name}
              storage={homeStorage}
              view={storage.view}
              set={storage.set}
              pending={limitPending}
              setPending={setLimitPending}
              focusRef={limitFocus}
              onDone={() => setPanel(null)}
            />
          ) : null}
        </StoragePopup>
      </Dialog>
      <RepositoryConnectDialog
        appId={project}
        project={projectName}
        repo={connecting ? entry.name : null}
        onClose={() => setConnecting(false)}
      />
    </>
  );
  const disconnected = githubDisconnected(state);
  const standing: RepoStanding | null =
    // Something needs the person, a press is on its way, or there is a way on (Connect to GitHub).
    stateSays(state) || state.tone === "busy" || said !== null || fixes.length > 0
      ? {
          words: disconnected ? (
            GITHUB_DISCONNECTED
          ) : state.connection ? (
            <StatusMark state={{ ...state.connection, word: state.connection.label }} />
          ) : (
            <StateWords state={state} />
          ),
          line: disconnected || state.connection ? state.line : null,
          holds: holdsChanges(state.fix, entry),
          fix:
            fixes.length === 0 ? null : (
              <>
                {fixes.map((fix) => (
                  <FixButton
                    key={fix}
                    mirror={input.mirror}
                    state={{ ...state, fix }}
                    writes={writes}
                    admin={admin}
                    onConnect={() => setConnecting(true)}
                    onFix={(from) => open("fix", from)}
                    onToken={(from) => open("token", from)}
                    onSetUpGithub={onSetUpGithub}
                    onDisconnect={
                      offered.includes("disconnect")
                        ? (from) => open("disconnect", from)
                        : undefined
                    }
                    checking={checking}
                    onCheck={
                      actions.check === undefined
                        ? undefined
                        : () => {
                            const check = actions.check;
                            if (check === undefined) return;
                            setAnswer(null);
                            setChecking(true);
                            check(entry.name, state.offers?.basis)
                              .catch((cause: unknown) =>
                                setAnswer(
                                  stoppedWords(
                                    cause,
                                    "Asking GitHub again wasn't confirmed. Try again.",
                                  ),
                                ),
                              )
                              .finally(() => setChecking(false));
                          }
                    }
                  />
                ))}
              </>
            ),
          note:
            said !== null ? (
              <Text render={<span />} variant="error" role="status">
                {said.words}{" "}
                <InlineButton onClick={said.dismiss} tone="muted">
                  Dismiss
                </InlineButton>
              </Text>
            ) : state.offers?.denial !== undefined ? (
              state.offers.denial
            ) : authority !== null && (state.fix === "connect" || state.fix === "reconnect") ? (
              authority
            ) : null,
        }
      : null;
  const limit = limitOffered ? (
    <Button onClick={() => setPanel("limit")} size="xs" variant="secondary">
      Change limit…
    </Button>
  ) : null;
  return { menu, standing, storage: storage.view, limit };
}

/** What a state's dot says where its colour is not seen. */
const DOT_WORDS = { ok: "Working", warn: "Needs attention", bad: "Stopped" } as const;

/** Where something stopped or needs the person: its line is said whole, never cut. */
export const stateSays = (state: RepoState) =>
  state.connection !== undefined || state.tone === "warn" || state.tone === "bad";

/** The state's mark and words, in the ink its tone takes; the line around them is the caller's. */
export function StateWords({
  state,
  words,
}: {
  readonly state: RepoState;
  readonly words?: ReactNode;
}) {
  if (state.connection)
    return <StatusMark state={{ ...state.connection, word: words ?? state.connection.line }} />;
  return (
    <span
      className={
        state.tone === "warn"
          ? "text-status-attention-text"
          : state.tone === "bad"
            ? "text-status-failed-text"
            : undefined
      }
      role={state.tone === "busy" ? "status" : undefined}
    >
      {state.tone === "quiet" ? null : (
        <span className="me-1.5 inline-flex align-middle">
          {state.tone === "busy" ? (
            <Spinner aria-hidden="true" size="xs" />
          ) : (
            <Badge
              aria-label={DOT_WORDS[state.tone]}
              dot
              tone={state.tone === "ok" ? "success" : state.tone === "warn" ? "warning" : "danger"}
            />
          )}
        </span>
      )}
      {state.line}
    </span>
  );
}

/** The row's one button: the fix its state offers this person, or nothing. */
export function FixButton({
  state,
  ...input
}: {
  readonly state: RepoState;
  readonly mirror?: GitMirror | undefined;
  readonly writes: boolean;
  readonly admin: boolean;
  readonly onConnect: () => void;
  readonly onFix: (from: HTMLElement) => void;
  readonly onToken: (from: HTMLElement) => void;
  readonly onSetUpGithub: () => void;
  /** Absent where the surface does not disconnect: the repository's own page does. */
  readonly onDisconnect?: ((from: HTMLElement) => void) | undefined;
  /** HQ asks GitHub again; absent where the surface does not (the repository's own page does). */
  readonly onCheck?: (() => void) | undefined;
  readonly checking?: boolean | undefined;
}) {
  const press = (label: string, onClick: (from: HTMLElement) => void) => (
    <Button onClick={(event) => onClick(event.currentTarget)} size="sm" variant="secondary">
      {label}
    </Button>
  );
  switch (state.fix) {
    case null:
      return null;
    case "how-to-fix":
      return press("How to fix", input.onFix);
    case "install": {
      const mirror = input.mirror;
      const id = state.offers?.githubAppId;
      if (!mirror || id === undefined) return null;
      const app =
        mirror.apps?.kind === "ready"
          ? mirror.apps.apps.find((each) => each.appId === id)
          : undefined;
      if (!app)
        return (
          <Button
            onClick={mirror.again}
            disabled={mirror.apps === null || mirror.checking}
            size="sm"
            variant="secondary"
          >
            {mirror.apps === null ? "Reading GitHub…" : "Read GitHub apps again"}
          </Button>
        );
      if (!mayInstall(app, mirror.viewerId))
        return <Text variant="note">Ask the person who set up the GitHub app to install it.</Text>;
      const way = installWay(app);
      return way.kind === "page" ? (
        <Button
          render={<a href={way.url} target="_blank" rel="noreferrer" />}
          size="sm"
          variant="secondary"
        >
          Install
        </Button>
      ) : (
        <>
          <Button
            disabled={mirror.installing.kind === "working"}
            onClick={() => void mirror.install(id)}
            size="sm"
            variant="secondary"
          >
            Install
          </Button>
          {mirror.installing.kind === "refused" && (
            <Text variant="error">{mirror.installing.words}</Text>
          )}
        </>
      );
    }
    case "accept-installation":
    case "resume-installation":
      return state.offers?.installationId !== undefined ? (
        <InstallationButton act={state.fix} installationId={state.offers.installationId} />
      ) : null;
    case "unarchive":
      return (
        state.destination && (
          <Button
            render={<a href={state.destination.href} target="_blank" rel="noreferrer" />}
            size="sm"
            variant="secondary"
          >
            {FIX_WORDS.unarchive}
          </Button>
        )
      );
    case "github-settings":
      return press(FIX_WORDS[state.fix], input.onSetUpGithub);
    case "setup-github":
      return input.admin ? press("Set up GitHub", input.onSetUpGithub) : null;
    case "connect":
      return input.writes ? press("Connect to GitHub", input.onConnect) : null;
    case "reconnect":
      return input.writes ? press("Reconnect", input.onConnect) : null;
    case "replace-token":
      return input.writes ? press("Replace token", input.onToken) : null;
    case "disconnect":
      return input.writes && input.onDisconnect !== undefined
        ? press("Disconnect…", input.onDisconnect)
        : null;
    case "check": {
      const onCheck = input.onCheck;
      if (!input.writes || onCheck === undefined) return null;
      return (
        <Button disabled={input.checking === true} onClick={onCheck} size="sm" variant="secondary">
          {input.checking === true ? "Checking…" : "Check again"}
        </Button>
      );
    }
  }
}

function InstallationButton({
  act,
  installationId,
}: {
  readonly act: "accept-installation" | "resume-installation";
  readonly installationId: string;
}) {
  const resume = act === "resume-installation";
  const action = useInstallationAction(installationId, resume ? "github-resume" : "github-accept");
  return (
    <>
      <Button disabled={action.busy} onClick={action.press} size="sm" variant="secondary">
        {action.working ? (resume ? "Resuming…" : "Accepting…") : FIX_WORDS[act]}
      </Button>
      {action.words && <Text variant="error">{action.words}</Text>}
    </>
  );
}

function HowToFix() {
  return (
    <div className="grid gap-2 text-body">
      <p className="font-medium">GitHub's main has commits Mate's main doesn't</p>
      <p className="text-muted-foreground">
        Mate stopped pushing so it overwrites nothing. Ask this project's Mate to bring the two back
        in step: it opens one change that holds both. Merge it in Mate, and Mate pushes again.
      </p>
    </div>
  );
}

function Confirm({
  title,
  children,
  action,
  busy = false,
  onConfirm,
  onCancel,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
  readonly action: string;
  readonly busy?: boolean;
  /** Absent: the press is kept away, and the words say why. */
  readonly onConfirm: (() => void) | undefined;
  readonly onCancel: () => void;
}) {
  return (
    <div className="grid gap-2.5">
      <p className="text-body font-medium">{title}</p>
      <Text render={<p />} variant="description">
        {children}
      </Text>
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onCancel} size="sm" variant="ghost">
          Cancel
        </Button>
        {onConfirm === undefined ? null : (
          <Button disabled={busy} onClick={onConfirm} size="sm" variant="destructive">
            {action}
          </Button>
        )}
      </div>
    </div>
  );
}

function ReplaceToken({
  shown,
  url,
  projectName,
  actions,
  busy,
  setBusy,
  onDone,
  onRefused,
}: {
  readonly shown: ShownRepo;
  readonly url: string;
  readonly projectName: string;
  readonly actions: RepoRowActions;
  readonly busy: boolean;
  readonly setBusy: (busy: boolean) => void;
  readonly onDone: () => void;
  readonly onRefused: () => void;
}) {
  const [token, setToken] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const submit = async () => {
    if (actions.replaceToken === undefined || token === "") return;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await actions.replaceToken(shown, token);
      if (answer.ok) onDone();
      else {
        setRefusal(answer.reason);
        onRefused();
      }
    } catch (cause) {
      setRefusal(
        cause instanceof OperationStopped ||
          (cause instanceof HqError && cause.code === "git_probe_refused")
          ? cause.message
          : "The token change wasn't confirmed. Check the row before trying again.",
      );
      onRefused();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-3">
      <p className="text-body font-medium">Replace the token for {shown.name}</p>
      <GithubTokenFields onToken={setToken} projectName={projectName} token={token} url={url} />
      {refusal === null ? null : (
        <Text render={<p />} variant="error" role="alert">
          {refusal}
        </Text>
      )}
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onDone} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button disabled={busy || token === ""} onClick={() => void submit()} size="sm">
          {busy ? "Verifying…" : "Verify and keep token"}
        </Button>
      </div>
    </div>
  );
}

function DeleteFromMate({
  repo,
  keeps,
  busy,
  onDelete,
  onCancel,
}: {
  readonly repo: string;
  /** `deleteFromMateKeeps`' line: what stays on the remote's host; `null` where nothing does. */
  readonly keeps: string | null;
  readonly busy: boolean;
  readonly onDelete: () => void;
  readonly onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  const id = useId();
  return (
    <div className="grid gap-2.5">
      <p className="text-body font-medium">Delete {repo}?</p>
      <Text render={<p />} variant="description">
        Its code and history kept by Mate are deleted: main, the changes made only in it, and what
        releases build from. The files in its Mate's workspace stay.
        {keeps === null ? "" : ` ${keeps}`}
      </Text>
      <div className="grid gap-1.5">
        <Label htmlFor={id}>Type {repo} to confirm</Label>
        <Input
          autoComplete="off"
          id={id}
          nativeInput
          onChange={(event) => setTyped(event.target.value)}
          size="sm"
          spellCheck={false}
          value={typed}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onCancel} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button
          disabled={busy || typed !== repo}
          onClick={onDelete}
          size="sm"
          variant="destructive"
        >
          {busy ? "Deleting…" : "Delete repository"}
        </Button>
      </div>
    </div>
  );
}
