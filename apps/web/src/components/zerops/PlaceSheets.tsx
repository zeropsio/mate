/**
 * The place sheet's faces (`PlaceSheetHost.tsx`): *Put it live* and *Add a Stage*, each first its
 * confirm (`AddPlaceDialog`) before anything runs, then, opened from the place's row, its run's
 * steps (`PutLiveSheet`, `StageSheet`), each with the Git form its sheet leads to. The confirm
 * closes itself once HQ took its press: the place's row carries the run from there. Their code loads on the first sheet opened, not with every page.
 */
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { usePlaceSheet, type PlaceSheetAsk } from "~/zerops/placeSheet";
import { useOpenReview } from "~/zerops/review";
import { usePutLiveSheet } from "./usePutLiveSheet";
import { useStageSheet } from "./useStageSheet";

import { DialogPopup } from "../ui/dialog";
import { GitEnvironmentForm } from "./GitEnvironmentForm";
import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { PutLiveSheet } from "./PutLiveSheet";
import { StageSheet } from "./StageSheet";
import { ProjectLimit } from "./ZeropsCreditForecast";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import { ZeropsUnplacedProject } from "./ZeropsUnplacedProject";
import { ReleaseSeatRead } from "./review/ReleaseSeat";
import { ProjectAccessDraft } from "./projects/ProjectPeople";
import { proposedEnvironmentName } from "./ZeropsEnvironmentCreationDialog.logic";
import { StageDraftForm, StageOwnMateField, stageProblemAt } from "./stage/StageForm";
import { PutLiveConfirm } from "./place/PutLiveConfirm";
import { ProductionServices } from "./place/ProductionServices";
import { StageConfirm } from "./place/StageConfirm";
import type { PutLiveWay } from "~/zerops/addPlace.logic";

/**
 * The sheet's faces: the confirm (or its run's steps), its steps, the confirm opened on its other
 * ways whatever runs (`ways`, *Already live elsewhere…*), and the Git form at its token.
 */
type PutLiveFace =
  | { readonly kind: "sheet" }
  | { readonly kind: "details" }
  | { readonly kind: "ways" }
  | { readonly kind: "git"; readonly address: string };

