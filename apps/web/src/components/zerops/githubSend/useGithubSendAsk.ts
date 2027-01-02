/**
 * The send ask's one owner of what its card and the conversation's watch read: the engine's record
 * of the request, the application HQ places the Mate in with the change and its sends as HQ's
 * detail shows them, the organization's GitHub accounts, this person's right and press, and where
 * the card stands (`githubSendAskState`). Its press has HQ send the change
 * (`send-change-to-github`); HQ's send done at the asked commit tells the engine sent with its pull
 * request, once, and Not now tells it declined. The card and the watch draw its answers.
 */
import { githubSendRefusalWords, hqOfferWords } from "@t3tools/client-runtime/zerops/hq";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { use, useEffect, useMemo, useRef, useState } from "react";

import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import { useThreadDetail } from "~/state/entities";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useAccountOperationsOptional, type PressIntent } from "~/zerops/accountOperations";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useMateRow } from "~/zerops/useMateRow";
import { OPERATION_PRESS_REFUSED, useOperationAct } from "~/zerops/useOperationPresses";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useAnsweredAt } from "../../ask/answeredAt";
import {
  freshNames,
  pickerAccounts,
  rememberLeaving,
  rememberSeen,
  returnWithSeen,
  seenBefore,
  usedAppIds,
} from "../github/githubConnect.logic";
import { githubReturn } from "../github/githubReturn";
import { showAskInConversation } from "../../ask/askPress";
import { useOrgRight } from "~/zerops/useHqOffers";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { originAskSeat } from "../origin/originAsk.logic";
import {
  githubSendDeclinePending,
  useGithubSendAnswer,
  useTellGithubSend,
} from "./githubSendAnswers";
import {
  GITHUB_SEND_HELD,
  type GithubSendAskRecord,
  githubSendAskFromKey,
  githubSendAskKey,
  githubSendAskRowId,
  githubSendAskState,
  githubSendOfAsk,
  githubSendReturnedTo,
  githubSendTripKey,
  githubSendOpenAsks,
  githubSendOpenAsksKey,
  sendOpeningAccount,
  sendRepositories,
} from "./githubSendAsk.logic";

/** Where a send ask is drawn: its request, in a conversation of a Mate's environment. */
export interface GithubSendAskWhere {
  readonly requestId: string;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
}

/** The Mate an environment is, its name, and the application HQ places it in with its detail. */
function useSendPlace(environmentId: EnvironmentId) {
  const mate = useKnownMate(environmentId);
  const location = useMateOfEnvironment(environmentId);
  const appId = useMateRow(location?.projectId ?? mate?.projectId).application?.id ?? null;
  return {
    mateName: mate?.name ?? "Your Mate",
    orgId: location?.orgId ?? undefined,
    appId,
    detail: useHqAppDetail(appId),
  };
}

/** The engine's record of the ask where it is drawn; `null` for none, or nowhere to draw it. */
export function useGithubSendAskRecord(where: GithubSendAskWhere) {
  const { requestId } = where;
  // As a string, so a change elsewhere in the thread draws nothing here.
  const key = useThreadDetail(
    where.threadRef,
    useMemo(
      () => (detail: { readonly activities?: unknown } | null) =>
        githubSendAskKey(detail?.activities as Parameters<typeof githubSendAskKey>[0], requestId),
      [requestId],
    ),
  );
  const ask = useMemo(() => githubSendAskFromKey(key), [key]);
  const { environmentId, threadRef } = where;
  return ask === null || environmentId === null || threadRef === null
    ? null
    : { ask, environmentId, threadRef };
}

/** This page load's return from GitHub, noted once for every picker and card that reads it. */
const githubBack = () => {
  const back = githubReturn();
  rememberSeen(back.seen, back.github);
  return back;
};

