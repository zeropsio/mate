/**
 * Adding a place, Stage or Production, as one act: its row in *Production and stage*, the dialog
 * its press opens (what the place is, what it creates, what it costs, who sees it, its options
 * folded; Put it live's two ways), and the row while it is being created, which opens its steps. The steps themselves and
 * the removal dialogs are the shipped ones: `design-put-live.html?sheet=running`,
 * `design-stages.html?state=remove-open`.
 */

import { Card } from "~/components/ui/card";
import { DialogPopup } from "~/components/ui/dialog";
import { Text } from "~/components/ui/text";
import { PlaceSheetDialog } from "~/components/zerops/PlaceSheetHost";
import { ProductionRowView } from "~/components/zerops/ProductionRow";
import { PutLiveConfirm, StageConfirm } from "~/components/zerops/place/PlaceConfirms";
import { PutLiveElsewhere } from "~/components/zerops/PutLiveSheet";
import { FirstStageSeat } from "~/components/zerops/place/StageMissing";
import {
  StageAccessCard,
  StageDraftForm,
  StageOwnMateField,
} from "~/components/zerops/stage/StageForm";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";

import { HarnessAccess } from "./accessFixtures";
import states from "./add-place.states";
import { defineFlow } from "./mount";
import {
  LIVE_CHANGES,
  LIVE_CREATES,
  LIVE_SHAPES,
  LIVE_SLOTS,
  LIVE_UNMERGED_SETUP,
  LIVE_VIEW,
} from "./add-place.fixtures";
import { ADD_STAGE_MODEL, NAME_TAKEN_FACTS, NEW_DRAFT, NEW_FACTS } from "./stages.fixtures";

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

function StageDialog({ state }: { readonly state: State }) {
  const model =
    state === "stage-refused"
      ? {
          ...ADD_STAGE_MODEL,
          refused: "Another setup of Almanac is still running. Try again once it ends.",
        }
      : ADD_STAGE_MODEL;
  return (
    <StageConfirm
      access={
        <StageAccessCard
          access={<HarnessAccess chips label="Who can open it" onChange={noop} />}
          app="Almanac"
          opened={false}
        />
      }
      facts={state === "stage-name-taken" ? NAME_TAKEN_FACTS : NEW_FACTS}
      form={<StageDraftForm draft={NEW_DRAFT} named={false} onDraft={noop} problem={undefined} />}
      name={{
        value: NEW_DRAFT.name,
        onChange: noop,
        problem:
          state === "stage-name-taken" ? `This project already has ${NEW_DRAFT.name}.` : undefined,
      }}
      limit={
        state === "stage-limit" ? (
          <CreditForecastLine forecast={{ projects: 2, limit: 2 }} organizationId="org-harness" />
        ) : undefined
      }
      model={model}
      onCancel={noop}
      onDetails={state === "stage-failed" ? noop : undefined}
      onPress={noop}
      optionsOpen={state === "stage-options"}
      ownMate={<StageOwnMateField checked={false} onChange={noop} />}
      project="Almanac"
      sending={state === "stage-sending"}
    />
  );
}

/** Put it live, its second way picked: something else deploys it, or Mate pushes to a repository. */
/** An empty address is no address, which is fine; anything typed is taken as it is. */
const addressOf = (typed: string) =>
  ({ kind: "ok", address: typed.trim() === "" ? null : typed.trim() }) as const;
const OUTSIDE = { editable: true, press: { kind: "idle" }, save: noop, reset: noop } as const;

function LiveDialog({ state }: { readonly state: State }) {
  if (state === "live-elsewhere")
    return (
      <PutLiveElsewhere
        addressOf={addressOf}
        onBack={noop}
        onClose={noop}
        onContinue={noop}
        outside={OUTSIDE}
        project="Almanac"
        repositories={[]}
      />
    );
  const unmerged = state === "live-unmerged";
  const shape = state === "live-confirm" || unmerged ? undefined : "small";
  const view =
    state === "live-failed"
      ? LIVE_VIEW.failed
      : unmerged
        ? LIVE_VIEW.unmerged
        : shape === undefined
          ? LIVE_VIEW.unpicked
          : LIVE_VIEW.picked;
  return (
    <PutLiveConfirm
      changes={unmerged ? [] : LIVE_CHANGES}
      creates={unmerged ? undefined : LIVE_CREATES}
      onCancel={noop}
      onDetails={state === "live-failed" ? noop : undefined}
      onElsewhere={noop}
      onPress={noop}
      onShape={noop}
      project="Almanac"
      sending={state === "live-sending"}
      shape={shape}
      setupMissing={unmerged ? LIVE_UNMERGED_SETUP : undefined}
      shapes={unmerged ? undefined : LIVE_SHAPES}
      view={view}
      zeropsName="almanac-production"
    />
  );
}

const DIALOG: Partial<Record<State, "stage" | "live">> = {
  "stage-confirm": "stage",
  "stage-options": "stage",
  "stage-name-taken": "stage",
  "stage-sending": "stage",
  "stage-refused": "stage",
  "stage-limit": "stage",
  "stage-failed": "stage",
  "live-confirm": "live",
  "live-picked": "live",
  "live-unmerged": "live",
  "live-elsewhere": "live",
  "live-sending": "live",
  "live-failed": "live",
};

function AddPlaceAt({ state }: { readonly state: State }) {
  const dialog = DIALOG[state];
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
