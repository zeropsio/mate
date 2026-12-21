/**
 * An origin question as the conversation draws it: the engine's records of the requests it stands
 * for — one per address and branch at a time (`originAskPlaces`): a Mate with several dev services from one
 * repository asks once for each —, the application HQ places the Mate in (whose repositories the
 * GitHub app mounts) and the pick — on GitHub once HQ mounts every asked repository, from the
 * card's sheet or anywhere else, or in Mate on its press, once HQ follows each GitHub repository
 * or leaves its follow to an owner or admin — only the pick reaches the engine, for every ask
 * still open. The card's state is the engine's records and HQ's mount; this tab holds only a pick
 * still on its way, which the record outranks once it says so.
 */
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { OperationStopped } from "@t3tools/client-runtime/data";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import { useThreadDetail } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useMateRow } from "~/zerops/useMateRow";
import { useGithubReach, useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { githubName } from "@t3tools/client-runtime/zerops/repoState";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { hqOfferWords } from "@t3tools/client-runtime/zerops/hq";
import { HQ_REMOTE_WRITE_VERB, type HqOfferState, hqOffer } from "@t3tools/shared/hqOffers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHqAppDetail, useHqAppFailure } from "~/zerops/useHqAppDetail";
import { useHqStructure, useOrgOffers } from "~/zerops/useHqOffers";
import { dropPress, holdPress, type HeldPress, useRepoPress } from "../github/repoPress";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { originAppReach, useGithubVisibility } from "./originVisibility";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useAnsweredAt } from "../../ask/answeredAt";
import { OriginAskCard } from "./OriginAskCard";
import {
  type OriginAskOfRequest,
  type OriginAskSaid,
  originAnswerSettled,
  originAskAnswer,
  originAskState,
  originAskGroup,
  originAsksFromKey,
  originAsksKey,
  keepInMate,
  FOLLOW_MAY_LAND_MS,
  FOLLOW_NOT_CONFIRMED,
  FOLLOW_UNANSWERED,
  originFollowed,
  originAskOf,
  originConnected,
  originSheetMark,
  originSheetReturn,
} from "./originAsk.logic";
import { markOriginTrip } from "../github/githubTripPress";
import { mirrorGateLine } from "../gitMirror.logic";
import { failureWords } from "@t3tools/shared/failureWords";

export function OriginAskCardContainer({
  requestIds,
  environmentId,
  threadRef,
}: {
  readonly requestIds: ReadonlyArray<string>;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
}) {
  // As a string, so a change elsewhere in the thread draws nothing here.
  const requests = requestIds.join("\n");
  const asksKey = useThreadDetail(
    threadRef,
    useMemo(
      () => (detail: { readonly activities?: unknown } | null) =>
        originAsksKey(
          requests
            .split("\n")
            .map((requestId) =>
              originAskOf(detail?.activities as Parameters<typeof originAskOf>[0], requestId),
            ),
        ),
      [requests],
    ),
  );
  const asks = useMemo(() => originAsksFromKey(asksKey), [asksKey]);
  if (asks.length === 0 || environmentId === null || threadRef === null) return null;
  return <AskCard asks={asks} environmentId={environmentId} threadRef={threadRef} />;
}

