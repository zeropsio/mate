/**
 * Adding a place, Stage or Production, as one act: its row in *Production and stage*, the dialog
 * its press opens in one pattern (Fable 12-20: its way, the one ask, what the press makes, a notice
 * only where the way on is elsewhere, *More options* for the Stage; the footer says once why the
 * press waits), and the row while it is being created, which opens its steps. The steps themselves
 * and the removal dialogs are the shipped ones: `design-put-live.html?sheet=running`,
 * `design-stages.html?state=remove-open`.
 */
import { Card } from "~/components/ui/card";
import { DialogPopup } from "~/components/ui/dialog";
import { Text } from "~/components/ui/text";
import { PlaceSheetDialog } from "~/components/zerops/PlaceSheetHost";
import { ProductionRowView } from "~/components/zerops/ProductionRow";
import { PutLiveConfirm } from "~/components/zerops/place/PutLiveConfirm";
import { StageConfirm } from "~/components/zerops/place/StageConfirm";
import { FirstStageSeat } from "~/components/zerops/place/StageMissing";
import { StageDraftForm, StageOwnMateField } from "~/components/zerops/stage/StageForm";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";
import type { PutLiveWay } from "~/zerops/addPlace.logic";
import type { StageSheetModel } from "~/zerops/addStage.logic";
import type { StageDraft } from "~/zerops/stage.logic";

import { HarnessAccess } from "./accessFixtures";
import states from "./add-place.states";
import { defineFlow } from "./mount";
import {
  lacksPart,
  STAGE_HOLDS_SAID,
  STAGE_PROBLEMS,
  LIVE_CHANGES,
  LIVE_CREATES,
  LIVE_REPOS,
  LIVE_SHAPES,
  LIVE_SLOTS,
  LIVE_VIEW,
} from "./add-place.fixtures";
import { ADD_STAGE_MODEL, BRANCH_DRAFT, NEW_DRAFT } from "./stages.fixtures";

const noop = () => undefined;

type State = (typeof states.states)[number]["id"];

const slotOf = (state: State) =>
  state === "live-creating"
    ? LIVE_SLOTS.creating
    : state === "live-failed"
      ? LIVE_SLOTS.failed
      : LIVE_SLOTS.offer;

/** *Production and stage* as the project page draws it, each place one row. */
function Rows({ state }: { readonly state: State }) {
  return (
    <div className="grid gap-3">
      <Text render={<h2 />} variant="heading">
        Production and stage
      </Text>
      <Card>
        <div className="grid divide-y">
          <div className="px-4 py-3 max-sm:px-3">
            <ProductionRowView
              density="page"
              onContinue={undefined}
              onOpen={noop}
              onReview={noop}
              slot={slotOf(state)}
            />
          </div>
          <div className="px-4 py-3 max-sm:px-3">
            <FirstStageSeat
              adding={state === "stage-creating"}
              name="Stage"
              onAdd={noop}
              onOpen={noop}
            />
          </div>
        </div>
      </Card>
    </div>
  );
}

const held = (hold: string): StageSheetModel => ({
  ...ADD_STAGE_MODEL,
  press: { act: "add", label: "Add a Stage", held: true },
  hold,
});

/** The sheet as HQ's answers stand in each Stage state. */
function stageModelOf(state: State): StageSheetModel {
  switch (state) {
    case "stage-reading":
      return { ...held(STAGE_HOLDS_SAID.reading), stage: { creates: undefined, costs: undefined } };
    case "stage-other-creating":
      return held(STAGE_HOLDS_SAID.otherStage);
    case "stage-other-change":
      return held(STAGE_HOLDS_SAID.otherSetup);
    case "stage-setup-missing":
      return held(STAGE_HOLDS_SAID.setupMissing);
    case "stage-unreadable":
      return held(STAGE_HOLDS_SAID.unreadable);
    case "stage-findings":
      return {
        ...ADD_STAGE_MODEL,
        press: { act: "ask-to-fix", label: "Ask Lark to fix it", held: false },
      };
    case "stage-git-only":
      return { ...held("A Stage can be added here only as a Git branch."), gitOnly: true };
    case "stage-refused":
      return {
        ...ADD_STAGE_MODEL,
        refused: "Another setup of Almanac is still running. Try again once it ends.",
      };
    default:
      return ADD_STAGE_MODEL;
  }
}

/** The draft each Stage state opens with; the harness answers as it is typed. */
const draftOf = (state: State): StageDraft =>
  state === "stage-name-taken"
    ? { ...NEW_DRAFT, name: "Production" }
    : state === "stage-name-empty"
      ? { ...NEW_DRAFT, name: "" }
      : state === "stage-options"
        ? { ...BRANCH_DRAFT, ownMate: true }
        : state === "stage-branch"
          ? { ...NEW_DRAFT, source: "branch", branch: "" }
          : NEW_DRAFT;

