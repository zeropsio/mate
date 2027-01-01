/**
 * Several Stages per project, drawn with the app's own components over fixture data: each Stage
 * its own Zerops project with its own source (the merged code or a branch) and its own rule (Every
 * merge or Only by hand), as HQ carries it on navigation (`stage`). A Mate's main preview is a service in
 * the Mate's own project and is never called a Stage here.
 */

import type { ProjectPress } from "@t3tools/client-runtime/data";
import { HqEnvironmentId } from "@t3tools/contracts";

import { AppSidebarLayout } from "~/components/AppSidebarLayout";
import { PageRows } from "~/components/settingsNext/pageRows";
import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";
import { DialogPopup } from "~/components/ui/dialog";
import { PlaceSheetDialog } from "~/components/zerops/PlaceSheetHost";
import { FirstStageSeat } from "~/components/zerops/place/StageMissing";
import { HiddenPlaceRow } from "~/components/zerops/project/HiddenPlaceRow";
import { StopLine } from "~/components/zerops/project/ProjectPageBody";
import { StageConfirm } from "~/components/zerops/place/StageConfirm";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import { StageDraftForm, StageOwnMateField } from "~/components/zerops/stage/StageForm";
import { StageRemovalView } from "~/components/zerops/stage/StageRemoval";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";
import type { StageDraft } from "~/zerops/stage.logic";

import { HarnessAccess } from "./accessFixtures";
import states from "./stages.states";
import { defineFlow, type EvidenceFixture } from "./mount";
import type { ProjectHomeProps } from "./project-home.flow";
import { placeRowsFixtures } from "./project-places.fixtures";
import {
  projectHomeFixtures,
  projectHomeStageQueued,
  projectHomeStageRefused,
  projectHomeStages,
  projectHomeStageUpdated,
  projectHomeStagesCreating,
} from "./project-home.fixtures";
import {
  ADD_STAGE_MODEL,
  GIT_ONLY_MODEL,
  BRANCH_DRAFT,
  BRANCH_STAGE_MODEL,
  NEW_DRAFT,
  NEXT_DRAFT,
  OWN_MATE_DRAFT,
} from "./stages.fixtures";

const noop = () => undefined;

/**
 * The app's Add a Stage dialog, Options open with its form as a person filled it, as a further
 * Stage or a changed choice shows it; `access`, its *Who can open it* opened; `gitOnly`, where
 * only a Git branch can be a Stage.
 */
function AddStage({
  draft,
  access = false,
  gitOnly = false,
  limit = false,
}: {
  readonly draft: StageDraft;
  readonly access?: boolean;
  readonly gitOnly?: boolean;
  /** An organization Zerops has not verified, at its project limit: the line, and Add waits. */
  readonly limit?: boolean;
}) {
  const ofBranch = draft.source === "branch" && !draft.ownMate;
  const model = gitOnly ? GIT_ONLY_MODEL : ofBranch ? BRANCH_STAGE_MODEL : ADD_STAGE_MODEL;
  return (
    <PlaceSheetDialog onClose={noop} open>
      <DialogPopup showCloseButton={false}>
        <StageConfirm
          access={{
            names: <HarnessAccess label="Who can open it" names />,
            list: <HarnessAccess chips label="Who can open it" />,
            changed: false,
            opened: access,
          }}
          draft={draft}
          form={<StageDraftForm draft={draft} onDraft={noop} problem={undefined} />}
          limit={
            limit ? (
              <CreditForecastLine
                forecast={{ projects: 2, limit: 2 }}
                organizationId="org-harness"
              />
            ) : undefined
          }
          model={model}
          name={{ onChange: noop, problem: undefined, taken: false }}
          onCancel={noop}
          onGit={noop}
          onPress={noop}
          optionsOpen
          ownMate={<StageOwnMateField checked={draft.ownMate} onChange={noop} />}
          project="Almanac"
          sending={false}
          zeropsName={`Almanac - ${draft.name}`}
        />
      </DialogPopup>
    </PlaceSheetDialog>
  );
}

/**
 * The project page's Stage seat while the first Stage is being made, while the project's own change
 * holds it, or once its first deploy failed. Drawn alone, as the account's activity is no fixture.
 */