export function PutLiveSheetContainer({ ask }: { readonly ask: PlaceSheetAsk }) {
  const { groupId } = ask;
  const sheet = usePutLiveSheet(groupId);
  const close = usePlaceSheet((state) => state.close);
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const [face, setFace] = useState<PutLiveFace>({
    kind: ask.elsewhere === true ? "ways" : "sheet",
  });
  const [picked, setPicked] = useState<PutLiveWay | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const { standing, view, project } = sheet;
  const onProject = () => {
    close();
    void navigate({ to: "/group/$groupId/settings", params: { groupId } });
  };
  const end = sheet.waiting.end;
  // HQ took the press and production's row says Being created: the confirm closes.
  useEffect(() => {
    if (sheet.pressed === "taken") close();
  }, [sheet.pressed, close]);
  // Taken, it closes as it was: the confirm with its press under way, never the run's steps for
  // the moment the dialog takes to go (the frames of 12-20 caught them between).
  const sending = sheet.pressed === "sending" || sheet.pressed === "taken";
  const stoppedMay = view.at === "failed" && view.press?.act === "put-live";
  // Before anything runs, or again after a stop: the confirm. A run's steps open from its row.
  const confirm =
    (face.kind === "sheet" && (sending || view.at === "ready" || stoppedMay)) ||
    face.kind === "ways";
  // Opened on its other ways, the first of them stands picked until the person picks.
  const firstOther: PutLiveWay | undefined =
    sheet.elsewhere.outside !== undefined
      ? "outside"
      : sheet.elsewhere.repositories !== undefined
        ? "repository"
        : undefined;
  const way = picked ?? (face.kind === "ways" ? firstOther : undefined);
  return (
    <DialogPopup
      className={confirm ? undefined : "max-w-md"}
      data-zerops-surface={confirm ? "put-live-confirm" : "put-live-sheet"}
      // Its title, never a press: nothing lights a ring the person did not ask for.
      initialFocus={heading}
      showCloseButton={false}
    >
      {face.kind === "git" && sheet.git !== undefined ? (
        <GitEnvironmentForm
          {...sheet.git}
          address={face.address}
          onAdded={close}
          onBack={() => setFace({ kind: "ways" })}
          onCancel={close}
          tier="production"
        />
      ) : confirm ? (
        <PutLiveConfirm
          changes={sheet.changes}
          creates={sheet.creates}
          elsewhere={sheet.elsewhere}
          findings={sheet.findings}
          headingRef={heading}
          nothingMerged={sheet.nothingMerged}
          onCancel={close}
          onContinue={(address) => setFace({ kind: "git", address })}
          onDetails={stoppedMay ? () => setFace({ kind: "details" }) : undefined}
          onSaved={close}
          onWay={(next) => {
            setPicked(next);
            // Mate on Zerops picked from the other ways: the confirm as the run stands.
            if (next === "zerops" && face.kind === "ways") setFace({ kind: "sheet" });
          }}
          onPress={() => {
            switch (view.press?.act) {
              case "put-live":
                void sheet.putLive();
                return;
              case "ask-to-fix":
                close();
                sheet.askToFix();
                return;
              case "check-again":
                sheet.checkAgain();
                return;
              default:
                return;
            }
          }}
          onShape={sheet.setShape}
          project={project}
          sending={sending}
          plan={
            sheet.plan === undefined ? undefined : (
              <ProductionServices
                disabled={sending}
                onEdit={sheet.editPlan}
                onReset={sheet.resetPlan}
                plan={sheet.plan}
              />
            )
          }
          setupMissing={sheet.setupMissing}
          shape={sheet.shape}
          shapes={sheet.shapes}
          view={view}
          way={way}
          zeropsName={sheet.zeropsName}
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
                busy={end.busy}
                disabled={end.held}
                kind="put_live"
                name={project}
                onEnd={end.press}
              />
            )
          }
          headingRef={heading}
          onClose={close}
          waiting={sheet.waiting}
          onElsewhere={() => setFace({ kind: "ways" })}
          stepPresses={sheet.stepPresses}
          onStepPress={(press) => {
            if (press.act === "ask-to-fix") close();
            sheet.onStepPress(press);
          }}
          onPress={() => {
            switch (view.press?.act) {
              case "put-live":
                // A stop's steps: its press goes back to the confirm, its answers kept.
                setFace({ kind: "sheet" });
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
          view={
            stoppedMay && view.press !== undefined
              ? { ...view, press: { ...view.press, label: START_AGAIN } }
              : view
          }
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
  // From its row being created: its steps, never a second Add.
  const [face, setFace] = useState<"sheet" | "details" | "git">(
    ask.details === true ? "details" : "sheet",
  );
  const {
    sheet,
    zeropsName,
    nameTaken,
    sending,
    project,
    process,
    reader,
    findings,
    add,
    askToFix,
    proceed,
    end,
    waiting,
    form,
    access,
    onRow,
  } = useStageSheet(groupId, ask.details === true ? (ask.projectId ?? true) : false);
  // HQ took the press and the Stage's row says Being created: the confirm closes.
  useEffect(() => {
    if (onRow) close();
  }, [onRow, close]);
  const stopped = process.setup.state === "failed";
  const offered = sheet.press?.act === "add" || sheet.press?.act === "ask-to-fix";
  // Before anything runs, or again after a stop: the confirm. A run's steps open from its row.
  const confirm =
    face === "sheet" &&
    (sending || onRow || (offered && (process.setup.state === "next" || stopped)));
  const onPress = () => {
    switch (sheet.press?.act) {
      case "ask-to-fix":
        close();
        askToFix();
        return;
      case "continue":
        proceed();
        return;
      case "add":
        // Taken, it closes once the Stage's row says Being created (`onRow`, below).
        void add();
        return;
      case undefined:
        return;
    }
  };
  const onProject = () => {
    close();
    void navigate({ to: "/group/$groupId/settings", params: { groupId } });
  };
  return (
    <DialogPopup
      className={confirm ? undefined : "max-w-md"}
      data-zerops-surface={confirm ? "add-stage-confirm" : "add-stage-sheet"}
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
      ) : confirm ? (
        <ProjectLimit organizationId={orgId}>
          {(limit) => (
            <StageConfirm
              access={{
                names: (
                  <ProjectAccessDraft
                    groupId={groupId}
                    held={access}
                    kind="stage"
                    label="Who can open it"
                    look="names"
                    onChange={KEEP}
                  />
                ),
                list: (
                  <ProjectAccessDraft
                    groupId={groupId}
                    held={access}
                    kind="stage"
                    label="Who can open it"
                    look="chips"
                    onChange={KEEP}
                  />
                ),
                changed: access.chosen !== null,
              }}
              branchProblem={stageProblemAt(form.draft, form.problem) === "branch"}
              draft={form.draft}
              findings={findings}
              form={<StageDraftForm {...form} />}
              headingRef={heading}
              limit={limit}
              model={sheet}
              name={{
                onChange: (value) => form.onDraft({ ...form.draft, name: value }),
                problem:
                  stageProblemAt(form.draft, form.problem) === "name" ? form.problem : undefined,
                taken: nameTaken,
                disabled: form.disabled,
              }}
              onCancel={close}
              onDetails={stopped ? () => setFace("details") : undefined}
              onGit={git === undefined ? undefined : () => setFace("git")}
              onPress={onPress}
              ownMate={
                <StageOwnMateField
                  checked={form.draft.ownMate}
                  disabled={form.disabled}
                  onChange={(ownMate) => form.onDraft({ ...form.draft, ownMate })}
                />
              }
              project={project}
              sending={sending || onRow}
              zeropsName={zeropsName}
            />
          )}
        </ProjectLimit>
      ) : (
        <ProjectLimit organizationId={orgId}>
          {(limit) => (
            <StageSheet
              findings={findings}
              headingRef={heading}
              limit={limit}
              model={
                stopped && sheet.press !== undefined
                  ? { ...sheet, press: { ...sheet.press, label: START_AGAIN } }
                  : sheet
              }
              onClose={close}
              onEnd={end}
              waiting={waiting}
              onPress={() => {
                // A stop's steps: its press goes back to the confirm, its answers kept.
                if (stopped && sheet.press?.act === "add") setFace("sheet");
                else onPress();
              }}
              onProject={onProject}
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

/** A stopped run's press, back to its confirm with its answers kept. */
const START_AGAIN = "Start again…";

/** The access list's each change, already held by the sheet (`held`): nothing more to keep. */
const KEEP = () => undefined;
