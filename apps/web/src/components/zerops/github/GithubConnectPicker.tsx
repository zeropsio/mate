/**
 * Connects one code repository to GitHub: the GitHub accounts the organization's apps are
 * installed on (yours first, a teammate's labelled with who added it), an account's repositories
 * with the one named like the code suggested and the ones another code repository uses visible but
 * not pickable, the steps before leaving for GitHub to add an account, a token tab for GitLab or
 * another host, and the connect's own steps as HQ's record tells them.
 *
 * Adding an account is one press, *Continue on GitHub*, and the picker decides what the trip does
 * (`githubTrip`): it installs the organization's app, or — where the organization has none this
 * person may be sent to, and they are an Owner or Admin — makes it first, in the same trip. No
 * step asks which app, says whose one is, or sends anyone to Settings; another person's own app is
 * never named. With no account to pick from, those steps are where the picker opens.
 *
 * The connect dialog and the Mate's ask card both hold it: a dialog's footer ends in its main
 * press, a card's starts with it, as every ask's does, and ends in what the card adds
 * (`footerEnd`: its *Not now*).
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { UNREAD_REPOSITORIES, UNREAD_REPOSITORY_LINES } from "~/zerops/projectDoor";
import { useProjection } from "~/zerops/accountData";
import { useOrgRight } from "~/zerops/useHqOffers";
import { Failure } from "~/components/ui/failure";
import { useAtomValue } from "@effect/atom-react";
import { shownHqListNavigationAtom, shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import { OperationStopped, type RepoGovernanceRead } from "@t3tools/client-runtime/data";
import { HqError } from "@t3tools/client-runtime/zerops/hq";
import { repoUrl, type RepoListEntry } from "@t3tools/shared/hqChanges";
import { useRouter } from "@tanstack/react-router";
import { CheckIcon, PlusIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Alert } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { StatusMark } from "~/components/ui/status-mark";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { DialogFooter, DialogPanel } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Spinner } from "~/components/ui/spinner";
import { StepNumber } from "~/components/ui/step-number";
import { Toggle } from "~/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { cn } from "~/lib/utils";
import { useFixMates } from "~/zerops/fixMates";
import { useHqAddress } from "~/zerops/projectFlows";
import { useAskMate } from "~/zerops/useAskMate";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useBackOnPage } from "~/zerops/useBackOnPage";
import { useNowMs } from "~/zerops/useNowMs";
import {
  type GitMirrorAppEntry,
  type GitMirrorApps,
  type GitMirrorInstallAction,
  type GitMirrorInstallation,
  useGitMirrorApps,
} from "~/zerops/useGitMirrorApps";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { OutLink } from "../../settings/automationParts";
import { appOwner } from "../../settings/automationSettings.logic";
import { KeyField } from "../../settings/ConnectFlow";
import { PersonAvatar } from "../primitives";
import { githubConnectLocation, mirrorGateLine } from "../gitMirror.logic";
import { reconcileMirrorAsk } from "@t3tools/client-runtime/zerops/work/changeSheetWords";
import {
  hostWords,
  remoteSyncedAt,
  connectionOffers,
  sameRepoConnection,
} from "@t3tools/client-runtime/zerops/repoState";
import {
  projectRepositories,
  repositoryLines,
  type RepositoryLine,
} from "@t3tools/client-runtime/data/projections/project";
import {
  connectProgress,
  freshNames,
  type GithubTrip,
  githubTrip,
  heldOutOfReach,
  installWay,
  NEW_REPOSITORY,
  newRepositoryOffer,
  newRepositoryProblem,
  newRepositoryUrl,
  openingAccount,
  type PickerAccount,
  pickerAccounts,
  type PickerCreator,
  pickerRepositories,
  pickerRelationship,
  pickerRepository,
  rememberLeaving,
  rememberSeen,
  returnWithSeen,
  seenBefore,
  type PickerRepository,
  unansweredCount,
  unsealedWords,
  usedAppIds,
  waitingAccounts,
} from "./githubConnect.logic";
import { githubReturn } from "./githubReturn";
import {
  addressTyped,
  GithubTokenFields,
  NO_TOKEN_DRAFT,
  tokenAddressReady,
  tokenTyped,
} from "./GithubTokenFields";
import {
  dropPress,
  type HeldPress,
  holdPress,
  type PressState,
  pressShown,
  useRepoPress,
} from "./repoPress";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";

interface GithubConnectPickerProps {
  /** The HQ application the code repository is in. */
  readonly project: string;
  /** The code repository: `appdev`. */
  readonly repo: string;
  readonly apps: GitMirrorApps;
  /**
   * Where GitHub's install page comes back to; absent: the project's page, which opens this dialog
   * again. Repositories the trip adds read as new wherever the picker opens there.
   */
  readonly returnTo?: string;
  /** Pressed Done once the repository is on GitHub; absent: no Done. */
  readonly onConnected?: () => void;
  /** `full`: a dialog's panel and footer; `compact`: inline, in an ask card. */
  readonly density?: "full" | "compact";
  /** In an ask card: what ends its footer's one row, after the picker's own presses (*Not now*). */
  readonly footerEnd?: React.ReactNode;
}

