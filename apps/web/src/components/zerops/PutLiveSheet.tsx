import { releaseEndedWords } from "@t3tools/client-runtime/zerops";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { useId } from "react";

import {
  putLiveCreatesLine,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";

import { ProcessSteps } from "./primitives/ProcessSteps";
import { PutLiveRow, type PutLiveRunActions } from "./ProductionRun";
import { Failure } from "../ui/failure";

import { Button } from "../ui/button";
import { RadioGroup, RadioRow } from "../ui/radio-group";
import { Skeleton } from "../ui/skeleton";

const STOP_TITLE = "text-body font-medium text-foreground text-pretty";
const STOP_LINE = "text-body leading-4.5 text-muted-foreground text-pretty";
/** Who production is for, asked in its stop: its question over the kit's RadioRows. */
const ASK = "mt-2.5 grid gap-2.5";
const ASK_TITLE = "text-body font-medium leading-4.5 text-foreground";

/** Production's proposal and its run in the first production step. */
export function PutLiveBody({
  fix,
  model,
  onSetUpYourself,
  onShape,
  run,
}: {
  readonly fix?: { readonly name: string; readonly press: () => void } | undefined;
  readonly model: PutLiveSheetModel;
  readonly onSetUpYourself?: (() => void) | undefined;
  readonly onShape: (shape: ProductionShape) => void;
  readonly run?:
    | {
        readonly state: PutLiveRun;
        readonly project: string;
        readonly actions: PutLiveRunActions;
      }
    | undefined;
}) {
  const asked = useId();
  const { where } = model;
  switch (run?.state.kind) {
    case "pending":
    case "going": {
      const step = run.state.kind === "going" ? run.state.step : undefined;
      return (
        <ProcessSteps
          aria-label="Production steps"
          density="compact"
          steps={[
            {
              id: "production",
              label: "Making production",
              state: step === 1 ? "running" : step === 2 ? "done" : "queued",
              stateLabel: step === 1 ? "Running" : step === 2 ? "Done" : "Waiting",
            },
            {
              id: "release",
              label: "Releasing",
              state: step === 2 ? "running" : "queued",
              stateLabel: step === 2 ? "Running" : "Waiting",
            },
          ]}
        />
      );
    }
    case "stopped":
      return <PutLiveRow {...run.actions} project={run.project} standing={run.state.standing} />;
    case "ended":
      return run.state.event.outcome === "failed" ? (
        <div className="space-y-2">
          <Failure cause={releaseEndedWords(run.state.event)} role="alert" size="line" />
          {fix !== undefined ? (
            <Button onClick={fix.press} size="sm">
              Ask {fix.name} to fix it
            </Button>
          ) : run.actions.onReview === undefined ? null : (
            <Button onClick={run.actions.onReview} size="sm" variant="secondary">
              Review release
            </Button>
          )}
        </div>
      ) : null;
  }
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex items-start justify-between gap-3">
        <p className={STOP_TITLE}>{where.name}</p>
        {onSetUpYourself === undefined ? null : (
          <Button
            aria-label="Set up production yourself…"
            className="-me-2 shrink-0"
            onClick={onSetUpYourself}
            size="xs"
            variant="link"
          >
            Set up yourself…
          </Button>
        )}
      </div>
      <p className={STOP_LINE}>{where.line}</p>
      {where.creates === undefined ? (
        // The setup files, still read: the line's room held.
        <p aria-hidden="true" className={STOP_LINE}>
          <Skeleton className="my-0.75 h-3 w-56" shape="pill" />
        </p>
      ) : where.creates.length === 0 ? null : (
        <>
          <p className={STOP_LINE}>{putLiveCreatesLine(where.creates)}</p>
          <p className={STOP_LINE}>
            It opens first on a Zerops address. Your own domain comes right after it’s live, or any
            time later.
          </p>
        </>
      )}
      {where.shapes === undefined ? (
        // Who it is for, still read: both answers' room held.
        <div aria-hidden="true" className={ASK}>
          <p className={ASK_TITLE}>Who is it for?</p>
          <Skeleton className="h-23.5" shape="card" />
          <Skeleton className="mt-0.5 h-32.5" shape="card" />
        </div>
      ) : where.shapes.length === 0 ? null : (
        <div className={ASK}>
          <p className={ASK_TITLE} id={asked}>
            Who is it for?
          </p>
          <RadioGroup
            aria-labelledby={asked}
            disabled={model.busy === true}
            layout="list"
            onValueChange={(value) => {
              const chosen = where.shapes?.find((choice) => choice.shape === value);
              if (chosen !== undefined) onShape(chosen.shape);
            }}
            value={where.shape ?? null}
          >
            {where.shapes.map((choice) => (
              <RadioRow
                key={choice.shape}
                line={
                  <span className="flex flex-col">
                    <span>{choice.line}</span>
                    <span className="tabular-nums">{choice.meta}</span>
                  </span>
                }
                lineWraps
                title={choice.title}
                value={choice.shape}
              />
            ))}
          </RadioGroup>
        </div>
      )}
    </div>
  );
}