function AskCard({
  asks,
  environmentId,
  threadRef,
}: {
  readonly asks: ReadonlyArray<OriginAskOfRequest>;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
}) {
  const watching = use(ConversationWatchContext);
  const group = useMemo(() => originAskGroup(asks), [asks]);
  const { ask, open, repos: asked } = group;
  const mate = useKnownMate(environmentId);
  const location = useMateOfEnvironment(environmentId);
  const { application } = useMateRow(location?.projectId ?? mate?.projectId);
  const appId = application?.id ?? null;
  const rules = useRepoGovernance(appId);
  const detail = useHqAppDetail(appId);
  const repos = detail.live ? detail.repos : undefined;
  const failure = useHqAppFailure(appId ?? "");
  const target = useGitTargetOperations(appId ?? "");
  const offer = hqOffer(target.can, HQ_REMOTE_WRITE_VERB);
  const send = target.send;
  const structure = useHqStructure();
  const projectNameOf = useCallback(
    (id: string) => structure?.apps.find((app) => app.id === id)?.name,
    [structure],
  );
  const follow = appId === null ? undefined : target.actions?.follow;
  const asking = !watching && ask.state === "open";
  // The card asks GitHub about this repository alone; the organization's apps, every installation
  // and what it reaches, are read only while the sheet that picks the GitHub way is open.
  const [sheetOpen, setSheetOpen] = useState(false);
  const reach = useGithubReach(asking ? githubName(ask.url) : null);
  const reached = originAppReach(reach.reach);
  const mountable = mountableOf(offer, send !== undefined);
  // Reached, and HQ lets the person connect: the card itself names the repository, its branch and
  // what stops it (archived, used, unsealed, suspended), and connects in one press (D3).
  const github = useGitMirrorApps(
    asking && (sheetOpen || (reached === "reached" && mountable === true)),
  );
  const visibility = useGithubVisibility(ask.url, asking);
  const session = useZeropsSession();
  const admin = useOrgOffers()("origin_remote").kind === "allowed";
  const navigate = useNavigate();
  // A pick on its way: the engine's record outranks it once it says so.
  const [pending, setPending] = useState<OriginAskSaid | null>(null);
  // When the pick was pressed: Keep in Mate waits on HQ bringing the code in, which the line counts.
  const [since, setSince] = useState<string | null>(null);
  // A follow HQ did not answer in time, waited on in HQ's record until it may have landed.
  const [followWait, setFollowWait] = useState<{
    readonly url: string;
    readonly outcome: OriginAskSaid;
    readonly until: number;
  } | null>(null);
  // It never showed in HQ's record: the card says so, with Keep in Mate again.
  const [unconfirmed, setUnconfirmed] = useState<OriginAskSaid | null>(null);
  const pendingRef = useRef<OriginAskSaid | null>(null);
  const nameOf = usePersonNames(location?.orgId ?? undefined, "you");
  const answeredAt = useAnsweredAt();
  const answerOriginAsk = useAtomCommand(threadEnvironment.answerOriginAsk, {
    reportFailure: false,
  });
  const tell = useCallback(
    async (outcome: OriginAskSaid): Promise<string | null> => {
      // The sheet's production and HQ's record both answer connected: the engine hears it once.
      if (pendingRef.current === outcome) return null;
      pendingRef.current = outcome;
      setPending(outcome);
      // Every ask the card stands for that is still open hears the one pick.
      for (const each of open) {
        const result = await answerOriginAsk({
          environmentId,
          input: { threadId: threadRef.threadId, requestId: each, outcome },
        });
        if (result._tag === "Success" || isAtomCommandInterrupted(result)) continue;
        const error = squashAtomCommandFailure(result);
        // Settled by its Mate (or answered) meanwhile: nothing left to tell it.
        if (originAnswerSettled(error)) continue;
        pendingRef.current = null;
        setPending(null);
        setSince(null);
        return failureWords(error, "The Mate did not take the answer.");
      }
      return null;
    },
    [answerOriginAsk, environmentId, open, threadRef.threadId],
  );
  const onAnswer = useCallback(
    async (outcome: OriginAskSaid): Promise<string | null> => {
      if (outcome === "connected") return tell(outcome);
      // The press answers at once: the card says HQ brings the code in, until HQ refuses or the
      // engine records the pick.
      setPending(outcome);
      setSince(new Date().toISOString());
      const refused = await keepInMate(
        ask.url,
        // HQ follows on the same verdict it connects on.
        offer.kind === "refused"
          ? "owner-or-admin"
          : follow === undefined
            ? undefined
            : async (url) => {
                try {
                  // Each repository the asks name follows the one address.
                  // The branch the ask named comes in as main: the code the person asked for.
                  for (const repo of asked) await follow(repo, url, ask.ref);
                  return null;
                } catch (cause) {
                  // HQ refused: its words. Its answer did not come in time: HQ may still be
                  // copying the code in, so the card waits on its record, never calls it failed.
                  return cause instanceof OperationStopped ? cause.message : FOLLOW_UNANSWERED;
                }
              },
        () => tell(outcome),
      );
      if (refused === FOLLOW_UNANSWERED) {
        setFollowWait({ url: ask.url, outcome, until: Date.now() + FOLLOW_MAY_LAND_MS });
        return null;
      }
      if (refused !== null && pendingRef.current === null) {
        setPending(null);
        setSince(null);
      }
      return refused;
    },
    [ask.url, ask.ref, asked, follow, offer.kind, tell],
  );
  const outcome = group.outcome(repos);
  // The one repository that keeps its code on the address (item 10), while HQ does not mount it.
  const holding = group.holder(repos);
  const unmounted = originConnected({ url: ask.url, repo: holding }, repos) ? [] : [holding];
  const first = unmounted[0] ?? holding;
  // The connect pressed for it, as the project's Code row reads it too.
  const press = useRepoPress(
    target.orgId,
    appId ?? "",
    first,
    repos?.find((entry) => entry.name === first),
  );
  // HQ mounting the asked repository, from the sheet or anywhere else, answers once here, once
  // HQ holds its main or paused on mains that differ: the Mate wakes to code it can build on, or
  // to the realignment only it can make.
  const due = originAskAnswer(ask.state, pending, outcome);
  const answered = useRef(false);
  // The Mate did not take the answer HQ's mount gave: the card says so, with a press to tell it again
  // (item 3), never a fold to "Kept on GitHub" the Mate never heard.
  const [untold, setUntold] = useState<string | null>(null);
  useEffect(() => {
    if (watching || due === null || answered.current) return;
    answered.current = true;
    void onAnswer(due).then(setUntold);
  }, [due, onAnswer, watching]);
  // What the Mate did not take: HQ's mount (connected), or a Keep in Mate HQ followed late.
  const retell = useRef<OriginAskSaid>("connected");
  const tellAgain = useCallback(() => {
    setUntold(null);
    void (retell.current === "connected" ? onAnswer("connected") : tell(retell.current)).then(
      setUntold,
    );
  }, [onAnswer, tell]);
  // The follow HQ did not answer in time lands in its record: the Mate hears the pick then. Past
  // the time it may land, the card stops saying it brings the code in.
  const followed = followWait !== null && originFollowed(repos, asked, followWait.url);
  useEffect(() => {
    if (followWait === null) return;
    if (followed) {
      setFollowWait(null);
      retell.current = followWait.outcome;
      void tell(followWait.outcome).then(setUntold);
      return;
    }
    const timer = window.setTimeout(
      () => {
        setFollowWait(null);
        setPending(null);
        setSince(null);
        setUnconfirmed(followWait.outcome);
      },
      Math.max(0, followWait.until - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [followWait, followed, tell]);
  const keepAgain = useCallback(() => {
    if (unconfirmed === null) return;
    setUnconfirmed(null);
    void onAnswer(unconfirmed).then(setUntold);
  }, [onAnswer, unconfirmed]);
  const holderEntry = repos?.find((entry) => entry.name === holding);
  return (
    <OriginAskCard
      member={offer.kind === "refused"}
      ask={unmounted[0] === undefined ? ask : { ...ask, repo: unmounted[0] }}
      github={
        watching || appId === null
          ? undefined
          : {
              apps: github.apps,
              checking: github.checking,
              installing: github.installing,
              viewerId: session.user?.id ?? null,
              organization: session.activeOrganization?.name,
              repos,
              unreadable: repos === undefined ? failure?.reason : undefined,
              projectNameOf,
              // HQ's verdict, once it said one; its operations once they can be sent.
              mountable,
              press,
              refusal: hqOfferWords(offer),
              onMount: async (repository, githubAppId) => {
                if (send === undefined) return "HQ doesn't let you connect a repository here.";
                // The holder, through the app, to the GitHub repository, held as the picker holds
                // its press: its row and this sheet follow it.
                for (const repo of unmounted) {
                  const { requestId, sent } = send.viaApp(repo, repository, githubAppId);
                  const held: HeldPress = {
                    kind: "connect",
                    requestId,
                    target: repository,
                    via: "app",
                    appName:
                      github.apps?.kind === "ready"
                        ? (github.apps.apps.find((app) => app.appId === githubAppId)?.name ?? null)
                        : null,
                  };
                  holdPress(target.orgId, appId, repo, held);
                  try {
                    await sent;
                  } catch (cause) {
                    // Never recorded: nothing follows it, so the sheet says what stopped it.
                    dropPress(target.orgId, appId, repo, held);
                    return cause instanceof OperationStopped
                      ? cause.message
                      : "HQ couldn't confirm the repository. Check it before trying again.";
                  }
                }
                return null;
              },
              onCheckAgain: () => {
                github.again();
                reach.again();
                rules.again();
                failure?.again();
              },
              onOpenAutomation: () => void navigate({ to: "/settings/automation" }),
              admin,
              // Back from GitHub, the sheet opens again here and reads what the app now sees.
              // The press is recorded in this tab first, so the return carries it out (D1).
              onInstall: (githubAppId, pick) => {
                const to = originSheetReturn(window.location.href, ask.url);
                markOriginTrip(originSheetMark(ask.url), pick, to);
                void github.install(githubAppId, to);
              },
              // Made on the person's own GitHub account, as the picker's make trip does by default.
              onPage: (pick) => {
                markOriginTrip(
                  originSheetMark(ask.url),
                  pick,
                  originSheetReturn(window.location.href, ask.url),
                );
              },
              onMake: (name, pick) => {
                const to = originSheetReturn(window.location.href, ask.url);
                markOriginTrip(originSheetMark(ask.url), pick, to);
                void github.make(null, name, to);
              },
            }
      }
      mateName={mate?.name ?? "Your Mate"}
      onAnswer={onAnswer}
      visibility={visibility}
      reach={reached}
      untold={
        unconfirmed !== null
          ? { words: FOLLOW_NOT_CONFIRMED, onAgain: keepAgain, again: "Keep in Mate again" }
          : untold === null
            ? undefined
            : { words: untold, onAgain: tellAgain }
      }
      protection={mirrorGateLine(holderEntry?.remote, rules.of[holding], null)}
      onSheet={setSheetOpen}
      settings={appId ?? undefined}
      state={originAskState({
        state: ask.state,
        pending,
        since,
        outcome,
        url: ask.url,
        mateName: mate?.name ?? "Your Mate",
        by: group.answered.by === null ? null : (nameOf(group.answered.by) ?? null),
        at: group.answered.at === null ? null : answeredAt(group.answered.at),
      })}
    />
  );
}

/** HQ's verdict on mounting, drawn per state: a yes only once its operations can be sent, a no only
 * when HQ refused, and not known yet while it is unread or unreadable. */
function mountableOf(offer: HqOfferState, canSend: boolean): boolean | undefined {
  switch (offer.kind) {
    case "allowed":
      return canSend ? true : undefined;
    case "refused":
      return false;
    case "unknown":
    case "unreadable":
      return undefined;
  }
}
