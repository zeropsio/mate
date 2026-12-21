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
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useOrgOffers } from "~/zerops/useHqOffers";
import { hqOfferWords } from "@t3tools/client-runtime/zerops/hq";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useGithubVisibility } from "./originVisibility";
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
  originAskOf,
  originConnected,
  originSheetReturn,
} from "./originAsk.logic";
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
  const target = useGitTargetOperations(appId ?? "");
  const offer = hqOffer(target.can, HQ_REMOTE_WRITE_VERB);
  const viaApp = target.actions?.viaApp;
  const follow = appId === null ? undefined : target.actions?.follow;
  // The apps are read while the GitHub way can still be picked.
  const github = useGitMirrorApps(!watching && ask.state === "open");
  const visibility = useGithubVisibility(ask.url, !watching && ask.state === "open");
  const session = useZeropsSession();
  const admin = useOrgOffers()("origin_remote").kind === "allowed";
  const navigate = useNavigate();
  // A pick on its way: the engine's record outranks it once it says so.
  const [pending, setPending] = useState<OriginAskSaid | null>(null);
  // When the pick was pressed: Keep in Mate waits on HQ bringing the code in, which the line counts.
  const [since, setSince] = useState<string | null>(null);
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
                  return cause instanceof OperationStopped
                    ? cause.message
                    : "HQ couldn't confirm it follows the repository. Check it before trying again.";
                }
              },
        () => tell(outcome),
      );
      if (refused !== null && pendingRef.current === null) {
        setPending(null);
        setSince(null);
      }
      return refused;
    },
    [ask.url, ask.ref, asked, follow, offer.kind, tell],
  );
  const outcome = group.outcome(repos);
  // The repositories HQ does not mount yet: the sheet speaks of the first, and mounts them all.
  const unmounted = asked.filter((repo) => !originConnected({ url: ask.url, repo }, repos));
  // HQ mounting the asked repository, from the sheet or anywhere else, answers once here, once
  // HQ holds its main or paused on mains that differ: the Mate wakes to code it can build on, or
  // to the realignment only it can make.
  const due = originAskAnswer(ask.state, pending, outcome);
  const answered = useRef(false);
  useEffect(() => {
    if (watching || due === null || answered.current) return;
    answered.current = true;
    void onAnswer(due);
  }, [due, onAnswer, watching]);
  return (
    <OriginAskCard
      ask={unmounted[0] === undefined ? ask : { ...ask, repo: unmounted[0] }}
      github={
        watching || appId === null
          ? undefined
          : {
              apps: github.apps,
              viewerId: session.user?.id ?? null,
              organization: session.activeOrganization?.name,
              repos,
              rules: rules.of[unmounted[0] ?? ask.repo],
              mountable: offer.kind === "allowed" && viaApp !== undefined,
              refusal: hqOfferWords(offer),
              onMount: async (repository, githubAppId) => {
                if (viaApp === undefined) return "HQ doesn't let you connect a repository here.";
                try {
                  // Each repository the asks name, through the app, to the one GitHub repository.
                  for (const repo of unmounted) await viaApp(repo, repository, githubAppId);
                  return null;
                } catch (cause) {
                  return cause instanceof OperationStopped
                    ? cause.message
                    : "HQ couldn't confirm the repository. Check it before trying again.";
                }
              },
              onCheckAgain: () => {
                github.again();
                rules.again();
              },
              onOpenAutomation: () => void navigate({ to: "/settings/automation" }),
              admin,
              // Back from GitHub, the sheet opens again here and reads what the app now sees.
              onInstall: (githubAppId) =>
                void github.install(githubAppId, originSheetReturn(window.location.href, ask.url)),
              // Made on the person's own GitHub account, as the picker's make trip does by default.
              onMake: (name) =>
                void github.make(null, name, originSheetReturn(window.location.href, ask.url)),
            }
      }
      mateName={mate?.name ?? "Your Mate"}
      onAnswer={onAnswer}
      visibility={visibility}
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
