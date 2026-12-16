/**
 * The place sheet over whatever is on screen (`placeSheet.ts`): *Put it live* or *Add a Stage*, each
 * one press, one start at HQ, and the address stays the page's. *Put it live* is `start-put-live`:
 * HQ makes production with what the project already says — its name after the project, who reaches
 * it, no agent — and the one thing it cannot know, who production is for, then releases to it as
 * its `put_live` operation on the person's token. Its sheet stays through the run and ends on the
 * address; closing it changes nothing, each run drawing on production's row on every device. Its
 * one other answer, *Already live elsewhere…*, is a face of the same sheet, and its repository's
 * branch goes on to the Git form's token. *Add a Stage* is one `environment` start
 * (`useEnvironmentCreation`); its *Set up yourself…* opens the project's own form in its stead.
 */
import { defaultAgentForRole, newMateTint } from "@t3tools/client-runtime/zerops";
import { newMateRecipeChange } from "@t3tools/client-runtime/zerops/newMateDoor";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useAtomValue } from "@effect/atom-react";
import { hqOperationOf } from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useRef, useState, type ReactNode } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { useTakenBotNames, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { stageSheet, stageSheetNow } from "~/zerops/addStage.logic";
import { usePlaceSheet, type PlaceSheetAsk } from "~/zerops/placeSheet";
import { useCompactProjectFlows } from "~/zerops/projectFlows";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { useOpenReview } from "~/zerops/review";
import { useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useEnvironmentCreation } from "~/zerops/useEnvironmentCreation";
import { usePutLiveSheet } from "./usePutLiveSheet";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Dialog, DialogPopup } from "../ui/dialog";
import { GitEnvironmentForm } from "./GitEnvironmentForm";
import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { ZeropsCreditForecast } from "./ZeropsCreditForecast";
import { ZeropsEnvironmentCreationDialog } from "./ZeropsEnvironmentCreationDialog";
import { PutLiveElsewhere, PutLiveSheet } from "./PutLiveSheet";
import { StageSheet } from "./StageSheet";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";
import { ZeropsUnplacedProject } from "./ZeropsUnplacedProject";
import { ProjectAccessDraft, useDraftPeople } from "./projects/ProjectPeople";
import {
  creationRecipe,
  PEOPLE_UNREADABLE,
  proposedEnvironmentName,
  READING_PEOPLE,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { noticeDoor } from "~/lib/notices";

/** The dialog either sheet stands in, over the page. */
export function PlaceSheetDialog({
  open,
  onClose,
  onClosed,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onClosed?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClosed?.();
      }}
      open={open}
    >
      {children}
    </Dialog>
  );
}

export function PlaceSheetHost() {
  const { status } = useZeropsSession();
  const asked = usePlaceSheet((state) => state.asked);
  const close = usePlaceSheet((state) => state.close);
  const [shown, setShown] = useState(asked);
  if (asked !== null && asked !== shown) setShown(asked);
  // The project's own form for a Stage opens once the sheet has gone, as from any other door: the
  // focus goes back to what opened the sheet first, and the form takes it from there.
  const then = useRef<(() => void) | null>(null);
  const [form, setForm] = useState<string>();
  if (status !== "signed-in") return null;
  return (
    <>
      <PlaceSheetDialog
        onClose={close}
        onClosed={() => {
          if (usePlaceSheet.getState().asked !== null) return;
          setShown(null);
          const next = then.current;
          then.current = null;
          next?.();
        }}
        open={asked !== null}
      >
        {shown === null ? null : shown.place === "stage" ? (
          <StageSheetContainer
            ask={shown}
            key={`${shown.groupId}:stage`}
            onSetUpYourself={() => {
              then.current = () => setForm(shown.groupId);
            }}
          />
        ) : (
          <PutLiveSheetContainer ask={shown} key={`${shown.groupId}:production`} />
        )}
      </PlaceSheetDialog>
      {form === undefined ? null : (
        <SetUpYourselfForm close={() => setForm(undefined)} groupId={form} key={form} />
      )}
    </>
  );
}

/**
 * What the Stage sheet and the project's own form read of the project: its inventory entry and
 * flow, what HQ offers to add, the people the Stage gets, its setup file, the operation HQ runs on
 * the application while it is under way, and the account's one creation every Stage starts through.
 */
function useSheetProject(groupId: string) {
  const entry = useProjectInventoryEntry(groupId);
  const flow = useCompactProjectFlows(useMemo(() => [groupId], [groupId])).flows.get(groupId);
  const offers = useEnvironmentOffers()(groupId);
  // The Stage gets the project's people at their level there, as the project's own form gives it.
  const people = useDraftPeople(groupId, "stage");
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier: "stage", enabled: true });
  const operation = useAtomValue(applicationOperationAtom(groupId));
  const running =
    operation !== undefined && hqOperationOf(operation, operation.kind).kind === "going"
      ? operation
      : undefined;
  const create = useEnvironmentCreation();
  return { entry, flow, offers, people, recipe, running, create };
}

