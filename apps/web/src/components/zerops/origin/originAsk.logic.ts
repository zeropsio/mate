/**
 * An origin the Mate asked the person about (`zerops_origin action=request`): where the code of the
 * repository it started from is kept — on GitHub, mounted in HQ through the organization's GitHub
 * app, or in Mate, GitHub only followed. The person mounts or follows it in HQ themselves; the
 * engine hears only the pick (`connected`, on GitHub; `declined`, in Mate), never a token, and
 * from HQ itself once HQ keeps it.
 */
import {
  ORIGIN_ASK_ACTIVITY_KIND,
  type OriginAskActivityPayload,
} from "@t3tools/client-runtime/data";
import type {
  ExecutionEnvironmentCapabilities,
  OrchestrationThreadActivity,
  TurnId,
} from "@t3tools/contracts";
import type { HqFollowing, RepoListEntry } from "@t3tools/shared/hqChanges";
import { type HqRemoteRefusal, remoteRefusalWords } from "@t3tools/shared/hqGitTargets";

import { type AskState, answeredWords } from "../../ask/ask.logic";
import type { GitMirrorAppEntry, GitMirrorApps } from "~/zerops/useGitMirrorApps";

import {
  githubName,
  hqMirrors,
  mirrorDivergedSince,
  repoState,
} from "@t3tools/client-runtime/zerops/repoState";
import { originAddress } from "@t3tools/shared/askWords";
import { countWords, listWords } from "@t3tools/shared/listWords";
import { type GithubAnswer, ORIGIN_PARAM } from "../github/githubReturn";
import {
  type GithubTrip,
  githubTrip,
  pickerAccounts,
  unansweredCount,
  usedAppIds,
} from "../github/githubConnect.logic";

/**
 * Where an origin question stands in the timeline: the run card its first ask was asked in, and
 * every ask it stands for (`originAskPlaces`).
 */
export interface OriginAskPlace {
  /** Its first ask's request: the card's identity. */
  readonly requestId: string;
  readonly requestIds: ReadonlyArray<string>;
  readonly turnId: TurnId;
  readonly createdAt: string;
}

/**
 * A pick on the card: `connected`, the code kept on GitHub; `declined`, kept in Mate (never "Not
 * now": both are answers).
 */
export type OriginAskSaid = "connected" | "declined";

/**
 * Where HQ's keeping of the asked origin stands (`originOutcome`): HQ's list not read yet; not mounted; mounted and its
 * `main` still being brought in; brought in (`copied`); or ended without the copy: paused, the two
 * mains each holding commits the other lacks, until one change holding both merges in Mate; or
 * stopped: `line` is what the repository's row says of it (`repoState`), `null` where the row
 * cannot say why, and `retries` says that GitHub did not answer, so waiting is all there is to do.
 */
export type OriginOutcome =
  | { readonly kind: "unread" }
  | { readonly kind: "mounting" }
  | { readonly kind: "copying" }
  | { readonly kind: "copied" }
  | { readonly kind: "paused" }
  | { readonly kind: "stopped"; readonly line: string | null; readonly retries: boolean };

/**
 * HQ's outcome for the asked origin, as its repository list says it: every outcome HQ can reach
 * is one, so the card never waits on a copy that a divergence or a stop rules out.
 */
export function originOutcome(
  ask: Pick<OriginAsk, "url" | "repo">,
  repos: ReadonlyArray<RepoListEntry> | undefined,
  now: number,
): OriginOutcome {
  // Unread is not unmounted: a recorded pick on GitHub is only contradicted by HQ's own list.
  if (repos === undefined) return { kind: "unread" };
  const entry = repos.find(({ name }) => name === ask.repo);
  if (entry?.remote == null || !originConnected(ask, repos)) return { kind: "mounting" };
  const { githubState = "present", invalidSince, pauseReason = null } = entry.remote;
  const line = () => repoState(entry, { apps: null, orgName: undefined, now }).line;
  if (githubState !== "present") return { kind: "stopped", line: line(), retries: false };
  // Without the organization's apps the row says only since when.
  if (invalidSince !== null) return { kind: "stopped", line: null, retries: false };
  // After a dead connection, over which nobody can bring the mains in step; before any other stop,
  // because only the Mate can, so it has to wake.
  if (mirrorDivergedSince(entry) !== undefined) return { kind: "paused" };
  if (pauseReason !== "main_refused" && entry.mirror?.syncedAt != null) return { kind: "copied" };
  if (pauseReason !== null && pauseReason !== "main_diverged")
    return { kind: "stopped", line: line(), retries: pauseReason === "github_unreachable" };
  return { kind: "copying" };
}

/**
 * The card's state: the engine's record of the pick (kept on GitHub or in Mate, who and when, or
 * closed some other way), on GitHub paused while HQ's outcome is; while it is open, HQ's outcome
 * once it mounts the origin — however the person mounted it —, how far HQ is with bringing the code
 * into Mate, whoever pressed it, the person's pick still on its way, or waiting on them.
 */