function StageSeatAt({ view }: { readonly view: SeatView }) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <Text render={<h2 />} variant="heading">
        Production and stage
      </Text>
      <Card>
        <div className="grid gap-1.5 px-4 py-3 max-sm:px-3">
          {view === "first-failed" ? (
            <StopLine
              environment={{
                id: HqEnvironmentId.make("almanac-stage"),
                name: "Stage",
                tier: "stage",
              }}
              firstDeploy={{
                kind: "unresolved",
                reason:
                  "It isn't known how this deploy ended. Check it in Platform, or run it again.",
              }}
              groupId="almanac"
              notice={null}
            />
          ) : (
            <FirstStageSeat
              adding={view === "first-setting-up"}
              press={SEAT_HELD[view] ?? { kind: "offered" }}
              name="Stage"
              onAdd={noop}
              onOpen={noop}
            />
          )}
        </div>
      </Card>
    </div>
  );
}

/** The project page's places for a person Zerops hides them from. */
function HiddenPlacesAt({ view }: { readonly view: HiddenView }) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <Text render={<h2 />} variant="heading">
        Production and stage
      </Text>
      <PageRows>
        {placeRowsFixtures[view].rows
          .filter(({ kind }) => kind !== "dev")
          .map((row) => (
            <HiddenPlaceRow
              key={row.id}
              requests={{ available: true, ask: noop, retry: noop, busy: new Set(), troubles: {} }}
              row={row}
            />
          ))}
      </PageRows>
    </div>
  );
}

/**
 * A Stage's *Remove* row at each moment: the row, its delete dialog asking the name, the dialog on
 * a Stage HQ adopted (its project stays), HQ removing it, or HQ refusing a Stage that
 * holds its own Mate.
 */
function StageRemovalAt({ at }: { readonly at: RemovalView }) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <StageRemovalView
        asking={at !== "remove" && at !== "removing"}
        failed={undefined}
        going={at === "removing"}
        press={{ kind: "offered" }}
        onAsk={noop}
        onCancel={noop}
        refused={at === "remove-refused" ? STAGE_HOLDS_ITS_MATE : undefined}
        remove={noop}
        stage={{
          name: "Demo",
          project: "almanac-demo",
          deleteProject: at !== "remove-keeps",
          ...(at === "remove-own-mate" ? { mate: "Rhea" } : {}),
        }}
        sending={false}
      />
    </div>
  );
}

/** HQ's `mate_inside` refusal, in the words `hq/refusals.ts` gives it. */
const STAGE_HOLDS_ITS_MATE =
  "This Stage holds its own Mate, so it isn't removed on its own. Delete that Mate and the Stage goes with it.";

type RemovalView =
  | "remove"
  | "remove-open"
  | "remove-keeps"
  | "removing"
  | "remove-refused"
  | "remove-own-mate";
const REMOVAL_VIEWS: ReadonlyArray<string> = [
  "remove",
  "remove-open",
  "remove-keeps",
  "removing",
  "remove-refused",
  "remove-own-mate",
] satisfies ReadonlyArray<RemovalView>;
const isRemoval = (view: View): view is RemovalView => REMOVAL_VIEWS.includes(view);

type SeatView = "first-setting-up" | "first-held-rename" | "first-held-delete" | "first-failed";
const SEAT_HELD: Partial<Record<SeatView, ProjectPress>> = {
  "first-held-rename": {
    kind: "held",
    why: "Renaming the project is under way on Shop. Add a Stage once it ends.",
  },
  "first-held-delete": {
    kind: "held",
    why: "Deleting the project is under way on Shop. Add a Stage once it ends.",
  },
};
const isSeat = (view: View): view is SeatView => view.startsWith("first-");

type HiddenView = "hidden" | "hiddenFailed";
const isHidden = (view: View): view is HiddenView => view.startsWith("hidden");

type View =
  | HiddenView
  | RemovalView
  | SeatView
  | "project"
  | "project-none"
  | "add"
  | "add-next"
  | "add-branch"
  | "add-own-mate"
  | "add-access"
  | "add-git"
  | "add-limit"
  | "settings"
  | "places"
  | "creating"
  | "creating-places"
  | "creating-page"
  | "update-held"
  | "update-refused"
  | "update-waits"
  | "update-left"
  | "deploy-queued"
  | "not-added"
  | "not-added-changed"
  | "not-added-reader";

