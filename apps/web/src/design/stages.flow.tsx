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
import { StageDraftForm } from "~/components/zerops/stage/StageForm";
import { StageRemovalView } from "~/components/zerops/stage/StageRemoval";
import { ZeropsEnvironmentCreationDialog } from "~/components/zerops/ZeropsEnvironmentCreationDialog";
import type { StageDraft } from "~/zerops/stage.logic";

import states from "./stages.states";
import { defineFlow, type EvidenceFixture } from "./mount";
import type { ProjectHomeProps } from "./project-home.flow";
import { projectHomeFixtures, projectHomeStages } from "./project-home.fixtures";
import {
  ADD_STAGE_MODEL,
  ADD_STAGE_PROCESS,
  BRANCH_DRAFT,
  CARRIED_STAGE,
  NEW_DRAFT,
  NEXT_DRAFT,
  STAGE_READER,
  STAGE_TIER,
} from "./stages.fixtures";

const noop = () => undefined;

/** The app's Add a Stage sheet, its form as a person filled it, as Options… or a further Stage opens it. */
function AddStage({ draft }: { readonly draft: StageDraft }) {
  return (
    <PlaceSheetDialog onClose={noop} open>
      <DialogPopup className="max-w-md" showCloseButton={false}>
        <StageSheet
          form={<StageDraftForm draft={draft} onDraft={noop} problem={undefined} />}
          model={ADD_STAGE_MODEL}
          onClose={noop}
          onPress={noop}
          onProject={noop}
          onSetUpYourself={noop}
          process={ADD_STAGE_PROCESS}
          project="Almanac"
          reader={STAGE_READER}
        />
      </DialogPopup>
    </PlaceSheetDialog>
  );
}

/** *Set up the Stage yourself…*: the project's own form, the sheet's name, source and rule said. */
function SetUpYourself() {
  return (
    <ZeropsEnvironmentCreationDialog
      defaultName="Almanac Client demo"
      defaultTintFor={() => "sky"}
      defaultWithAgent={false}
      groupName="Almanac"
      onCancel={noop}
      onCreate={noop}
      onOpenChange={noop}
      open
      recipe="present"
      role="stage"
      stage={CARRIED_STAGE}
      takenBotNames={{ names: [], complete: true }}
      tier={STAGE_TIER}
      tierServices={["app", "db"]}
    />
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
              project: "Almanac",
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

/** *Remove this Stage* at each moment: confirming what goes, HQ removing it, or refused. */
function StageRemovalAt({
  at,
}: {
  readonly at: "remove" | "remove-keeps" | "removing" | "remove-refused";
}) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-3 p-6 max-sm:p-4">
      <StageRemovalView
        confirming={at !== "removing"}
        going={at === "removing"}
        onCancel={noop}
        onOpen={noop}
        remove={noop}
        stage={{ name: "Demo", project: "Demo", deleteProject: at !== "remove-keeps" }}
        sending={false}
        trouble={
          at === "remove-refused"
            ? "A deploy to this Stage is under way. Remove it once that ends."
            : undefined
        }
      />
    </div>
  );
}

type View =
  | "remove"
  | "remove-keeps"
  | "removing"
  | "remove-refused"
  | "first-sending"
  | "first-setting-up"
  | "first-refused"
  | "project"
  | "project-none"
  | "add"
  | "add-next"
  | "add-branch"
  | "yourself"
  | "settings"
  | "places";

type StagesProps = ProjectHomeProps & { readonly view: View };

/** The app as it runs: its menu at the left, the project page or a Stage's place page beside it. */
function StagesInApp({ view, ...home }: StagesProps) {
  if (
    view === "remove" ||
    view === "remove-keeps" ||
    view === "removing" ||
    view === "remove-refused"
  )
    return <StageRemovalAt at={view} />;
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
      {view === "yourself" ? <SetUpYourself /> : null}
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
    yourself: at("yourself", projectHomeStages),
    settings: at("settings", projectHomeStages, { tab: "places", place: "almanac-demo" }),
    places: at("places", projectHomeStages, { tab: "places" }),
    remove: at("remove", projectHomeStages),
    "remove-keeps": at("remove-keeps", projectHomeStages),
    removing: at("removing", projectHomeStages),
    "remove-refused": at("remove-refused", projectHomeStages),
  },
});
