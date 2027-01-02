/**
 * A change the Mate asked the person to send to GitHub once (`zerops_mirror action=send`): the
 * change's files as one new commit HQ makes (never its own history, whose messages are private),
 * pushed to a branch of a GitHub repository the person picks, with one pull request opened from it. Nothing stays connected: a later version goes there only through
 * another ask. The engine hears only that it was sent and where its pull request is, or not now.
 * Never a token.
 */
import {
  GITHUB_SEND_ASK_ACTIVITY_KIND,
  type GithubSendAskActivityPayload,
} from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import type { HqGithubSend } from "@t3tools/shared/hqGithub";

import type { GitMirrorApps } from "~/zerops/useGitMirrorApps";
import { type AskState, notNowWords } from "../../ask/ask.logic";
import type { PickerAccount, PickerRepository } from "../github/githubConnect.logic";

/** Where a send ask stands in the timeline: the run card it was asked in. */
export interface GithubSendAskPlace {
  readonly requestId: string;
  readonly turnId: TurnId;
  readonly createdAt: string;
}

/** A send ask's activity, which draws as its card in the run, never as a line of work. */
export const isGithubSendAskActivity = (activity: { readonly kind: string }): boolean =>
  activity.kind === GITHUB_SEND_ASK_ACTIVITY_KIND;

/** The timeline row that holds a send ask's card. */
export const githubSendAskRowId = (requestId: string): string => `github-send-request:${requestId}`;

const payloadsOf = (activities: ReadonlyArray<OrchestrationThreadActivity> | undefined) =>
  (activities ?? []).flatMap((activity) =>
    activity.kind === GITHUB_SEND_ASK_ACTIVITY_KIND
      ? [{ activity, payload: activity.payload as GithubSendAskActivityPayload }]
      : [],
  );

/**
 * The thread's send asks as one string — a line each: its request, run card and time — so a change
 * elsewhere in the thread draws nothing new in the timeline.
 */
export function githubSendAskPlacesKey(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
): string {
  return payloadsOf(activities)
    .flatMap(({ activity, payload }) =>
      activity.turnId === null
        ? []
        : [[payload.requestId, activity.turnId, activity.createdAt].join("\t")],
    )
    .join("\n");
}

/** The places back from their string: a card per ask. */
export function githubSendAskPlaces(key: string): ReadonlyArray<GithubSendAskPlace> {
  if (key === "") return [];
  return key.split("\n").map((line) => {
    const [requestId = "", turnId = "", createdAt = ""] = line.split("\t");
    return { requestId, turnId: turnId as TurnId, createdAt };
  });
}

/** What the card reads of an ask, and who answered it when: a person's Zerops user id. */
export interface GithubSendAskRecord {
  readonly requestId: string;
  readonly repo: string;
  readonly change: number;
  readonly head: string;
  readonly branch: string;
  readonly title: string;
  readonly body: string;
  readonly repository: string | null;
  readonly reason: string | null;
  readonly state: GithubSendAskActivityPayload["state"];
  /** Sent: its pull request's address. */
  readonly url: string | null;
  readonly answeredBy: string | null;
  readonly answeredAt: number | null;
  /** When it was asked: only a send started since answers it. */
  readonly askedAt: number;
}

const recordOf = (
  payload: GithubSendAskActivityPayload,
  createdAt: string,
): GithubSendAskRecord => ({
  requestId: payload.requestId,
  repo: payload.repo,
  change: payload.change,
  head: payload.head,
  branch: payload.branch,
  title: payload.title,
  body: payload.body,
  repository: payload.repository,
  reason: payload.reason,
  state: payload.state,
  url: payload.url,
  answeredBy: payload.answer?.by.kind === "person" ? payload.answer.by.subject : null,
  answeredAt: payload.answer?.at ?? null,
  askedAt: Date.parse(createdAt),
});

/**
 * The engine's record of one send ask, by its request, as one string — for a selector whose answer
 * is compared by value; `""` while the thread holds none.
 */
export function githubSendAskKey(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
  requestId: string,
): string {
  const found = payloadsOf(activities).find(({ payload }) => payload.requestId === requestId);
  return found === undefined
    ? ""
    : JSON.stringify(recordOf(found.payload, found.activity.createdAt));
}

/** The record back from its string; `null` for none. */
export function githubSendAskFromKey(key: string): GithubSendAskRecord | null {
  return key === "" ? null : (JSON.parse(key) as GithubSendAskRecord);
}

/**
 * The thread's open send asks as one string, oldest first, so the conversation's watch draws
 * nothing new for a change elsewhere in the thread.
 */
export function githubSendOpenAsksKey(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
): string {
  return payloadsOf(activities)
    .flatMap(({ activity, payload }) =>
      payload.state === "open"
        ? [
            [
              payload.requestId,
              payload.repo,
              String(payload.change),
              String(Date.parse(activity.createdAt)),
            ].join("\t"),
          ]
        : [],
    )
    .join("\n");
}

