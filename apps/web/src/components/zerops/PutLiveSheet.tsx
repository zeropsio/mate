/**
 * The *Put live* sheet, in the release sheet's anatomy (`WorkCardSheet`, `ProcessLine`): its
 * project over its title; who it is for, two tiles with their figures; the reader's step with the
 * press and the sheet's one other answer, *Already live elsewhere…*; then production set up and its
 * first release's steps (build, deploy, check, live), the same rows from ready to live — rings, a
 * spinner, ticks — and under the rule what goes out. Stopped, the step that stopped says why and
 * the press reads *Put live again* in its slot; live, the address stands where the press stood.
 */
import type {
  ProcessPress,
  ProcessReader,
  PutLiveProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { ChevronRightIcon } from "lucide-react";
import { useId, type ReactNode, type Ref } from "react";

import { ALREADY_LIVE_ELSEWHERE } from "~/zerops/placeSheet";
import type { PutLiveSheetView, PutLiveShapeChoice } from "~/zerops/putLive.logic";
import type { OperationPresses } from "~/zerops/useOperationPresses";

import { Button } from "../ui/button";
import { RadioGroup, RadioRow } from "../ui/radio-group";
import { Text } from "../ui/text";
import { HqProblems } from "./review/HqProblems";
import { OperationPressSaid, operationPressSays } from "./OperationPressSaid";
import { ProcessAsk, ProcessLine, StepPress } from "./process/ProcessLine";
import { ReleaseChangeRows, WhatGoesOut } from "./review/ZeropsReleaseReview";
import { WorkCardSheet } from "./review/WorkSheet";
import type { ReviewReleaseRow } from "./review/ZeropsReviewSurface";

/** Its project over its title, which opens the project's page. */
export function ProjectTrail({
  name,
  onOpen,
}: {
  readonly name: string;
  readonly onOpen: () => void;
}) {
  return (
    <Button onClick={onOpen} size="sm" variant="ghost-muted">
      {name}
      <ChevronRightIcon aria-hidden="true" />
    </Button>
  );
}

export function PutLiveSheet({
  project,
  view,
  process,
  reader,
  shapes,
  shape,
  changes,
  seat,
  foot,
  findings,
  onShape,
  onPress,
  stepPresses,
  onStepPress,
  onElsewhere,
  onProject,
  onClose,
  headingRef,
  waiting,
}: {
  readonly project: string;
  readonly view: PutLiveSheetView;
  /** Its steps from the press to live (`processSteps`' `put-live`). */
  readonly process: PutLiveProcess;
  readonly reader: ProcessReader;
  /** Who production may be for, from the setup files; `undefined` while they are read. */
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  /** What goes out with its first release; `undefined` while HQ's offer is read. */
  readonly changes: ReadonlyArray<ReviewReleaseRow> | undefined;
  /**
   * Under its title, where its release can be looked at (`ReleaseSeat`): Stage, or the missing
   * Stage, before it is live; Production once it is.
   */
  readonly seat?: ReactNode;
  /** Under the steps, past why the press waits: what a stop left, or its End. */
  readonly foot?: ReactNode;
  /** What HQ's review of the first release found, where it stops the release before set-up. */
  readonly findings?: Parameters<typeof HqProblems>[0]["problems"];
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  /** The press on the reader's step (`view.press`). */
  readonly onPress: () => void;
  /** Its release's failed step's way out (`failedDeployWayOut`), where it offers the reader one. */
  readonly stepPresses?: ReadonlyArray<ProcessPress> | undefined;
  readonly onStepPress?: ((press: ProcessPress) => void) | undefined;
  readonly onElsewhere: () => void;
  readonly onProject: () => void;
  readonly onClose: () => void;
  /** Its title, which takes the focus as the sheet opens, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  /**
   * The Continue and End of a run that waits for the reader (`useOperationPresses`): the
   * Continue's working word and hold, and what HQ said of either, under the reader's step.
   */
  readonly waiting?: OperationPresses | undefined;
}) {
  const asked = useId();
  const { press } = view;
  // The reader's Continue, on its way: its working word, held; what came of it, under their step.
  const continuing = press?.act === "continue" ? waiting?.continue : undefined;
  // Why a held press waits stands right under it, where the eye goes when it does not answer;
  // a hold with no press of the reader's stays under the steps. Said once, either way.
  const holdAtPress = press?.held === true && view.hold !== undefined;
  const yours =
    press === undefined ? (
      stepPresses === undefined || stepPresses.length === 0 ? null : (
        <>
          {stepPresses.map((each) => (
            <StepPress key={each.act} onPress={onStepPress} press={each} />
          ))}
        </>
      )
    ) : (
      <>
        <StepPress
          onPress={press.held ? undefined : onPress}
          press={{
            act:
              press.act === "ask-to-fix"
                ? "ask-to-fix"
                : press.act === "check-again"
                  ? "try-again"
                  : "release",
            label: continuing?.word ?? press.label,
            look: "primary",
            disabled: continuing?.held === true,
          }}
        />
        {view.elsewhere ? (
          <Button onClick={onElsewhere} size="sm" variant="link">
            {ALREADY_LIVE_ELSEWHERE}…
          </Button>
        ) : null}
      </>
    );
  // A reader HQ refuses has nothing to answer before a run: the ask stands only where it is
  // theirs to answer, or answered.
  const askShown =
    (shapes === undefined || shapes.length > 0) &&
    (view.shapeOpen || shape !== undefined || view.at !== "ready");
  return (
    <WorkCardSheet
      card={
        <div className="grid min-w-0 gap-4">
          <ProcessLine
            lead={
              askShown ? (
                <ProcessAsk
                  answered={shape !== undefined || !view.shapeOpen}
                  question="Who is it for?"
                >
                  <PutLiveShapeTiles
                    disabled={!view.shapeOpen}
                    id={asked}
                    onShape={onShape}
                    shape={shape}
                    shapes={shapes}
                  />
                </ProcessAsk>
              ) : null
            }
            process={process}
            reader={reader}
            writing={press?.held === true}
            under={
              !holdAtPress && press?.act === "continue" && operationPressSays(waiting)
                ? { yours: <OperationPressSaid presses={waiting} /> }
                : holdAtPress
                  ? {
                      "put-live": (
                        <Text render={<p />} role="status" variant="remark">
                          {view.hold}
                        </Text>
                      ),
                    }
                  : undefined
            }
            yours={yours}
          />
        </div>
      }
      foot={
        (view.hold === undefined || holdAtPress) &&
        foot === undefined &&
        findings === undefined ? undefined : (
          <>
            {/* What HQ's review of the first release found: the reader's step holds its ask. */}
            <HqProblems asked={view.press?.act === "ask-to-fix"} problems={findings} />
            {view.hold === undefined || holdAtPress ? null : (
              <Text render={<p />} role="status" variant="remark">
                {view.hold}
              </Text>
            )}
            {foot}
          </>
        )
      }
      headingRef={headingRef}
      onClose={onClose}
      sites={seat}
      title={view.title}
      trail={<ProjectTrail name={project} onOpen={onProject} />}
    >
      {changes === undefined || changes.length === 0 ? null : (
        <WhatGoesOut
          count={String(changes.length)}
          outcome={view.wentOut ? { kind: "released", at: undefined } : { kind: "offered" }}
        >
          <ReleaseChangeRows rows={changes} />
        </WhatGoesOut>
      )}
    </WorkCardSheet>
  );
}

/**
 * *Who is it for?*: one tile per answer the setup files give, with its figures; never picked for
 * the person. Both tiles' room is held while the files are read.
 */
export function PutLiveShapeTiles({
  shapes,
  shape,
  onShape,
  disabled,
  id,
}: {
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  readonly disabled?: boolean | undefined;
  readonly id?: string | undefined;
}) {
  if (shapes === undefined)
    // Both tiles' room, held empty while the setup files are read.
    return <span aria-hidden="true" className="block min-h-18" />;
  return (
    <RadioGroup
      aria-label="Who is it for?"
      disabled={disabled}
      id={id}
      className="-mx-3"
      layout="list"
      onValueChange={(value) => {
        const chosen = shapes.find((choice) => choice.shape === value);
        if (chosen !== undefined) onShape(chosen.shape);
      }}
      value={shape ?? null}
    >
      {shapes.map((choice) => (
        <RadioRow
          key={choice.shape}
          line={choice.figures}
          lineWraps
          meta={
            choice.from === undefined ? undefined : (
              <span className="tabular-nums text-foreground">
                from {formatUsd(choice.from)} / month
              </span>
            )
          }
          size="sm"
          title={choice.title}
          value={choice.shape}
        />
      ))}
    </RadioGroup>
  );
}
