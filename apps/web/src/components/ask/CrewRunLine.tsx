/**
 * A crew run a Mate's card started, as one line in its conversation: the crew's faces, the run's
 * title and the Board task it is for, as the card said them, where it stands now
 * (`crewRunLineState`) and Open crew run, the Crew tab at that run. It
 * stands where the card stood once Start was pressed, and moves nothing as its state changes. Once
 * the run's report arrived, its words are the report's verdict, and they unfold, in place under
 * the line, where the run's pieces are now (`CrewReportGroups`).
 */
import type { ThreadId } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { useHoldReading } from "../chat/runCardContext";
import { Dot } from "../ui/dot";
import { InlineButton } from "../ui/button";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  CREW_RUN_TONE,
  CrewFaces,
  CrewFold,
  type CrewReportFace,
  CrewReportGroups,
  crewReportSaysMore,
} from "./CrewReport";
import type { CrewRunLineState } from "./crewRunLine.logic";

/** A crewmate's face on the line: at work while its turn runs. */
export interface CrewRunLineFace {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
  readonly working: boolean;
}

export function CrewRunLine({
  title,
  faces,
  state,
  forTask,
  onOpen,
  onOpenChat,
  onStop,
}: {
  readonly title: string;
  /** The Board task its run is for, in the card's words ("For “…”"); `null` for none. */
  readonly forTask?: string | null;
  /** Each crewmate's face, and the chat its name opens in the ended run's groups. */
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly state: CrewRunLineState;
  /** The Crew tab, at this run; absent where there is none to open. */
  readonly onOpen?: (() => void) | undefined;
  /** A crewmate's chat, by its name in the ended run's groups; absent where there is none to open. */
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
  /** Ends a start that waits past its bound (`state.stop`); absent where the reader may not. */
  readonly onStop?: ((runId: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const hold = useHoldReading("crew-run");
  const end = state.end !== undefined && crewReportSaysMore(state.end) ? state.end : null;
  return (
    // It stands in an answer, on the words' edge: the crew's faces lead it as a voice's face
    // leads its line, so it reads as the crew's row among the speakers'. What it unfolds stands
    // on its title's edge, under it.
    <div className="flex min-w-0 gap-x-2" data-crew-run-line={state.tone}>
      <span className="flex h-8 shrink-0 items-center">
        <CrewFaces faces={faces} />
      </span>
      <div className="grid min-w-0 flex-1">
        <Text
          className="flex min-h-8 min-w-0 items-center gap-2.5"
          render={<div />}
          variant="remark"
        >
          {/* Its title and the task it is for share half the line; cut, both whole on hover. */}
          <Tooltip>
            <TooltipTrigger render={<span className="max-w-1/2 shrink-0 truncate" />}>
              <span className="font-medium text-foreground">{title}</span>
              {forTask == null ? null : ` · ${forTask}`}
            </TooltipTrigger>
            <TooltipPopup className="max-w-sm" side="top">
              {forTask == null ? title : `${title} · ${forTask}`}
            </TooltipPopup>
          </Tooltip>
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <Dot pulse={state.tone === "working"} tone={CREW_RUN_TONE[state.tone]} />
            {end === null ? (
              // A crewmate's question can run long: the whole of it on hover, where it is cut.
              <Tooltip>
                <TooltipTrigger render={<span className="min-w-0 truncate" />}>
                  {state.words}
                </TooltipTrigger>
                <TooltipPopup className="max-w-sm" side="top">
                  {state.words}
                </TooltipPopup>
              </Tooltip>
            ) : (
              <InlineButton
                aria-expanded={open}
                onClick={() => {
                  hold(!open);
                  setOpen(!open);
                }}
                tone="muted"
              >
                {state.words}
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn(
                    "transition-[rotate] duration-200 ease-out-strong motion-reduce:transition-none",
                    open && "rotate-180",
                  )}
                />
              </InlineButton>
            )}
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
        </Text>
        {end === null ? null : (
          <CrewFold open={open}>
            <div className="pt-1.5 pb-2">
              <CrewReportGroups branches end={end} faces={faces} onOpenChat={onOpenChat} />
            </div>
          </CrewFold>
        )}
      </div>
    </div>
  );
}