function StageDialog({ state }: { readonly state: State }) {
  const draft = draftOf(state);
  const model = stageModelOf(state);
  const taken = state === "stage-name-taken";
  const problem = STAGE_PROBLEMS[state];
  const at = state === "stage-branch" ? "branch" : problem === undefined ? undefined : "name";
  const sending = state === "stage-sending";
  return (
    <StageConfirm
      access={{
        names: <HarnessAccess label="Who can open it" names onChange={noop} />,
        list: <HarnessAccess chips label="Who can open it" onChange={noop} />,
        changed: false,
        opened: state === "stage-access",
      }}
      branchProblem={at === "branch"}
      draft={draft}
      findings={
        state === "stage-findings" ? lacksPart("stage", "3 — Stage/import.yaml") : undefined
      }
      form={<StageDraftForm disabled={sending} draft={draft} onDraft={noop} problem={problem} />}
      limit={
        state === "stage-limit" ? (
          <CreditForecastLine forecast={{ projects: 2, limit: 2 }} organizationId="org-harness" />
        ) : undefined
      }
      model={model}
      name={{
        onChange: noop,
        problem: at === "name" ? problem : undefined,
        taken,
        disabled: sending,
      }}
      onCancel={noop}
      onDetails={state === "stage-failed" ? noop : undefined}
      onGit={state === "stage-git-only" ? noop : undefined}
      onPress={noop}
      optionsOpen={state === "stage-options"}
      ownMate={<StageOwnMateField checked={draft.ownMate} disabled={sending} onChange={noop} />}
      project="Almanac"
      sending={sending}
      zeropsName={
        state === "stage-reading" || taken || draft.name.trim() === ""
          ? undefined
          : `Almanac - ${draft.name.trim()}`
      }
    />
  );
}

/** An empty address is no address, which is fine; anything typed is taken as it is. */
const addressOf = (typed: string) =>
  ({ kind: "ok", address: typed.trim() === "" ? null : typed.trim() }) as const;
const OUTSIDE = { editable: true, press: { kind: "idle" }, save: noop, reset: noop } as const;

const LIVE_VIEWS: Partial<Record<State, (typeof LIVE_VIEW)[keyof typeof LIVE_VIEW]>> = {
  "live-failed": LIVE_VIEW.failed,
  "live-unmerged": LIVE_VIEW.unmerged,
  "live-unmerged-alone": { ...LIVE_VIEW.unmerged, elsewhere: false },
  "live-setup-missing": LIVE_VIEW.setupMissing,
  "live-checking": LIVE_VIEW.checking,
  "live-moved": LIVE_VIEW.moved,
  "live-other-change": LIVE_VIEW.otherSetup,
  "live-findings": LIVE_VIEW.findings,
};

const WAYS: Partial<Record<State, PutLiveWay>> = {
  "live-way-repository": "repository",
  "live-way-outside": "outside",
};

function LiveDialog({ state }: { readonly state: State }) {
  const way = WAYS[state];
  const nothingMerged = state === "live-unmerged" || state === "live-unmerged-alone";
  const setupMissing = state === "live-setup-missing";
  const shape =
    nothingMerged || setupMissing ? undefined : state === "live-customers" ? "available" : "small";
  const base = LIVE_VIEWS[state] ?? LIVE_VIEW.unpicked;
  const view = base === LIVE_VIEW.unpicked && shape !== undefined ? LIVE_VIEW.picked : base;
  const bare = nothingMerged || setupMissing;
  return (
    <PutLiveConfirm
      changes={bare ? [] : LIVE_CHANGES}
      creates={bare ? undefined : LIVE_CREATES}
      elsewhere={{
        addressOf,
        outside: OUTSIDE,
        repositories: state === "live-unmerged-alone" ? undefined : LIVE_REPOS,
      }}
      findings={
        state === "live-findings"
          ? lacksPart("production", "4 — Small Production/import.yaml")
          : undefined
      }
      nothingMerged={nothingMerged}
      onCancel={noop}
      onContinue={noop}
      onDetails={state === "live-failed" ? noop : undefined}
      onPress={noop}
      onSaved={noop}
      onShape={noop}
      onWay={noop}
      project="Almanac"
      sending={state === "live-sending"}
      setupMissing={setupMissing}
      shape={shape}
      shapes={bare ? undefined : LIVE_SHAPES}
      view={view}
      way={way}
      zeropsName="Almanac"
    />
  );
}

const dialogOf = (state: State): "stage" | "live" | undefined =>
  state === "rows" || state === "stage-creating" || state === "live-creating"
    ? undefined
    : state.startsWith("stage-")
      ? "stage"
      : "live";

function AddPlaceAt({ state }: { readonly state: State }) {
  const dialog = dialogOf(state);
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <Rows state={state} />
      <PlaceSheetDialog onClose={noop} open={dialog !== undefined}>
        <DialogPopup initialFocus={false} key={state} showCloseButton={false}>
          {dialog === "stage" ? <StageDialog state={state} /> : null}
          {dialog === "live" ? <LiveDialog state={state} /> : null}
        </DialogPopup>
      </PlaceSheetDialog>
    </div>
  );
}

type Props = { readonly state: State };

export default defineFlow<(typeof states.states)[number], Props>(states, {
  frame: "page",
  view: AddPlaceAt,
  states: Object.fromEntries(states.states.map(({ id }) => [id, { state: id }])) as Record<
    State,
    Props
  >,
});