/**
 * The project's own form for a Stage and its one creation, over the page the sheet stood on: what
 * the sheet decides for the person — the name, an agent, a Git branch instead — left to them.
 */
function SetUpYourselfForm({
  groupId,
  close,
}: {
  readonly groupId: string;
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
        roleLabel: "stage",
        taken: members.map(({ item }) => item.project.name),
      })}
      defaultTintFor={(name) => newMateTint(candidates, name)}
      defaultWithAgent={defaultAgentForRole("stage")}
      forecast={orgId === null ? undefined : <ZeropsCreditForecast organizationId={orgId} />}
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
      takenBotNames={taken}
      tier={recipe.tier}
      tierServices={recipe.services}
    />
  );
}

/** The sheet's faces: its steps, *Already live elsewhere…*, and the Git form at its token. */
type PutLiveFace =
  | { readonly kind: "sheet" }
  | { readonly kind: "elsewhere" }
  | { readonly kind: "git"; readonly address: string };

function PutLiveSheetContainer({ ask }: { readonly ask: PlaceSheetAsk }) {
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
  const shown: PutLiveFace =
    face.kind === "sheet" && view.elsewhereOnly ? { kind: "elsewhere" } : face;
  return (
    <DialogPopup
      className="max-w-md"
      data-zerops-surface="put-live-sheet"
      // Its title, never a press: nothing lights a ring the person did not ask for.
      initialFocus={heading}
      showCloseButton={false}
    >
      {shown.kind === "git" && sheet.git !== undefined ? (
        <GitEnvironmentForm
          {...sheet.git}
          address={shown.address}
          onAdded={close}
          onBack={() => setFace({ kind: "elsewhere" })}
          onCancel={close}
          tier="production"
        />
      ) : shown.kind === "elsewhere" ? (
        <PutLiveElsewhere
          addressOf={sheet.elsewhere.addressOf}
          headingRef={heading}
          onBack={
            view.elsewhereOnly || ask.elsewhere === true ? close : () => setFace({ kind: "sheet" })
          }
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
              case "ask-to-add":
                close();
                sheet.askToAdd();
                return;
              case "ask-to-fix":
                close();
                sheet.askToFix();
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

type StagePress =
  | { readonly kind: "idle" }
  | { readonly kind: "sending" }
  | { readonly kind: "refused"; readonly reason: string };

function StageSheetContainer({
  ask,
  onSetUpYourself,
}: {
  readonly ask: PlaceSheetAsk;
  /** Asks for the project's own form for a Stage once the sheet has gone. */
  readonly onSetUpYourself: () => void;
}) {
  const { entry, flow, offers, people, recipe, running, create } = useSheetProject(ask.groupId);
  const close = usePlaceSheet((state) => state.close);
  const going = running?.kind === "environment" && running.tier === "stage";
  const [press, setPress] = useState<StagePress>({ kind: "idle" });
  const model = stageSheet({
    project: entry?.group.name ?? "the project",
    recipe: recipe.state,
    yaml: recipe.tier?.yaml,
  });
  const sheet = stageSheetNow(model, {
    pressedHere: press.kind === "sending",
    going,
    // Another operation HQ runs on the application refuses this start (`operation_in_flight`).
    otherSetup: running !== undefined && !going,
    zeropsStage: offers?.zerops?.stage,
    waits:
      entry === undefined || flow === undefined
        ? "Reading the project…"
        : people.kind === "failed"
          ? PEOPLE_UNREADABLE
          : people.kind === "reading"
            ? READING_PEOPLE
            : undefined,
    refused: press.kind === "refused" ? press.reason : undefined,
  });
  const add = async () => {
    if (press.kind === "sending" || entry === undefined || recipe.tier === undefined) return;
    if (people.kind !== "ready") return;
    const { group, environments } = entry;
    setPress({ kind: "sending" });
    const run = await create({
      group,
      environments: environments.flatMap(({ item }) => (item === undefined ? [] : [{ item }])),
      role: "stage",
      choice: {
        name: proposedEnvironmentName({
          groupName: group.name,
          roleLabel: "stage",
          taken: environments.flatMap(({ item }) =>
            item === undefined ? [] : [item.project.name],
          ),
        }),
        withAgent: false,
        recipe: recipe.tier,
        userRoles: people.userRoles,
      },
    });
    if (run.kind === "refused" && run.reason !== null)
      setPress({ kind: "refused", reason: run.reason });
    else close();
  };
  return (
    <StageSheet
      model={sheet}
      onAdd={() => void add()}
      onSetUpYourself={
        sheet.setUpYourself === true
          ? () => {
              onSetUpYourself();
              close();
            }
          : undefined
      }
    />
  );
}
