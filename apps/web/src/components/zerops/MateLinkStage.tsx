import { scopedThreadKey } from "@t3tools/client-runtime/environment";
/**
 * A Mate's page while its conversation cannot show yet (a reload before the catalog names its
 * thread, the route's link being made, the Mate down): its header — the face and the name — as its
 * conversation will draw it, awake where its container runs; until the directory names who lives
 * there, the header's place held empty, never a guess. Opening, the
 * page under it is quiet, with one headline where the conversation will open; where the link
 * has words of its own (a restart, a reconnect, a container that is not running) the Mate's face
 * stands asleep over its name with them, on one axis (`stageSpeaks`).
 */
import { ConversationOpeningStage } from "../chat/ConversationOpeningStage";
import { MateAppBarStandIn } from "../chat/appBar/MateAppBar";
import { useConversationPanelStandIn } from "../chat/ConversationPanelStandIn";
import { askAgainLabel } from "@t3tools/client-runtime/zerops/environments";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import type { ComponentProps, ReactNode } from "react";

import { useMateDetailRead, useTryMateAgain } from "~/zerops/accountEnvironments";
import { MateDetailFailure } from "./MateDetailFailure";

import { useMateReach, useMateWatching } from "~/zerops/useMateReadOnly";
import { mateAwayBy, stageOpens } from "~/zerops/mateOpeningStage";
import { useMateVoice } from "~/zerops/mateVoiceContext";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { useThreadDetail } from "~/state/entities";
import { MateLinkLine, type Spoken } from "./MateLinkLine";
import { RouteStandIn } from "./RouteStandIn";
import { HeaderControlsStandIn, MateComingFrame, MateComingHeader } from "./ZeropsMateComingPage";
import { MateEmptyStateView } from "./ZeropsMateEmptyState";

const SILENT_STAGE: Spoken = { surface: "stage", text: null, actions: [], processes: false };

/**
 * The route's page while its conversation cannot show. A route whose environment holds no Mate it
 * knows waits quietly with its line alone.
 */
/** The route's conversation, as its composer's stand-in names it. */
type RouteThread = ComponentProps<typeof RouteStandIn>["threadRef"];

export function MateLinkStage({
  environmentId,
  voice,
  projectId,
  composer = null,
  threadRef,
  readPending,
}: {
  readonly readPending?: boolean | undefined;
  /** The route's conversation, whose panel stands in beside the stage as it was left. */
  readonly threadRef?: RouteThread | undefined;
  readonly environmentId: EnvironmentId | null;
  readonly voice: Spoken;
  readonly projectId: string | null;
  /** What stands where its conversation's composer will (`ConversationFooterStandIn`). */
  readonly composer?: ReactNode;
}) {
  const { failure, again } = useMateDetailRead(projectId, environmentId);
  if (environmentId === null && failure !== null)
    return <MateDetailFailure message={failure.message} again={again} />;
  return environmentId === null ? (
    <MateLinkWords voice={voice} />
  ) : (
    <MateLinkStageOf
      composer={composer}
      threadRef={threadRef}
      readPending={readPending}
      failure={failure}
      again={again}
      environmentId={environmentId}
      projectId={projectId}
      voice={voice}
    />
  );
}

function MateLinkWords({ voice }: { readonly voice: Spoken }) {
  return (
    <MateEmptyStateView
      coming={{
        kind: "reaching",
        face: voice.text === null ? "sleep" : voice.face,
        severity: voice.severity,
        headline: voice.headline ?? voice.text ?? "The Mate is opening the conversation.",
        sentence: voice.secondary ?? "Picking up where it left off.",
        below: null,
      }}
      mate={null}
      phase={null}
      signIn={null}
      signInStanding={null}
      unknown={null}
    />
  );
}