export function originAskState(input: {
  readonly state: OriginAskActivityPayload["state"];
  /** The pick pressed here that the engine has not recorded yet. */
  readonly pending: OriginAskSaid | null;
  /** How far HQ is with keeping it in Mate (`originBringing`). */
  readonly bringing: OriginBringing;
  /** HQ's outcome for the asked origin (`originOutcome`). */
  readonly outcome: OriginOutcome;
  /** The asked address, which a stop without a `line` names. */
  readonly url: string;
  readonly mateName: string;
  /** Who picked, by name, and when, as the engine's record says. */
  readonly by: string | null;
  readonly at: string | null;
}): AskState {
  // The repository is the told line's subject (`OriginAskCard`): its words say where it is kept.
  const kept = (where: string, recorded: boolean): AskState => ({
    kind: "done",
    words: answeredWords(`Kept ${where}`, recorded ? input.by : null, recorded ? input.at : null),
    told: null,
  });
  // The told line alone: the next step is the person's, through the Mate.
  const paused: AskState = {
    kind: "done",
    words: `Paused: GitHub's main and Mate's differ. Ask ${input.mateName} to bring them in step: one change that holds both, merged in Mate.`,
    told: null,
  };
  switch (input.state) {
    case "connected":
      if (input.outcome.kind === "paused") return paused;
      // HQ's list is the one fact: picked on GitHub, but HQ holds no mount of it (never made, or
      // disconnected since), so the card says so, as the project's Code line does, and the way on.
      if (input.outcome.kind === "mounting")
        return {
          kind: "done",
          words: `${ORIGIN_NOT_CONNECTED} · ${answeredWords("picked GitHub", input.by, input.at).replace(" · ", ": ")}`,
          told: null,
        };
      return kept("on GitHub", true);
    case "declined":
      return kept("in Mate", true);
    case "closed":
      return { kind: "replaced", words: `${input.mateName} isn't waiting on this any more.` };
    case "open":
      switch (input.outcome.kind) {
        case "copied":
          return kept("on GitHub", false);
        case "paused":
          return paused;
        case "stopped":
          if (input.outcome.retries)
            return {
              kind: "working",
              words: "Bringing the code in from GitHub… Can't reach GitHub right now; Mate retries",
              pressed: null,
            };
          if (input.outcome.line !== null)
            return {
              kind: "failed",
              words: `Mate and GitHub aren't in step yet. ${input.outcome.line}`,
            };
          return {
            kind: "failed",
            words: `Stopped: Mate can't reach ${originAddress(input.url)} any more. Reconnect it from the project's Code, and ${input.mateName} starts from its code.`,
          };
        case "copying":
          return { kind: "working", words: "Bringing the code in from GitHub…", pressed: null };
        case "unread":
        case "mounting":
          break;
      }
      // Before HQ's end of it reaches the engine's record, and for everybody who reads the card.
      if (input.bringing.kind === "kept") return kept("in Mate", false);
      const running = input.bringing.kind === "running" ? input.bringing.since : null;
      if (running === null && input.pending === null) return { kind: "waiting" };
      const repository = githubName(input.url);
      return {
        kind: "working",
        words:
          running === null && input.pending === "connected"
            ? "Keeping the code on GitHub…"
            : repository === null
              ? "Keeping the code in Mate…"
              : // HQ copies the repository in before it follows it: that is the wait.
                `Bringing the code of ${repository} into Mate from GitHub…`,
        pressed: null,
        ...(running === null ? {} : { since: running }),
      };
  }
}

/**
 * How far HQ is with keeping the asked code in Mate, as its record of the started follows says to
 * everybody who reads the application (`HqFollowing`): `none` started that covers every repository
 * asked; `running` since; `kept`, each repository brought in and following the address now; or
 * `failed`, by each repository not brought in and why.
 */
export type OriginBringing =
  | { readonly kind: "none" }
  | { readonly kind: "running"; readonly since: string }
  | { readonly kind: "kept" }
  | {
      readonly kind: "failed";
      readonly parts: ReadonlyArray<{ readonly repo: string; readonly code: string | null }>;
    };

export function originBringing(
  follows: ReadonlyArray<HqFollowing> | undefined,
  repos: ReadonlyArray<Pick<RepoListEntry, "name" | "follows">> | undefined,
  asked: ReadonlyArray<string>,
  ask: Pick<OriginAsk, "url" | "ref">,
): OriginBringing {
  const of = (repo: string) =>
    follows?.find(
      (each) =>
        each.repo === repo &&
        sameAddress(each.url, ask.url) &&
        (each.ref ?? undefined) === (ask.ref ?? undefined),
    );
  const parts = asked.map((repo) => ({ repo, part: of(repo) }));
  const running = parts.find(({ part }) => part?.state === "running")?.part;
  if (running !== undefined) return { kind: "running", since: running.at };
  const failed = parts.flatMap(({ repo, part }) =>
    part?.state === "failed" ? [{ repo, code: part.code }] : [],
  );
  if (failed.length > 0) return { kind: "failed", parts: failed };
  return asked.length > 0 && originLeft(follows, repos, asked, ask).length === 0
    ? { kind: "kept" }
    : { kind: "none" };
}

