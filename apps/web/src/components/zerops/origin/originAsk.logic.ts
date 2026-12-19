/**
 * An origin the Mate asked the person about (`zerops_origin action=request`): where the code of the
 * repository it started from is kept — on GitHub, mounted in HQ through the organization's GitHub
 * app, or in Mate, GitHub only followed. The person mounts or follows it in HQ themselves; the
 * engine hears only the pick (`connected`, on GitHub; `declined`, in Mate), never a token.
 */
import {
  ORIGIN_ASK_ACTIVITY_KIND,
  type OriginAskActivityPayload,
} from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import { type AskState, answeredWords } from "../../ask/ask.logic";
import type { GitMirrorAppEntry, GitMirrorApps } from "~/zerops/useGitMirrorApps";

import { githubName } from "@t3tools/client-runtime/zerops/repoState";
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
 * Where HQ's keeping of the asked origin stands (`originOutcome`): not mounted yet; mounted and its
 * `main` still being brought in; brought in (`copied`); or ended without the copy: paused, the two
 * mains each holding commits the other lacks, until one change holding both merges in Mate; or
 * refused, HQ no longer reaching it.
 */
export type OriginOutcome =
  | { readonly kind: "mounting" }
  | { readonly kind: "copying" }
  | { readonly kind: "copied" }
  | { readonly kind: "paused" }
  | { readonly kind: "refused" };

/**
 * HQ's outcome for the asked origin, as its repository list says it: every outcome HQ can reach
 * is one, so the card never waits on a copy a divergence or a refusal rules out.
 */
export function originOutcome(
  ask: Pick<OriginAsk, "url" | "repo">,
  repos: ReadonlyArray<RepoListEntry> | undefined,
): OriginOutcome {
  const entry = repos?.find(({ name }) => name === ask.repo);
  if (entry?.remote == null || !originConnected(ask, repos)) return { kind: "mounting" };
  // Either record of the split pauses it, as the repository's line reads it (`repoState`).
  if ((entry.remote.divergedSince ?? entry.mirror?.divergedSince ?? null) !== null)
    return { kind: "paused" };
  if (entry.remote.invalidSince !== null) return { kind: "refused" };
  return entry.mirror?.syncedAt != null ? { kind: "copied" } : { kind: "copying" };
}

/**
 * The card's state: the engine's record of the pick (kept on GitHub or in Mate, who and when, or
 * closed some other way), on GitHub paused while HQ's outcome is; while it is open, HQ's outcome
 * once it mounts the origin — however the person mounted it —, the person's pick still on its
 * way, or waiting on them.
 */
export function originAskState(input: {
  readonly state: OriginAskActivityPayload["state"];
  /** The pick pressed here that the engine has not recorded yet. */
  readonly pending: OriginAskSaid | null;
  /** HQ's outcome for the asked origin (`originOutcome`). */
  readonly outcome: OriginOutcome;
  /** The asked address, which a refusal names. */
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
      return input.outcome.kind === "paused" ? paused : kept("on GitHub", true);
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
        case "refused":
          return {
            kind: "failed",
            words: `Stopped: HQ can't reach ${originAddress(input.url)} any more. Reconnect it from the project's Code, and ${input.mateName} starts from its code.`,
          };
        case "copying":
          return { kind: "working", words: "Bringing the code in from GitHub…", pressed: null };
        case "mounting":
          break;
      }
      if (input.pending === null) return { kind: "waiting" };
      return {
        kind: "working",
        words:
          input.pending === "connected"
            ? "Keeping the code on GitHub…"
            : "Keeping the code in Mate…",
        pressed: null,
      };
  }
}

/**
 * What the engine is still to hear of an open ask the person picked nothing on here: connected,
 * once HQ mounts the origin — from the card's sheet, or anywhere else — and its outcome is one
 * the Mate acts on: `main` brought in, so it wakes to code it can build on, never to a repository
 * still being copied; or paused, so it wakes and is told the realignment only it can make.
 */
export function originAskAnswer(
  state: OriginAskActivityPayload["state"],
  said: OriginAskSaid | null,
  outcome: OriginOutcome,
): OriginAskSaid | null {
  return state === "open" &&
    said === null &&
    (outcome.kind === "copied" || outcome.kind === "paused")
    ? "connected"
    : null;
}

