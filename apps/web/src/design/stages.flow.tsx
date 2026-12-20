/**
 * Several Stages per project, drawn with the app's own components over fixture data: each Stage
 * its own Zerops project with its own source (main or a branch) and its own rule (Every push or
 * Only manually), as HQ carries it on navigation (`stage`). A Mate's main preview is a service in
 * the Mate's own project and is never called a Stage here.
 */

import { AppSidebarLayout } from "~/components/AppSidebarLayout";
import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";
import { DialogPopup } from "~/components/ui/dialog";
import { PlaceSheetDialog } from "~/components/zerops/PlaceSheetHost";
import { StageSheet } from "~/components/zerops/StageSheet";
import { FirstStageSeat } from "~/components/zerops/place/StageMissing";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import {
  StageAccessCard,
  StageDraftForm,
  StageOwnMateField,
} from "~/components/zerops/stage/StageForm";
import { StageRemovalView } from "~/components/zerops/stage/StageRemoval";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";
import type { StageDraft } from "~/zerops/stage.logic";

import { HarnessAccess } from "./accessFixtures";
import states from "./stages.states";
import { defineFlow, type EvidenceFixture } from "./mount";
import type { ProjectHomeProps } from "./project-home.flow";
import {
  projectHomeFixtures,
  projectHomeStages,
  projectHomeStagesCreating,
} from "./project-home.fixtures";
import {
  ADD_STAGE_MODEL,
  ADD_STAGE_PROCESS,
  GIT_ONLY_MODEL,
  BRANCH_DRAFT,
  NEW_DRAFT,
  NEXT_DRAFT,
  OWN_MATE_DRAFT,
  STAGE_READER,
} from "./stages.fixtures";

const noop = () => undefined;

/**
 * The app's Add a Stage sheet, its form as a person filled it, as Options… or a further Stage opens
 * it; `access`, its *Who can open it* opened; `gitOnly`, where only a Git branch can be a Stage.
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
  return (
    <PlaceSheetDialog onClose={noop} open>
      <DialogPopup className="max-w-md" showCloseButton={false}>
        <StageSheet
          access={
            <StageAccessCard
              access={<HarnessAccess chips label="Who can open it" onChange={noop} />}
              app="Almanac"
              opened={access}
            />
          }
          form={<StageDraftForm draft={draft} onDraft={noop} problem={undefined} />}
          limit={
            limit ? (
              <CreditForecastLine
                forecast={{ projects: 2, limit: 2 }}
                organizationId="org-harness"
              />
            ) : undefined
          }
          model={gitOnly ? GIT_ONLY_MODEL : ADD_STAGE_MODEL}
          ownMate={<StageOwnMateField checked={draft.ownMate} onChange={noop} />}
          onClose={noop}
          onGit={noop}
          onPress={noop}
          onProject={noop}
          process={ADD_STAGE_PROCESS}
          project="Almanac"
          reader={STAGE_READER}
        />
      </DialogPopup>
    </PlaceSheetDialog>
  );
}

/**
 * The project page's Stage seat from a newcomer's press on: the press on its way to HQ, the Stage
 * being made (the app's own setting-up row), or HQ's refusal said under the press. Drawn alone, as
 * the account's creation activity is no fixture.
 */
function StageSeatAt({ at }: { readonly at: "sending" | "setting-up" | "refused" }) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <Text render={<h2 />} variant="heading">
        Production and stage
      </Text>
      <Card>
        <div className="grid gap-1.5 px-4 py-3 max-sm:px-3">
          <FirstStageSeat
            adding={at === "setting-up"}
            explain={{
              add: noop,
              reading: false,
              sending: at === "sending",
              refused:
                at === "refused"
                  ? "Another setup of Almanac is still running. Try again once it ends."
                  : undefined,
            }}
            name="Stage"
            onAdd={noop}
          />
        </div>
      </Card>
    </div>
  );
}

/**
 * A Stage's *Remove* row at each moment: the row, its delete dialog asking the name, the dialog on
 * a Stage HQ adopted (no name: its project stays), HQ removing it, or HQ refusing a Stage that
 * holds its own Mate.
 */
function StageRemovalAt({ at }: { readonly at: RemovalView }) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <StageRemovalView
        asking={at !== "remove" && at !== "removing" && at !== "remove-own-mate"}
        failed={undefined}
        going={at === "removing"}
        onAsk={noop}
        onCancel={noop}
        refused={at === "remove-refused" ? STAGE_HOLDS_ITS_MATE : undefined}
        remove={noop}
        stage={{ name: "Demo", project: "almanac-demo", deleteProject: at !== "remove-keeps" }}
        sending={false}
        {...(at === "remove-own-mate" ? { ownMate: { name: "Demo", onDelete: noop } } : {})}
      />
    </div>
  );
}

/** HQ's `mate_inside` refusal, as the HQ client says it. */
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

type View =
  | RemovalView
  | "first-sending"
  | "first-setting-up"
  | "first-refused"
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
  | "creating-page";

type StagesProps = ProjectHomeProps & { readonly view: View };

/** The app as it runs: its menu at the left, the project page or a Stage's place page beside it. */
function StagesInApp({ view, ...home }: StagesProps) {
  if (isRemoval(view)) return <StageRemovalAt at={view} />;
  if (view === "first-sending" || view === "first-setting-up" || view === "first-refused")
    return (
      <StageSeatAt
        at={
          view === "first-sending"
            ? "sending"
            : view === "first-setting-up"
              ? "setting-up"
              : "refused"
        }
      />
    );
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

export default defineFlow<(typeof states.states)[number], StagesProps>(states, {
  view: StagesInApp,
  frame: "page",
  states: {
    project: at("project", projectHomeStages),
    "project-none": at("project-none", projectHomeFixtures["names-mate"]),
    "first-sending": at("first-sending", projectHomeFixtures["names-mate"]),
    "first-setting-up": at("first-setting-up", projectHomeFixtures["names-mate"]),
    "first-refused": at("first-refused", projectHomeFixtures["names-mate"]),
    add: at("add", projectHomeFixtures["names-mate"]),
    "add-next": at("add-next", projectHomeStages),
    "add-branch": at("add-branch", projectHomeStages),
    "add-own-mate": at("add-own-mate", projectHomeStages),
    "add-access": at("add-access", projectHomeStages),
    "add-git": at("add-git", projectHomeStages),
    "add-limit": at("add-limit", projectHomeFixtures["names-mate"]),
    settings: at("settings", projectHomeStages, { tab: "places", place: "almanac-demo" }),
    places: at("places", projectHomeStages, { tab: "places" }),
    remove: at("remove", projectHomeStages),
    "remove-open": at("remove-open", projectHomeStages),
    "remove-keeps": at("remove-keeps", projectHomeStages),
    removing: at("removing", projectHomeStages),
    "remove-refused": at("remove-refused", projectHomeStages),
    "remove-own-mate": at("remove-own-mate", projectHomeStages),
    creating: at("creating", projectHomeStagesCreating),
    "creating-places": at("creating-places", projectHomeStagesCreating, { tab: "places" }),
    "creating-page": at("creating-page", projectHomeStagesCreating, {
      tab: "places",
      place: "almanac-beta",
    }),
  },
});
