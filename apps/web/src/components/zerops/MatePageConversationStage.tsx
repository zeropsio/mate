import { DoorButton } from "~/components/ui/opens";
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
  /** The page holds the conversation already: its opening skips the waiting pose. */
  readonly held?: boolean;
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
  held = false,
}: MatePageConversationStageProps) {
  const projects = (
    <DoorButton render={<Link to="/zerops" />} size="md">
      Go to projects
    </DoorButton>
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
      readPending={!held}
      activity={activity}
      timestampFormat={timestampFormat}
      refusal={refusal}
    >
      {signIn || arrivalView != null ? (
        <MateEmptyStateView
          coming={arrivalView ?? null}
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