export function GithubConnectPicker({
  project,
  repo,
  apps,
  returnTo,
  onConnected,
  density = "full",
  footerEnd,
}: GithubConnectPickerProps) {
  const orgId = useAccountOrgId();
  const session = useZeropsSessionOptional();
  const connects = useOrgRight("structure");
  const nameOf = usePersonNames(orgId ?? undefined);
  const navigation = useAtomValue(shownHqListNavigationAtom);
  const projectNameOf = useCallback(
    (id: string) => navigation.structure?.apps.find((app) => app.id === id)?.name,
    [navigation],
  );
  const repositories = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: project },
    UNREAD_REPOSITORIES,
  );
  const found = pickerRepository(repositories, repo);
  const entry = typeof found === "string" ? undefined : found;
  // The repository's line as its row says it: the connect's steps end where it says they stop.
  const now = useNowMs(entry?.remote != null);
  const line = useProjection(
    repositoryLines,
    orgId === null ? null : { orgId, appId: project, now },
    UNREAD_REPOSITORY_LINES,
  ).lines.find((each) => each.name === repo);
  const mates = useFixMates({ projectId: project, groupId: project });
  const people = useAtomValue(shownHqPersonFactsAtom);
  const recoveryMate = mates.find(({ mateProjectId }) => people[mateProjectId]?.mine === true);
  const askMate = useAskMate();
  const hqAddress = useHqAddress();
  const rules = useRepoGovernance(project).of[repo];
  const git = useGitTargetOperations(project);
  const mirror = useGitMirrorApps(true);
  const press = useRepoPress(orgId, project, repo, entry);
  const router = useRouter();
  // Back from GitHub, what came back is told apart from what was there before the person left.
  // The return is a new page, whose first read of the apps is already what GitHub now says.
  const [before, setBefore] = useState(() => {
    const back = githubReturn();
    rememberSeen(back.seen, back.github);
    return seenBefore(project, repo);
  });
  const leave = () => {
    rememberLeaving(project, repo, apps);
    setBefore(seenBefore(project, repo));
  };
  const send = git.send;
  const connect = git.actions?.connect;
  // Back from GitHub, the project's page opens this dialog again.
  const back = () =>
    returnWithSeen(
      returnTo ?? router.buildLocation(githubConnectLocation(project, repo)).publicHref,
      project,
      repo,
      apps,
    );
  if (found === "reading") return <GithubConnectReading density={density} footerEnd={footerEnd} />;
  if (found === "gone") return <GithubRepositoryGone density={density} footerEnd={footerEnd} />;
  return (
    <GithubConnectPickerView
      recovery={
        recoveryMate === undefined
          ? undefined
          : {
              name: recoveryMate.name,
              ask: () =>
                askMate(recoveryMate.mateProjectId, reconcileMirrorAsk(repo), {
                  branch: "main",
                  repositoryUrls: [repoUrl(hqAddress, project, repo)],
                  send: true,
                }),
            }
      }
      actions={{
        ...(send === undefined
          ? {}
          : {
              connectViaApp: async (repository, app) => {
                // Its id is the press's own (`press`): again after a lost answer, it asks.
                const keptAt = entry?.remote?.keptAt ?? null;
                const { requestId, sent } = send.viaApp(repo, repository, app.appId, keptAt);
                const held: HeldPress = {
                  kind: "connect",
                  requestId,
                  target: repository,
                  via: "app",
                  appName: app.name,
                  keptAt,
                };
                holdPress(orgId, project, repo, held);
                try {
                  await sent;
                  return null;
                } catch (cause) {
                  // Never recorded: nothing follows it, so the picker says what stopped it.
                  dropPress(orgId, project, repo, held);
                  return refusalWords(cause);
                }
              },
              createViaApp: async (name, installation, app) => {
                // Followed as a connect to the repository HQ creates: its record shows it there.
                const { requestId, sent } = send.createViaApp(
                  repo,
                  installation.installationId,
                  installation.account,
                  name,
                );
                const held: HeldPress = {
                  kind: "connect",
                  requestId,
                  target: `${installation.account}/${name}`,
                  via: "app",
                  appName: app.name,
                  keptAt: entry?.remote?.keptAt ?? null,
                };
                holdPress(orgId, project, repo, held);
                try {
                  await sent;
                  return null;
                } catch (cause) {
                  dropPress(orgId, project, repo, held);
                  return refusalWords(cause);
                }
              },
            }),
        ...(connect === undefined
          ? {}
          : {
              connectToken: async (url, token) => {
                const held: HeldPress = {
                  kind: "connect",
                  requestId: null,
                  target: url,
                  via: "token",
                  appName: null,
                  keptAt: entry?.remote?.keptAt ?? null,
                };
                holdPress(orgId, project, repo, held);
                try {
                  const answer = await connect(repo, url, token, entry?.remote ?? null);
                  if (!answer.ok) dropPress(orgId, project, repo, held);
                  return answer.ok ? null : answer.reason;
                } catch (cause) {
                  dropPress(orgId, project, repo, held);
                  return cause instanceof OperationStopped ||
                    (cause instanceof HqError && cause.code === "git_probe_refused")
                    ? cause.message
                    : "The connection wasn't confirmed. Check the repository's row before trying again.";
                }
              },
            }),
        install: async (appId) => {
          leave();
          return mirror.install(appId, back());
        },
        make: async (owner, name) => {
          leave();
          return mirror.make(owner, name, back());
        },
        again: mirror.again,
        checking: mirror.checking,
        leaving: leave,
        dismiss: () => {
          if (press.kind !== "none") dropPress(orgId, project, repo, press.press);
        },
        ...(onConnected === undefined ? {} : { onConnected }),
      }}
      admin={connects}
      apps={apps}
      authority={git.authority}
      density={density}
      footerEnd={footerEnd}
      entry={entry}
      line={line}
      rules={rules}
      fresh={freshNames(apps, before)}
      installing={mirror.installing}
      nameOf={nameOf}
      orgName={session?.activeOrganization?.name}
      press={press}
      project={project}
      projectName={projectNameOf(project) ?? repo}
      projectNameOf={projectNameOf}
      repo={repo}
      returned={before?.returned ?? null}
      usedApps={usedAppIds(repositories.shown, repo)}
      viewerId={session?.user?.id ?? null}
    />
  );
}

interface GithubConnectInsteadProps {
  /** As the picker's: a dialog's panel, or bare in an ask card. */
  readonly density?: "full" | "compact";
  readonly footerEnd?: React.ReactNode;
}

/** What stands in the picker's place, in a dialog within its panel. */
const inPickersPlace = (density: "full" | "compact", said: React.ReactElement) =>
  density === "compact" ? said : <DialogPanel>{said}</DialogPanel>;

/**
 * The picker while the organization's GitHub is still read: in an ask card, the card's one footer
 * row as it will stand — the main press's place held by what is going on, then what the card adds
 * (`footerEnd`: its *Not now*, pressable all along).
 */
export function GithubConnectReading({
  density = "compact",
  footerEnd,
}: GithubConnectInsteadProps) {
  return inPickersPlace(
    density,
    <div
      aria-busy="true"
      className="flex flex-wrap items-center gap-2"
      data-github-connect=""
      data-github-connect-foot=""
    >
      <Button disabled size="md">
        <Spinner size="xs" />
        Reading GitHub…
      </Button>
      {footerEnd}
    </div>,
  );
}

/** HQ holds no repository of the name any more; in an ask card, what the card adds still ends it. */
export function GithubRepositoryGone({
  density = "compact",
  footerEnd,
}: GithubConnectInsteadProps) {
  return inPickersPlace(
    density,
    <>
      <Text variant="note">This repository is no longer available.</Text>
      {footerEnd === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2">{footerEnd}</div>
      )}
    </>,
  );
}

interface GithubConnectActions {
  /**
   * Sends a connect through the org app; the press follows it through its operation's record.
   * Resolves with what stopped it where it could not be sent, else `null`.
   */
  readonly connectViaApp?: (repository: string, app: GitMirrorAppEntry) => Promise<string | null>;
  /**
   * Has HQ create the repository `name` on the installation's account through its app, then
   * connect to it; followed and resolved as {@link connectViaApp}.
   */
  readonly createViaApp?: (
    name: string,
    installation: GitMirrorInstallation,
    app: GitMirrorAppEntry,
  ) => Promise<string | null>;
  /** Verifies a token and connects with it; resolves with the remote's refusal, else `null`. */
  readonly connectToken?: (url: string, token: string) => Promise<string | null>;
  /** Leaves through HQ's install trip for `appId`; resolves `false` where HQ refused. */
  readonly install: (appId: number) => Promise<boolean>;
  /**
   * Leaves for GitHub to make the organization's app, named `name`, on the person's own account
   * (`owner` `null`) or a GitHub organization, and to install it; resolves `false` where HQ
   * refused. Absent: this picker makes none.
   */
  readonly make?: (owner: string | null, name: string) => Promise<boolean>;
  /** Asks HQ again what the organization's apps reach. */
  readonly again: () => void;
  /** HQ is asked again: Check again and Try again wait for it. */
  readonly checking: boolean;
  /** The person opens GitHub in another tab: what is there now is remembered. */
  readonly leaving: () => void;
  /** Lets a refused or unconfirmed press go. */
  readonly dismiss: () => void;
  readonly onConnected?: () => void;
}

type Step = "pick" | "explain" | "token";

/**
 * A step, drawn: its body, a dialog's footer (`foot`: its main press last) and an ask card's
 * (`card`: its main press first, as every ask's footer has it).
 */
interface StepParts {
  readonly body: React.ReactNode;
  readonly foot: React.ReactNode;
  readonly card: React.ReactNode;
}

/** A step's running words: a dialog's are its own size; in an ask card they are the card's body. */
const stepWords = (density: "full" | "compact") =>
  density === "compact" ? "text-body" : "text-body";

/** A footer press's size: a dialog's are small, an ask card's the size of every ask's. */
const pressSize = (density: "full" | "compact") => (density === "compact" ? "md" : "sm");

/** A connect this picker sent: where to, and how. */
interface Sent {
  /** `owner/name` through an app; the address with a token. */
  readonly target: string;
  readonly app: GitMirrorAppEntry | null;
}