/**
 * Whether GitHub shows a repository to anyone, from its public API's answer to a reader with no
 * sign-in: `public` (200), `hidden` (404: private, or no repository at that address), `unknown`
 * otherwise (a limit, no answer). A private one Mate reaches only through the organization's
 * GitHub app, so the card leads with that way.
 */
export type GithubVisibility = "public" | "hidden" | "unknown";

export function githubVisibilityOf(status: number | null): GithubVisibility {
  if (status === 200) return "public";
  if (status === 404) return "hidden";
  return "unknown";
}

/** The GitHub API address a repository's visibility is read at; `null` off GitHub. */
export function githubVisibilityUrl(url: string): string | null {
  const name = githubName(url);
  return name === null ? null : `https://api.github.com/repos/${name}`;
}

/**
 * What the waiting card says each choice means: for a repository GitHub hides, that Mate gets to
 * it only by keeping it on GitHub, where the sheet gives the organization's GitHub app access.
 */
export function originAskDetails(input: {
  readonly url: string;
  readonly mateName: string;
  readonly visibility: GithubVisibility;
}): string {
  const repository = githubName(input.url);
  if (repository === null)
    return `${originAddress(input.url)} isn't on GitHub, so ${input.mateName} keeps the code in Mate and only reads from it.`;
  if (input.visibility === "hidden")
    return `${repository} is private, so ${input.mateName} can't read it yet. Keep the code on GitHub to give it access: you pick the repository for your organization's GitHub app, and ${input.mateName} pushes its branches there.`;
  return `On GitHub, ${input.mateName} pushes its branches there and its changes open there for review. In Mate, it keeps the code here and only reads from GitHub.`;
}

/**
 * Keeping the asked origin's code in Mate: HQ follows a GitHub repository first, for every Mate of
 * the application, and the engine hears the pick once HQ did; a refusal is the person's to read,
 * and the ask stays open. A follow HQ leaves to an owner or admin (`owner-or-admin`) does not hold
 * the pick: the engine hears it, and the person reads who records the follow. A repository outside
 * GitHub is only the engine's to hear. `follow` is `undefined` while HQ cannot be asked; each says
 * `null` once done, else why not.
 */
