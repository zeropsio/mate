/**
 * An origin question as the conversation draws it: the engine's records of the requests it stands
 * for — one per address and branch at a time (`originAskPlaces`): a Mate with several dev services from one
 * repository asks once for each —, the application HQ places the Mate in (whose repositories the
 * GitHub app mounts) and the pick — on GitHub once HQ mounts every asked repository, from the
 * card's sheet or anywhere else, or in Mate on its press, which HQ carries out as its own operation
 * for each repository asked, with or without this tab. HQ tells the Mate either itself; an older
 * Mate hears it from any open card. The card's state is the engine's records, HQ's mount and HQ's
 * record of the follow; this tab holds only a pick still on its way to them.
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
import { useEnvironment } from "~/state/environments";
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
  originBringing,
  originLeft,
  originNotBrought,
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
  const bringing = useMemo(
    () => originBringing(detail.follows, repos, asked, ask),
    [ask, asked, detail.follows, repos],
  );
  // HQ tells the Mate itself what it keeps; an older Mate waits on a client's answer.
  const toldByHq =
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.originTold === true;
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
        return failureWords(error, "The Mate did not take the answer.");
      }
      return null;
    },
    [answerOriginAsk, environmentId, open, threadRef.threadId],
  );
  const onAnswer = useCallback(
    async (outcome: OriginAskSaid): Promise<string | null> => {
      if (outcome === "connected") return tell(outcome);
      // The press answers at once: the card says HQ brings the code in, from HQ's record once it
      // shows the start.
      setPending(outcome);
      const refused = await keepInMate(
        ask.url,
        // HQ follows on the same verdict it connects on.
        offer.kind === "refused"
          ? "owner-or-admin"
          : follow === undefined
            ? undefined
            : async (url) => {
                try {
                  // Each repository the asks name, but one brought in already, follows the one
                  // address. The branch the ask named comes in as main: the code asked for.
                  await follow(originLeft(detail.follows, repos, asked, ask), url, ask.ref);
                  return null;
                } catch (cause) {
                  return cause instanceof OperationStopped ? cause.message : FOLLOW_UNSURE;
                }
              },
        () => tell(outcome),
      );
      if (pendingRef.current === null) setPending(null);
      return refused;
    },
    [ask, asked, detail.follows, follow, offer.kind, repos, tell],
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
  // For a Mate HQ does not tell itself: HQ mounting the asked repository, from the sheet or anywhere
  // else, or bringing its code into Mate, answers once here, from any open card.
  const due = originAskAnswer(ask.state, pending, outcome, bringing, toldByHq);
  const answered = useRef(false);
  // The Mate did not take the answer HQ's record gave: the card says so, with a press to tell it
  // again (item 3), never a fold to "Kept on GitHub" the Mate never heard.
  const [untold, setUntold] = useState<{
    readonly words: string;
    readonly outcome: OriginAskSaid;
  } | null>(null);
  const tellDue = useCallback(
    (said: OriginAskSaid) => {
      setUntold(null);
      void tell(said).then((words) => {
        if (words !== null) setUntold({ words, outcome: said });
      });
    },
    [tell],
  );
  useEffect(() => {
    if (watching || due === null || answered.current) return;
    answered.current = true;
    tellDue(due);
  }, [due, tellDue, watching]);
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
                if (send === undefined) return "You can't connect a repository here.";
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
                      : "Connecting the repository wasn't confirmed. Check it before trying again.";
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
      notBrought={
        bringing.kind === "failed" && pending === null
          ? originNotBrought(bringing.parts, asked.length)
          : undefined
      }
      visibility={visibility}
      reach={reached}
      untold={
        untold === null
          ? undefined
          : { words: untold.words, onAgain: () => tellDue(untold.outcome) }
      }
      protection={mirrorGateLine(holderEntry?.remote, rules.of[holding], null)}
      onSheet={setSheetOpen}
      settings={appId ?? undefined}
      state={originAskState({
        state: ask.state,
        pending,
        bringing,
        outcome,
        url: ask.url,
        mateName: mate?.name ?? "Your Mate",
        by: group.answered.by === null ? null : (nameOf(group.answered.by) ?? null),
        at: group.answered.at === null ? null : answeredAt(group.answered.at),
      })}
    />
  );
}

/** HQ's answer to the start never came: its record says so if it took it, and a press asks the same. */
const FOLLOW_UNSURE =
  "HQ didn't answer in time. If it took this, the card shows the code coming in; if not, choose again.";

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
