/**
 * Keeping an asked origin's code on GitHub: the asked repository's HQ repository mounts it through
 * the organization's GitHub app the connect picker names for it — what is missing first (an app,
 * its reach of the repository, the person's right), then, once HQ mounts it, whether GitHub lets
 * only what Mate approved reach main. No token is offered here.
 */
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { ArrowUpRightIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../../ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "../../ui/dialog";
import { gitRemoteLabel } from "@t3tools/client-runtime/zerops";
import type { GitMirrorApps, GitMirrorInstallAction } from "~/zerops/useGitMirrorApps";

import { MAIN_BRANCH_WORDS, mainBranchesOf } from "@t3tools/client-runtime/zerops/repoState";
import type { PressState } from "../github/repoPress";
import type { GithubAnswer } from "../github/githubReturn";
import type { OriginTripPick } from "../github/githubTripPress";
import { originAddress } from "@t3tools/shared/askWords";
import { type OriginAsk, originMountStep } from "./originAsk.logic";
import { ElapsedSince } from "~/components/chat/ConversationRows";
import { Text } from "~/components/ui/text";

/** What the container reads and does for the GitHub way. */
export interface OriginGithubProps {
  /** The organization's GitHub apps; `null` while read. */
  readonly apps: GitMirrorApps | null;
  /** HQ is asked again what the apps see (Check again, a return to the tab). */
  readonly checking: boolean;
  /** Where this person's last trip to GitHub stands: HQ preparing it, or its refusal. */
  readonly installing: GitMirrorInstallAction;
  /** The person looking, by Zerops user id. */
  readonly viewerId: string | null;
  /** The organization's name, which an app made for it is named after. */
  readonly organization: string | undefined;
  /** The Mate's application's repositories; `undefined` while HQ has not said. */
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  /** HQ's words for why it can't say them now; `undefined` while it can. */
  readonly unreadable: string | undefined;
  /** A project's name by its id, for a GitHub repository another project keeps its code on. */
  readonly projectNameOf: (applicationId: string) => string | undefined;
  /** HQ lets the person connect a repository of the application; `undefined` while it has not said. */
  readonly mountable: boolean | undefined;
  /** The connect pressed for the asked repository, as its row reads it too (`useRepoPress`). */
  readonly press: PressState;
  /** HQ's words for why not, where it does not. */
  readonly refusal: string | undefined;
  /**
   * Mounts the asked repository as the app names it (`owner/name`) through the app `githubAppId`;
   * `null` once sent, followed by `press`; else why it never left.
   */
  readonly onMount: (repository: string, githubAppId: number) => Promise<string | null>;
  /** Reads the app again, after the person changed it on GitHub, and HQ's record where it failed. */
  readonly onCheckAgain: () => void;
  /** Opens Settings › Automation, where GitHub is connected. */
  readonly onOpenAutomation: () => void;
  /** The person is the organization's Owner or an Admin: they may make the organization's app. */
  readonly admin: boolean;
  /**
   * Leaves for GitHub's install page of the app `appId` through HQ's trip, coming back here to
   * carry out `pick`.
   */
  readonly onInstall: (appId: number, pick: OriginTripPick) => void;
  /** Leaves for GitHub to make the organization's app, named `name`, coming back here. */
  readonly onMake: (name: string, pick: OriginTripPick) => void;
  /** GitHub's own page opens in another tab, whose way back lands in Settings › Automation. */
  readonly onPage?: ((pick: OriginTripPick) => void) | undefined;
}

export function OriginGithubSheet({
  ask,
  mateName,
  apps,
  checking,
  installing,
  viewerId,
  organization,
  repos,
  unreadable,
  projectNameOf,
  mountable,
  press: connecting,
  refusal,
  onMount,
  onCheckAgain,
  onOpenAutomation,
  admin,
  onInstall,
  onMake,
  onPage,
  onClose,
  returned = null,
  pressedTrip = false,
  carry = false,
  pick = "connected",
  onKeep,
}: OriginGithubProps & {
  readonly ask: Pick<OriginAsk, "url" | "repo">;
  readonly mateName: string;
  readonly onClose: () => void;
  /** What GitHub answered on the way back to this sheet. */
  readonly returned?: GithubAnswer | null;
  /** A trip to GitHub was pressed here before this sheet drew (a design state). */
  readonly pressedTrip?: boolean;
  /**
   * Back from a trip this tab pressed (`takeOriginTrip`): once the app may see the repository, the
   * sheet connects it by itself (D1).
   */
  readonly carry?: boolean;
  /**
   * What the trip is for: keeping the code on GitHub, or in Mate for a private repository the app
   * must see before HQ can read it (D7), which `onKeep` answers (`null` once taken, else why not).
   */
  readonly pick?: OriginTripPick;
  readonly onKeep?: (() => Promise<string | null>) | undefined;
}) {
  // While the press is sent: once HQ records it, `press` follows it.
  const [busy, setBusy] = useState(false);
  // A connect that never left, in its words.
  const [answer, setAnswer] = useState<string | null>(null);
  // A trip to GitHub pressed here: its refusal is said here.
  const [tripped, setTripped] = useState(pressedTrip);
  // The pick made before leaving for GitHub, carried out once: back in this tab, or from GitHub's
  // page in another tab, which this one reads again on return.
  const [carrying, setCarrying] = useState(carry);
  // The carried pick is under way: the sheet says so, and its press waits with it.
  const [carried, setCarried] = useState(false);
  const step = originMountStep({
    ask,
    apps,
    repos,
    unreadable,
    returned,
    mountable,
    viewerId,
    admin,
    organization,
    refusal,
    projectNameOf,
  });
  const address = originAddress(ask.url);
  // Its default branch on GitHub: as HQ names it once mounted, before that as GitHub names it to
  // the app that reaches it; else the rule alone.
  const named = mainBranchesOf(repos?.filter((repo) => repo.name === ask.repo));
  const branches =
    named.length === 0 && step.kind === "ready" ? [{ repo: ask.repo, branch: step.branch }] : named;
  const mount = async (repository: string, githubAppId: number) => {
    setBusy(true);
    setAnswer(null);
    setAnswer(await onMount(repository, githubAppId));
    setBusy(false);
  };
  const connectingNow = busy || connecting.kind === "working";
  // Back with a pick: said as under way until its press settles, never beside a press still to make.
  const carryingNow = carrying || (carried && connectingNow);
  const ready = step.kind === "ready" ? step : null;
  // In Mate, HQ only reads the repository: an app that sees it is enough, whatever keeps it.
  const inMate = pick === "declined";
  const sees =
    step.kind === "ready" || step.kind === "used" || step.kind === "archived" ? step : null;
  const keep = async () => {
    if (onKeep === undefined) return;
    setBusy(true);
    setAnswer(null);
    const refused = await onKeep();
    setBusy(false);
    if (refused === null) onClose();
    else setAnswer(refused);
  };
  useEffect(() => {
    if (!carrying || connectingNow) return;
    if (inMate ? sees === null : ready === null) return;
    setCarrying(false);
    setCarried(true);
    if (inMate) void keep();
    else if (ready !== null) void mount(ready.repository, ready.appId);
  });
  // HQ mounts it: the card folds to where its code is kept and main's protection, so the sheet goes.
  const mounted = step.kind === "mounted";
  useEffect(() => {
    if (mounted) onClose();
  }, [mounted, onClose]);
  // HQ's refusal of the connect, or what to check when its outcome could not be told.
  const connectWords =
    answer ??
    (connecting.kind === "refused" || connecting.kind === "unconfirmed" ? connecting.words : null);
  const { words, press } = step;
  const run = () => {
    switch (press?.kind) {
      case "install":
        setTripped(true);
        return onInstall(press.appId, pick);
      case "make":
        setTripped(true);
        return onMake(press.name, pick);
      case "automation":
        return onOpenAutomation();
      case "again":
        return onCheckAgain();
    }
  };
  const rereads = REREAD_STEPS.has(step.kind);
  // A step whose press is the read again needs no second one beside its words.
  const checkInline = rereads && press?.kind !== "again";
  // Back from GitHub or Settings, in this tab or another: the sheet reads what changed by itself;
  // Check again stays for a change GitHub has not told HQ yet.
  useEffect(() => {
    if (!rereads) return;
    const back = () => {
      if (document.visibilityState === "visible") onCheckAgain();
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [rereads, onCheckAgain]);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{inMate ? "Keep the code in Mate" : "Keep the code on GitHub"}</DialogTitle>
        <DialogDescription>
          {inMate ? (
            <>
              {mateName} brings the code of {address} into Mate and only reads it there. It's
              private, so your organization's GitHub app has to see it first.
            </>
          ) : (
            <>
              {mateName} pushes its branches to {address} through your organization's GitHub app,
              and its changes open there for review. {MAIN_BRANCH_WORDS.follows(branches)}
            </>
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid gap-2" data-origin-github-step={step.kind}>
          {step.kind === "reading" ? (
            <ReadingLine of={step.of} organization={organization} />
          ) : step.kind === "mounted" ? (
            <p className="text-body leading-5.5 text-pretty">
              {ask.repo} keeps its code on {address}.
            </p>
          ) : step.kind === "taken" ? (
            <Text className="mt-1.5" render={<p />} variant="description">
              {ask.repo} already keeps its code with {gitRemoteLabel(step.url)}. Change it in the
              project's Mirror code to GitHub or GitLab.
            </Text>
          ) : inMate && sees !== null ? (
            <p className="text-body leading-5.5 text-pretty">
              {carryingNow
                ? `Back from GitHub: your organization's GitHub app may see ${sees.repository}. Keeping the code in Mate…`
                : `Your organization's GitHub app may see ${sees.repository}.`}
            </p>
          ) : step.kind === "ready" ? (
            <p className="text-body leading-5.5 text-pretty">
              {carryingNow
                ? `Back from GitHub: ${step.name} may see ${step.repository}. Connecting it…`
                : `${step.name} may see ${step.repository}.`}
            </p>
          ) : words === null ? null : (
            <>
              <p className="text-body leading-5.5 text-pretty">{words.cause}</p>
              {words.next === undefined ? null : (
                <Text render={<p />} variant="description">
                  {words.next}
                </Text>
              )}
              {checkInline ? (
                <Button
                  className="justify-self-start"
                  disabled={checking}
                  onClick={onCheckAgain}
                  size="sm"
                  variant="secondary"
                >
                  {checking ? "Checking…" : "Check again"}
                </Button>
              ) : null}
            </>
          )}
          {/* HQ's record shows the mount: a refusal the connect heard (a dropped answer) is past. */}
          {connectWords === null || step.kind === "mounted" ? null : (
            <Text className="mt-1.5" render={<p />} variant="description" role="status">
              {connectWords}
            </Text>
          )}
          {tripped && installing.kind === "refused" ? (
            <Text className="mt-1.5" render={<p />} variant="error" role="alert">
              {installing.words}
            </Text>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        {step.kind === "mounted" ? null : (
          <>
            <Button onClick={onClose} variant="ghost">
              Cancel
            </Button>
            {inMate && sees !== null ? (
              <Button disabled={busy || carrying} onClick={() => void keep()}>
                {busy || carrying ? "Keeping…" : "Keep the code in Mate"}
              </Button>
            ) : step.kind === "ready" ? (
              <Button
                disabled={connectingNow || carrying}
                onClick={() => void mount(step.repository, step.appId)}
              >
                {connectingNow || carrying ? "Connecting…" : `Connect ${step.repository}`}
              </Button>
            ) : words?.press === undefined || press === null ? null : press.kind === "page" ? (
              <Button
                onClick={() => {
                  onPage?.(pick);
                  setCarrying(true);
                }}
                render={<a href={press.url} rel="noreferrer" target="_blank" />}
              >
                {words.press}
                <ArrowUpRightIcon aria-hidden="true" />
              </Button>
            ) : press.kind === "again" ? (
              <Button disabled={checking} onClick={run}>
                {checking ? "Checking…" : words.press}
              </Button>
            ) : press.kind === "install" || press.kind === "make" ? (
              <Button disabled={tripped && installing.kind === "working"} onClick={run}>
                {tripped && installing.kind === "working" ? "Opening GitHub…" : words.press}
              </Button>
            ) : (
              <Button onClick={run}>{words.press}</Button>
            )}
          </>
        )}
      </DialogFooter>
    </>
  );
}

/** Steps that wait on something done on GitHub or in Settings: the sheet reads again on return. */
const REREAD_STEPS: ReadonlySet<string> = new Set([
  "not-reached",
  "waiting",
  "unsealed",
  "no-app",
  "archived",
  "suspended",
  "requested",
]);

/**
 * The sheet's reading line: it names the read it waits on — HQ's record of the project, or GitHub,
 * which HQ asks — and counts up while it waits.
 */
function ReadingLine({
  of,
  organization,
}: {
  readonly of: "hq" | "github";
  readonly organization: string | undefined;
}) {
  const [since] = useState(() => new Date().toISOString());
  return (
    <Text className="mt-1.5" render={<p role="status" />} variant="description">
      {of === "hq"
        ? "Reading the project's repositories…"
        : `Asking GitHub which repositories ${organization ?? "your organization"}'s GitHub apps may see…`}{" "}
      <ElapsedSince since={since} />
    </Text>
  );
}