type StagesProps = ProjectHomeProps & { readonly view: View };

/** The app as it runs: its menu at the left, the project page or a Stage's place page beside it. */
function StagesInApp({ view, ...home }: StagesProps) {
  if (isRemoval(view)) return <StageRemovalAt at={view} />;
  if (isHidden(view)) return <HiddenPlacesAt view={view} />;
  if (isSeat(view)) return <StageSeatAt view={view} />;
  return (
    <AppSidebarLayout>
      <ZeropsReviewProvider>
        <SettingsNext {...home} />
      </ZeropsReviewProvider>
      {view === "add" ? <AddStage draft={NEW_DRAFT} /> : null}
      {view === "add-next" ? <AddStage draft={NEXT_DRAFT} /> : null}
      {view === "add-branch" ? <AddStage draft={BRANCH_DRAFT} /> : null}
      {view === "add-own-mate" ? <AddStage draft={OWN_MATE_DRAFT} /> : null}
      {view === "add-access" ? <AddStage access draft={NEXT_DRAFT} /> : null}
      {view === "add-git" ? <AddStage draft={NEXT_DRAFT} gitOnly /> : null}
      {view === "add-limit" ? <AddStage draft={NEW_DRAFT} limit /> : null}
    </AppSidebarLayout>
  );
}

const at = (
  view: View,
  fixture: typeof projectHomeStages,
  search: ProjectHomeProps["search"] = fixture.props.search,
): EvidenceFixture<StagesProps> => ({
  ...fixture,
  props: { ...fixture.props, search, view },
});

/** Demo's own place page. */
const DEMO = { tab: "places", place: "almanac-demo" } as const;

export default defineFlow<(typeof states.states)[number], StagesProps>(states, {
  view: StagesInApp,
  frame: "page",
  states: {
    project: at("project", projectHomeStages),
    "project-none": at("project-none", projectHomeFixtures["names-mate"]),
    "first-setting-up": at("first-setting-up", projectHomeFixtures["names-mate"]),
    "first-held-rename": at("first-held-rename", projectHomeFixtures["names-mate"]),
    "first-held-delete": at("first-held-delete", projectHomeFixtures["names-mate"]),
    "first-failed": at("first-failed", projectHomeFixtures["names-mate"]),
    hidden: at("hidden", projectHomeFixtures["names-mate"]),
    hiddenFailed: at("hiddenFailed", projectHomeFixtures["names-mate"]),
    add: at("add", projectHomeFixtures["names-mate"]),
    "add-next": at("add-next", projectHomeStages),
    "add-branch": at("add-branch", projectHomeStages),
    "add-own-mate": at("add-own-mate", projectHomeStages),
    "add-access": at("add-access", projectHomeStages),
    "add-git": at("add-git", projectHomeStages),
    "add-limit": at("add-limit", projectHomeFixtures["names-mate"]),
    settings: at("settings", projectHomeStages, DEMO),
    "update-held": at("update-held", projectHomeStageRefused.held),
    "update-refused": at("update-refused", projectHomeStageRefused.same),
    "update-waits": at("update-waits", projectHomeStageUpdated.waits),
    "update-left": at("update-left", projectHomeStageUpdated.left),
    "deploy-queued": at("deploy-queued", projectHomeStageQueued, DEMO),
    "not-added": at("not-added", projectHomeStageRefused.same, DEMO),
    "not-added-changed": at("not-added-changed", projectHomeStageRefused.changed, DEMO),
    "not-added-reader": at("not-added-reader", projectHomeStageRefused.reader, DEMO),
    remove: at("remove", projectHomeStages),
    "remove-open": at("remove-open", projectHomeStages),
    "remove-keeps": at("remove-keeps", projectHomeStages),
    removing: at("removing", projectHomeStages),
    "remove-refused": at("remove-refused", projectHomeStages),
    "remove-own-mate": at("remove-own-mate", projectHomeStages),
    creating: at("creating", projectHomeStagesCreating),
    "creating-page": at("creating-page", projectHomeStagesCreating, {
      tab: "places",
      place: "almanac-beta",
    }),
  },
});
