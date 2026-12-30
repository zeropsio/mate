/**
 * A mirror ask as the conversation draws it: the engine's record of the request, the application
 * HQ places the Mate in, and HQ's repository facts, with the GitHub picker while it waits and Not
 * now, which tells the engine declined. The conversation's watch reports copies to older Mates.
 * The card reads the engine's record, HQ's remote and this tab's pending answer.
 */
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { hqOfferWords } from "@t3tools/client-runtime/zerops/hq";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { use, useMemo } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import { useEnvironment } from "~/state/environments";
import { useThreadDetail } from "~/state/entities";
import { useAnsweredAt } from "../../ask/answeredAt";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useMateRow } from "~/zerops/useMateRow";
import { useNowMs } from "~/zerops/useNowMs";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { originAskSeat } from "../origin/originAsk.logic";
import { GithubConnectPicker, GithubConnectReading } from "../github/GithubConnectPicker";
import { NOT_NOW } from "../../ask/ask.logic";
import { Button } from "../../ui/button";
import { MirrorAskCard } from "./MirrorAskCard";
import { useMirrorAnswer, useTellMirror } from "./mirrorAnswers";
import {
  MIRROR_ASK_HELD,
  mirrorAskFromKey,
  mirrorAskKey,
  mirrorAskState,
  mirrorAskAnswer,
  mirrorRemote,
  mirrorStopped,
} from "./mirrorAsk.logic";

export function MirrorAskCardContainer({
  requestId,
  environmentId,
  threadRef,
}: {
  readonly requestId: string;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | null;
}) {
  // As a string, so a change elsewhere in the thread draws nothing here.
  const key = useThreadDetail(
    threadRef,
    useMemo(
      () => (detail: { readonly activities?: unknown } | null) =>
        mirrorAskKey(detail?.activities as Parameters<typeof mirrorAskKey>[0], requestId),
      [requestId],
    ),
  );
  const ask = useMemo(() => mirrorAskFromKey(key), [key]);
  if (ask === null || environmentId === null || threadRef === null) return null;
  return <MirrorAsk ask={ask} environmentId={environmentId} threadRef={threadRef} />;
}

function MirrorAsk({
  ask,
  environmentId,
  threadRef,
}: {
  readonly ask: NonNullable<ReturnType<typeof mirrorAskFromKey>>;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
}) {
  const { requestId } = ask;
  const mate = useKnownMate(environmentId);
  const mateName = mate?.name ?? "Your Mate";
  const location = useMateOfEnvironment(environmentId);
  const { application } = useMateRow(location?.projectId ?? mate?.projectId);
  const appId = application?.id ?? null;
  const detail = useHqAppDetail(appId);
  const repos = detail.live ? detail.repos : undefined;
  const remote = mirrorRemote(ask.repo, repos);
  const target = useGitTargetOperations(appId ?? "");
  const offer = hqOffer(target.can, HQ_REMOTE_WRITE_VERB);
  const nameOf = usePersonNames(location?.orgId ?? undefined, "you");
  const answeredAt = useAnsweredAt();
  const now = useNowMs();
  const { pending, refusal } = useMirrorAnswer(requestId);
  const tell = useTellMirror(environmentId, threadRef);
  const notNow = () => void tell(requestId, { outcome: "declined" });
  const capabilities = useEnvironment(environmentId)?.serverConfig?.environment.capabilities;
  const due =
    refusal?.outcome === "connected" ? mirrorAskAnswer(ask.repo, repos, capabilities, now) : null;
  const retry = () => {
    if (refusal?.outcome === "declined") notNow();
    else if (due !== null) void tell(requestId, { outcome: "connected", url: due });
  };

  // It waits on the person while open with no remote: the organization's apps are read then.
  const waits = ask.state === "open" && remote === null;
  const github = useGitMirrorApps(waits);
  // HQ connects it and tells the Mate itself, so one HQ lets connect it answers from here too.
  const readerPresses = originAskSeat(use(ConversationWatchContext), target.connects) === "answers";
  const notNowPress = readerPresses ? undefined : (
    <Button onClick={notNow} size="md" variant="ghost">
      {NOT_NOW}
    </Button>
  );

  return (
    <MirrorAskCard
      askId={requestId}
      mateName={mateName}
      onNotNow={notNow}
      onRetry={retry}
      picker={
        appId === null || github.apps === null ? (
          <GithubConnectReading footerEnd={notNowPress} />
        ) : (
          <GithubConnectPicker
            apps={github.apps}
            density="compact"
            footerEnd={notNowPress}
            project={appId}
            repo={ask.repo}
            returnTo={window.location.href}
          />
        )
      }
      pickerFoots
      readerPresses={readerPresses}
      reason={ask.reason}
      remoteUrl={remote}
      repo={ask.repo}
      settings={offer.kind === "refused" ? undefined : (appId ?? undefined)}
      state={mirrorAskState({
        state: ask.state,
        pending,
        refusal: refusal?.outcome === "connected" && due === null ? null : (refusal?.words ?? null),
        remote,
        stopped: mirrorStopped(ask.repo, repos, now, mateName),
        refused:
          offer.kind === "refused"
            ? offer.reason === "not_structure_writer"
              ? MIRROR_ASK_HELD
              : (hqOfferWords(offer) ?? null)
            : null,
        mateName,
        by: ask.answeredBy === null ? null : (nameOf(ask.answeredBy) ?? null),
        at: ask.answeredAt === null ? null : answeredAt(ask.answeredAt),
      })}
    />
  );
}
