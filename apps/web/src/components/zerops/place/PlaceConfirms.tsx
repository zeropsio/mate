/**
 * The two confirms of adding a place, each `AddPlaceDialog` with its own facts: *Add a Stage*
 * (its name, changed where it stands; what it shows, who opens it, what it creates and costs; its
 * source, rule, who can open it and its own Mate under Options) and *Put it live* (first its two ways, Mate creating it on Zerops or
 * already live elsewhere; then who it is for, the one question with no default; what goes out,
 * what it creates and costs).
 * Drawn the same by the app's sheet host and by the design pages.
 */
import type { ReactNode, Ref } from "react";
import { oneOrMany } from "@t3tools/shared/listWords";

import { ChevronDownIcon } from "lucide-react";

import {
  ADD_STAGE_WORDS,
  PLACE_STOPPED_WORDS,
  placeCreates,
  PUT_LIVE_WORDS,
  type AddPlaceFactWords,
} from "~/zerops/addPlace.logic";
import type { StageSheetModel } from "~/zerops/addStage.logic";
import type { PutLiveService, PutLiveSheetView, PutLiveShapeChoice } from "~/zerops/putLive.logic";

import { InlineButton } from "../../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import { Text } from "../../ui/text";
import { PutLiveShapeTiles, PutLiveWays } from "../PutLiveSheet";
import { HqProblems } from "../review/HqProblems";
import { StageFormBare } from "../stage/StageForm";
import { ReleaseChangeRows } from "../review/ZeropsReleaseReview";
import type { ReviewReleaseRow } from "../review/ZeropsReviewSurface";
import { AddPlaceDialog, type AddPlaceFact } from "./AddPlaceDialog";
import { NameFact } from "./NameFact";

type Problems = Parameters<typeof HqProblems>[0]["problems"];

/** Beside the press, once a run stopped: that it did, and its steps a press away. */
function stoppedSaid(onDetails: (() => void) | undefined) {
  if (onDetails === undefined) return undefined;
  return {
    words: (
      <>
        {PLACE_STOPPED_WORDS.line}{" "}
        <InlineButton onClick={onDetails}>{PLACE_STOPPED_WORDS.details}</InlineButton>
      </>
    ),
  };
}