export interface GithubConnectPickerViewProps {
  readonly project: string;
  readonly projectName: string;
  readonly recovery?: { readonly name: string; readonly ask: () => void } | undefined;
  readonly repo: string;
  readonly apps: GitMirrorApps;
  /** The code repository's record; `undefined` while it is read. */
  readonly entry: RepoListEntry | undefined;
  /** Its line as its row says it (`repositoryLines`); `undefined` while it is read. */
  readonly line: RepositoryLine | undefined;
  readonly rules: RepoGovernanceRead | undefined;
  /** The org apps the project's other repositories go through, most used first. */
  readonly usedApps: ReadonlyArray<number>;
  readonly viewerId: string | null;
  readonly admin: boolean;
  readonly orgName: string | undefined;
  readonly nameOf: (userId: string) => string | undefined;
  readonly projectNameOf: (applicationId: string) => string | undefined;
  /** Who may connect, where HQ does not let this person; `null` where it does. */
  readonly authority: string | null;
  /** Repository names (lowercased) that came back from GitHub since the person left. */
  readonly fresh: ReadonlySet<string>;
  /** What GitHub said on the way back from its install page. */
  readonly returned: "requested" | "waiting" | null;
  /** The repository's held press, followed through its operation. */
  readonly press: PressState;
  /** This person's install trip: asked, or refused in HQ's words. */
  readonly installing: GitMirrorInstallAction;
  readonly density: "full" | "compact";
  readonly footerEnd?: React.ReactNode;
  readonly actions: GithubConnectActions;
  /** Where it opens: a fixture's step, account, pick or sent connect. */
  readonly initial?: {
    readonly step?: Step;
    readonly account?: string;
    readonly picked?: string;
    /** The new repository's name, as typed. */
    readonly newName?: string;
    readonly sent?: Sent;
  };
}