/**
 * The repositories a press of Keep in Mate still starts: all asked but those HQ brought in at the
 * asked address and branch and that follow it today, so choosing again repeats the failed ones alone.
 */
export function originLeft(
  follows: ReadonlyArray<HqFollowing> | undefined,
  repos: ReadonlyArray<Pick<RepoListEntry, "name" | "follows">> | undefined,
  asked: ReadonlyArray<string>,
  ask: Pick<OriginAsk, "url" | "ref">,
): ReadonlyArray<string> {
  return asked.filter((repo) => {
    const now = repos?.find((entry) => entry.name === repo)?.follows;
    return !(
      now !== undefined &&
      sameAddress(now, ask.url) &&
      follows?.some(
        (each) =>
          each.repo === repo &&
          each.state === "done" &&
          sameAddress(each.url, ask.url) &&
          (each.ref ?? undefined) === (ask.ref ?? undefined),
      ) === true
    );
  });
}

/** Why HQ did not bring the code in, by repository where the asks name several. */
export function originNotBrought(
  parts: Extract<OriginBringing, { readonly kind: "failed" }>["parts"],
  asked: number,
  /** Whether HQ lets the reader connect: the refusal that leaves the answer to them is no fault to them. */
  mayConnect?: boolean,
): string | null {
  const why = (code: string | null) => {
    switch (code) {
      case "github_unavailable":
        return "GitHub didn't answer, so the code wasn't brought in. Try again in a moment.";
      case "not_finished":
        return "Bringing the code in from GitHub didn't finish. Choose again.";
      case "app_not_found":
        return "The project is no longer in Mate, so the code wasn't brought in.";
      default:
        return (
          remoteRefusalWords({ reason: code as HqRemoteRefusal["reason"] }) ??
          "The code wasn't brought in from GitHub. Choose again."
        );
    }
  };
  const said = mayConnect ? parts.filter(({ code }) => code !== "origin_needs_admin") : parts;
  if (said.length === 0 && parts.length > 0) return null;
  if (asked === 1) return why(said[0]?.code ?? null);
  return [...new Set(said.map(({ code }) => code))]
    .map(
      (code) =>
        `${listWords(said.filter((part) => part.code === code).map(({ repo }) => repo))}: ${why(code)}`,
    )
    .join(" ");
}

/**
 * What the engine is still to hear of an open ask from HQ's record:
 * connected, once HQ mounts the origin — from the card's sheet, or anywhere else — and its outcome
 * is one the Mate acts on: `main` brought in, so it wakes to code it can build on, never to a
 * repository still being copied; or paused, so it wakes and is told the realignment only it can
 * make; declined, once HQ brought the code in for every repository asked.
 */
export function originAskAnswer(
  state: OriginAskActivityPayload["state"],
  said: OriginAskSaid | null,
  outcome: OriginOutcome,
  bringing: OriginBringing,
  capabilities: ExecutionEnvironmentCapabilities | undefined,
): OriginAskSaid | null {
  if (capabilities === undefined || capabilities.originOnAsk === true) return null;
  if (state !== "open" || said !== null) return null;
  if (outcome.kind === "copied" || outcome.kind === "paused") return "connected";
  return bringing.kind === "kept" ? "declined" : null;
}

/**
 * Keeping the asked origin's code in Mate: HQ brings a GitHub repository in as its own operation
 * and tells the Mate itself, so the press ends once HQ's record shows it started; a refusal is the
 * person's to read, and the ask stays open: the engine hears nothing. A repository outside GitHub is only the engine's to hear (`answer`). `follow` is
 * `undefined` while HQ cannot be asked; each says `null` once done, else why not.
 */
export async function keepInMate(
  url: string,
  follow: ((url: string) => Promise<string | null>) | undefined,
  answer: () => Promise<string | null>,
): Promise<string | null> {
  if (githubName(url) === null) return answer();
  if (follow === undefined) return "Mate can't record this yet. Try again in a moment.";
  return follow(url);
}

/**
 * Whether HQ mounts the asked origin: the HQ repository the ask names reaches the asked address
 * through the organization's GitHub app. A person's token only follows it. `false` while HQ has
 * not said.
 */
export function originConnected(
  ask: Pick<OriginAsk, "url" | "repo">,
  repos: ReadonlyArray<RepoListEntry> | undefined,
): boolean {
  const remote = repos?.find((entry) => entry.name === ask.repo)?.remote;
  return remote?.via === "app" && sameAddress(remote.url, ask.url);
}

/**
 * Where keeping the asked origin's code on GitHub stands: still read; mounted, whatever is known
 * of the app; the asked repository already kept with another remote; HQ does not let the person
 * mount it; the organization's apps HQ could not say, or none; an app whose accepted installation
 * reaches the repository (`ready`), unless that app waits to be remade (`unsealed`); only a waiting
 * installation reaches it; or none does, with the picker's way to add it (`githubTrip`).
 */
