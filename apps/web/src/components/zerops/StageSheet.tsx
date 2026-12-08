/**
 * The *Add a Stage* sheet, one content of the place sheet (`PlaceSheet`): the Stage, what it creates
 * and what it costs, the way to set it up yourself, and one button (`addStage.logic.ts`).
 */
import { FlaskConicalIcon } from "lucide-react";

import type { StageSheetModel } from "~/zerops/addStage.logic";

import { Skeleton } from "../ui/skeleton";
import { PlaceCreates, PlaceSheet, PlaceStop, PlaceStopHead, STOP_LINE } from "./PlaceSheet";

export function StageSheet({
  model,
  onAdd,
  onSetUpYourself,
}: {
  readonly model: StageSheetModel;
  readonly onAdd: () => void;
  /** The project's own form for a Stage: its name, an agent in it, or a branch of their Git. */
  readonly onSetUpYourself?: (() => void) | undefined;
}) {
  const { stage } = model;
  return (
    <PlaceSheet
      button={model.button}
      description="What a Stage creates, and what it costs."
      held={model.hold !== undefined}
      onPress={onAdd}
      pressing={model.busy === true}
      status={model.hold ?? model.refused}
      surface="add-stage-sheet"
      title={model.title}
    >
      <PlaceStop icon={<FlaskConicalIcon />} label="Stage" n={1}>
        <PlaceStopHead
          name="Stage"
          setUpYourself={
            onSetUpYourself === undefined
              ? undefined
              : { label: "Set up the Stage yourself…", onPress: onSetUpYourself }
          }
        />
        <p className={STOP_LINE}>{stage.line}</p>
        <PlaceCreates creates={stage.creates} />
        {stage.costs === undefined ? (
          // What it costs, still read: the line's room held.
          <p aria-hidden="true" className={STOP_LINE}>
            <Skeleton className="my-0.75 h-3 w-44" shape="pill" />
          </p>
        ) : stage.costs === "" ? null : (
          <p className={`${STOP_LINE} tabular-nums`}>{stage.costs}</p>
        )}
      </PlaceStop>
    </PlaceSheet>
  );
}
