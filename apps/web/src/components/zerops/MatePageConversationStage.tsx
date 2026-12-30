import { Link } from "@tanstack/react-router";
import type { ArrivalOffer } from "~/zerops/mateArrival";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import type { MatePageOpening } from "~/zerops/matePageOpening";
import { ConversationOpeningStage } from "../chat/ConversationOpeningStage";
import { Button } from "../ui/button";
import {
  MateEmptyStateView,
  type MateEmptyComing,
  type MateEmptyState,
} from "./ZeropsMateEmptyState";

export interface MatePageConversationStageProps {
  readonly opening: MatePageOpening;
  readonly name: string;
  readonly mate: ZeropsMateIdentity | null;
  readonly empty: MateEmptyState;
  readonly offer: ArrivalOffer;
  readonly onRetry: () => void;
  readonly focusOnArrival?: boolean;
  readonly refusal?: string | undefined;
  readonly arrivalView?: MateEmptyComing | null;
  /** Its sign-in is in, and nothing is asked until its conversation takes the page. */
  readonly settles?: boolean;
  /** The page holds the conversation already: nothing is waited for. */
  readonly held?: boolean;
  /** Nothing was asked yet: its question stands over its box, no conversation is outlined. */
  readonly nothingAsked?: boolean;
}

/** Signed in, at work on what is left before its conversation: a wait of its own, paced from here. */
const SETTLING: NonNullable<MatePageConversationStageProps["arrivalView"]> = {
  kind: "coming",
  face: "working",
  step: "opening",
  below: null,
};

/** The Mate page's stage stays visible through every step of opening its conversation. */
export function MatePageConversationStage({
  opening,
  name,
  mate,
  empty,
  offer,
  onRetry,
  focusOnArrival,
  refusal,
  arrivalView = null,
  settles = false,
  held = false,
  nothingAsked = false,
}: MatePageConversationStageProps) {
  const projects = (
    <Button render={<Link to="/zerops" />} size="md" variant="ghost">
      Go to projects
    </Button>
  );
  if (opening.kind === "failed" || opening.kind === "waiting-for-operator") {
    const failed = opening.kind === "failed";
    return (
      <MateEmptyStateView
        mate={mate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
        coming={{
          kind: "unreachable",
          headline: failed
            ? "The conversation couldn't be opened."
            : "Waiting for its first conversation.",
          sentence: failed
            ? opening.words
            : "You can watch after a project operator starts a conversation.",
          below: failed ? (
            <div className="flex justify-center gap-2">
              <Button onClick={onRetry} size="md" variant="primary">
                Try again
              </Button>
              {projects}
            </div>
          ) : (
            projects
          ),
        }}
      />
    );
  }

  const signIn = opening.kind === "needs-sign-in" && !settles;
  const coming = arrivalView === null || arrivalView.kind === "coming";
  const board = signIn ? null : settles && coming ? SETTLING : arrivalView;
  return (
    <ConversationOpeningStage
      name={name}
      mate={mate}
      ready={false}
      readPending={!held}
      nothingAsked={nothingAsked}
      refusal={refusal}
    >
      {signIn || board !== null ? (
        <MateEmptyStateView
          coming={board}
          focusOnArrival={focusOnArrival ?? false}
          mate={mate}
          phase={signIn ? empty.phase : null}
          standUpSince={empty.standUpSince}
          standUpFailure={signIn ? empty.standUpFailure : undefined}
          signIn={signIn ? empty.signIn : null}
          offer={offer}
          runtimes={empty.runtimes}
          signInStanding={signIn ? empty.signInStanding : null}
          agentReady={empty.agentReady}
          unknown={signIn ? empty.unknown : null}
          addedBy={signIn ? empty.addedBy : undefined}
        />
      ) : undefined}
    </ConversationOpeningStage>
  );
}
