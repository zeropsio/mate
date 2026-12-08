/**
 * A work sheet's facts under its stops, in words (`SheetFacts`), a task's sheet and a change's
 * alike: one line that wraps where the sheet is narrow, its facts a gap apart. Who holds it, its
 * face or its crew's before the name, which opens its conversation where it has one; its change's
 * tag in the phase ink its sheet's line lights; its pull request, out to GitHub; who put its task, by their mark.
 */
import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";
import { ArrowUpRightIcon } from "lucide-react";

import { GitHubIcon } from "../../Icons";
import { Badge } from "../../ui/badge";
import { InlineButton } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { PutMark } from "../board/TaskLine";
import type { SheetFacts } from "../board/taskLife.logic";
import { TAKEN_TASK_PRESSES } from "../projectAutomation/taskBoard.logic";
import { MateFace } from "../primitives";
import type { ReviewFaceProps } from "./ZeropsReviewSurface";
import { useSheetPhaseInk, WorkSheetCrewFaces } from "./WorkSheet";

export function WorkSheetFacts({
  facts,
  face,
  crew,
  onOpen,
}: {
  readonly facts: SheetFacts;
  /** Its Mate's face, in the mood the reader's menu draws it; a neutral face where none is known. */
  readonly face: ReviewFaceProps | undefined;
  readonly crew: ProcessCrew | undefined;
  /** Opens its conversation in place (`SheetFacts.holder.opens`). */
  readonly onOpen?: ((route: string) => void) | undefined;
}) {
  const { holder, pullRequest, put } = facts;
  const ink = useSheetPhaseInk();
  const opens = onOpen === undefined ? null : (holder?.opens ?? null);
  const mark =
    holder?.kind === "crew" && crew !== undefined ? (
      <WorkSheetCrewFaces crew={crew} />
    ) : (
      <MateFace
        shape={face?.shape}
        size={20}
        state={face?.state ?? "idle"}
        tint={face?.tint ?? "slate"}
      />
    );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-line leading-5">
      {holder === null ? null : opens === null || onOpen === undefined ? (
        <span className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
          {mark}
          {holder.words}
        </span>
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <InlineButton
                onClick={(event) => {
                  // A modified press opens it where the browser would; a plain one, in place.
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
                    return;
                  event.preventDefault();
                  onOpen(opens);
                }}
                render={<a href={opens} />}
                tone="plain"
              />
            }
          >
            <span className="me-1 flex">{mark}</span>
            {holder.words}
          </TooltipTrigger>
          <TooltipPopup>{TAKEN_TASK_PRESSES.conversation}</TooltipPopup>
        </Tooltip>
      )}
      {facts.change === null ? null : (
        <Badge>
          <span className={ink}>{facts.change}</span>
        </Badge>
      )}
      {pullRequest === null ? null : (
        <InlineButton
          render={<a href={pullRequest.href} rel="noreferrer" target="_blank" />}
          tone="plain"
        >
          <GitHubIcon aria-hidden="true" className="me-0.5" />
          {pullRequest.label}
          <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
      )}
      {put === null ? null : (
        <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          <span className="flex size-4 shrink-0">
            <PutMark putBy={{ kind: "origin", origin: put.origin }} />
          </span>
          {put.words}
        </span>
      )}
    </div>
  );
}