export type OriginMountStep =
  /** `of`: the read waited on — HQ's record of the project, or what GitHub lets the apps see. */
  | { readonly kind: "reading"; readonly of: "hq" | "github" }
  /** HQ can't say the project's repositories now, in its words. */
  | { readonly kind: "unreadable"; readonly failure: string }
  | { readonly kind: "mounted"; readonly remote: NonNullable<RepoListEntry["remote"]> }
  | { readonly kind: "taken"; readonly url: string }
  | { readonly kind: "refused" }
  /** `failure`: what failed, in the read's own words, where known. */
  | { readonly kind: "unknown"; readonly failure?: string }
  | { readonly kind: "no-app" }
  | {
      readonly kind: "ready";
      readonly name: string;
      readonly appId: number;
      readonly repository: string;
      /** GitHub's default branch of the repository, which `main` follows once it is mounted. */
      readonly branch: string;
    }
  | { readonly kind: "unsealed"; readonly app: GitMirrorAppEntry }
  /** The app sees the repository, but GitHub archived it: it takes no push. */
  | { readonly kind: "archived"; readonly repository: string }
  /**
   * The app sees the repository, but another code repository keeps its code there already: by
   * its application's id and name, `null` where the person may not read it.
   */
  | {
      readonly kind: "used";
      readonly repository: string;
      readonly application: string | null;
      readonly repo: string | null;
    }
  /** The trip's app is installed on the account, but GitHub suspended it there. */
  | { readonly kind: "suspended"; readonly account: string; readonly app: string }
  /** Back from GitHub, which asked an owner of the account to approve the app `app` there. */
  | { readonly kind: "requested"; readonly account: string; readonly app: string }
  /** An installation of the app `app` reaches the repository, but it waits for an OK. */
  | { readonly kind: "waiting"; readonly account: string; readonly app: string }
  | {
      readonly kind: "not-reached";
      readonly trip: GithubTrip;
      /** Installations GitHub did not answer about: what they reach is not listed. */
      readonly unanswered: number;
      /** The GitHub account the repository is on (`owner` of `owner/name`). */
      readonly account: string;
      /**
       * The trip's app's installation on that account, accepted or waiting for an OK: GitHub's page
       * is its settings (`manageUrl`), where the repository is added; `null`: GitHub installs it
       * there first.
       */
      readonly installed: {
        readonly standing: "accepted" | "waiting";
        readonly manageUrl: string;
      } | null;
    };

/**
 * The step of keeping a GitHub origin there. The app that keeps the repository is the connect
 * picker's answer (`pickerAccounts`): the `reach` entry for its `owner/name`. `apps` is the
 * organization's apps (`null` while read), `mountable` whether HQ lets the person mount a
 * repository of the application, `admin` whether they may start HQ's make trip.
 */
function mountStepOf(input: {
  readonly ask: Pick<OriginAsk, "url" | "repo">;
  readonly apps: GitMirrorApps | null;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  /** HQ lets the person connect a repository; `undefined` while it has not said. */
  readonly mountable: boolean | undefined;
  readonly viewerId: string | null;
  readonly admin: boolean;
  readonly organization: string | undefined;
  /** HQ's words for why it can't say the project's repositories now; `undefined` while it can. */
  readonly unreadable?: string | undefined;
  /** What GitHub answered on the way back to this sheet (`takeOriginReturn`). */
  readonly returned?: GithubAnswer | null;
}): OriginMountStep {
  const { ask, apps, repos } = input;
  if (repos === undefined)
    return input.unreadable === undefined
      ? { kind: "reading", of: "hq" }
      : { kind: "unreadable", failure: input.unreadable };
  const remote = repos.find((entry) => entry.name === ask.repo)?.remote;
  if (remote != null)
    return originConnected(ask, repos)
      ? { kind: "mounted", remote }
      : { kind: "taken", url: remote.url };
  // HQ's refusal is said before GitHub is asked: a member never waits out a read to learn it.
  if (input.mountable === undefined) return { kind: "reading", of: "hq" };
  if (!input.mountable) return { kind: "refused" };
  if (apps === null) return { kind: "reading", of: "github" };
  if (apps.kind === "unknown")
    return apps.words === undefined
      ? { kind: "unknown" }
      : { kind: "unknown", failure: apps.words };
  if (apps.apps.length === 0) return { kind: "no-app" };
  const wanted = githubName(ask.url)?.toLowerCase();
  const used = usedAppIds(repos, ask.repo);
  const reach = pickerAccounts(apps, input.viewerId, used)
    .flatMap((account) => account.reach)
    .find((each) => each.repository.fullName.toLowerCase() === wanted);
  const usedBy = reach?.repository.usedBy ?? null;
  if (reach !== undefined)
    return reach.repository.archived
      ? { kind: "archived", repository: reach.repository.fullName }
      : usedBy !== null
        ? {
            kind: "used",
            repository: reach.repository.fullName,
            application: usedBy.application,
            repo: usedBy.repo,
          }
        : reach.app.setUpBy === null
          ? { kind: "unsealed", app: reach.app }
          : {
              kind: "ready",
              name: reach.app.name,
              appId: reach.app.appId,
              repository: reach.repository.fullName,
              branch: reach.repository.defaultBranch,
            };
  const waiting = apps.installations.find(
    (installation) =>
      installation.standing === "waiting" &&
      installation.repositories.some((each) => each.fullName.toLowerCase() === wanted),
  );
  if (waiting !== undefined)
    return {
      kind: "waiting",
      account: waiting.account,
      app:
        apps.apps.find((app) => app.appId === waiting.appId)?.name ??
        "Your organization's GitHub app",
    };
  const trip = githubTrip({
    apps: apps.apps,
    viewerId: input.viewerId,
    used,
    makes: input.admin,
    organization: input.organization,
  });
  const account = (wanted ?? "").split("/")[0] ?? "";
  const owner = githubName(ask.url)?.split("/")[0] ?? account;
  const there =
    trip.kind === "install"
      ? apps.installations.find(
          (each) => each.appId === trip.app.appId && each.account.toLowerCase() === account,
        )
      : undefined;
  const unanswered = unansweredCount(apps);
  if (unanswered === 0 && trip.kind === "install") {
    if (there?.standing === "suspended")
      return { kind: "suspended", account: there.account, app: trip.app.name };
    // GitHub's answer on the way back holds until an installation reaches it: nothing lists it.
    if (input.returned === "requested" && there === undefined)
      return { kind: "requested", account: owner, app: trip.app.name };
  }
  return {
    kind: "not-reached",
    trip,
    unanswered,
    account: owner,
    installed:
      there === undefined || there.standing === "suspended"
        ? null
        : { standing: there.standing, manageUrl: there.manageUrl },
  };
}

