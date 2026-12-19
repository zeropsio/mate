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
import { StageDraftForm } from "~/components/zerops/stage/StageForm";
import type { StageDraft } from "~/zerops/stage.logic";

import states from "./stages.states";
import { defineFlow, type EvidenceFixture } from "./mount";
import type { ProjectHomeProps } from "./project-home.flow";
import { projectHomeFixtures, projectHomeStages } from "./project-home.fixtures";
import {
  ADD_STAGE_MODEL,
  ADD_STAGE_PROCESS,
  BRANCH_DRAFT,
  NEW_DRAFT,
  STAGE_READER,
} from "./stages.fixtures";

const noop = () => undefined;

/** The app's Add a Stage sheet, its form as a person filled it. */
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
          process={ADD_STAGE_PROCESS}
          project="Almanac"
          reader={STAGE_READER}
        />
      </DialogPopup>
    </PlaceSheetDialog>
  );
}

type View = "project" | "project-none" | "add" | "add-branch" | "settings" | "places";

type StagesProps = ProjectHomeProps & { readonly view: View };

/** The app as it runs: its menu at the left, the project page or a Stage's place page beside it. */
function StagesInApp({ view, ...home }: StagesProps) {
  return (
    <AppSidebarLayout>
      <ZeropsReviewProvider>
        <SettingsNext {...home} />
      </ZeropsReviewProvider>
      {view === "add" ? <AddStage draft={NEW_DRAFT} /> : null}
      {view === "add-branch" ? <AddStage draft={BRANCH_DRAFT} /> : null}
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
    add: at("add", projectHomeStages),
    "add-branch": at("add-branch", projectHomeStages),
    settings: at("settings", projectHomeStages, { tab: "places", place: "almanac-demo" }),
    places: at("places", projectHomeStages, { tab: "places" }),
  },
});
