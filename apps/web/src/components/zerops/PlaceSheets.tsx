/**
 * The place sheet's faces (`PlaceSheetHost.tsx`): *Put it live* and *Add a Stage*, each with the Git
 * form its sheet leads to. Their code loads on the first sheet opened, not with every page.
 */
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { usePlaceSheet, type PlaceSheetAsk } from "~/zerops/placeSheet";
import { useOpenReview } from "~/zerops/review";
import { usePutLiveSheet } from "./usePutLiveSheet";
import { useStageSheet } from "./useStageSheet";

import { DialogPopup } from "../ui/dialog";
import { GitEnvironmentForm } from "./GitEnvironmentForm";
import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { PutLiveElsewhere, PutLiveSheet } from "./PutLiveSheet";
import { StageSheet } from "./StageSheet";
import { ProjectLimit } from "./ZeropsCreditForecast";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";
import { ZeropsUnplacedProject } from "./ZeropsUnplacedProject";
import { ReleaseSeatRead } from "./review/ReleaseSeat";
import { ProjectAccessDraft } from "./projects/ProjectPeople";
import { proposedEnvironmentName } from "./ZeropsEnvironmentCreationDialog.logic";
import { StageAccessCard, StageDraftForm, StageOwnMateField } from "./stage/StageForm";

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

export function StageSheetContainer({ ask }: { readonly ask: PlaceSheetAsk }) {
  const { groupId } = ask;
  const close = usePlaceSheet((state) => state.close);
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const orgId = useAccountOrgId();
  const git = useGitEnvironmentFormInputs(orgId, groupId);
  // Where only a Git branch can be a Stage, the sheet leads to the Git form, and Back returns.
  const [face, setFace] = useState<"sheet" | "git">("sheet");
  const { sheet, project, process, reader, findings, add, askToFix, proceed, end, form, access } =
    useStageSheet(groupId);
  return (
    <DialogPopup
      className="max-w-md"
      data-zerops-surface="add-stage-sheet"
      // Its title, never a press: nothing lights a ring the person did not ask for.
      initialFocus={heading}
      showCloseButton={false}
    >
      {face === "git" && git !== undefined ? (
        <GitEnvironmentForm
          {...git}
          defaultName={proposedEnvironmentName({
            groupName: project,
            roleLabel: "stage",
            taken: git.takenNames ?? [],
          })}
          groupName={project}
          onAdded={close}
          onBack={() => setFace("sheet")}
          onCancel={close}
          tier="stage"
        />
      ) : (
        <ProjectLimit organizationId={orgId}>
          {(limit) => (
            <StageSheet
              limit={limit}
              access={
                <StageAccessCard
                  access={
                    <ProjectAccessDraft
                      groupId={groupId}
                      held={access}
                      kind="stage"
                      label="Who can open it"
                      look="chips"
                      onChange={KEEP}
                    />
                  }
                  app={project}
                  disabled={form.disabled}
                />
              }
              findings={findings}
              form={<StageDraftForm {...form} />}
              headingRef={heading}
              model={sheet}
              ownMate={
                <StageOwnMateField
                  checked={form.draft.ownMate}
                  disabled={form.disabled}
                  onChange={(ownMate) => form.onDraft({ ...form.draft, ownMate })}
                />
              }
              onClose={close}
              onEnd={end}
              onGit={git === undefined ? undefined : () => setFace("git")}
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
              process={process}
              project={project}
              reader={reader}
            />
          )}
        </ProjectLimit>
      )}
    </DialogPopup>
  );
}

/** The access list's each change, already held by the sheet (`held`): nothing more to keep. */
const KEEP = () => undefined;
