/**
 * A crew run a Mate's card started, as one line in its conversation: the crew's faces, the run's
 * title, where it stands now (`crewRunLineState`) and Open crew run, the Crew tab at that run. It
 * stands where the card stood once Start was pressed, and moves nothing as its state changes.
 */
import type { MateTintId } from "@t3tools/shared/brand";

import { Dot, type DotTone } from "../ui/dot";
import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewFaces } from "./CrewReport";
import type { CrewRunLineState } from "./crewRunLine.logic";

/** A crewmate's face on the line: at work while its turn runs. */
export interface CrewRunLineFace {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
  readonly working: boolean;
}

const TONE: Readonly<Record<CrewRunLineState["tone"], DotTone>> = {
  working: "success",
  waiting: "warning",
  failed: "danger",
  quiet: "neutral",
};

export function CrewRunLine({
  title,
  faces,
  state,
  onOpen,
  onStop,
}: {
  readonly title: string;
  readonly faces: ReadonlyArray<CrewRunLineFace>;
  readonly state: CrewRunLineState;
  /** The Crew tab, at this run; absent where there is none to open. */
  readonly onOpen?: (() => void) | undefined;
  /** Ends a start that waits past its bound (`state.stop`); absent where the reader may not. */
  readonly onStop?: ((runId: string) => void) | undefined;
}) {
  return (
    // It stands in an answer, on the words' edge: the crew's faces lead it as a voice's face
    // leads its line, so it reads as the crew's row among the speakers'.
    <Text
      className="flex min-h-8 min-w-0 items-center gap-x-2"
      render={<div />}
      variant="remark"
      data-crew-run-line={state.tone}
    >
      <CrewFaces faces={faces} />
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="max-w-1/2 shrink-0 truncate font-medium text-foreground">{title}</span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <Dot pulse={state.tone === "working"} tone={TONE[state.tone]} />
          {/* A crewmate's question can run long: the whole of it on hover, where it is cut. */}
          <Tooltip>
            <TooltipTrigger render={<span className="min-w-0 truncate" />}>
              {state.words}
            </TooltipTrigger>
            <TooltipPopup className="max-w-sm" side="top">
              {state.words}
            </TooltipPopup>
          </Tooltip>
        </span>
        {state.stop === undefined || onStop === undefined ? null : (
          <span className="shrink-0">
            <InlineButton onClick={() => onStop(state.stop!)}>Stop</InlineButton>
          </span>
        )}
        {onOpen === undefined ? null : (
          <span className="shrink-0">
            <InlineButton onClick={onOpen}>Open crew run</InlineButton>
          </span>
        )}
      </span>
    </Text>
  );
}