/** What the send card draws of one ask, with the choice's parts while it offers one. */
export function useGithubSendAsk(input: {
  readonly ask: GithubSendAskRecord;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
}) {
  const { ask, environmentId, threadRef } = input;
  const { requestId } = ask;
  const place = useSendPlace(environmentId);
  const { mateName, appId, detail } = place;
  const orgId = useAccountOrgId();
  const target = useGitTargetOperations(appId ?? "");
  const offer = hqOffer(target.can, HQ_REMOTE_WRITE_VERB);
  const nameOf = usePersonNames(place.orgId, "you");
  const teammates = usePersonNames(orgId ?? undefined);
  const answeredAt = useAnsweredAt();
  const operations = useAccountOperationsOptional();
  const { declining, refusal: answerRefused } = useGithubSendAnswer(requestId);
  const admin = useOrgRight("structure");
  const orgName = useZeropsSessionOptional()?.activeOrganization?.name;
  const tell = useTellGithubSend(environmentId, threadRef);
  // HQ sends it and tells the Mate itself, so one HQ lets send it answers from here too.
  const readerPresses = originAskSeat(use(ConversationWatchContext), target.connects) === "answers";

  // It waits on the person while open: the organization's accounts are read then.
  const github = useGitMirrorApps(ask.state === "open");
  const ready = github.apps?.kind === "ready" ? github.apps : null;
  // A trip to GitHub is remembered under this ask alone: back from it, its new repositories read
  // as new here, never on a connect card of the same repository.
  const tripKey = githubSendTripKey(requestId);
  useState(githubBack);
  const before = appId === null ? null : seenBefore(appId, tripKey);
  const fresh = useMemo(() => freshNames(github.apps, before), [github.apps, before]);
  const usedApps = useMemo(() => usedAppIds(detail.repos, ask.repo), [detail.repos, ask.repo]);
  const [adding, setAdding] = useState(false);
  const accounts = useMemo(
    () => (ready === null ? [] : pickerAccounts(ready, github.viewerId, usedApps)),
    [ready, github.viewerId, usedApps],
  );
  const [chosenAccount, setAccount] = useState<string | null>(null);
  const [chosenRepository, setPicked] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [branch, setBranch] = useState(ask.branch);
  const account =
    accounts.find((each) => each.account === chosenAccount) ??
    sendOpeningAccount(accounts, ask.repository, fresh);
  const rows = useMemo(
    () => (account === null ? [] : sendRepositories(account, ask.repository, fresh)),
    [account, ask.repository, fresh],
  );
  // The suggested repository is picked until the person picks another.
  const picked =
    chosenRepository === null
      ? (rows.find((row) => row.suggested)?.repository.fullName ?? null)
      : rows.some((row) => row.repository.fullName === chosenRepository && row.inactive === null)
        ? chosenRepository
        : null;
  const pickedRow = rows.find((row) => row.repository.fullName === picked) ?? null;

  const change = detail.changes?.find((each) => each.number === ask.change);
  // The change goes as it stands when the person presses: its head in HQ's detail now, else the
  // one it was asked at. HQ refuses one that moved on in between (`changed`).
  const seen = change?.repos.find((each) => each.repo === ask.repo)?.head ?? ask.head;
  const intent: PressIntent | undefined =
    orgId === null || appId === null || pickedRow === null || branch.trim() === ""
      ? undefined
      : (id) => ({
          kind: "send-change-to-github",
          orgId,
          appId,
          id,
          change: ask.change,
          repo: ask.repo,
          repository: pickedRow.repository.fullName,
          githubAppId: pickedRow.app.appId,
          branch: branch.trim(),
          title: ask.title,
          body: ask.body,
          seen,
        });
  // The last press stands, refused or not, until the next one, whatever is edited meanwhile.
  const [pressed, setPressed] = useState<PressIntent | undefined>(undefined);
  const act = useOperationAct(pressed);
  const send = githubSendOfAsk(detail.githubSends, ask);
  const card = githubSendAskState({
    state: ask.state,
    url: ask.url,
    declining,
    answerRefused,
    send,
    sendRefused:
      send?.state === "failed"
        ? githubSendRefusalWords(send.refused ?? { code: "conflict" })
        : null,
    press:
      act?.stage === "working"
        ? { kind: "working" }
        : act?.stage === "failed"
          ? { kind: "refused", words: act.reason ?? OPERATION_PRESS_REFUSED }
          : null,
    // Open while HQ lists it among the open ones; merged once any repository holds its landing.
    changeState:
      change === undefined
        ? undefined
        : detail.openChanges?.some((each) => each.number === ask.change) === true
          ? "open"
          : change.repos.some((each) => each.mergedSha !== null)
            ? "merged"
            : "closed",
    adding,
    held:
      offer.kind === "refused"
        ? offer.reason === "not_structure_writer"
          ? GITHUB_SEND_HELD
          : (hqOfferWords(offer) ?? GITHUB_SEND_HELD)
        : null,
    apps: github.apps,
    accounts: accounts.length,
    change: ask.change,
    mateName,
    by: ask.answeredBy === null ? null : (nameOf(ask.answeredBy) ?? null),
    at: ask.answeredAt === null ? null : answeredAt(ask.answeredAt),
  });

  // HQ's send done since the ask answers it, once, unless the person's Not now is on its way.
  const done =
    ask.state === "open" && send?.state === "done" && send.pullRequest !== undefined
      ? { url: send.pullRequest.url, head: send.head }
      : undefined;
  const doneUrl = done?.url;
  const doneHead = done?.head;
  useEffect(() => {
    if (doneUrl !== undefined && doneHead !== undefined)
      void tell(requestId, { outcome: "sent", url: doneUrl, head: doneHead });
  }, [doneUrl, doneHead, requestId, tell]);

  // Leaving for GitHub notes what is there now; the trip comes back to this page, to this card.
  const leaving = () => {
    if (appId !== null) rememberLeaving(appId, tripKey, github.apps);
  };
  const back = () => returnWithSeen(window.location.href, appId ?? "", tripKey, github.apps);

  const notNow = () => void tell(requestId, { outcome: "declined" });
  return {
    card: {
      askId: requestId,
      body: ask.body,
      branch,
      card,
      change: ask.change,
      mateName,
      onBranch: setBranch,
      onNotNow: notNow,
      onRetry: () => {
        if (done !== undefined) void tell(requestId, { outcome: "sent", ...done });
        else notNow();
      },
      onSend: () => {
        if (intent === undefined || operations === null || act?.stage === "working") return;
        setPressed(() => intent);
        // Its state is the account's record of it, and HQ's detail; the promise says nothing more.
        void operations.press(intent).catch(() => undefined);
      },
      readerPresses,
      ready: intent !== undefined && operations !== null,
      reason: ask.reason,
      repo: ask.repo,
      title: ask.title,
    },
    /** The picker's own step that adds a GitHub account, while the card stands on it. */
    trip:
      card.face !== "account" || ready === null
        ? null
        : {
            apps: ready,
            viewerId: github.viewerId,
            admin,
            usedApps,
            orgName,
            repo: ask.repo,
            authority: target.authority,
            returned: before?.returned ?? null,
            installing: github.installing,
            actions: {
              install: async (githubAppId: number) => {
                leaving();
                return github.install(githubAppId, back());
              },
              make: async (owner: string | null, name: string) => {
                leaving();
                return github.make(owner, name, back());
              },
              again: github.again,
              checking: github.checking,
              leaving,
            },
            onBack: accounts.length === 0 ? null : () => setAdding(false),
          },
    /** The account and repository choice, while an account is offered; `null` otherwise. */
    choice:
      accounts.length === 0
        ? null
        : {
            account,
            accounts,
            checking: github.checking,
            again: github.again,
            leaving,
            /** Who may add one, where HQ does not let this person; `null` where it does. */
            authority: target.authority,
            onAdd: () => setAdding(true),
            nameOf: teammates,
            onAccount: (next: string) => {
              setAccount(next);
              setPicked(null);
              setSearch("");
            },
            onPick: (each: { readonly account: string }, fullName: string) => {
              setAccount(each.account);
              setPicked(fullName);
            },
            onSearch: setSearch,
            picked,
            rows,
            search,
          },
  };
}