/**
 * The one press of a step that waits on the person: HQ's trip to give the app `appId` the
 * repository, GitHub's own install page (a new tab, for anyone not an Owner or Admin), the make
 * trip of the app `name`, Settings › Automation, or the read again.
 */
export type OriginStepPress =
  | { readonly kind: "install"; readonly appId: number }
  | { readonly kind: "page"; readonly url: string }
  | { readonly kind: "make"; readonly name: string }
  | { readonly kind: "automation" }
  | { readonly kind: "again" };

/**
 * The step of keeping a GitHub origin there (`OriginMountStep`), with what the sheet says of it
 * (`originStepWords`) and its one press, `null` where it is someone else's to do.
 */
export function originMountStep(
  input: Parameters<typeof mountStepOf>[0] & {
    /** HQ's words for why the person may not connect a repository, where it does not let them. */
    readonly refusal?: string | undefined;
    /** A project's name by its id, for a repository another project keeps its code on. */
    readonly projectNameOf?: ((applicationId: string) => string | undefined) | undefined;
  },
): OriginMountStep & {
  readonly words: OriginStepWords | null;
  readonly press: OriginStepPress | null;
} {
  const step = mountStepOf(input);
  const words = originStepWords(step, {
    repository: githubName(input.ask.url) ?? originAddress(input.ask.url),
    organization: input.organization,
    admin: input.admin,
    refusal: input.refusal,
    projectNameOf: input.projectNameOf,
  });
  return {
    ...step,
    words,
    press: words?.press === undefined ? null : stepPress(step, input.admin),
  };
}

function stepPress(step: OriginMountStep, admin: boolean): OriginStepPress | null {
  switch (step.kind) {
    case "not-reached":
      // GitHub's silence is a read to run again before anyone is sent there.
      if (step.unanswered > 0) return { kind: "again" };
      switch (step.trip.kind) {
        case "install":
          // Installed there: its own Repository access page, in a new tab; this tab reads again on
          // return, so no trip's state rides on what GitHub sends back.
          return step.installed !== null
            ? { kind: "page", url: step.installed.manageUrl }
            : step.trip.app.installTrip
              ? { kind: "install", appId: step.trip.app.appId }
              : { kind: "page", url: step.trip.app.installUrl };
        case "make":
          return { kind: "make", name: step.trip.name };
        case "ask":
          return null;
      }
      return null;
    case "no-app":
    case "waiting":
    case "unsealed":
    case "suspended":
      return admin ? { kind: "automation" } : null;
    case "unknown":
    case "unreadable":
      return { kind: "again" };
    default:
      return null;
  }
}

/**
 * What the sheet says in a step that waits on the person or someone else (Karel 12-21 16:28: "já
 * vlastně jako uživatel teď absolutně nepoznám, co mám dělat"): what is missing (`cause`), the
 * one press that fixes it (`press`, `undefined` where it is someone else's), and what follows it
 * (`next`): what GitHub asks for, who OKs it, and that Mate sees it once the person is back.
 * `repository` is `owner/name`; `organization` the organization's name.
 */
export interface OriginStepWords {
  readonly cause: string;
  readonly press?: string;
  readonly next?: string;
}

/** Said beside a press that leaves for GitHub: the sheet reads again once the person is back. */
export const ORIGIN_BACK_WORDS = "Mate sees it as soon as you're back here.";