export function StageConfirm({
  project,
  model,
  name,
  facts,
  sending,
  form,
  access,
  ownMate,
  onGit,
  findings,
  limit,
  optionsOpen,
  onDetails,
  onPress,
  onCancel,
  headingRef,
}: {
  readonly project: string;
  /** The sheet as HQ's answers stand (`stageSheetNow`): its press, why it waits or was refused. */
  readonly model: StageSheetModel;
  /** Its name, first among the facts and changed where it stands (`NameFact`). */
  readonly name: {
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly problem: string | undefined;
    readonly disabled?: boolean | undefined;
  };
  readonly facts: ReadonlyArray<AddPlaceFactWords>;
  readonly sending: boolean;
  /** Under Options: its source and rule (`StageDraftForm`), who can open it, its own Mate. */
  readonly form: ReactNode;
  readonly access: ReactNode;
  readonly ownMate: ReactNode;
  /** The Git form, where only a Git branch can be a Stage here (`model.gitOnly`). */
  readonly onGit?: (() => void) | undefined;
  readonly findings?: Problems;
  /** Zerops' project limit (`CreditForecastLine`): while it stands the press waits. */
  readonly limit?: ReactNode;
  readonly optionsOpen?: boolean | undefined;
  /** A stopped set-up's steps, where the last one stopped. */
  readonly onDetails?: (() => void) | undefined;
  readonly onPress: () => void;
  readonly onCancel: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  const { press } = model;
  const limited = limit !== undefined && limit !== null;
  const said =
    model.refused !== undefined
      ? { words: model.refused, refused: true }
      : model.hold !== undefined
        ? { words: model.hold }
        : limited
          ? { words: ADD_STAGE_WORDS.limitHold }
          : stoppedSaid(onDetails);
  return (
    <AddPlaceDialog
      facts={[
        {
          label: "Name",
          value: (
            <NameFact
              disabled={sending || name.disabled}
              label="Name"
              onChange={name.onChange}
              problem={name.problem}
              value={name.value}
            />
          ),
        },
        ...facts,
      ]}
      headingRef={headingRef}
      line={ADD_STAGE_WORDS.line}
      onCancel={onCancel}
      onPress={onPress}
      options={
        <StageFormBare>
          {form}
          {access}
          {ownMate}
        </StageFormBare>
      }
      optionsOpen={optionsOpen}
      press={{
        label: press?.label ?? ADD_STAGE_WORDS.press,
        working: press?.act === "add" ? ADD_STAGE_WORDS.working : (press?.label ?? ""),
        sending,
        // A name the field says no to holds the press with it.
        held: press === undefined || press.held || limited || name.problem !== undefined,
      }}
      said={said}
      title={ADD_STAGE_WORDS.title(project)}
      under={
        <>
          <HqProblems asked={press?.act === "ask-to-fix"} problems={findings} />
          {limit}
          {model.gitOnly === true && onGit !== undefined ? (
            <InlineButton className="justify-self-start" onClick={onGit}>
              Add it as a Git branch…
            </InlineButton>
          ) : null}
        </>
      }
    />
  );
}

/** What goes out, folded to its count: its changes open under it. */
function GoesOut({ changes }: { readonly changes: ReadonlyArray<ReviewReleaseRow> }) {
  const count = `${changes.length} ${oneOrMany(changes.length, "change", "changes")}`;
  return (
    <Collapsible>
      <CollapsibleTrigger render={<InlineButton tone="plain" />}>
        {count}
        <ChevronDownIcon
          aria-hidden="true"
          className="size-3 transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="pt-2">
          <ReleaseChangeRows rows={changes} />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

export function PutLiveConfirm({
  project,
  view,
  shapes,
  shape,
  onShape,
  changes,
  zeropsName,
  creates,
  setupMissing,
  findings,
  sending,
  onElsewhere,
  onDetails,
  onPress,
  onCancel,
  headingRef,
}: {
  readonly project: string;
  readonly view: PutLiveSheetView;
  readonly shapes: ReadonlyArray<PutLiveShapeChoice> | undefined;
  readonly shape: PutLiveShapeChoice["shape"] | undefined;
  readonly onShape: (shape: PutLiveShapeChoice["shape"]) => void;
  /** What goes out with its first release; `undefined` while HQ's offer is read. */
  readonly changes: ReadonlyArray<ReviewReleaseRow> | undefined;
  readonly zeropsName: string | undefined;
  readonly creates: ReadonlyArray<PutLiveService> | undefined;
  /**
   * Why main gives no setup file to read who it is for, what it creates and costs from
   * (`putLiveSetupWords`: nothing merged, or unreadable); `undefined` where it is read or being read.
   */
  readonly setupMissing: string | undefined;
  readonly findings?: Problems;
  readonly sending: boolean;
  /** The second way picked: the same dialog, already live elsewhere (`PutLiveElsewhere`). */
  readonly onElsewhere: () => void;
  readonly onDetails?: (() => void) | undefined;
  readonly onPress: () => void;
  readonly onCancel: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  const { press } = view;
  const chosen = shapes?.find((choice) => choice.shape === shape);
  // No setup file to read them from: no question, and Creates says why it names nothing.
  const unknown = setupMissing;
  const asks = unknown === undefined && (shapes === undefined || shapes.length > 0);
  const facts: ReadonlyArray<AddPlaceFact> = [
    {
      label: "Goes out",
      value:
        changes === undefined ? undefined : changes.length === 0 ? (
          "Nothing yet"
        ) : (
          <GoesOut changes={changes} />
        ),
    },
    { label: "Creates", value: unknown ?? placeCreates(zeropsName, creates) },
    ...(asks
      ? [
          {
            label: "Costs",
            value:
              shapes === undefined
                ? undefined
                : chosen === undefined
                  ? PUT_LIVE_WORDS.costsUnchosen
                  : chosen.figures,
          },
        ]
      : []),
  ];
  const waitsForShape =
    press?.act === "put-live" && asks && shapes !== undefined && shape === undefined;
  const said =
    view.hold !== undefined
      ? { words: view.hold }
      : waitsForShape
        ? { words: PUT_LIVE_WORDS.choose }
        : stoppedSaid(onDetails);
  return (
    <AddPlaceDialog
      ask={
        view.elsewhere || asks ? (
          <>
            {view.elsewhere ? (
              <PutLiveWays
                disabled={sending}
                onWay={(way) => {
                  if (way === "elsewhere") onElsewhere();
                }}
                way="zerops"
              />
            ) : null}
            {asks ? (
              <div className="grid gap-2">
                <Text render={<p />} variant="heading">
                  Who is it for?
                </Text>
                <PutLiveShapeTiles
                  disabled={sending || !view.shapeOpen}
                  onShape={onShape}
                  shape={shape}
                  shapes={shapes}
                />
              </div>
            ) : null}
          </>
        ) : undefined
      }
      facts={facts}
      headingRef={headingRef}
      line={PUT_LIVE_WORDS.line}
      onCancel={onCancel}
      onPress={onPress}
      press={{
        label: press?.label ?? PUT_LIVE_WORDS.press,
        working:
          press === undefined || press.act === "put-live"
            ? PUT_LIVE_WORDS.working
            : press.act === "check-again"
              ? "Checking…"
              : press.label,
        sending,
        held: press === undefined || press.held,
      }}
      said={said}
      title={PUT_LIVE_WORDS.title(project)}
      under={
        <>
          {view.note === undefined ? null : (
            <Text render={<p />} variant="note">
              {view.note}
            </Text>
          )}
          <HqProblems asked={press?.act === "ask-to-fix"} problems={findings} />
        </>
      }
    />
  );
}