const openSendsOf = (detail: { readonly activities?: unknown } | null): string =>
  githubSendOpenAsksKey(detail?.activities as Parameters<typeof githubSendOpenAsksKey>[0]);

/** The conversation's open send asks as one string (`githubSendOpenAsksKey`); `""` for none. */
export function useGithubSendOpen(threadRef: ScopedThreadRef | null): string {
  // As a string, so a change elsewhere in the thread draws nothing here.
  return useThreadDetail(threadRef, openSendsOf);
}

/**
 * The conversation's open send asks, drawn or not: HQ's detail showing a send of the asked change
 * done at its commit answers the ask sent with its pull request, once.
 */
export function useGithubSendsDone(openKey: string, threadRef: ScopedThreadRef): void {
  const open = useMemo(() => githubSendOpenAsks(openKey), [openKey]);
  const { githubSends } = useSendPlace(threadRef.environmentId).detail;
  const tell = useTellGithubSend(threadRef.environmentId, threadRef);
  useEffect(() => {
    for (const ask of open) {
      const send = githubSendOfAsk(githubSends, ask);
      const url = send?.state === "done" ? send.pullRequest?.url : undefined;
      if (url !== undefined && send !== null && !githubSendDeclinePending(ask.requestId))
        void tell(ask.requestId, { outcome: "sent", url, head: send.head });
    }
  }, [githubSends, open, tell]);

  // Back from GitHub for one of these asks, the conversation shows its card, once; a connect ask
  // of the same repository keeps its own way back (`MirrorAskWatch`).
  const [returnedTo] = useState(() => githubSendReturnedTo(githubBack().seen));
  const shown = useRef(false);
  const returned = open.some((ask) => ask.requestId === returnedTo) ? returnedTo : null;
  useEffect(() => {
    if (returned === null || shown.current) return;
    shown.current = true;
    showAskInConversation({
      askId: returned,
      holds: (row) => (row as { readonly id?: string }).id === githubSendAskRowId(returned),
    });
  }, [returned]);
}
