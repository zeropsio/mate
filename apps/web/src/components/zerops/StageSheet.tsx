/**
 * The *Add a Stage* sheet, in Put live's anatomy (`WorkCardSheet`, `ProcessLine`): the
 * project over its title, its name, source, rule and who can open it, what it starts with, the
 * reader's step with its one press, the Stage set up with the parts it makes, then what HQ found where it refused and what it
 * costs (`addStage.logic.ts`). Why the press waits stands right under it, said once. The same
 * steps stand from the press to done.
 */
import type {
  AddStageProcess,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode, type Ref } from "react";

import type { SetupReread, StageSheetModel } from "~/zerops/addStage.logic";
import type { OperationPresses } from "~/zerops/useOperationPresses";

import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";
import { SetupRereadPress } from "./place/AddPlaceDialog";
import { ProcessLine, StepPress } from "./process/ProcessLine";
import { HqProblems } from "./review/HqProblems";
import { OperationPressSaid, operationPressSays } from "./OperationPressSaid";
import { WorkCardSheet } from "./review/WorkSheet";
import { WorkSheetNow } from "./review/workSheetDock";
import { ZeropsOperationEndDialog } from "./ZeropsOperationEnd";

/** Its project over its title, which opens the project's page. */
function ProjectTrail({ name, onOpen }: { readonly name: string; readonly onOpen: () => void }) {
  return (
    <Button onClick={onOpen} size="sm" variant="ghost-muted">
      {name}
      <ChevronRightIcon aria-hidden="true" />
    </Button>
  );
}

export function StageSheet({
  model,
  project,
  process,
  reader,
  findings,
  onEnd,
  onPress,
  onGit,
  onProject,
  onClose,
  headingRef,
  limit,
  reread,
  waiting,
}: {
  readonly model: StageSheetModel;
  /** Reads the setup files again, where they could not be read (`setupReread`). */
  readonly reread?: SetupReread | undefined;
  /**
   * The Continue and End of a set-up that waits for the reader (`useOperationPresses`): their
   * working words and hold, and what HQ said of either, under the reader's step.
   */
  readonly waiting?: OperationPresses | undefined;
  readonly project: string;
  /** Its steps from the press to done (`processSteps`' `add-stage`). */
  readonly process: AddStageProcess;
  readonly reader: ProcessReader;
  /** What HQ found where it refused the start: its setup files can't make the Stage. */
  readonly findings?: Parameters<typeof HqProblems>[0]["problems"];
  /** The End HQ offers of a set-up that waits for its maker (`model.end`), once confirmed. */
  readonly onEnd?: (() => void) | undefined;
  /** The press on the reader's step (`model.press`). */
  readonly onPress: () => void;
  /** The Git form, where only a Git branch can be a Stage here (`model.gitOnly`). */
  readonly onGit?: (() => void) | undefined;
  readonly onProject: () => void;
  readonly onClose: () => void;
  /** Its title, which takes the focus as the sheet opens, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /**
   * The line on Zerops' project limit (`CreditForecastLine`): the new Stage is a Zerops project of
   * the organization, so while the line stands Add a Stage waits.
   */
  readonly limit?: ReactNode;
}) {
  const { press, stage } = model;
  const [ending, setEnding] = useState(false);
  const end = model.end === true && onEnd !== undefined;
  const continuing = press?.act === "continue" ? waiting?.continue : undefined;
  const yours =
    press === undefined && !end ? null : (
      <>
        {press === undefined ? null : (
          <StepPress
            onPress={press.held || press.sent === true || limit != null ? undefined : onPress}
            press={{
              act: press.act === "ask-to-fix" ? "ask-to-fix" : "release",
              label: continuing?.word ?? press.label,
              look: "primary",
              disabled: press.sent === true || limit != null || continuing?.held === true,
            }}
          />
        )}
        {end ? (
          <StepPress
            onPress={() => setEnding(true)}
            press={{
              act: "end",
              label: waiting?.end?.word ?? "End",
              look: "danger",
              disabled: waiting?.end?.held === true,
            }}
          />
        ) : null}
      </>
    );
  const said = model.hold ?? model.refused;
  // Why the press waits stands under it, where the eye goes when it does not answer; with no press
  // of the reader's, under the steps.
  const atPress = said !== undefined && (press !== undefined || end);
  // What the reader's Continue or End came to: HQ's refusal, or how long it waits on HQ.
  const waitSays = (continuing !== undefined || end) && operationPressSays(waiting);
  const sayPress =
    said === undefined ? null : (
      <Text render={<p />} role="status" variant="remark">
        {said}
        <SetupRereadPress again={reread} />
      </Text>
    );
  return (
    <WorkCardSheet
      card={
        <WorkSheetNow>
          {model.gitOnly === true && onGit !== undefined ? (
            <Button className="-ms-2 justify-self-start" onClick={onGit} size="sm" variant="link">
              Add it as a Git branch…
            </Button>
          ) : null}
          <ProcessLine
            process={process}
            reader={reader}
            under={
              atPress || waitSays
                ? {
                    [press === undefined || press.act === "continue" ? "yours" : "add-stage"]: (
                      <>
                        {atPress ? sayPress : null}
                        {waitSays ? <OperationPressSaid presses={waiting} /> : null}
                      </>
                    ),
                  }
                : undefined
            }
            writing={press?.held === true}
            yours={yours}
          />
        </WorkSheetNow>
      }
      foot={
        <>
          <HqProblems asked={press?.act === "ask-to-fix"} problems={findings} />
          {stage.costs === undefined ? (
            // What it costs, still read: the line's room held.
            <p aria-hidden="true">
              <Skeleton className="my-0.75 h-3 w-44" shape="pill" />
            </p>
          ) : stage.costs === "" ? null : (
            <Text className="tabular-nums" render={<p />} variant="remark">
              {stage.costs}
            </Text>
          )}
          {limit}
          {atPress ? null : sayPress}
          {end ? (
            <ZeropsOperationEndDialog
              kind="environment"
              name={project}
              onEnd={onEnd}
              onOpenChange={setEnding}
              open={ending}
            />
          ) : null}
        </>
      }
      headingRef={headingRef}
      onClose={onClose}
      title={model.title}
      trail={<ProjectTrail name={project} onOpen={onProject} />}
    />
  );
}
