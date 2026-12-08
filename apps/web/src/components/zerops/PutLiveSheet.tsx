/**
 * The *Put it live* sheet (G7), one content of the place sheet (`PlaceSheet`): what goes live, then
 * where. The change by its title and what it brings by name (the review reads it whole), with the
 * way to its code; production, what it gets, and the way to set it up yourself; stage left for
 * later, and one button. It asks nothing it already knows: production's name, its recipe and its
 * first version are decided, and HQ releases to production once it made it (`putLive.logic.ts`).
 * The press approves the services it names: HQ stops at the release's review for anything else.
 * What it cannot know it asks, once: who production is for — nothing picked for the person, the
 * button waiting for the answer. Where production already runs somewhere else, its Where says so
 * instead (*Already live elsewhere…*), leaving the sheet for that form.
 */
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { GitMergeIcon, GlobeIcon } from "lucide-react";
import { useId } from "react";

import type { PutLiveSheetModel } from "~/zerops/putLive.logic";

import { Button } from "../ui/button";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { Skeleton } from "../ui/skeleton";
import {
  PlaceCreates,
  PlaceSheet,
  PlaceStop,
  PlaceStopHead,
  STOP_LINE,
  STOP_TITLE,
} from "./PlaceSheet";
import { ALREADY_LIVE_ELSEWHERE } from "./project/OutsideProduction";

/** Who production is for, asked in its stop: its question over the kit's RadioCards. */
const ASK = "mt-2.5 grid gap-2.5";
const ASK_TITLE = "text-body font-medium leading-4.5 text-foreground";

export function PutLiveSheet({
  model,
  onPutLive,
  onSeeCode,
  onSetUpYourself,
  onAlreadyLive,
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
  /** The form that says production is deployed outside Mate, instead of putting it live here. */
  readonly onAlreadyLive?: (() => void) | undefined;
}) {
  const asked = useId();
  const { what, where } = model;
  return (
    <PlaceSheet
      button={model.button}
      description="What goes live, and where it goes."
      held={model.hold !== undefined}
      note={model.later}
      onPress={onPutLive}
      pressing={what === undefined || model.busy === true}
      status={model.hold ?? model.refused}
      surface="put-live-sheet"
      title={model.title}
    >
      <PlaceStop icon={<GitMergeIcon />} label="What goes live" n={1}>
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
          <Button className="-ms-2 self-start" onClick={onSeeCode} size="xs" variant="link">
            See the code
          </Button>
        )}
      </PlaceStop>
      <PlaceStop icon={<GlobeIcon />} label="Where" n={2}>
        <PlaceStopHead
          name={where.name}
          setUpYourself={
            onSetUpYourself === undefined
              ? undefined
              : { label: "Set up production yourself…", onPress: onSetUpYourself }
          }
        />
        <p className={STOP_LINE}>{where.line}</p>
        <PlaceCreates creates={where.creates} />
        {onAlreadyLive === undefined ? null : (
          <Button className="-ms-2 self-start" onClick={onAlreadyLive} size="xs" variant="link">
            {ALREADY_LIVE_ELSEWHERE}…
          </Button>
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
              onValueChange={(value) => {
                const chosen = where.shapes?.find((choice) => choice.shape === value);
                if (chosen !== undefined) onShape(chosen.shape);
              }}
              value={where.shape ?? null}
            >
              {where.shapes.map((choice) => (
                <RadioCard key={choice.shape} title={choice.title} value={choice.shape}>
                  <span>{choice.line}</span>
                  <span className="mt-0.5 tabular-nums">{choice.meta}</span>
                </RadioCard>
              ))}
            </RadioGroup>
          </div>
        )}
      </PlaceStop>
    </PlaceSheet>
  );
}