export async function keepInMate(
  url: string,
  follow: ((url: string) => Promise<string | null>) | "owner-or-admin" | undefined,
  answer: () => Promise<string | null>,
): Promise<string | null> {
  if (githubName(url) !== null) {
    if (follow === undefined) return "HQ can't record this yet. Try again in a moment.";
    if (follow === "owner-or-admin")
      return (
        (await answer()) ??
        "Only this Mate follows the repository. An owner or admin of the organization can record the follow for every Mate of the application."
      );
    const refused = await follow(url);
    if (refused !== null) return refused;
  }
  return answer();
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
type OriginMountStep =
  | { readonly kind: "reading" }
  | { readonly kind: "mounted"; readonly remote: NonNullable<RepoListEntry["remote"]> }
  | { readonly kind: "taken"; readonly url: string }
  | { readonly kind: "refused" }
  | { readonly kind: "unknown" }
  | { readonly kind: "no-app" }
  | {
      readonly kind: "ready";
      readonly name: string;
      readonly appId: number;
      readonly repository: string;
    }
  | { readonly kind: "unsealed"; readonly app: GitMirrorAppEntry }
  /** An installation reaches the repository, but it waits for an OK. */
  | { readonly kind: "waiting"; readonly account: string }
  | {
      readonly kind: "not-reached";
      readonly trip: GithubTrip;
      /** Installations GitHub did not answer about: what they reach is not listed. */
      readonly unanswered: number;
    };

/**
 * The step of keeping a GitHub origin there. The app that keeps the repository is the connect
 * picker's answer (`pickerAccounts`): the `reach` entry for its `owner/name`. `apps` is the
 * organization's apps (`null` while read), `mountable` whether HQ lets the person mount a
 * repository of the application, `admin` whether they may start HQ's make trip.
 */
export function originMountStep(input: {
  readonly ask: Pick<OriginAsk, "url" | "repo">;
  readonly apps: GitMirrorApps | null;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly mountable: boolean;
  readonly viewerId: string | null;
  readonly admin: boolean;
  readonly organization: string | undefined;
}): OriginMountStep {
  const { ask, apps, repos } = input;
  if (repos === undefined) return { kind: "reading" };
  const remote = repos.find((entry) => entry.name === ask.repo)?.remote;
  if (remote != null)
    return originConnected(ask, repos)
      ? { kind: "mounted", remote }
      : { kind: "taken", url: remote.url };
  if (apps === null) return { kind: "reading" };
  if (!input.mountable) return { kind: "refused" };
  if (apps.kind === "unknown") return { kind: "unknown" };
  if (apps.apps.length === 0) return { kind: "no-app" };
  const wanted = githubName(ask.url)?.toLowerCase();
  const used = usedAppIds(repos, ask.repo);
  const reach = pickerAccounts(apps, input.viewerId, used)
    .flatMap((account) => account.reach)
    .find((each) => each.repository.fullName.toLowerCase() === wanted);
  if (reach !== undefined)
    return reach.app.setUpBy === null
      ? { kind: "unsealed", app: reach.app }
      : {
          kind: "ready",
          name: reach.app.name,
          appId: reach.app.appId,
          repository: reach.repository.fullName,
        };
  const waiting = apps.installations.find(
    (installation) =>
      installation.standing === "waiting" &&
      installation.repositories.some((each) => each.fullName.toLowerCase() === wanted),
  );
  if (waiting !== undefined) return { kind: "waiting", account: waiting.account };
  return {
    kind: "not-reached",
    trip: githubTrip({
      apps: apps.apps,
      viewerId: input.viewerId,
      used,
      makes: input.admin,
      organization: input.organization,
    }),
    unanswered: unansweredCount(apps),
  };
}

const sameAddress = (a: string, b: string) =>
  originAddress(a).toLowerCase() === originAddress(b).toLowerCase();

/** The repository's address as people write it: `github.com/owner/repo`. */
export function originAddress(url: string): string {
  return url.replace(/^https:\/\//iu, "").replace(/\.git\/?$/u, "");
}

/** The card's question. */
export function originAskQuestion(url: string): string {
  return `Where do you keep the code of ${originAddress(url)}?`;
}

/**
 * The thread's origin asks as one string — a line each: its request, run card, time, the address
 * it names and until when it stood open — so a change elsewhere in the thread draws nothing new in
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
          originAddress(payload.url).toLowerCase(),
          openUntil,
        ].join("\t"),
      ];
    })
    .join("\n");
}

/**
 * The places back from their string: one question per address at a time. An ask naming the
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
export type OriginAsk = Pick<OriginAskActivityPayload, "url" | "repo" | "reason" | "state">;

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
            ],
          ],
    ),
  );
}

/** The asks back from their string. */
export function originAsksFromKey(key: string): ReadonlyArray<OriginAskOfRequest> {
  return (JSON.parse(key) as ReadonlyArray<AskTuple>).map(
    ([requestId, url, repo, reason, state, answeredBy, answeredAt]) => ({
      requestId,
      url,
      repo,
      reason,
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
   * HQ's outcome over them (`originOutcome`): a refusal or a pause of any one is the card's, then
   * any not mounted or still copying; copied once every one is.
   */
  readonly outcome: (repos: ReadonlyArray<RepoListEntry> | undefined) => OriginOutcome;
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
  return {
    ask: {
      url,
      repo: live[0]?.repo ?? first?.repo ?? "",
      reason: asks.find((ask) => ask.reason !== null)?.reason ?? null,
      state: open.length > 0 ? "open" : (first?.state ?? "closed"),
    },
    answered: (() => {
      const settled = asks.find((ask) => ask.state !== "open");
      return { by: settled?.answeredBy ?? null, at: settled?.answeredAt ?? null };
    })(),
    open,
    repos,
    outcome: (listed) => {
      const each = kept.map((repo) => originOutcome({ url, repo }, listed));
      return (
        each.find((one) => one.kind === "refused") ??
        each.find((one) => one.kind === "paused") ??
        each.find((one) => one.kind === "mounting") ??
        each.find((one) => one.kind === "copying") ??
        each[0] ?? { kind: "mounting" }
      );
    },
  };
}

/**
 * Whether the engine refused the person's pick for an ask it holds open no more
 * (`unknown-request`): its Mate settled it, or it was answered elsewhere. The pick stands, and the
 * card's other asks still hear it.
 */
export function originAnswerSettled(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { readonly code?: unknown }).code === "unknown-request"
  );
}