export function GithubConnectPickerView(props: GithubConnectPickerViewProps) {
  const { apps, repo, entry, viewerId, usedApps, fresh, actions, initial, density, press } = props;
  const ready = apps.kind === "ready" ? apps : null;
  const accounts = useMemo(
    () => (ready === null ? [] : pickerAccounts(ready, viewerId, usedApps)),
    [ready, usedApps, viewerId],
  );
  const relationship = useMemo(() => pickerRelationship(entry, accounts), [entry, accounts]);
  const [opened, setOpened] = useState(entry);
  const [step, setStep] = useState<Step>(initial?.step ?? "pick");
  const [chosenAccount, setAccount] = useState<string | null>(initial?.account ?? null);
  const [chosenRepository, setPicked] = useState<string | null>(initial?.picked ?? null);
  // The repository HQ would create, named like the code until the person renames it.
  const [newName, setNewName] = useState(initial?.newName ?? repo);
  const [search, setSearch] = useState("");
  const [sent, setSent] = useState<Sent | null>(initial?.sent ?? null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [draft, setDraft] = useState(NO_TOKEN_DRAFT);
  const { url, token } = draft;
  const setToken = (typed: string) => setDraft((held) => tokenTyped(held, typed));
  const tripPresses = useAccountTrip(actions, props.installing);
  const account =
    accounts.find((each) => each.account === chosenAccount) ??
    accounts.find(
      (each) =>
        each.account === openingAccount(accounts, { repo, held: relationship.github, fresh }),
    ) ??
    null;
  const rows = useMemo(
    () =>
      account === null
        ? []
        : pickerRepositories({
            account,
            project: props.project,
            repo,
            relationship,
            fresh,
            projectNameOf: props.projectNameOf,
          }),
    [account, fresh, relationship, props.project, props.projectNameOf, repo],
  );
  const offer =
    account === null || relationship.replaced || relationship.kind === "connected"
      ? null
      : newRepositoryOffer(account, repo);
  // Named like the code, the repository to create is the suggestion where no listed one is.
  const suggested =
    rows.find((row) => row.suggested)?.repository.fullName ??
    (offer === null ? null : NEW_REPOSITORY);
  const picked =
    chosenRepository === NEW_REPOSITORY
      ? offer === null
        ? null
        : NEW_REPOSITORY
      : chosenRepository !== null &&
          rows.some((row) => row.repository.fullName === chosenRepository && row.inactive === null)
        ? chosenRepository
        : chosenRepository === null
          ? suggested
          : null;
  const pickedRow = rows.find((row) => row.repository.fullName === picked) ?? null;
  const creating = picked === NEW_REPOSITORY ? offer : null;
  // A press under way leads, wherever it was sent from (the dialog closed and opened again).
  const working = press.kind === "working" && press.press.kind === "connect" ? press.press : null;
  const target: Sent | null =
    working !== null && working.target !== null
      ? {
          target: working.target,
          app:
            working.via === "app"
              ? (ready?.apps.find((app) => app.name === working.appName) ?? sent?.app ?? null)
              : null,
        }
      : sent;
  // The record's remote is read only once it is the one being connected.
  const reached =
    target !== null &&
    pressShown(
      {
        kind: "connect",
        requestId: null,
        target: target.target,
        via: target.app === null ? "token" : "app",
        appName: null,
        keptAt: null,
      },
      entry,
    );
  const progress =
    target === null || press.kind === "refused" || press.kind === "unconfirmed"
      ? null
      : working !== null || !reached
        ? "connect"
        : connectProgress({
            answered: true,
            rules: props.rules,
            entry,
            line: props.line,
            syncedAt: entry === undefined ? undefined : remoteSyncedAt(entry),
          });
  const pressWords = press.kind === "refused" || press.kind === "unconfirmed" ? press.words : null;

  /** A press that ended badly goes, and where it was sent with it. */
  const letGo = () => {
    if (pressWords === null) return;
    setSent(null);
    actions.dismiss();
  };
  const pick = (account: PickerAccount, fullName: string) => {
    setAccount(account.account);
    setPicked(fullName);
    setRefusal(null);
  };
  const createRepository = async (creator: PickerCreator) => {
    if (account === null || actions.createViaApp === undefined || working !== null) return;
    if (newRepositoryProblem(account, newName) !== null) return;
    setRefusal(null);
    setSent({ target: `${creator.installation.account}/${newName}`, app: creator.app });
    const stopped = await actions.createViaApp(newName, creator.installation, creator.app);
    if (stopped !== null) {
      setSent(null);
      setRefusal(stopped);
    }
  };
  const connectApp = async () => {
    if (creating !== null) return createRepository(creating);
    if (pickedRow === null || actions.connectViaApp === undefined || working !== null) return;
    setRefusal(null);
    setSent({ target: pickedRow.repository.fullName, app: pickedRow.app });
    const stopped = await actions.connectViaApp(pickedRow.repository.fullName, pickedRow.app);
    if (stopped !== null) {
      setSent(null);
      setRefusal(stopped);
    }
  };
  const connectToken = async () => {
    if (actions.connectToken === undefined || token === "" || working !== null) return;
    const candidate = token;
    setRefusal(null);
    setSent({ target: url, app: null });
    const stopped = await actions.connectToken(url, candidate);
    if (stopped === null) setToken("");
    else {
      setSent(null);
      setRefusal(stopped);
    }
  };

  const trip = githubTrip({
    apps: ready?.apps ?? [],
    viewerId,
    used: usedApps,
    makes: props.admin && actions.make !== undefined,
    organization: props.orgName,
  });
  // No account with a repository this code could go to, and GitHub answered about every one: the
  // steps to add an account are where the picker opens.
  const opens =
    ready !== null && unansweredCount(ready) === 0 && !accounts.some(pickable(props.project, repo));
  let body: React.ReactNode;
  let foot: React.ReactNode;
  let card: React.ReactNode;
  const size = pressSize(density);
  const offers = entry && connectionOffers(entry);
  const samePicker =
    opened === undefined || (entry !== undefined && sameRepoConnection(opened, entry));
  const blocked = progress === null && (!samePicker || offers?.picker === false);
  if (blocked) {
    body = (
      <>
        {props.line?.connection && (
          <StatusMark state={{ ...props.line.connection, word: props.line.connection.line }} />
        )}
        <Refusal
          words={
            refusal ??
            pressWords ??
            offers?.denial ??
            (props.line?.connection ? null : "This connection changed. Open it again to go on.")
          }
        />
      </>
    );
    foot = card =
      !samePicker && entry !== undefined && offers?.picker !== false ? (
        <Button
          size={size}
          onClick={() => {
            setOpened(entry);
            setStep("pick");
            setAccount(null);
            setPicked(null);
            setRefusal(null);
            setToken("");
            letGo();
          }}
        >
          Open again
        </Button>
      ) : null;
  } else if (target !== null && progress !== null) {
    ({ body, foot, card } = progressStep({ ...props, sent: target, progress }));
  } else if (step === "explain" || (step === "pick" && opens)) {
    ({ body, foot, card } = explainStep({
      ...props,
      ...tripPresses,
      trip,
      offersNewRepository: entry?.remote == null,
      onBack: step === "explain" && !opens ? () => setStep("pick") : null,
      onToken: () => setStep("token"),
    }));
  } else if (step === "token") {
    const canVerify =
      actions.connectToken !== undefined &&
      props.authority === null &&
      token !== "" &&
      tokenAddressReady(url, props.projectName);
    body = (
      <>
        <ConnectWay onChange={(next) => setStep(next)} value="token" />
        <GithubTokenFields
          onToken={setToken}
          onUrl={(typed) => setDraft((held) => addressTyped(held, typed))}
          projectName={props.projectName}
          token={token}
          url={url}
        />
        <Refusal words={refusal ?? pressWords ?? props.authority} />
      </>
    );
    const back = (
      <Button onClick={() => setStep("pick")} size={size} variant="ghost">
        Back
      </Button>
    );
    const verify = (
      <Button disabled={!canVerify} onClick={() => void connectToken()} size={size}>
        Verify and connect
      </Button>
    );
    foot = (
      <>
        {back}
        {verify}
      </>
    );
    // An ask card asks to copy the code to GitHub, which a token never does: it offers none.
    card = null;
  } else {
    ({ body, foot, card } = pickStep({
      ...props,
      accounts,
      outOfReach: heldOutOfReach(accounts, relationship.connectedGithub),
      account,
      rows,
      picked,
      pickedRow,
      offer,
      creating,
      newName,
      onNewName: (name) => {
        setNewName(name);
        setRefusal(null);
        letGo();
      },
      search,
      setSearch,
      refusal: refusal ?? pressWords,
      onPick: (account, fullName) => {
        pick(account, fullName);
        letGo();
      },
      onAccount: (next) => {
        setAccount(next);
        setPicked(null);
        setSearch("");
      },
      onAdd: () => setStep("explain"),
      onToken: () => setStep("token"),
      onConnect: () => void connectApp(),
    }));
  }
  const key = target !== null && progress !== null ? "progress" : step;
  if (density === "compact")
    return <CompactStep body={body} card={card} footerEnd={props.footerEnd} step={key} />;
  return (
    <>
      <DialogPanel>
        <div
          className="grid min-h-72 animate-zerops-appear content-start gap-4 motion-reduce:animate-none"
          data-github-connect=""
          key={key}
        >
          {body}
        </div>
      </DialogPanel>
      <DialogFooter>{foot}</DialogFooter>
    </>
  );
}

/**
 * Whether an account has something for this code repository: the person's own account, or one
 * with a repository no other code repository uses.
 */
const pickable = (project: string, repo: string) => (account: PickerAccount) =>
  account.mine ||
  account.reach.some(
    ({ repository }) =>
      !repository.archived &&
      (repository.usedBy === null ||
        (repository.usedBy.application === project && repository.usedBy.repo === repo)),
  );

/** HQ's refusal of a connect, in its words; a lost answer says to check before trying again. */
function refusalWords(cause: unknown): string {
  if (cause instanceof OperationStopped) return cause.message;
  return "The connection wasn't confirmed. Check the repository's row before trying again.";
}

function Refusal({ words }: { readonly words: string | null }) {
  return words === null ? null : <Failure cause={words} role="alert" size="line" />;
}

/** GitHub app or token: the two ways in, as a segmented control. */
function ConnectWay({
  value,
  onChange,
}: {
  readonly value: "pick" | "token";
  readonly onChange: (next: "pick" | "token") => void;
}) {
  return (
    <div>
      <ToggleGroup
        aria-label="How Mate reaches the repository"
        onValueChange={(next) => {
          const chosen = next[0];
          if (chosen === "pick" || chosen === "token") onChange(chosen);
        }}
        value={[value]}
        variant="segmented"
      >
        <ToggleGroupItem value="pick">GitHub account</ToggleGroupItem>
        <ToggleGroupItem value="token">Use a token</ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}

/** Who added an account, beside its name; nothing where HQ does not know who. */
function addedWords(
  account: PickerAccount,
  nameOf: (userId: string) => string | undefined,
): string | null {
  if (account.mine) return "you";
  const by = account.installation.addedBy;
  return by === null ? null : `added by ${nameOf(by) ?? "a teammate"}`;
}

function AccountFace({ account }: { readonly account: string }) {
  return (
    <PersonAvatar
      className="shrink-0"
      name={account}
      picture={`https://github.com/${encodeURIComponent(account)}.png?size=40`}
      size={20}
    />
  );
}

function pickStep(
  input: GithubConnectPickerViewProps & {
    readonly accounts: ReadonlyArray<PickerAccount>;
    readonly account: PickerAccount | null;
    readonly rows: ReturnType<typeof pickerRepositories>;
    readonly picked: string | null;
    readonly pickedRow: PickerRepository | null;
    /** Where the account lets Mate create one named like the code: the way it is created. */
    readonly offer: PickerCreator | null;
    /** The repository to create is picked: the way it is created. */
    readonly creating: PickerCreator | null;
    readonly newName: string;
    readonly onNewName: (name: string) => void;
    readonly search: string;
    readonly setSearch: (search: string) => void;
    readonly refusal: string | null;
    readonly onPick: (account: PickerAccount, fullName: string) => void;
    readonly onAccount: (account: string) => void;
    readonly onAdd: () => void;
    readonly onToken: () => void;
    readonly onConnect: () => void;
    /** A reconnect whose repository no account reaches any more (`heldOutOfReach`). */
    readonly outOfReach: ReturnType<typeof heldOutOfReach>;
  },
): StepParts {
  const { apps, accounts, account, rows, picked, repo, orgName, nameOf, actions } = input;
  const size = pressSize(input.density);
  const words = stepWords(input.density);
  const tokenLink = (
    <div className="me-auto self-center text-body">
      <InlineButton onClick={input.onToken}>
        {accounts.length === 0 ? "GitLab or another host? Connect with a token" : "Use a token"}
      </InlineButton>
    </div>
  );
  const tryNow = (
    <Button disabled={actions.checking} onClick={actions.again} size={size}>
      {actions.checking ? "Checking…" : "Try again"}
    </Button>
  );
  if (apps.kind === "unknown")
    return {
      body: (
        <p className={cn(words, "text-muted-foreground")}>
          Mate couldn't read which GitHub accounts Mate works in for{" "}
          {orgName ?? "your organization"}. Try again
          {input.density === "compact" ? null : ", or connect with a token"}.
        </p>
      ),
      foot: (
        <>
          {tokenLink}
          {tryNow}
        </>
      ),
      card: tryNow,
    };
  const waiting = waitingAccounts(apps);
  const unanswered = unansweredCount(apps);
  // GitHub's silence is a read to run again; what the person changes on GitHub is checked again.
  const tryAgain = (
    <InlineButton disabled={actions.checking} onClick={actions.again} tone="muted">
      {actions.checking ? "Checking…" : "Try again"}
    </InlineButton>
  );
  const checkAgain = (
    <InlineButton disabled={actions.checking} onClick={actions.again} tone="muted">
      {actions.checking ? "Checking…" : "Check again"}
    </InlineButton>
  );
  const returnedNote = <ReturnedNote returned={input.returned} />;
  const several = oneOrMany(unanswered, "one account", `${String(unanswered)} accounts`);
  const notes = (
    <>
      {unanswered === 0 ? null : (
        <Text render={<p />} variant="note">
          GitHub didn't answer about {several}, so {oneOrMany(unanswered, "its", "their")}{" "}
          repositories aren't listed. {tryAgain}
        </Text>
      )}
      <WaitingAccounts accounts={waiting} />
    </>
  );
  if (!accounts.some(pickable(input.project, repo))) {
    // GitHub not answering about an account is not the account missing: try again first. (With
    // every account answered, the picker opens on the steps that add one instead.)
    const add = (
      <Button
        disabled={input.authority !== null}
        onClick={input.onAdd}
        size={size}
        variant="secondary"
      >
        Add a GitHub account
      </Button>
    );
    // Accounts teammates added whose every repository another project uses are not listed: there
    // is nothing here to do with them (the owner, 2026-11-11: "what is this information good for?").
    return {
      body: (
        <>
          {returnedNote}
          <p className={words}>
            GitHub didn't answer about {several} Mate works in. Yours may be among them.
          </p>
          <WaitingAccounts accounts={waiting} />
          <Refusal words={input.authority ?? input.refusal} />
        </>
      ),
      foot: (
        <>
          {tokenLink}
          {tryNow}
          {add}
        </>
      ),
      card: (
        <>
          {tryNow}
          {add}
        </>
      ),
    };
  }
  const freshHere = rows.filter((row) => row.fresh).length;
  const { creating, newName } = input;
  const pickedName = creating !== null ? newName : picked?.split("/")[1];
  const pickedApp = creating?.app ?? input.pickedRow?.app ?? null;
  const unsealed = pickedApp !== null && pickedApp.setUpBy === null;
  const problem =
    creating === null || account === null ? null : newRepositoryProblem(account, newName);
  const connect = (
    <Button
      disabled={
        picked === null ||
        unsealed ||
        problem !== null ||
        input.authority !== null ||
        (creating === null ? actions.connectViaApp : actions.createViaApp) === undefined
      }
      onClick={input.onConnect}
      size={size}
    >
      {creating !== null
        ? `Create ${newName}`
        : pickedName === undefined
          ? "Connect"
          : `Connect ${pickedName}`}
    </Button>
  );
  // Where HQ creates repositories on the account, GitHub's own page is the way only after a refusal.
  const githubPage =
    account !== null &&
    input.entry?.remote == null &&
    (account.creates === null || (creating !== null && input.refusal !== null));
  return {
    body: (
      <>
        {returnedNote}
        {/* A reconnect whose repository no account reaches any more says it first, with its way back. */}
        {input.outOfReach === null ? null : (
          <Alert surface="tint" variant="warning">
            <span>
              {repo} goes to {input.outOfReach.repository}, which Mate can't reach any more.{" "}
              {input.outOfReach.account === null ? (
                <InlineButton disabled={input.authority !== null} onClick={input.onAdd}>
                  Add {input.outOfReach.repository.split("/")[0]} on GitHub
                </InlineButton>
              ) : (
                <span onClickCapture={actions.leaving}>
                  <OutLink href={input.outOfReach.account.installation.manageUrl}>
                    Let Mate reach it again on GitHub
                  </OutLink>
                </span>
              )}
            </span>
          </Alert>
        )}
        {freshHere === 0 || account === null ? null : (
          <Alert surface="tint" variant="success">
            {account.account} is added ·{" "}
            {oneOrMany(freshHere, "1 new repository", `${String(freshHere)} new repositories`)}
          </Alert>
        )}
        <GithubRepositoryChoice
          account={account}
          accounts={accounts}
          addAccount={
            <Button disabled={input.authority !== null} onClick={input.onAdd} variant="ghost">
              <PlusIcon aria-hidden="true" />
              Add account
            </Button>
          }
          checkAgain={checkAgain}
          created={
            input.offer === null
              ? null
              : {
                  name: input.newName,
                  onName: input.onNewName,
                  invalid: problem !== null,
                  onSubmit: input.onConnect,
                }
          }
          leaving={actions.leaving}
          nameOf={nameOf}
          notListed={
            githubPage && account !== null ? (
              <>
                <span onClickCapture={actions.leaving}>
                  <OutLink
                    href={newRepositoryUrl(account.account, creating === null ? repo : newName)}
                  >
                    New repository on GitHub
                  </OutLink>
                </span>{" "}
                ·{" "}
              </>
            ) : null
          }
          onAccount={input.onAccount}
          onPick={input.onPick}
          onSearch={input.setSearch}
          picked={picked}
          rows={rows}
          search={input.search}
        />
        {notes}
        <Refusal
          words={
            input.authority ??
            (unsealed && pickedApp !== null ? unsealedWords(pickedApp) : (problem ?? input.refusal))
          }
        />
      </>
    ),
    foot: (
      <>
        {tokenLink}
        {connect}
      </>
    ),
    card: connect,
  };
}

/**
 * The account and repository choice of the picker, in its one look: the GitHub accounts the
 * organization's apps reach as toggles (with what adds another, where the holder offers it), the
 * chosen account's repositories to pick one of, searchable past five, with a repository to create
 * on top where the holder offers one, and where to let Mate reach more of them. Connecting holds it
 * in its pick step; a send to GitHub holds it alone, to choose where the change goes.
 */
export function GithubRepositoryChoice({
  accounts,
  account,
  rows,
  picked,
  search,
  onSearch,
  onAccount,
  onPick,
  nameOf,
  leaving,
  checkAgain,
  addAccount = null,
  created = null,
  notListed = null,
}: {
  readonly accounts: ReadonlyArray<PickerAccount>;
  readonly account: PickerAccount | null;
  readonly rows: ReadonlyArray<PickerRepository>;
  readonly picked: string | null;
  readonly search: string;
  readonly onSearch: (search: string) => void;
  readonly onAccount: (account: string) => void;
  readonly onPick: (account: PickerAccount, fullName: string) => void;
  readonly nameOf: (userId: string) => string | undefined;
  /** The person opens GitHub in another tab: what is there now is remembered. */
  readonly leaving: () => void;
  /** What asks GitHub again for the account's repositories. */
  readonly checkAgain: React.ReactNode;
  /** The press that adds an account, after the accounts; none where the holder offers none. */
  readonly addAccount?: React.ReactNode;
  /** The repository HQ would create, on top of the list; `null` where none is offered. */
  readonly created?: CreatedRow | null;
  /** More ways past the list, before Check again ("New repository on GitHub · "). */
  readonly notListed?: React.ReactNode;
}) {
  const shown =
    search.trim() === ""
      ? rows
      : rows.filter((row) =>
          row.repository.fullName.toLowerCase().includes(search.trim().toLowerCase()),
        );
  return (
    <>
      <div aria-label="GitHub account" className="flex flex-wrap gap-1.5" role="group">
        {accounts.map((each) => (
          <Toggle
            key={each.account}
            onPressedChange={() => onAccount(each.account)}
            pressed={each.account === account?.account}
            variant="outline"
          >
            <AccountFace account={each.account} />
            {each.account}
            {addedWords(each, nameOf) === null ? null : (
              <Text variant="note">{addedWords(each, nameOf)}</Text>
            )}
          </Toggle>
        ))}
        {addAccount}
      </div>
      {account === null ? null : (
        <>
          {rows.length > 5 ? (
            <Input
              aria-label="Search repositories"
              nativeInput
              onChange={(event) => onSearch(event.target.value)}
              placeholder={`Search ${account.account}'s repositories`}
              size="sm"
              value={search}
            />
          ) : null}
          {rows.length === 0 && created === null ? (
            <Text render={<p />} variant="description">
              Mate may not use any repository on {account.account} yet.
            </Text>
          ) : (
            <RepositoryList
              account={account}
              created={created}
              onPick={onPick}
              picked={picked}
              rows={shown}
            />
          )}
          <Text render={<p />} variant="note">
            Not listed?{" "}
            <span onClickCapture={leaving}>
              <OutLink href={account.installation.manageUrl}>
                Choose more of {account.account}'s repositories
              </OutLink>
            </span>
            {notListed === null && checkAgain === null ? null : (
              <>
                {" "}
                · {notListed}
                {checkAgain}
              </>
            )}
          </Text>
        </>
      )}
    </>
  );
}

/** What GitHub said on the way back from its page, where the account is not usable yet. */
function ReturnedNote({ returned }: { readonly returned: "requested" | "waiting" | null }) {
  return returned === null ? null : (
    <Alert surface="tint" variant="info">
      {returned === "requested"
        ? "GitHub asked an owner of the account to approve Mate. Its repositories show here once they do."
        : "What you added on GitHub waits for an Owner or Admin's OK in Settings › Automation."}
    </Alert>
  );
}

function WaitingAccounts({ accounts }: { readonly accounts: ReadonlyArray<string> }) {
  return accounts.length === 0 ? null : (
    <Text render={<p />} variant="note">
      {accounts.join(", ")} {oneOrMany(accounts.length, "waits", "wait")} for an Owner or Admin's OK
      in Settings › Automation.
    </Text>
  );
}

/** The repository HQ would create, as its row holds it: the name typed, and what the row does with it. */
interface CreatedRow {
  readonly name: string;
  readonly onName: (name: string) => void;
  /** The name can't be created: the field says so; the line under the list says why. */
  readonly invalid: boolean;
  /** Enter in the name presses the main press. */
  readonly onSubmit: () => void;
}

function RepositoryList({
  account,
  rows,
  picked,
  created,
  onPick,
}: {
  readonly account: PickerAccount;
  readonly rows: ReturnType<typeof pickerRepositories>;
  readonly picked: string | null;
  /** The repository HQ would create, on top; `null` where the account offers none. */
  readonly created: CreatedRow | null;
  readonly onPick: (account: PickerAccount, fullName: string) => void;
}) {
  return (
    <Card className="overflow-hidden">
      <RadioGroup
        aria-label="Repository"
        className="max-h-64 overflow-y-auto"
        layout="list"
        onValueChange={(value) => {
          if (typeof value === "string") onPick(account, value);
        }}
        value={picked ?? ""}
      >
        <List className="flex flex-col">
          {created === null ? null : (
            <NewRepositoryRow
              account={account.account}
              checked={picked === NEW_REPOSITORY}
              created={created}
            />
          )}
          {rows.map((row) => {
            const name = row.repository.fullName;
            const disabled = row.inactive !== null;
            const words = [
              row.repository.private ? "Private" : "Public",
              row.current ? "connected now" : null,
              row.suggested && row.nameMatches && !row.current ? "name matches" : null,
            ]
              .filter((part) => part !== null)
              .join(" · ");
            return (
              <div
                className={
                  row.fresh
                    ? "animate-zerops-appear bg-status-busy-surface motion-reduce:animate-none"
                    : undefined
                }
                key={name}
              >
                <RadioRow
                  badges={
                    row.fresh ? (
                      <Badge tone="info">New</Badge>
                    ) : row.suggested ? (
                      <Badge tone="info">Suggested</Badge>
                    ) : null
                  }
                  disabled={disabled}
                  line={row.inactive ?? words}
                  lineWraps={disabled}
                  title={<span className="font-mono font-normal">{name}</span>}
                  value={name}
                />
              </div>
            );
          })}
        </List>
      </RadioGroup>
    </Card>
  );
}

/**
 * The row of a repository that does not exist yet: `account/name`, the name editable in place once
 * the row is picked. The field sits on the name's own line at its height, so picking the row
 * moves nothing.
 */
function NewRepositoryRow({
  account,
  checked,
  created,
}: {
  readonly account: string;
  readonly checked: boolean;
  readonly created: CreatedRow;
}) {
  const field = useRef<HTMLInputElement>(null);
  // Picked with a pointer, the name is ready to type; picked with the arrow keys, focus stays on the row.
  const typeNext = useRef(false);
  useEffect(() => {
    if (!checked || !typeNext.current) return;
    typeNext.current = false;
    field.current?.focus();
    field.current?.select();
  }, [checked]);
  return (
    <RadioRow
      aria-label={`New repository ${account}/${created.name}`}
      line="Mate creates it on GitHub, empty"
      meta={<Badge tone="info">New · private</Badge>}
      onClick={(event) => {
        if (!checked && event.detail > 0) typeNext.current = true;
      }}
      title={
        <span className="flex min-w-0 items-center font-mono font-normal text-foreground">
          <span className="shrink-0 text-muted-foreground">{account}/</span>
          {checked ? (
            <Input
              aria-invalid={created.invalid}
              aria-label="New repository's name"
              autoCapitalize="off"
              autoComplete="off"
              className="-ms-0.5 flex-1"
              maxLength={100}
              onChange={(event) => created.onName(event.currentTarget.value)}
              onKeyDown={(event) => {
                // Keys typed in the name stay in the name.
                event.stopPropagation();
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (!created.invalid) created.onSubmit();
              }}
              ref={field}
              size="inline"
              spellCheck={false}
              type="text"
              value={created.name}
            />
          ) : (
            <span className="truncate">{created.name}</span>
          )}
        </span>
      }
      value={NEW_REPOSITORY}
    />
  );
}

/** The presses that leave for GitHub to add an account, and where they stand (`useAccountTrip`). */
interface AccountTripPresses {
  /** The trip is asked for: the press waits. */
  readonly pending: boolean;
  /** HQ refused the trip, in its words. */
  readonly refusal: string | null;
  readonly onTrip: (app: GitMirrorAppEntry) => void;
  /** The GitHub organization typed to own the app; `null`: not asked for. */
  readonly makeOwner: string | null;
  readonly setMakeOwner: (owner: string | null) => void;
  readonly onMake: (name: string) => void;
  /** GitHub's own install page was opened in another tab. */
  readonly pageOpened: boolean;
  readonly onPage: () => void;
}

/** One trip to GitHub at a time: pressed and not refused, it leaves once, until back on the page. */
function useAccountTrip(
  actions: Pick<GithubConnectActions, "install" | "make" | "leaving">,
  installing: GitMirrorInstallAction,
): AccountTripPresses {
  // The GitHub organization typed to own the app the trip makes; `null`: not asked, its own account.
  const [makeOwner, setMakeOwner] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  useBackOnPage(useCallback(() => setLeaving(false), []));
  const [tried, setTried] = useState(false);
  const [pageOpened, setPageOpened] = useState(false);
  const leave = (trip: Promise<boolean>) => {
    if (leaving) return;
    setLeaving(true);
    setTried(true);
    void trip.then((left) => {
      if (!left) setLeaving(false);
    });
  };
  return {
    pending: leaving || installing.kind === "working",
    refusal: tried && !leaving && installing.kind === "refused" ? installing.words : null,
    onTrip: (app) => {
      if (!leaving) leave(actions.install(app.appId));
    },
    makeOwner,
    setMakeOwner,
    onMake: (name) => {
      if (!leaving && actions.make !== undefined)
        leave(actions.make(makeOwner === null ? null : appOwner(makeOwner), name));
    },
    pageOpened,
    onPage: () => {
      actions.leaving();
      setPageOpened(true);
    },
  };
}

/** A step in an ask card: its body, then the card's one footer row, its press first. */
function CompactStep(props: {
  readonly body: React.ReactNode;
  readonly card: React.ReactNode;
  readonly footerEnd: React.ReactNode;
  readonly step: string;
}) {
  return (
    <div className="grid gap-3" data-github-connect="">
      <div
        className="grid animate-zerops-appear content-start gap-3 motion-reduce:animate-none"
        key={props.step}
      >
        {props.body}
      </div>
      <div className="flex flex-wrap items-center gap-2" data-github-connect-foot="">
        {props.card}
        {props.footerEnd}
      </div>
    </div>
  );
}

/**
 * The picker's own step that adds a GitHub account, alone, in an ask card: the trip `githubTrip`
 * decides (install, make, or ask an Owner or Admin), its one press, "Continue on GitHub", and
 * Back to the accounts where there are some. A send to GitHub holds it where no account is added
 * yet, or at its choice's Add account; the trip comes back as the holder's `actions` say.
 */
export function GithubAccountTrip(props: {
  readonly apps: GitMirrorApps;
  readonly viewerId: string | null;
  /** This person may make the organization's app (an Owner or Admin). */
  readonly admin: boolean;
  /** The org apps the project's other repositories go through, most used first. */
  readonly usedApps: ReadonlyArray<number>;
  readonly orgName: string | undefined;
  /** The code repository, as the steps name it. */
  readonly repo: string;
  /** Who may add one, where HQ does not let this person; `null` where it does. */
  readonly authority: string | null;
  readonly returned: "requested" | "waiting" | null;
  readonly installing: GitMirrorInstallAction;
  readonly actions: Pick<
    GithubConnectActions,
    "install" | "make" | "again" | "checking" | "leaving"
  >;
  /** Back to the accounts; `null` where there are none to go back to. */
  readonly onBack: (() => void) | null;
  readonly footerEnd?: React.ReactNode;
}) {
  const presses = useAccountTrip(props.actions, props.installing);
  const { body, card } = explainStep({
    ...props,
    ...presses,
    density: "compact",
    offersNewRepository: false,
    trip: githubTrip({
      apps: props.apps.kind === "ready" ? props.apps.apps : [],
      viewerId: props.viewerId,
      used: props.usedApps,
      makes: props.admin && props.actions.make !== undefined,
      organization: props.orgName,
    }),
    // A token connects; it sends nothing, and an ask card offers none.
    onToken: () => {},
  });
  return <CompactStep body={body} card={card} footerEnd={props.footerEnd} step="explain" />;
}

/**
 * Before leaving for GitHub: what its pages will ask, as numbered steps, and the one press that
 * goes there. What the trip does is decided (`GithubTrip`), never asked.
 */
function explainStep(
  input: Pick<
    GithubConnectPickerViewProps,
    "apps" | "orgName" | "repo" | "viewerId" | "density" | "authority" | "returned"
  > &
    AccountTripPresses & {
      readonly actions: Pick<GithubConnectActions, "leaving" | "checking" | "again">;
      /** The steps say to make an empty repository on GitHub first: the code has none yet. */
      readonly offersNewRepository: boolean;
      readonly trip: GithubTrip;
      /** Back to the accounts; `null` where the picker opens here, with none to go back to. */
      readonly onBack: (() => void) | null;
      readonly onToken: () => void;
    },
): StepParts {
  const { apps, orgName, actions, repo, viewerId, trip } = input;
  const size = pressSize(input.density);
  const words = stepWords(input.density);
  const org = orgName ?? "your organization";
  const opens = input.onBack === null;
  const held = input.authority !== null;
  const backPress =
    input.onBack === null ? null : (
      <Button onClick={input.onBack} size={size} variant="ghost">
        Back
      </Button>
    );
  const start = opens ? (
    <div className="me-auto self-center text-body">
      <InlineButton onClick={input.onToken}>
        GitLab or another host? Connect with a token
      </InlineButton>
    </div>
  ) : (
    <div className="me-auto">{backPress}</div>
  );
  const newRepository = (
    <span onClickCapture={actions.leaving}>
      <OutLink href={newRepositoryUrl(viewerAccount(apps, viewerId) ?? "", repo)}>
        New repository on GitHub
      </OutLink>
    </span>
  );
  const notes = (
    <>
      <ReturnedNote returned={input.returned} />
      {apps.kind === "ready" ? <WaitingAccounts accounts={waitingAccounts(apps)} /> : null}
    </>
  );
  if (trip.kind === "ask")
    return {
      body: (
        <>
          {notes}
          <p className={words} data-github-connect-trip="ask">
            Mate isn't set up on GitHub for {org} yet. An Owner or Admin does that once.
            {input.density === "compact"
              ? null
              : ` Until then you can connect ${repo} with a token.`}
          </p>
        </>
      ),
      foot: start,
      card: backPress,
    };
  const way = trip.kind === "install" ? installWay(trip.app) : null;
  const go =
    held || way === null || way.kind === "trip" ? (
      <Button
        disabled={held || input.pending}
        onClick={() => {
          if (trip.kind === "install") input.onTrip(trip.app);
          else input.onMake(trip.name);
        }}
        size={size}
      >
        {input.pending ? "Opening GitHub…" : "Continue on GitHub"}
      </Button>
    ) : (
      <Button
        onClick={input.onPage}
        render={<a href={way.url} rel="noreferrer" target="_blank" />}
        size={size}
      >
        Continue on GitHub ↗
      </Button>
    );
  const bold = "font-medium text-foreground";
  return {
    body: (
      <>
        {notes}
        <div className="grid gap-2.5" data-github-connect-trip={trip.kind}>
          <p className={words}>
            {trip.kind === "make"
              ? `Mate isn't set up on GitHub for ${org} yet. GitHub walks you through it:`
              : opens
                ? "Mate isn't on a GitHub account of yours yet. GitHub asks where it may work:"
                : "GitHub asks where Mate may work:"}
          </p>
          <ol className={cn("grid gap-2 text-muted-foreground", words)}>
            {trip.kind === "make" ? (
              <ExplainStep n={1}>
                Press <span className={bold}>Create GitHub App</span>. That makes Mate's bot there,
                named {trip.name}.
              </ExplainStep>
            ) : null}
            <ExplainStep n={trip.kind === "make" ? 2 : 1}>
              Pick the account that has {repo}'s code.
            </ExplainStep>
            <ExplainStep n={trip.kind === "make" ? 3 : 2}>
              Choose <span className={bold}>Only select repositories</span> and pick it.
            </ExplainStep>
            <ExplainStep n={trip.kind === "make" ? 4 : 3}>GitHub brings you back here.</ExplainStep>
          </ol>
          {trip.kind === "make" && input.makeOwner !== null ? (
            <KeyField
              autoFocus
              hint="Its name on GitHub (github.com/name), where you are an owner. Empty: the bot is made on your own account."
              label="GitHub organization the bot belongs to"
              onChange={input.setMakeOwner}
              placeholder="Your own account"
              value={input.makeOwner}
            />
          ) : null}
          <Text className="empty:hidden" render={<p />} variant="note">
            {trip.kind === "install" ? `GitHub's page calls Mate “${trip.app.name}”. ` : null}
            {input.offersNewRepository ? <>No repository yet? {newRepository} first.</> : null}
            {trip.kind === "make" && input.makeOwner === null ? (
              <>
                {" "}
                The bot is made on your own GitHub account;{" "}
                <InlineButton onClick={() => input.setMakeOwner("")} tone="muted">
                  use a GitHub organization instead
                </InlineButton>
                .
              </>
            ) : null}
            {way?.kind === "page" ? " What you add waits for an Owner or Admin's OK." : null}
            {way?.kind === "page" && input.pageOpened ? (
              <>
                {" "}
                Back from GitHub?{" "}
                <InlineButton disabled={actions.checking} onClick={actions.again} tone="muted">
                  {actions.checking ? "Checking…" : "Check again"}
                </InlineButton>
              </>
            ) : null}
          </Text>
        </div>
        <Refusal words={input.authority ?? input.refusal} />
      </>
    ),
    foot: (
      <>
        {start}
        {go}
      </>
    ),
    card: (
      <>
        {go}
        {backPress}
      </>
    ),
  };
}

/** An account the person added, to fill GitHub's new-repository page with; else none. */
function viewerAccount(apps: GitMirrorApps, viewerId: string | null): string | null {
  if (apps.kind !== "ready" || viewerId === null) return null;
  return apps.installations.find((each) => each.addedBy === viewerId)?.account ?? null;
}

function ExplainStep({ n, children }: { readonly n: number; readonly children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2.5">
      <StepNumber n={n} />
      <span>{children}</span>
    </li>
  );
}

function progressStep(
  input: GithubConnectPickerViewProps & {
    readonly sent: Sent;
    readonly progress: ReturnType<typeof connectProgress>;
  },
): StepParts {
  const { sent, progress, repo, entry, actions } = input;
  const size = pressSize(input.density);
  const href = sent.app === null ? sent.target : `https://github.com/${sent.target}`;
  const shownAs = sent.app === null ? sent.target.replace(/^https:\/\//u, "") : sent.target;
  const connection = input.line?.connection;
  if (connection && progress !== "connect" && progress !== "rules" && progress !== "done") {
    const controls = (
      <>
        {progress === "paused" && input.line?.fix?.kind === "how-to-fix" && input.recovery && (
          <Button onClick={input.recovery.ask} size={size}>
            Ask {input.recovery.name} to bring them in step
          </Button>
        )}
        {actions.onConnected && progress !== "push" && (
          <Button onClick={actions.onConnected} size={size}>
            Done
          </Button>
        )}
      </>
    );
    return {
      body: <StatusMark state={{ ...connection, word: connection.line }} />,
      foot: controls,
      card: controls,
    };
  }
  if (progress === "paused") {
    const open = (
      <Button
        render={<a href={href} rel="noreferrer" target="_blank" />}
        size={size}
        variant="secondary"
      >
        {sent.app === null ? `Open on ${hostWords(sent.target)}` : "Open on GitHub"}
      </Button>
    );
    const recover =
      input.recovery === undefined ? null : (
        <Button onClick={input.recovery.ask} size={size}>
          Ask {input.recovery.name} to bring them in step
        </Button>
      );
    const done =
      actions.onConnected === undefined ? null : (
        <Button
          onClick={actions.onConnected}
          size={size}
          variant={recover === null ? "primary" : "secondary"}
        >
          Done
        </Button>
      );
    return {
      body: (
        <div className="grid justify-items-start gap-2.5 pt-3" data-github-connect-paused="">
          <p className="text-body">
            <Badge dot tone="warning">
              Paused
            </Badge>
          </p>
          <p className="text-title font-medium">{repo} is connected, and the two mains differ</p>
          <Text render={<p />} variant="description">
            <span className="font-mono text-foreground">{shownAs}</span> and {repo} each have
            commits the other doesn't. Pushing resumes after a change that holds both histories
            merges in Mate.
          </Text>
        </div>
      ),
      foot: (
        <>
          {open}
          {done}
          {recover}
        </>
      ),
      card: (
        <>
          {recover}
          {done}
          {open}
        </>
      ),
    };
  }
  if (progress === "stopped" && input.line !== undefined) {
    // The row's own line: what stopped it, then its fix (`Archived on GitHub · … Unarchive it`).
    const [head, ...why] = input.line.text.split(" · ");
    const open = (
      <Button
        render={<a href={href} rel="noreferrer" target="_blank" />}
        size={size}
        variant="secondary"
      >
        {sent.app === null ? `Open on ${hostWords(sent.target)}` : "Open on GitHub"}
      </Button>
    );
    const done =
      actions.onConnected === undefined ? null : (
        <Button onClick={actions.onConnected} size={size}>
          Done
        </Button>
      );
    return {
      body: (
        <div className="grid justify-items-start gap-2.5 pt-3" data-github-connect-stopped="">
          <p className="text-body">
            <Badge dot tone={input.line.tone ?? "warning"}>
              {head}
            </Badge>
          </p>
          <p className="text-title font-medium">
            {repo} is connected, and Mate isn't pushing there
          </p>
          <Text render={<p />} variant="description">
            <span className="font-mono text-foreground">{shownAs}</span>
            {why.length === 0 ? null : `: ${why.join(" · ")}.`}
          </Text>
        </div>
      ),
      foot: (
        <>
          {open}
          {done}
        </>
      ),
      card: (
        <>
          {done}
          {open}
        </>
      ),
    };
  }
  if (progress === "done") {
    const governance = input.rules?.kind === "read" ? input.rules.governance : undefined;
    const gate = mirrorGateLine(
      entry?.remote,
      input.rules,
      sent.app === null ? null : { name: sent.app.name, appId: sent.app.appId },
    );
    const open = (
      <Button
        render={<a href={href} rel="noreferrer" target="_blank" />}
        size={size}
        variant="secondary"
      >
        {sent.app === null ? `Open on ${hostWords(sent.target)}` : "Open on GitHub"}
      </Button>
    );
    const done =
      actions.onConnected === undefined ? null : (
        <Button onClick={actions.onConnected} size={size}>
          Done
        </Button>
      );
    return {
      body: (
        <div className="grid justify-items-start gap-2.5 pt-3">
          {connection ? (
            <StatusMark state={{ ...connection, word: connection.line }} />
          ) : (
            <>
              <p className="text-body">
                <Badge dot tone="success">
                  In sync
                </Badge>
              </p>
              <p className="text-title font-medium">{repo} is on GitHub</p>
              <Text render={<p />} variant="description">
                <span className="font-mono text-foreground">{shownAs}</span> has {repo}'s main.
                Mate's next change opens there for review.
              </Text>
            </>
          )}
          {gate === undefined || (!connection && governance === "governed") ? null : (
            <Text render={<p />} variant="note">
              {gate}
            </Text>
          )}
        </div>
      ),
      foot: (
        <>
          {open}
          {done}
        </>
      ),
      card: (
        <>
          {done}
          {open}
        </>
      ),
    };
  }
  const steps: ReadonlyArray<readonly [ConnectStepName, string]> = [
    ["connect", sent.app === null ? "Connecting with the token" : "Connecting to GitHub"],
    ["push", "Pushing main"],
    ...(sent.app === null ? [] : ([["rules", "Checking GitHub's rules on main"]] as const)),
  ];
  const at = steps.findIndex(([name]) => name === progress);
  return {
    body: (
      <>
        <Card variant="inset">
          <p className="px-3.5 py-2.5 text-body">
            {repo} → <Text variant="code">{shownAs}</Text>
          </p>
        </Card>
        <ol aria-live="polite" className="grid gap-2.5">
          {steps.map(([name, words], index) => (
            <li
              className={cn(
                "flex items-center gap-2.5 text-body",
                index < at ? "text-foreground" : "text-muted-foreground",
              )}
              key={name}
            >
              <span aria-hidden="true" className="flex size-3.5 items-center justify-center">
                {index < at ? (
                  <CheckIcon className="size-3.5 text-status-ok-text" />
                ) : index === at ? (
                  <Spinner size="sm" />
                ) : (
                  <Badge aria-label="To come" dot hollow />
                )}
              </span>
              {words}
              {index === at ? "…" : null}
            </li>
          ))}
        </ol>
      </>
    ),
    foot: (
      <Text className="me-auto" render={<p />} variant="note">
        You can close this. The project page shows the same steps.
      </Text>
    ),
    // A card stays where it is: nothing to close, nothing to say under its steps.
    card: null,
  };
}

type ConnectStepName = "connect" | "push" | "rules";
