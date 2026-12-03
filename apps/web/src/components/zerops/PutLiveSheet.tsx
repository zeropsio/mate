/**
 * The *Put it live* sheet (G7): one route on the release plan's card — what goes live, then where.
 * The change by its title and what it brings by name (the review reads it whole), with the way to
 * its code; production, what it gets, and the way to set it up yourself; stage left for later, and
 * one button. It asks nothing it already knows: production's name, its recipe and its first
 * version are decided, and HQ releases to production once it made it (`putLive.logic.ts`). The
 * press approves the services it names: HQ stops at the release's review for anything else.
 * What it cannot know it asks, once: who production is for — nothing picked for the person, the
 * button waiting for the answer.
 */
import { releaseEndedWords } from "@t3tools/client-runtime/zerops";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { GitMergeIcon, GlobeIcon } from "lucide-react";
import { useId, useRef } from "react";

import {
  putLiveDisabled,
  type PutLiveRun,
  type PutLiveService,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";

import { ProcessSteps } from "./primitives/ProcessSteps";
import { PutLiveRow, type PutLiveRunActions } from "./ProductionRun";
import { Failure } from "../ui/failure";

import { Button } from "../ui/button";
import { RadioGroup, RadioRow } from "../ui/radio-group";
import { Skeleton } from "../ui/skeleton";
import { StepNumber } from "../ui/step-number";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";

/**
 * The route: what goes live, then where, on the release plan's card and marks; its rows wrap, a
 * change's title being the person's words. From one stop's mark a line runs to the next one's.
 */
const STOP =
  "relative grid grid-cols-[24px_minmax(0,1fr)] gap-x-4 px-4 py-3.5 not-last:after:absolute not-last:after:top-10.25 not-last:after:-bottom-1.75 not-last:after:left-6.75 not-last:after:w-0.5 not-last:after:rounded-full not-last:after:bg-foreground/12";
const STOP_TITLE = "text-body font-medium text-foreground text-pretty";
const STOP_LINE = "text-body leading-4.5 text-muted-foreground text-pretty";
/** Who production is for, asked in its stop: its question over the kit's RadioRows. */
const ASK = "mt-2.5 grid gap-2.5";
const ASK_TITLE = "text-body font-medium leading-4.5 text-foreground";

const LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

/** "Bun 1.4, PostgreSQL 18 and Object storage · billed by Zerops". */
function createsLine(services: ReadonlyArray<PutLiveService>) {
  const counts = new Map<string, number>();
  for (const { kind } of services) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const kinds = Array.from(counts, ([kind, count]) => (count === 1 ? kind : `${count} × ${kind}`));
  return `${LIST.format(kinds)} · billed by Zerops`;
}

export function PutLiveSheet({
  model,
  onPutLive,
  onSeeCode,
  onSetUpYourself,
  onShape,
}: {
  readonly model: PutLiveSheetModel;
  readonly onPutLive: () => void;
  /** The person's answer to who production is for. */
  readonly onShape: (shape: ProductionShape) => void;
  /** Opens the change's review, where its code is read. */
  readonly onSeeCode: (() => void) | undefined;
  /**
   * The project's own form for production, for what this sheet decides for the person: its name,
   * an agent in it, or a branch of their Git repository instead of a Zerops project.
   */
  readonly onSetUpYourself?: (() => void) | undefined;
}) {
  const press = useRef<HTMLButtonElement>(null);
  const { what } = model;
  return (
    <DialogPopup
      className="max-w-md"
      data-zerops-surface="put-live-sheet"
      // Its one button, never the quiet ways out beside the words.
      initialFocus={press}
    >
      <DialogHeader>
        <DialogTitle>{model.title}</DialogTitle>
        <DialogDescription className="sr-only">
          What goes live, and where it goes.
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <Card variant="inset">
          <div className="py-0.5">
            <List className="grid" render={<ol />} rule="inset">
              <li aria-label="What goes live" className={STOP}>
                <StepNumber className="-mt-px" icon={<GitMergeIcon />} n={1} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  {what === undefined ? (
                    // What is merged, still read: its title's room held, no words it takes back.
                    <p aria-hidden="true" className={STOP_TITLE}>
                      <Skeleton className="my-0.75 h-3 w-48" shape="pill" />
                    </p>
                  ) : (
                    <>
                      <p className={`${STOP_TITLE} line-clamp-2`}>{what.title}</p>
                      {what.lines.length === 0 ? null : (
                        <p className={`${STOP_LINE} line-clamp-2`}>{what.lines.join(" · ")}</p>
                      )}
                    </>
                  )}
                  {onSeeCode === undefined ? null : (
                    <Button
                      className="-ms-2 self-start"
                      onClick={onSeeCode}
                      size="xs"
                      variant="link"
                    >
                      See the code
                    </Button>
                  )}
                </div>
              </li>
              <li aria-label="Where" className={STOP}>
                <StepNumber className="-mt-px" icon={<GlobeIcon />} n={2} />
                <PutLiveBody model={model} onSetUpYourself={onSetUpYourself} onShape={onShape} />
              </li>
            </List>
          </div>
        </Card>
        {model.later === undefined ? null : (
          <Text render={<p />} variant="note">
            {model.later}
          </Text>
        )}
      </DialogPanel>
      <DialogFooter>
        {model.hold === undefined && model.refused === undefined ? null : (
          <Text className="me-auto self-center" render={<p />} variant="description" role="status">
            {model.hold ?? model.refused}
          </Text>
        )}
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button
          aria-busy={what === undefined || model.busy === true || undefined}
          disabled={putLiveDisabled(model)}
          onClick={onPutLive}
          ref={press}
        >
          {model.button}
        </Button>
      </DialogFooter>
    </DialogPopup>
  );
}

/** Production's proposal and its run, for the sheet and the step in Work. */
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
        <p className={STOP_LINE}>{createsLine(where.creates)}</p>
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