function originStepWords(
  step: OriginMountStep,
  context: {
    readonly repository: string;
    readonly organization: string | undefined;
    readonly admin: boolean;
    readonly refusal?: string | undefined;
    readonly projectNameOf?: ((applicationId: string) => string | undefined) | undefined;
  },
): OriginStepWords | null {
  const { repository, admin } = context;
  const org = context.organization ?? "your organization";
  const short = repository.split("/").at(-1) ?? repository;
  const okBy = `an Owner or Admin of ${org}`;
  switch (step.kind) {
    case "not-reached": {
      const trip = step.trip;
      const cause =
        step.unanswered > 0
          ? `GitHub didn't answer about ${countWords(step.unanswered, "installation")} of ${org}'s GitHub apps, so Mate can't tell whether one may see ${repository}.`
          : trip.kind === "install"
            ? `${trip.app.name}, ${org}'s GitHub app, isn't allowed to see ${repository} yet.`
            : `None of ${org}'s GitHub apps is allowed to see ${repository}, and none can be added to it.`;
      if (step.unanswered > 0) return { cause, press: "Try again" };
      switch (trip.kind) {
        case "install": {
          if (step.installed !== null) {
            const add = `GitHub opens in a new tab: add ${short} under Repository access of ${trip.app.name} on ${step.account}, then save.`;
            return {
              cause,
              press: `Give ${trip.app.name} access on GitHub`,
              next:
                step.installed.standing === "accepted"
                  ? `${add} ${ORIGIN_BACK_WORDS}`
                  : `${add} Then ${okBy} OKs ${trip.app.name} on ${step.account} in Settings › Automation, and Mate sees it.`,
            };
          }
          const onGithub = `install ${trip.app.name} on ${step.account} with ${short} picked`;
          return trip.app.installTrip
            ? {
                cause,
                press: `Give ${trip.app.name} access on GitHub`,
                next: `GitHub opens here: ${onGithub}. ${ORIGIN_BACK_WORDS}`,
              }
            : {
                cause,
                press: `Give ${trip.app.name} access on GitHub`,
                next: `GitHub opens in a new tab: ${onGithub}. Then ${okBy} OKs it in Settings › Automation, and Mate sees it.`,
              };
        }
        case "make":
          return {
            cause,
            press: `Make ${org}'s GitHub app`,
            next: `GitHub opens here to make ${trip.name} on your own GitHub account; then you pick ${repository} for it. ${ORIGIN_BACK_WORDS}`,
          };
        case "ask":
          return {
            cause,
            next: `Ask ${okBy} to give one access to ${repository} in Settings › Automation.`,
          };
      }
      return null;
    }
    case "no-app":
      return admin
        ? {
            cause: `${org} has no GitHub app yet, so nothing is allowed to see ${repository}.`,
            press: "Connect GitHub in Settings › Automation",
            next: `There you make ${org}'s app on GitHub and give it ${repository}; then come back here.`,
          }
        : {
            cause: `${org} has no GitHub app yet, so nothing is allowed to see ${repository}.`,
            next: `Ask ${okBy} to connect GitHub in Settings › Automation.`,
          };
    case "waiting":
      return admin
        ? {
            cause: `${step.app} may see ${repository} on ${step.account}, but that waits for an Owner or Admin's OK.`,
            press: "OK it in Settings › Automation",
            next: ORIGIN_BACK_WORDS,
          }
        : {
            cause: `${step.app} may see ${repository} on ${step.account}, but that waits for an Owner or Admin's OK.`,
            next: `Once ${okBy} OKs it in Settings › Automation, Mate sees it.`,
          };
    case "unsealed":
      return {
        cause: `${step.app.name} sees ${repository}, but waits to be removed and added again in Settings › Automation before Mate uses it.`,
        ...(admin
          ? { press: "Open Settings › Automation", next: ORIGIN_BACK_WORDS }
          : { next: `Ask ${okBy} to do it.` }),
      };
    case "archived":
      return {
        cause: `${step.repository} is archived on GitHub, so it takes no pushes.`,
        next: `Unarchive it on GitHub, or keep the code in Mate.`,
      };
    case "used": {
      const where =
        step.application === null || step.repo === null
          ? "a project you can't open"
          : `${context.projectNameOf?.(step.application) ?? "another project"}'s ${step.repo}`;
      return {
        cause: `${step.repository} already keeps the code of ${where}, and a GitHub repository keeps one repository's code.`,
        next: `Keep the code on another GitHub repository from the project's Code, or keep it in Mate.`,
      };
    }
    case "suspended":
      return {
        cause: `${step.app} is suspended on ${step.account}, so it can't see ${repository}.`,
        ...(admin
          ? {
              press: "Resume it in Settings › Automation",
              next: `Once it's resumed, add ${short} to it on GitHub if it isn't there yet.`,
            }
          : { next: `Ask ${okBy} to resume it in Settings › Automation.` }),
      };
    case "requested":
      return {
        cause: `GitHub sent your request to an owner of ${step.account}.`,
        next: `When they approve, ${okBy} accepts ${step.app} on ${step.account} in Settings › Automation; then one press here connects ${repository}.`,
      };
    case "unreadable":
      return {
        cause: `The project's repositories can't be read now: ${step.failure}`,
        press: "Try again",
      };
    case "refused":
      return {
        // HQ's words say who may; without them, the person learns whom to ask.
        cause: context.refusal ?? `You can't connect a repository of this project.`,
        ...(context.refusal === undefined
          ? { next: `Ask ${okBy} to keep the code on GitHub.` }
          : {}),
      };
    case "unknown":
      return {
        cause: `Mate couldn't learn which repositories ${org}'s GitHub apps may see${step.failure === undefined ? "." : `: ${step.failure}`}`,
        press: "Try again",
      };
    default:
      return null;
  }
}

