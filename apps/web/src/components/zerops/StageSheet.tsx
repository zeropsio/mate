/**
 * The *Add a Stage* sheet, in Put it live's anatomy (`WorkCardSheet`, `ProcessLine`): the
 * project over its title, its name, source, rule and who can open it, what it starts with, the
 * reader's step with its one press, the Stage set up with the parts it makes, then what HQ found where it refused and what it
 * costs (`addStage.logic.ts`). Why the press waits stands right under it, said once. The same
 * steps stand from the press to done.
 */
import type {
  AddStageProcess,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { useState, type ReactNode, type Ref } from "react";

import type { StageSheetModel } from "~/zerops/addStage.logic";

import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";
import { ProcessLine, StepPress } from "./process/ProcessLine";
import { ProjectTrail } from "./PutLiveSheet";
import { HqProblems } from "./review/HqProblems";
import { WorkCardSheet } from "./review/WorkSheet";
import { ZeropsOperationEndDialog } from "./ZeropsOperationEnd";

export function StageSheet({
  model,
  project,
  form,
  process,
  reader,
  findings,
  onEnd,
  onPress,
  access,
  ownMate,
  onGit,
  onProject,
  onClose,
  headingRef,
  limit,
}: {
  readonly model: StageSheetModel;
  readonly project: string;
  /** Its name, source and rule (`StageDraftForm`), over its steps. */
  readonly form?: ReactNode;
  /** Its steps from the press to done (`processSteps`' `add-stage`). */
  readonly process: AddStageProcess;
  readonly reader: ProcessReader;
  /** What HQ found where it refused the start: its setup files can't make the Stage. */
  readonly findings?: Parameters<typeof HqProblems>[0]["problems"];
  /** The End HQ offers of a set-up that waits for its maker (`model.end`), once confirmed. */
  readonly onEnd?: (() => void) | undefined;
  /** The press on the reader's step (`model.press`). */
  readonly onPress: () => void;
  /** *Who can open it* (`StageAccessCard`), under the form. */
  readonly access?: ReactNode;
  /** *Give it its own Mate* (`StageOwnMateField`), under *Who can open it*. */
  readonly ownMate?: ReactNode;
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
  const yours =
    press === undefined && !end ? null : (
      <>
        {press === undefined ? null : (
          <StepPress
            onPress={press.held || press.sent === true || limit != null ? undefined : onPress}
            press={{
              act: press.act === "ask-to-fix" ? "ask-to-fix" : "release",
              label: press.label,
              look: "primary",
              disabled: press.sent === true || limit != null,
            }}
          />
        )}
        {end ? (
          <StepPress
            onPress={() => setEnding(true)}
            press={{ act: "end", label: "End", look: "danger" }}
          />
        ) : null}
      </>
    );
  const said = model.hold ?? model.refused;
  // Why the press waits stands under it, where the eye goes when it does not answer; with no press
  // of the reader's, under the steps.
  const atPress = said !== undefined && (press !== undefined || end);
  const sayPress =
    said === undefined ? null : (
      <Text render={<p />} role="status" variant="remark">
        {said}
      </Text>
    );
  return (
    <WorkCardSheet
      card={
        <div className="grid min-w-0 gap-4">
          <Text render={<p />} variant="remark">
            {stage.line}
          </Text>
          {form}
          {access}
          {ownMate}
          {model.gitOnly === true && onGit !== undefined ? (
            <Button className="-ms-2 justify-self-start" onClick={onGit} size="sm" variant="link">
              Add it as a Git branch…
            </Button>
          ) : null}
          {stage.starts === undefined ? null : (
            <Text render={<p />} variant="remark">
              {stage.starts}
            </Text>
          )}
          <ProcessLine
            process={process}
            reader={reader}
            under={
              atPress
                ? {
                    [press === undefined || press.act === "continue" ? "yours" : "add-stage"]:
                      sayPress,
                  }
                : undefined
            }
            writing={press?.held === true}
            yours={yours}
          />
        </div>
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
