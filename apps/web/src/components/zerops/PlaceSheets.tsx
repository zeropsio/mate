/**
 * The place sheet's faces (`PlaceSheetHost.tsx`): *Put it live*, *Add a Stage* and the project's own
 * form for a Stage. Their code loads on the first sheet opened, not with every page.
 */
import { defaultAgentForRole, newMateTint } from "@t3tools/client-runtime/zerops";
import { newMateRecipeChange } from "@t3tools/client-runtime/zerops/newMateDoor";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { useTakenBotNames, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { usePlaceSheet, type PlaceSheetAsk } from "~/zerops/placeSheet";
import { useOpenReview } from "~/zerops/review";
import { usePutLiveSheet } from "./usePutLiveSheet";
import { useSheetProject, useStageSheet } from "./useStageSheet";

import { DialogPopup } from "../ui/dialog";
import { GitEnvironmentForm } from "./GitEnvironmentForm";
import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { ProjectLimit } from "./ZeropsCreditForecast";
import { ZeropsEnvironmentCreationDialog } from "./ZeropsEnvironmentCreationDialog";
import { PutLiveElsewhere, PutLiveSheet } from "./PutLiveSheet";
import { StageSheet } from "./StageSheet";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";
import { ZeropsUnplacedProject } from "./ZeropsUnplacedProject";
import { ReleaseSeatRead } from "./review/ReleaseSeat";
import { ProjectAccessDraft } from "./projects/ProjectPeople";
import { creationRecipe, proposedEnvironmentName } from "./ZeropsEnvironmentCreationDialog.logic";
import { noticeDoor } from "~/lib/notices";
import { StageDraftForm } from "./stage/StageForm";
import { stageDraftWords, stageStartOf, type StageDraft } from "~/zerops/stage.logic";

/**
 * The project's own form for a Stage and its one creation, over the page the sheet stood on: the
 * name, source and rule typed in the sheet carried in and said, never asked twice; what the sheet
 * decides for the person — its agent, recipe and access — left to them.
 */
export function SetUpYourselfForm({
  groupId,
  draft,
  close,
}: {
  readonly groupId: string;
  /** The sheet's name, source and rule, as typed there (`useStageSheet`'s `setUpYourself`). */
  readonly draft: StageDraft;
  readonly close: () => void;
}) {
  const { entry, flow, people, recipe, create } = useSheetProject(groupId);
  const orgId = useAccountOrgId();
  const git = useGitEnvironmentFormInputs(orgId, groupId);
  const change = newMateRecipeChange({ flow, mateName: () => undefined });
  const openReview = useOpenReview();
  const { listing } = useZeropsCandidates();
  const candidates = useMemo(() => heldCandidates(listing).rows, [listing]);
  const taken = useTakenBotNames();
  if (entry === undefined) return null;
  const { group } = entry;
  const members = entry.environments.flatMap(({ item }) => (item === undefined ? [] : [{ item }]));
  return (
    <ProjectLimit organizationId={orgId}>
      {(forecast) => (
        <ZeropsEnvironmentCreationDialog
          access={(onChange) => (
            <ProjectAccessDraft
              groupId={groupId}
              kind="stage"
              label="Project access"
              onChange={onChange}
            />
          )}
          defaultName={proposedEnvironmentName({
            groupName: group.name,
            roleLabel: draft.name.trim(),
            taken: members.map(({ item }) => item.project.name),
          })}
          defaultTintFor={(name) => newMateTint(candidates, name)}
          defaultWithAgent={defaultAgentForRole("stage")}
          forecast={forecast}
          git={git === undefined ? undefined : { ...git, onAdded: close }}
          groupName={group.name}
          onCancel={close}
          onCreate={(choice) => {
            close();
            void create({ group, environments: members, role: "stage", choice }).then((run) => {
              if (run.kind === "refused" && run.reason !== null)
                noticeDoor.add({ type: "error", title: run.reason });
            });
          }}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          onRecipeRetry={recipe.reread}
          onSetupChange={
            change === undefined
              ? undefined
              : () => {
                  close();
                  openReview({
                    kind: "change",
                    groupId,
                    number: change.number,
                  });
                }
          }
          open
          people={people}
          recipe={creationRecipe(recipe)}
          recipeRereading={recipe.rereading}
          role="stage"
          stage={{
            name: draft.name.trim(),
            said: stageDraftWords(draft),
            start: stageStartOf(draft),
          }}
          takenBotNames={taken}
          tier={recipe.tier}
          tierServices={recipe.services}
        />
      )}
    </ProjectLimit>
  );
}

/** The sheet's faces: its steps, *Already live elsewhere…*, and the Git form at its token. */
type PutLiveFace =
  | { readonly kind: "sheet" }
  | { readonly kind: "elsewhere" }
  | { readonly kind: "git"; readonly address: string };

export function PutLiveSheetContainer({ ask }: { readonly ask: PlaceSheetAsk }) {
  const { groupId } = ask;
  const sheet = usePutLiveSheet(groupId);
  const close = usePlaceSheet((state) => state.close);
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const [face, setFace] = useState<PutLiveFace>({
    kind: ask.elsewhere === true ? "elsewhere" : "sheet",
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const { standing, view, project } = sheet;
  const onProject = () => {
    close();
    void navigate({ to: "/group/$groupId/settings", params: { groupId } });
  };
  const end = endOperationIntent(standing, sheet.orgId ?? undefined, groupId);
  return (
    <DialogPopup
      className="max-w-md"
      data-zerops-surface="put-live-sheet"
      // Its title, never a press: nothing lights a ring the person did not ask for.
      initialFocus={heading}
      showCloseButton={false}
    >
      {face.kind === "git" && sheet.git !== undefined ? (
        <GitEnvironmentForm
          {...sheet.git}
          address={face.address}
          onAdded={close}
          onBack={() => setFace({ kind: "elsewhere" })}
          onCancel={close}
          tier="production"
        />
      ) : face.kind === "elsewhere" ? (
        <PutLiveElsewhere
          addressOf={sheet.elsewhere.addressOf}
          headingRef={heading}
          onBack={ask.elsewhere === true ? close : () => setFace({ kind: "sheet" })}
          onClose={close}
          onContinue={(address) => setFace({ kind: "git", address })}
          onProject={onProject}
          outside={sheet.elsewhere.outside}
          project={project}
          repositories={sheet.elsewhere.repositories}
        />
      ) : (
        <PutLiveSheet
          changes={sheet.changes}
          seat={
            <ReleaseSeatRead groupId={groupId} inProduction={view.at === "live"} tag={undefined} />
          }
          foot={
            standing.kind === "failed" && standing.unplacedProjectId !== undefined ? (
              <ZeropsUnplacedProject projectId={standing.unplacedProjectId} />
            ) : end === undefined ? undefined : (
              <ZeropsOperationEnd
                kind="put_live"
                name={project}
                onEnd={() => {
                  void sheet.submit(end);
                }}
              />
            )
          }
          headingRef={heading}
          onClose={close}
          onElsewhere={() => setFace({ kind: "elsewhere" })}
          stepPresses={sheet.stepPresses}
          onStepPress={(press) => {
            if (press.act === "ask-to-fix") close();
            sheet.onStepPress(press);
          }}
          onPress={() => {
            switch (view.press?.act) {
              case "put-live":
                void sheet.putLive();
                return;
              case "review":
                close();
                openReview({ kind: "release", groupId });
                return;
              case "continue":
                sheet.proceed();
                return;
              case "ask-to-fix":
                close();
                sheet.askToFix();
                return;
              case "check-again":
                sheet.checkAgain();
                return;
              case undefined:
                return;
            }
          }}
          findings={sheet.findings}
          onProject={onProject}
          onShape={sheet.setShape}
          process={sheet.process}
          project={project}
          reader={sheet.reader}
          shape={sheet.shape}
          shapes={sheet.shapes}
          view={view}
        />
      )}
    </DialogPopup>
  );
}

export function StageSheetContainer({
  ask,
  onSetUpYourself,
}: {
  readonly ask: PlaceSheetAsk;
  /** Asks for the project's own form for a Stage, with the sheet's draft, once the sheet has gone. */
  readonly onSetUpYourself: (draft: StageDraft) => void;
}) {
  const { groupId } = ask;
  const close = usePlaceSheet((state) => state.close);
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const {
    sheet,
    project,
    process,
    reader,
    findings,
    add,
    askToFix,
    proceed,
    end,
    form,
    setUpYourself,
  } = useStageSheet(groupId);
  return (
    <DialogPopup
      className="max-w-md"
      data-zerops-surface="add-stage-sheet"
      // Its title, never a press: nothing lights a ring the person did not ask for.
      initialFocus={heading}
      showCloseButton={false}
    >
      <StageSheet
        findings={findings}
        form={<StageDraftForm {...form} />}
        headingRef={heading}
        model={sheet}
        onClose={close}
        onEnd={end}
        onPress={() => {
          switch (sheet.press?.act) {
            case "ask-to-fix":
              close();
              askToFix();
              return;
            case "continue":
              proceed();
              return;
            case "add":
              void add();
              return;
            case undefined:
              return;
          }
        }}
        onProject={() => {
          close();
          void navigate({ to: "/group/$groupId/settings", params: { groupId } });
        }}
        onSetUpYourself={
          sheet.setUpYourself === true
            ? () => {
                const draft = setUpYourself();
                if (draft === undefined) return;
                onSetUpYourself(draft);
                close();
              }
            : undefined
        }
        process={process}
        project={project}
        reader={reader}
      />
    </DialogPopup>
  );
}