const sameAddress = (a: string, b: string) =>
  originAddress(a).toLowerCase() === originAddress(b).toLowerCase();

/**
 * The address HQ's trip to GitHub comes back to, so the sheet opens again on the card it left from
 * and reads what GitHub now lets the app see: the page as it is, marked by the asked address in its
 * query (`ORIGIN_PARAM`), which HQ keeps and a fragment it drops; an earlier answer of GitHub's
 * goes, since HQ sets its own.
 */
export function originSheetReturn(href: string, url: string): string {
  const back = new URL(href);
  back.hash = "";
  back.searchParams.delete("github");
  back.searchParams.set(ORIGIN_PARAM, originSheetMark(url));
  return back.toString();
}

/** The asked address as the return carries it: `github.com/owner/name`, lowercased. */
export const originSheetMark = (url: string) => originAddress(url).toLowerCase();

/** What an answered card folds to: where the code is kept, who, when; `null` for any other state. */
export function originKeptWords(state: AskState): string | null {
  return state.kind === "done" &&
    state.words !== null &&
    (state.words.startsWith("Kept ") || originNotConnected(state.words))
    ? state.words
    : null;
}

/** An answer on GitHub that HQ holds no mount of: the project's Code line says the same. */
export const ORIGIN_NOT_CONNECTED = "Not on GitHub now";

/** Whether an answered card's words are the GitHub pick HQ no longer (or never) connects. */
export function originNotConnected(words: string): boolean {
  return words.startsWith(ORIGIN_NOT_CONNECTED);
}

/** The card's subject once answered: the repository, and the branch asked about. */
export function originAskSubject(url: string, ref?: string): string {
  return ref === undefined ? originAddress(url) : `${originAddress(url)}, branch ${ref}`;
}

/**
 * The thread's origin asks as one string — a line each: its request, run card, time, the address
 * and branch it names and until when it stood open — so a change elsewhere in the thread draws nothing new in
 * the timeline.
 */
export function originAskPlacesKey(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
): string {
  return (activities ?? [])
    .flatMap((activity) => {
      if (activity.kind !== ORIGIN_ASK_ACTIVITY_KIND || activity.turnId === null) return [];
      const payload = activity.payload as OriginAskActivityPayload;
      // Open: still open now. Settled with no answer's time: never open with a later ask.
      const openUntil =
        payload.state === "open" ? "open" : String(payload.answer?.at ?? Number.NEGATIVE_INFINITY);
      return [
        [
          payload.requestId,
          activity.turnId,
          activity.createdAt,
          originAskTopic(payload.url, payload.ref),
          openUntil,
        ].join("\t"),
      ];
    })
    .join("\n");
}

/**
 * The places back from their string: one question per address and branch at a time. An ask naming the
 * address of an earlier ask still open when it was asked — a Mate with several dev services from
 * one repository asks once for each — is that ask's question, standing where it was first asked
 * and answered with it; asked again after its answer, it is a new question.
 */
export function originAskPlaces(key: string): ReadonlyArray<OriginAskPlace> {
  if (key === "") return [];
  type Place = OriginAskPlace & { readonly requestIds: Array<string> };
  const places: Array<{ readonly place: Place; until: number }> = [];
  const open = new Map<string, (typeof places)[number]>();
  for (const line of key.split("\n")) {
    const [requestId = "", turnId = "", createdAt = "", address = "", openUntil = ""] =
      line.split("\t");
    const until = openUntil === "open" ? Number.POSITIVE_INFINITY : Number(openUntil);
    const earlier = open.get(address);
    if (earlier !== undefined && Date.parse(createdAt) < earlier.until) {
      earlier.place.requestIds.push(requestId);
      earlier.until = Math.max(earlier.until, until);
      continue;
    }
    const held = {
      place: { requestId, requestIds: [requestId], turnId: turnId as TurnId, createdAt },
      until,
    };
    places.push(held);
    open.set(address, held);
  }
  return places.map(({ place }) => place);
}

/**
 * What an ask asks about: its address, and the branch or tag it named. Two asks of one repository
 * naming different branches are two questions; a branch name holds no space.
 */
function originAskTopic(url: string, ref: string | undefined): string {
  const address = originAddress(url).toLowerCase();
  return ref === undefined ? address : `${address} ${ref}`;
}

/** The engine's record of one origin ask, by its request. */
export function originAskOf(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
  requestId: string,
): OriginAskActivityPayload | null {
  for (const activity of activities ?? []) {
    if (activity.kind !== ORIGIN_ASK_ACTIVITY_KIND) continue;
    const payload = activity.payload as OriginAskActivityPayload;
    if (payload.requestId === requestId) return payload;
  }
  return null;
}