/** The open asks back from their string. */
export function githubSendOpenAsks(
  key: string,
): ReadonlyArray<Pick<GithubSendAskRecord, "requestId" | "repo" | "change" | "askedAt">> {
  if (key === "") return [];
  return key.split("\n").map((line) => {
    const [requestId = "", repo = "", change = "0", askedAt = "0"] = line.split("\t");
    return { requestId, repo, change: Number(change), askedAt: Number(askedAt) };
  });
}

/**
 * The key a send ask's trip to GitHub is remembered and carried back under, in the connect trip's
 * own marker (`SEEN_PARAM`) where a connect carries its repository: `send:` and the request, which
 * no repository's name can be, so a connect ask of the same repository never takes it.
 */
export const githubSendTripKey = (requestId: string): string =>
  `send:${encodeURIComponent(requestId)}`;

/** The send ask a trip came back for (`<project>|send:<request>|<ids>`); `null` for any other. */
export function githubSendReturnedTo(seen: string | null): string | null {
  const key = seen?.split("|")[1];
  if (key === undefined || !key.startsWith("send:")) return null;
  try {
    return decodeURIComponent(key.slice("send:".length));
  } catch {
    return null;
  }
}

/** The card's title: the verb and its subject. */
export const githubSendAskTitle = (change: number): string => `Send #${String(change)} to GitHub`;

/** The card's one main press. */
export const OPEN_PULL_REQUEST = "Open pull request";

/** What the press says while HQ sends. */
export const OPENING_PULL_REQUEST = "Opening pull request…";

/** The card's one quiet line: what a send is. */
export const GITHUB_SEND_ONCE = "Goes out as one commit. Nothing stays connected.";

/** Whom the ask waits for, to a person who may not send it (the connect ask's, for a send). */
export const GITHUB_SEND_HELD =
  "Only an Owner or Admin can send it to GitHub. It waits for one, who answers here.";

/** A done pull request, as the card links it: "Pull request #412 on GitHub". */
export const sentPullRequestWords = (number: number | null): string =>
  number === null ? "Pull request on GitHub" : `Pull request #${String(number)} on GitHub`;

/** A pull request's number, read off its address where a record holds only that. */
export function pullRequestNumber(url: string): number | null {
  const number = /\/pull\/(\d+)\/?$/u.exec(url)?.[1];
  return number === undefined ? null : Number(number);
}

/**
 * HQ's newest send of the asked change from its repository that started once the ask was open,
 * whatever commit it carried, to whichever GitHub repository; `null` while HQ shows none. An older
 * send answered an older ask.
 */
export function githubSendOfAsk(
  sends: ReadonlyArray<HqGithubSend> | undefined,
  ask: Pick<GithubSendAskRecord, "repo" | "change" | "askedAt">,
): HqGithubSend | null {
  let newest: HqGithubSend | null = null;
  for (const send of sends ?? []) {
    if (send.change !== ask.change || send.repo !== ask.repo) continue;
    if (Date.parse(send.at) < ask.askedAt) continue;
    if (newest === null || Date.parse(send.at) >= Date.parse(newest.at)) newest = send;
  }
  return newest;
}

/**
 * The repositories an account offers a send, the suggested one first, then the rest by name, the
 * archived ones last and not pickable, those a trip to GitHub just added marked new (`fresh`,
 * lowercased). Another code repository using one keeps it pickable: a send writes only its own
 * branch there.
 */
export function sendRepositories(
  account: PickerAccount,
  suggested: string | null,
  fresh: ReadonlySet<string>,
): ReadonlyArray<PickerRepository> {
  const wanted = suggested?.toLowerCase();
  const rows = account.reach.map(({ repository, app, installation }): PickerRepository => ({
    repository,
    app,
    installation,
    inactive: repository.archived ? "Archived on GitHub" : null,
    suggested: !repository.archived && repository.fullName.toLowerCase() === wanted,
    nameMatches: false,
    current: false,
    fresh: fresh.has(repository.fullName.toLowerCase()),
  }));
  const order = (row: PickerRepository) => (row.suggested ? 0 : row.inactive === null ? 1 : 2);
  return rows.toSorted(
    (a, b) => order(a) - order(b) || a.repository.fullName.localeCompare(b.repository.fullName),
  );
}

/**
 * The account the choice opens on: the one that reaches the suggested repository, else the one a
 * trip to GitHub just added repositories to, else the first.
 */
export function sendOpeningAccount(
  accounts: ReadonlyArray<PickerAccount>,
  suggested: string | null,
  fresh: ReadonlySet<string>,
): PickerAccount | null {
  const wanted = suggested?.toLowerCase();
  const reaching = (test: (name: string) => boolean) =>
    accounts.find((each) =>
      each.reach.some(({ repository }) => test(repository.fullName.toLowerCase())),
    );
  return (
    reaching((name) => name === wanted) ??
    reaching((name) => fresh.has(name)) ??
    accounts[0] ??
    null
  );
}

/** "Dana, 15:02": who answered and when, as much as the record holds; `null` for neither. */
const whoAndWhen = (by: string | null, at: string | null): string | null => {
  const said = [by, at].filter((part): part is string => part !== null).join(", ");
  return said === "" ? null : said;
};

