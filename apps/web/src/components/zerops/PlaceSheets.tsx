/**
 * The place sheet's faces (`PlaceSheetHost.tsx`): *Put live* and *Add a Stage*, each first its
 * confirm (`AddPlaceDialog`) before anything runs, then its run's steps (`PutLiveSheet`,
 * `StageSheet`), each with the Git form its sheet leads to. Put live stays open from its press to
 * live, and opens where it stands from Production's row; a Stage's confirm closes itself once HQ
 * took its press: its row carries the run from there. Their code loads on the first sheet opened, not with every page.
 */
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { usePlaceSheet, type PlaceSheetAsk } from "~/zerops/placeSheet";
import { useOpenReview } from "~/zerops/review";
import { useFirstMerge } from "~/zerops/useFirstMerge";
import { usePutLiveSheet } from "./usePutLiveSheet";
import { useStageSheet } from "./useStageSheet";

import { DialogPopup } from "../ui/dialog";
import { GitEnvironmentForm } from "./GitEnvironmentForm";
import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { PutLiveSheet } from "./PutLiveSheet";
import { StageSheet } from "./StageSheet";
import { ProjectLimit, ProjectLimitPress, type ProjectLimitHeld } from "./ZeropsCreditForecast";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import { ZeropsUnplacedProject } from "./ZeropsUnplacedProject";
import { ProjectAccessDraft } from "./projects/ProjectPeople";
import { proposedEnvironmentName } from "./ZeropsEnvironmentCreationDialog.logic";
import { StageDraftForm, StageOwnMateField, stageProblemAt } from "./stage/StageForm";
import { PutLiveConfirm } from "./place/PutLiveConfirm";
import { ProductionServices } from "./place/ProductionServices";
import { StageConfirm } from "./place/StageConfirm";
import type { PutLiveWay } from "~/zerops/addPlace.logic";

/**
 * The window's faces: the confirm, or once pressed its run; the confirm again after a stop (`ask`),
 * or opened on its other ways whatever runs (`ways`); and the Git form at its token.
 */
type PutLiveFace =
  | { readonly kind: "sheet" }
  | { readonly kind: "ask" }
  | { readonly kind: "ways" }
  | { readonly kind: "git"; readonly address: string };

export function PutLiveSheetContainer({ ask }: { readonly ask: PlaceSheetAsk }) {
  return (
    <ProjectLimitPress organizationId={useAccountOrgId()}>
      {(limit) => <PutLiveWindow ask={ask} limit={limit} />}
    </ProjectLimitPress>
  );
}

function PutLiveWindow({
  ask,
  limit,
}: {
  readonly ask: PlaceSheetAsk;
  /** Zerops' project limit where it stands: Put live makes a project too. */
  readonly limit: ProjectLimitHeld | undefined;
}) {
  const { groupId } = ask;
  const sheet = usePutLiveSheet(groupId);
  const firstMerge = useFirstMerge(groupId, sheet);
  const steps = firstMerge ?? (sheet.nothingMerged ? undefined : sheet.setupAhead);
  const close = usePlaceSheet((state) => state.close);
  const openReview = useOpenReview();
  const [face, setFace] = useState<PutLiveFace>({
    kind: ask.elsewhere === true ? "ways" : "sheet",
  });
  const [picked, setPicked] = useState<PutLiveWay | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const { standing, view, project } = sheet;
  const end = sheet.waiting.end;
  // The window stays from the press to live: the confirm until HQ took the press, then its run.
  const sending = sheet.pressed === "sending";
  const confirm =
    face.kind === "ways" ||
    face.kind === "ask" ||
    // Pressed again over a stop, the window goes from the stop to the run, never by the question.
    (face.kind === "sheet" && (view.at === "ready" || (sending && standing.kind !== "failed")));
  // What moves the step ahead stands elsewhere: the window makes way for it.
  const ahead =
    steps?.press === undefined
      ? steps
      : {
          ...steps,
          press: {
            ...steps.press,
            go: () => {
              close();
              steps.press?.go();
            },
          },
        };
  const putLive = async () => {
    await sheet.putLive();
    setFace((now) => (now.kind === "ask" ? { kind: "sheet" } : now));
  };
  // What the window holds changed under its reader: its new title takes the focus.
  const titled = useCallback((title: HTMLHeadingElement | null) => {
    heading.current = title;
    title?.focus();
  }, []);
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
      act={confirm ? (way ?? "ask") : view.at}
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
          // HQ's finding of an app still unmerged is the first step said another way.
          findings={firstMerge === undefined ? sheet.findings : undefined}
          headingRef={titled}
          lost={sheet.lost}
          changed={sheet.plan?.changed}
          publicRow={sheet.publicRow}
          unreached={sheet.unreached}
          kept={sheet.kept}
          ahead={ahead}
          limit={limit}
          onCancel={face.kind === "ask" ? () => setFace({ kind: "sheet" }) : close}
          onContinue={(address) => setFace({ kind: "git", address })}
          onSaved={close}
          onWay={(next) => {
            setPicked(next);
            // Mate on Zerops picked from the other ways: the confirm as the run stands.
            if (next === "zerops" && face.kind === "ways") setFace({ kind: "sheet" });
          }}
          onPress={() => {
            switch (view.press?.act) {
              case "put-live":
                void putLive();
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
          reread={sheet.reread}
          sending={sending}
          plan={
            sheet.plan === undefined ? undefined : (
              <ProductionServices
                disabled={sending || sheet.lost !== undefined}
                onEdit={sheet.editPlan}
                onReset={sheet.resetPlan}
                plan={sheet.plan}
              />
            )
          }
          shape={sheet.shape}
          shapes={sheet.shapes}
          view={view}
          way={way}
          zeropsName={sheet.zeropsName}
        />
      ) : (
        <PutLiveSheet
          changes={sheet.changes}
          chosen={sheet.chosen}
          limit={limit}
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
          headingRef={titled}
          onChange={view.shapeOpen ? () => setFace({ kind: "ask" }) : undefined}
          onClose={close}
          waiting={sheet.waiting}
          stepPresses={sheet.stepPresses}
          onStepPress={(press) => {
            if (press.act === "ask-to-fix") close();
            sheet.onStepPress(press);
          }}
          onPress={() => {
            switch (view.press?.act) {
              case "put-live":
                // Again as it was pressed here; opened on an earlier stop, who it is for is asked.
                if (sheet.chosen === undefined) setFace({ kind: "ask" });
                else void putLive();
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
          place={sheet.place}
          process={sheet.process}
          project={project}
          reread={sheet.reread}
          reader={sheet.reader}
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
    reread,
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
                  />
                ),
                list: (
                  <ProjectAccessDraft
                    groupId={groupId}
                    held={access}
                    kind="stage"
                    label="Who can open it"
                    look="chips"
                  />
                ),
                changed: access.chosen.length > 0,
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
              reread={reread}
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
              reread={reread}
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
