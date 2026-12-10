/**
 * A work sheet's facts under its stops, in words (`SheetFacts`), a task's sheet and a change's
 * alike: a box of facts, each label beside its value. Asked by: who put its task, by their mark.
 * Mate: who holds it, its face or its crew's before the name, which opens its conversation where
 * it has one. Change: its change's tag and its pull request, out to GitHub.
 */
import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";
import { ArrowUpRightIcon } from "lucide-react";

import { GitHubIcon } from "../../Icons";
import { Badge } from "../../ui/badge";
import { InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Fact, Facts } from "../../ui/facts";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { PutMark } from "../board/TaskLine";
import type { SheetFacts } from "../board/taskLife.logic";
import { TAKEN_TASK_PRESSES } from "../projectAutomation/taskBoard.logic";
import { MateFace } from "../primitives";
import type { ReviewFaceProps } from "./ZeropsReviewSurface";
import { WorkSheetCrewFaces } from "./WorkSheet";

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
  const asker = put === null ? null : (put.origin.putBy ?? put.origin.words);
  if (holder === null && facts.change === null && pullRequest === null && asker === null)
    return null;
  return (
    <Card className="w-full" size="sm" variant="inset">
      <Facts>
        {put === null || asker === null ? null : (
          <Fact label="Asked by">
            {/* Where it came from in full (whose chat it was put from) on hover. */}
            <Tooltip>
              <TooltipTrigger render={<span className="flex min-w-0 items-center gap-1.5" />}>
                <span className="flex size-4 shrink-0">
                  <PutMark putBy={{ kind: "origin", origin: put.origin }} />
                </span>
                {asker}
              </TooltipTrigger>
              <TooltipPopup>{put.words}</TooltipPopup>
            </Tooltip>
          </Fact>
        )}
        {holder === null ? null : (
          <Fact label={holder.kind === "crew" ? "Crew" : "Mate"}>
            {opens === null || onOpen === undefined ? (
              <span className="flex min-w-0 items-center gap-1.5">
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
          </Fact>
        )}
        {facts.change === null && pullRequest === null ? null : (
          <Fact label="Change">
            <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {facts.change === null ? null : <Badge>{facts.change}</Badge>}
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
            </span>
          </Fact>
        )}
      </Facts>
    </Card>
  );
}
