import type { TimestampFormat } from "@t3tools/contracts/settings";
import { Link } from "@tanstack/react-router";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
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
  readonly activity?: ZeropsAgentActivity | undefined;
  readonly timestampFormat?: TimestampFormat | undefined;
  readonly refusal?: string | undefined;
  readonly arrivalView?: MateEmptyComing | null;
  /** The question takes the waiting film's place before the route hands over. */
  readonly showQuestion?: boolean;
}

/** The Mate page's stage stays visible through every step of opening its conversation. */
export function MatePageConversationStage({
  opening,
  name,
  mate,
  empty,
  offer,
  onRetry,
  focusOnArrival,
  activity,
  timestampFormat,
  refusal,
  arrivalView,
  showQuestion,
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

  const signIn = opening.kind === "needs-sign-in";
  return (
    <ConversationOpeningStage
      name={name}
      mate={mate}
      ready={false}
      activity={activity}
      timestampFormat={timestampFormat}
      refusal={refusal}
    >
      {signIn || arrivalView != null || showQuestion === true ? (
        <MateEmptyStateView
          coming={arrivalView ?? null}
          focusOnArrival={focusOnArrival ?? false}
          mate={mate}
          phase={signIn ? empty.phase : null}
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