/** What the card shows, beside its ask state: which of its faces, and what it says and links. */
export type GithubSendFace =
  | "reading"
  | "waiting"
  | "account"
  | "sending"
  | "done"
  | "failed"
  | "ended"
  | "held"
  | "notNow"
  | "replaced";

export interface GithubSendCard {
  readonly face: GithubSendFace;
  readonly state: AskState;
  /** Why the last send did not go, under the choice, with the press offered again. */
  readonly refusal: string | null;
  /** The pull request, once sent. */
  readonly pullRequest: { readonly number: number | null; readonly url: string } | null;
}

/**
 * Where the send card stands, from the engine's record, HQ's send since the ask, this tab's press
 * and answer, the change as HQ shows it now, the organization's GitHub accounts and whether this
 * person may send. One decision: the card draws its answer. `account` is the picker's own step
 * that adds a GitHub account: where none is added yet, or at the choice's Add account.
 */
export function githubSendAskState(input: {
  readonly state: GithubSendAskActivityPayload["state"];
  /** The record's pull request, once answered sent. */
  readonly url: string | null;
  /** This tab's Not now on its way. */
  readonly declining: boolean;
  /** The engine's refusal of this tab's answer, in its words. */
  readonly answerRefused: string | null;
  /** HQ's newest send of the change since the ask (`githubSendOfAsk`). */
  readonly send: Pick<HqGithubSend, "state" | "pullRequest"> | null;
  /** HQ's refusal of that send, in the send's words; `null` unless it failed. */
  readonly sendRefused: string | null;
  /** This tab's press: on its way, or refused at once in the send's words. */
  readonly press:
    | { readonly kind: "working" }
    | { readonly kind: "refused"; readonly words: string }
    | null;
  /** The change's state as HQ shows it now (`open`, `merged`, `closed`); `undefined` while unread. */
  readonly changeState: string | undefined;
  /** The person pressed the choice's Add account. */
  readonly adding: boolean;
  /**
   * HQ's words where it does not let this person send it (`GITHUB_SEND_HELD` where an Owner or
   * Admin does); `null` where it does.
   */
  readonly held: string | null;
  /** The organization's GitHub apps as read; `null` while they are read. */
  readonly apps: GitMirrorApps | null;
  /** How many accounts the apps reach. */
  readonly accounts: number;
  readonly change: number;
  readonly mateName: string;
  readonly by: string | null;
  readonly at: string | null;
}): GithubSendCard {
  const none = { refusal: null, pullRequest: null };
  const done = input.send?.state === "done" ? input.send.pullRequest : undefined;
  const sentUrl = done?.url ?? input.url;
  const sent = (recorded: boolean): GithubSendCard => ({
    face: "done",
    state: {
      kind: "done",
      // The link says what became of it; the line only who sent it and when, as the record says.
      words: recorded ? whoAndWhen(input.by, input.at) : null,
      told: null,
    },
    refusal: null,
    pullRequest:
      sentUrl === null
        ? null
        : { number: done?.number ?? pullRequestNumber(sentUrl), url: sentUrl },
  });
  switch (input.state) {
    case "declined":
      return {
        face: "notNow",
        state: { kind: "notNow", words: notNowWords(input.by, input.at) },
        ...none,
      };
    case "closed":
      return {
        face: "replaced",
        state: { kind: "replaced", words: `${input.mateName} isn't waiting on this any more.` },
        ...none,
      };
    case "sent":
      return sent(true);
    case "open":
      break;
  }
  // HQ's send is done: the conversation's watch tells the Mate, and the card says it at once.
  if (done !== undefined) return sent(false);
  if (input.answerRefused !== null)
    return { face: "failed", state: { kind: "failed", words: input.answerRefused }, ...none };
  if (input.declining)
    return {
      face: "waiting",
      state: { kind: "working", words: "Not now…", pressed: "notNow" },
      ...none,
    };
  if (input.press?.kind === "working" || input.send?.state === "running")
    return {
      face: "sending",
      state: { kind: "working", words: OPENING_PULL_REQUEST, pressed: "main" },
      ...none,
    };
  if (input.changeState === "merged" || input.changeState === "closed")
    return {
      face: "ended",
      state: {
        kind: "othersToAnswer",
        words: `#${String(input.change)} was ${input.changeState} meanwhile, so there is nothing to send.`,
      },
      ...none,
    };
  if (input.held !== null)
    return { face: "held", state: { kind: "othersToAnswer", words: input.held }, ...none };
  if (input.apps === null) return { face: "reading", state: { kind: "waiting" }, ...none };
  if (input.apps.kind === "ready" && (input.accounts === 0 || input.adding))
    return { face: "account", state: { kind: "waiting" }, ...none };
  const refusal =
    input.press?.kind === "refused"
      ? input.press.words
      : input.send?.state === "failed"
        ? input.sendRefused
        : input.apps.kind === "unknown"
          ? (input.apps.words ?? "Mate couldn't read which GitHub accounts it works in. Try again.")
          : null;
  return {
    face: refusal === null ? "waiting" : "failed",
    state: { kind: "waiting" },
    refusal,
    pullRequest: null,
  };
}