/** What the card reads of an ask, and who answered it when: a person's Zerops user id. */
export type OriginAsk = Pick<OriginAskActivityPayload, "url" | "repo" | "reason" | "ref" | "state">;

/** An ask the card stands for, by its request, with who answered it (a person) and when. */
export type OriginAskOfRequest = OriginAsk & {
  readonly requestId: string;
  readonly answeredBy?: string | null;
  readonly answeredAt?: number | null;
};

type AskTuple = [
  string,
  string,
  string,
  string | null,
  OriginAsk["state"],
  string | null,
  number | null,
  string | null,
];

/** The asks a card stands for as one string, for a selector whose answer is compared by value. */
export function originAsksKey(asks: ReadonlyArray<OriginAskActivityPayload | null>): string {
  return JSON.stringify(
    asks.flatMap((ask): ReadonlyArray<AskTuple> =>
      ask === null
        ? []
        : [
            [
              ask.requestId,
              ask.url,
              ask.repo,
              ask.reason,
              ask.state,
              ask.answer?.by.kind === "person" ? ask.answer.by.subject : null,
              ask.answer?.at ?? null,
              ask.ref ?? null,
            ],
          ],
    ),
  );
}

/** The asks back from their string. */
export function originAsksFromKey(key: string): ReadonlyArray<OriginAskOfRequest> {
  return (JSON.parse(key) as ReadonlyArray<AskTuple>).map(
    ([requestId, url, repo, reason, state, answeredBy, answeredAt, ref]) => ({
      requestId,
      url,
      repo,
      reason,
      ...(ref === null || ref === undefined ? {} : { ref }),
      state,
      answeredBy,
      answeredAt,
    }),
  );
}

/**
 * One card for the asks it stands for (`originAskPlaces`): the question its first ask put, the
 * first why any gave, open while any is; the asks its answer goes to — those still open — and the
 * HQ repositories they name, each wired to the one address: an ask closed already, answered or
 * settled by its Mate, names none. HQ's outcome is read of those, or once none is open of those
 * kept on GitHub.
 */
export function originAskGroup(asks: ReadonlyArray<OriginAskOfRequest>): {
  readonly ask: OriginAsk;
  /** Who answered the card's first answered ask, and when. */
  readonly answered: { readonly by: string | null; readonly at: number | null };
  readonly open: ReadonlyArray<string>;
  readonly repos: ReadonlyArray<string>;
  /**
   * The one HQ repository that keeps its code on the asked address: a GitHub repository keeps one
   * repository's code, so of several asks naming one address the one HQ wired to it already, else
   * the first (item 10: a second connect to it is `remote_taken`). Wired to a repository no ask
   * names, from the project's Code, that one: the engine settles the ask by the address too.
   */
  readonly holder: (repos: Parameters<typeof originOutcome>[1]) => string;
  /** HQ's outcome for the holder (`originOutcome`). */
  readonly outcome: (repos: ReadonlyArray<RepoListEntry> | undefined, now: number) => OriginOutcome;
} {
  const [first] = asks;
  const url = first?.url ?? "";
  const live = asks.filter((ask) => ask.state === "open");
  const open = live.map((ask) => ask.requestId);
  const repos = [...new Set(live.map((ask) => ask.repo))];
  const kept =
    repos.length > 0
      ? repos
      : [...new Set(asks.filter((ask) => ask.state === "connected").map((ask) => ask.repo))];
  const holderOf = (listed: Parameters<typeof originOutcome>[1]) =>
    kept.find((repo) => originConnected({ url, repo }, listed)) ??
    listed?.find(
      ({ remote }) =>
        hqMirrors(remote) &&
        (remote.githubState ?? "present") === "present" &&
        sameAddress(remote.url, url),
    )?.name ??
    kept[0] ??
    first?.repo ??
    "";
  return {
    ask: {
      url,
      repo: live[0]?.repo ?? first?.repo ?? "",
      reason: asks.find((ask) => ask.reason !== null)?.reason ?? null,
      ...(first?.ref === undefined ? {} : { ref: first.ref }),
      state: open.length > 0 ? "open" : (first?.state ?? "closed"),
    },
    answered: (() => {
      const settled = asks.find((ask) => ask.state !== "open");
      return { by: settled?.answeredBy ?? null, at: settled?.answeredAt ?? null };
    })(),
    open,
    repos,
    holder: (listed) => holderOf(listed),
    outcome: (listed, now) =>
      kept.length === 0
        ? { kind: "mounting" }
        : originOutcome({ url, repo: holderOf(listed) }, listed, now),
  };
}

/**
 * How a person meets the ask. HQ carries out the pick and tells the Mate itself, so one HQ lets
 * connect a repository answers also from a conversation they only read (`reads`): a member's card
 * sends them there. Everybody else who only reads it watches.
 */
export function originAskSeat(
  reads: boolean,
  mayConnect: boolean | undefined,
): "writes" | "answers" | "watches" {
  if (!reads) return "writes";
  return mayConnect === true ? "answers" : "watches";
}