function MateLinkStageOf({
  failure,
  again,
  environmentId,
  voice,
  projectId,
  composer,
  threadRef,
  readPending,
}: {
  readonly readPending?: boolean | undefined;
  readonly threadRef?: RouteThread | undefined;
  readonly environmentId: EnvironmentId;
  readonly voice: Spoken;
  readonly projectId: string | null;
  readonly composer: ReactNode;
  readonly failure: { readonly message: string } | null;
  readonly again: () => void;
}) {
  const threadKey = threadRef === undefined ? undefined : scopedThreadKey(threadRef);
  const at = useZeropsMate(environmentId);
  // Try now asks its Mate again, its exchange as well as its link, as the banner's does.
  const tryAgain = useTryMateAgain();
  // Where its conversation's panel was left open, the page splits now, as the conversation will.
  const watching = useMateWatching(environmentId);
  const reach = useMateReach(environmentId);
  const known = at.kind === "mate" ? at.mate : null;
  const askAgain = askAgainLabel(voice.actions);
  const onTryNow = askAgain === null ? undefined : () => tryAgain(environmentId);
  const words = voice.headline ?? voice.text;
  // The stage's own line under its words: a design's tab that takes the whole row says both, its
  // presses small in its bar.
  const presses = (inBar: boolean) => (
    <MateLinkLine
      inBar={inBar}
      mateServiceId={known?.serviceId}
      onTryNow={onTryNow}
      projectId={projectId}
      projectUrl={
        known?.projectUrl ?? (projectId === null ? undefined : zeropsProjectUrl(projectId))
      }
      voice={{ ...voice, text: null }}
    />
  );
  const standIn = useConversationPanelStandIn(
    threadKey,
    at.kind === "mate" && at.mate.chief === true,
    reach,
    threadRef === undefined
      ? undefined
      : {
          threadRef,
          mate: known?.name,
          mateAway: failure !== null || mateAwayBy(voice),
          away:
            words === null
              ? null
              : { words: words.replace(/(?<!\.)\.$/u, ""), line: presses(true) },
        },
  );
  const panel = standIn?.panel ?? null;
  if (at.kind === "nobody" && failure === null) return <MateLinkWords voice={voice} />;
  // Before the directory names who lives here, the stage is the named one's with the face, the
  // name and the header's place held: its verbs, its processes and its words need
  // no name, and nothing moves when the name arrives.
  const mate = known === null ? null : { ...known, connected: false };
  // The header's bar holds its own controls from the first frame, whoever lives here; an open
  // panel's stand-in carries them itself (`useConversationPanelStandIn`).
  const opens = failure === null && stageOpens(voice);
  // A Mate's bar is its header alone, as in its conversation: no corner toggles over it (`ChatView`).
  const bar =
    known === null || known.chief === true ? null : (
      <MateAppBarStandIn environmentId={environmentId} mate={known} watching={watching} />
    );
  const header = (
    <>
      {mate === null ? null : <MateComingHeader besidePanel={panel !== null} mate={mate} />}
      {panel === null && opens ? <HeaderControlsStandIn /> : null}
    </>
  );
  if (failure !== null)
    return (
      <MateComingFrame
        bar={bar}
        composer={composer}
        header={header}
        panel={panel}
        panelTakesRow={standIn?.takesRow === true}
      >
        <MateDetailFailure mate={mate} message={failure.message} again={again} />
      </MateComingFrame>
    );
  return (
    <MateComingFrame
      bar={bar}
      composer={composer}
      header={header}
      panel={panel}
      panelTakesRow={standIn?.takesRow === true}
    >
      {stageOpens(voice) ? (
        <ConversationOpeningStage
          ready={false}
          name={known?.name}
          mate={mate}
          refusal={voice.refusal}
          threadKey={threadKey}
          readPending={readPending}
        />
      ) : (
        <MateEmptyStateView
          coming={{
            kind: "reaching",
            face: voice.text === null ? "sleep" : voice.face,
            severity: voice.severity,
            headline:
              voice.headline ??
              voice.text ??
              `${known?.name || "The Mate"} is opening the conversation.`,
            sentence: voice.secondary,
            restarting: voice.restarting === true,
            restartLines: voice.restartLines,
            below: presses(false),
          }}
          mate={mate}
          phase={null}
          signIn={null}
          signInStanding={null}
          unknown={null}
        />
      )}
    </MateComingFrame>
  );
}

/**
 * A Mate's own view while its conversation is on its way (a reload, before the catalog names its
 * thread or before the chat layout can draw it): its header's place at once, the composer's room
 * held at its draft's height, with the opening line or the link's own words
 * where it has any.
 */
export function MateOpeningView({
  threadRef,
  projectId,
}: {
  readonly threadRef: ScopedThreadRef;
  /** The route's Mate's project, so its Owner may Start it in place. */
  readonly projectId: string | null;
}) {
  const voice = useMateVoice();
  const held = useThreadDetail(threadRef, (detail) => detail !== null);
  const spoken: Spoken = voice.surface === "none" ? SILENT_STAGE : { ...voice, surface: "stage" };
  return (
    <MateLinkStage
      threadRef={threadRef}
      readPending={!held}
      composer={<RouteStandIn threadRef={threadRef} />}
      environmentId={threadRef.environmentId}
      projectId={projectId}
      voice={spoken}
    />
  );
}
