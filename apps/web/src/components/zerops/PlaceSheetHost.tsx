/**
 * The place sheet over whatever is on screen (`placeSheet.ts`): *Put it live* or *Add a Stage*, each
 * one press, one start at HQ, and the address stays the page's. *Put it live* is `start-put-live`:
 * HQ makes production with what the project already says — its name after the project, who reaches
 * it, no agent — and the one thing it cannot know, who production is for, then releases to it as
 * its `put_live` operation on the person's token. *Add a Stage* is one `environment` start
 * (`useEnvironmentCreation`). Closing the tab changes nothing: each run draws on its place's line
 * where HQ got, on every device. Where HQ ends a *Put it live* at the release's review, the review
 * opens in every tab that watched it run. Either sheet's *Set up yourself…* opens the project's own
 * form for that place in its stead, over the same page.
 */
import {
  applicationEnvironments,
  defaultAgentForRole,
  newMateTint,
} from "@t3tools/client-runtime/zerops";
import { newMateRecipeChange } from "@t3tools/client-runtime/zerops/newMateDoor";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { useAtomValue } from "@effect/atom-react";
import { creationHandoff, hqOperationOf } from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { randomUUID } from "~/lib/utils";
import { useAccountOrgId } from "~/zerops/accountData";
import { useTakenBotNames, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { toastManager } from "~/lib/toasts";
import {
  HQ_UNFOLLOWED,
  useAccountOperations,
  type AccountOperations,
} from "~/zerops/accountOperations";
import { stageSheet, stageSheetNow } from "~/zerops/addStage.logic";
import { usePlaceSheet, type PlaceSheetAsk } from "~/zerops/placeSheet";
import { useCompactProjectFlows, useProjectFlows } from "~/zerops/projectFlows";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { usePutLiveStanding } from "~/zerops/putLive";
import {
  putLiveCorePackage,
  putLiveOf,
  putLiveServices,
  putLiveShapes,
  putLiveSheet,
  putLiveSheetNow,
} from "~/zerops/putLive.logic";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { useOpenReview } from "~/zerops/review";
import { useApplicationEnvironmentFacts, useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import {
  applicationOperationAtom,
  applicationOperationsAtom,
} from "~/zerops/useEnvironmentOperation";
import { useEnvironmentCreation } from "~/zerops/useEnvironmentCreation";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";

import { Dialog } from "../ui/dialog";
import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { ZeropsCreditForecast } from "./ZeropsCreditForecast";
import { ZeropsEnvironmentCreationDialog } from "./ZeropsEnvironmentCreationDialog";
import { PutLiveSheet } from "./PutLiveSheet";
import { StageSheet } from "./StageSheet";
import { OutsideProductionDialog } from "./project/OutsideProduction";
import { releaseSheetRows, type ReleaseChangeRow } from "./review/ZeropsReview.logic";
import { ProjectAccessDraft, useDraftPeople } from "./projects/ProjectPeople";
import {
  creationRecipe,
  PEOPLE_UNREADABLE,
  proposedEnvironmentName,
  READING_PEOPLE,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { useProjectOffers, useReleaseSheet } from "~/zerops/projectDoor";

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

/** The project's own form for a place, opened from a sheet's *Set up yourself…*. */
interface SetUpForm {
  readonly groupId: string;
  readonly role: "stage" | "prod";
}

/** A production the project's own form added, whose first release's review waits for it. */
interface ReleaseIntent {
  readonly orgId: string;
  readonly groupId: string;
  readonly operationId: string;
}

export function PlaceSheetHost() {
  const { status, activeOrganization } = useZeropsSession();
  const asked = usePlaceSheet((state) => state.asked);
  const close = usePlaceSheet((state) => state.close);
  const [shown, setShown] = useState(asked);
  if (asked !== null && asked !== shown) setShown(asked);
  // The project's own form opens once the sheet has gone, as from any other door: the focus goes
  // back to what opened the sheet first, and the form takes it from there.
  const then = useRef<(() => void) | null>(null);
  // The project whose Already live elsewhere form the sheet left for, and whether it is open.
  const [outside, setOutside] = useState<{ readonly groupId: string; readonly open: boolean }>();
  const [form, setForm] = useState<SetUpForm>();
  const [intent, setIntent] = useState<ReleaseIntent>();
  if (status !== "signed-in") return null;
  const setUpYourself = (ask: PlaceSheetAsk) => {
    then.current = () =>
      setForm({ groupId: ask.groupId, role: ask.place === "production" ? "prod" : "stage" });
  };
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
            onSetUpYourself={() => setUpYourself(shown)}
          />
        ) : (
          <PutLiveSheetContainer
            ask={shown}
            key={`${shown.groupId}:production`}
            onAlreadyLive={() => {
              then.current = () => setOutside({ groupId: shown.groupId, open: true });
            }}
            onSetUpYourself={() => setUpYourself(shown)}
          />
        )}
      </PlaceSheetDialog>
      {outside === undefined ? null : (
        <PutLiveOutside
          groupId={outside.groupId}
          key={outside.groupId}
          onClose={() => setOutside({ ...outside, open: false })}
          open={outside.open}
        />
      )}
      {form === undefined ? null : (
        <SetUpYourselfForm
          close={() => setForm(undefined)}
          form={form}
          key={`${form.groupId}:${form.role}`}
          onProduction={(operationId) => {
            if (activeOrganization !== null)
              setIntent({ orgId: activeOrganization.id, groupId: form.groupId, operationId });
          }}
        />
      )}
      <ReleaseReviews intent={intent} onIntentEnd={() => setIntent(undefined)} />
    </>
  );
}

/**
 * What either sheet and the project's own form read of the project: its inventory entry and flow,
 * what the application holds of each tier, what HQ offers to add, the people the place gets, its
 * setup file, the operation HQ runs on the application while it is under way, and the account's
 * one creation every place this host adds starts through.
 */
function useSheetProject(groupId: string, place: "production" | "stage") {
  const entry = useProjectInventoryEntry(groupId);
  const flow = useCompactProjectFlows(useMemo(() => [groupId], [groupId])).flows.get(groupId);
  const environmentFacts = useApplicationEnvironmentFacts();
  // What the application holds of each tier, the one answer every door reads.
  const held = useMemo(
    () =>
      applicationEnvironments(
        environmentFacts(
          groupId,
          flow === undefined
            ? undefined
            : {
                environments: flow.environmentInputs,
                recipeRead: flow.recipeRead,
                recipeTiers: flow.recipeTiers,
                merged: flow.merged,
                pullRequests: flow.pullRequests,
                outside: flow.outside,
              },
        ),
      ).tiers,
    [groupId, environmentFacts, flow],
  );
  const offers = useEnvironmentOffers()(groupId);
  // The place gets the project's people at their level there, as the project's own form gives it.
  const people = useDraftPeople(groupId, place);
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier: place, enabled: true });
  const operation = useAtomValue(applicationOperationAtom(groupId));
  const running =
    operation !== undefined && hqOperationOf(operation, operation.kind).kind === "going"
      ? operation
      : undefined;
  const create = useEnvironmentCreation();
  return { entry, flow, held, offers, people, recipe, running, create };
}

/**
 * The project's own form for a Stage or production and its one creation, over the page the sheet
 * stood on: what the sheet decides for the person — the name, an agent, a Git branch instead — left
 * to them. A production it adds is the intent to release (P7, `ReleaseReviews`).
 */
function SetUpYourselfForm({
  form,
  close,
  onProduction,
}: {
  readonly form: SetUpForm;
  readonly close: () => void;
  /** HQ took the production's start: its `environment` operation. */
  readonly onProduction: (operationId: string) => void;
}) {
  const { groupId, role } = form;
  const tier = role === "prod" ? "production" : "stage";
  const { entry, flow, people, recipe, create } = useSheetProject(groupId, tier);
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
          kind={tier}
          label="Project access"
          onChange={onChange}
        />
      )}
      defaultName={proposedEnvironmentName({
        groupName: group.name,
        roleLabel: tier,
        taken: members.map(({ item }) => item.project.name),
      })}
      defaultTintFor={(name) => newMateTint(candidates, name)}
      defaultWithAgent={defaultAgentForRole(role)}
      forecast={orgId === null ? undefined : <ZeropsCreditForecast organizationId={orgId} />}
      git={git === undefined ? undefined : { ...git, onAdded: close }}
      groupName={group.name}
      onCancel={close}
      onCreate={(choice) => {
        close();
        void create({ group, environments: members, role, choice }).then((run) => {
          if (run.kind === "refused" && run.reason !== null)
            toastManager.add({ type: "error", title: run.reason });
          if (run.kind === "started" && role === "prod") onProduction(run.operationId);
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
                repository: RECIPE_REPO,
                number: change.number,
              });
            }
      }
      open
      people={people}
      recipe={creationRecipe(recipe)}
      recipeRereading={recipe.rereading}
      role={role}
      takenBotNames={taken}
      tier={recipe.tier}
      tierServices={recipe.services}
    />
  );
}

/**
 * The release reviews a production opens by itself, once, in a tab that watched it come: a *Put it
 * live* HQ ended at the release's review (its press approved only what its sheet named, and the rest
 * is the person's decision), and the first release of a production the project's own form added,
 * once HQ holds it and the gate says the review is the person's (`creationHandoff`).
 */
function ReleaseReviews({
  intent,
  onIntentEnd,
}: {
  readonly intent: ReleaseIntent | undefined;
  readonly onIntentEnd: () => void;
}) {
  const operations = useAtomValue(applicationOperationsAtom);
  const activeOrgId = useZeropsSession().activeOrganization?.id;
  const intentFlow = useProjectFlows(
    useMemo(() => (intent === undefined ? [] : [intent.groupId]), [intent]),
  ).flows;
  const openReview = useOpenReview();
  // The operations this tab saw running, and those whose review it opened.
  const watched = useRef(new Set<string>());
  const opened = useRef(new Set<string>());
  useEffect(() => {
    for (const [appId, operation] of operations) {
      const standing = putLiveOf(operation).kind;
      if (standing === "going") watched.current.add(operation.id);
      else if (
        standing === "review" &&
        watched.current.has(operation.id) &&
        !opened.current.has(operation.id)
      ) {
        opened.current.add(operation.id);
        openReview({ kind: "release", groupId: appId });
      }
    }
  }, [openReview, operations]);
  useEffect(() => {
    if (intent === undefined) return;
    if (intent.orgId !== activeOrgId) return onIntentEnd();
    const operation = operations.get(intent.groupId);
    if (operation?.id === intent.operationId) {
      if (hqOperationOf(operation, "environment").kind === "failed") onIntentEnd();
      return;
    }
    const flow = intentFlow.get(intent.groupId);
    if (flow === undefined) return;
    const verdict = creationHandoff({
      // The application holds one production: the one its `environment` operation made.
      hasProduction: flow.environments.some((environment) => environment.tier === "production"),
      gate: flow.release.gate,
    });
    if (verdict === "wait") return;
    onIntentEnd();
    if (verdict === "open") openReview({ kind: "release", groupId: intent.groupId });
  }, [activeOrgId, intent, intentFlow, onIntentEnd, openReview, operations]);
  return null;
}

/** The outside form the sheet left for: said for a production nobody said is outside yet. */
function PutLiveOutside({
  groupId,
  open,
  onClose,
}: {
  readonly groupId: string;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const control = useAppOutsideProduction(groupId);
  const name = useProjectInventoryEntry(groupId)?.group.name ?? "The project";
  return (
    <OutsideProductionDialog
      control={control}
      current={null}
      name={name}
      onClose={onClose}
      open={open}
    />
  );
}

const NOTHING_ON_MAIN = "The project has nothing on main to put live yet.";

type PutLiveIntent = Extract<
  Parameters<AccountOperations["submit"]>[0],
  { kind: "start-put-live" }
>;
interface PutLivePlan {
  readonly intent: PutLiveIntent;
  readonly changes: ReadonlyArray<ReleaseChangeRow> | undefined;
}
type PutLivePress =
  | { readonly kind: "idle" }
  | ({ readonly kind: "sending" } & PutLivePlan)
  | ({ readonly kind: "uncertain"; readonly reason: string } & PutLivePlan)
  | { readonly kind: "refused"; readonly reason: string };

function PutLiveSheetContainer({
  ask,
  onAlreadyLive,
  onSetUpYourself,
}: {
  readonly ask: PlaceSheetAsk;
  /** Asks for the outside form once the sheet has gone. */
  readonly onAlreadyLive: () => void;
  /** Asks for the project's own form for production once the sheet has gone. */
  readonly onSetUpYourself: () => void;
}) {
  const { entry, flow, held, offers, people, recipe, running } = useSheetProject(
    ask.groupId,
    "production",
  );
  const close = usePlaceSheet((state) => state.close);
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const operations = useAccountOperations();
  const outside = useAppOutsideProduction(ask.groupId);
  const standing = usePutLiveStanding(ask.groupId);
  // Another operation HQ runs on the application refuses this start (`operation_in_flight`).
  const otherSetup = running !== undefined && running.kind !== "put_live";
  const [press, setPress] = useState<PutLivePress>({ kind: "idle" });
  // Who production is for: never picked for the person.
  const [shape, setShape] = useState<ProductionShape | undefined>(undefined);
  const orgId = useZeropsSession().activeOrganization?.id;
  const project = entry?.group.name ?? "The project";
  const work = useAppWork(ask.groupId);
  const setUpOffered = useProjectOffers(ask.groupId).putLive;
  const detail = useHqAppDetail(ask.groupId);
  const carried = useReleaseSheet(ask.groupId);
  const current = useMemo(() => releaseSheetRows(carried), [carried]);
  const changes = "changes" in press ? press.changes : current;
  const only = changes?.length === 1 ? changes[0] : undefined;
  const seeCode = only?.change;
  const body =
    seeCode === undefined
      ? undefined
      : detail.changes?.find(
          ({ repo, number }) => repo === seeCode.repository && number === seeCode.number,
        )?.body;
  const creates = useMemo(
    () => (recipe.tier === undefined ? undefined : putLiveServices(recipe.tier.yaml)),
    [recipe.tier],
  );
  const shapes = useMemo(
    () => (recipe.tier === undefined ? undefined : putLiveShapes(recipe.tier.yaml)),
    [recipe.tier],
  );
  const model = putLiveSheet({
    project,
    changes: only === undefined ? changes : [{ title: only.title, description: body }],
    recipe: recipe.state,
    creates,
    shapes,
    shape,
    stageHeld:
      flow?.ladder.stageHeld === undefined ? undefined : flow.ladder.stageHeld || held.stages > 0,
  });
  const release = flow?.release;
  const waits =
    work.answer === undefined || flow === undefined
      ? "Reading what goes live…"
      : release?.groupHead === undefined || release.entries.length === 0
        ? NOTHING_ON_MAIN
        : people.kind === "failed"
          ? PEOPLE_UNREADABLE
          : people.kind === "reading"
            ? READING_PEOPLE
            : undefined;
  const putLive = async () => {
    if (orgId === undefined || entry === undefined || press.kind === "sending") return;
    if (people.kind !== "ready" || release?.groupHead === undefined) return;
    const { group, environments } = entry;
    const intent: PutLiveIntent =
      press.kind === "uncertain"
        ? press.intent
        : {
            kind: "start-put-live",
            orgId,
            appId: ask.groupId,
            start: {
              id: randomUUID(),
              production: {
                name: proposedEnvironmentName({
                  groupName: group.name,
                  roleLabel: "production",
                  taken: environments.flatMap(({ item }) =>
                    item === undefined ? [] : [item.project.name],
                  ),
                }),
                access: people.userRoles,
                ...(shape === undefined ? {} : { corePackage: putLiveCorePackage(shape) }),
              },
              release: {
                tag: release.suggestion,
                groupHead: release.groupHead,
                entries: release.entries.map(({ service, commit }) => ({ service, sha: commit })),
                ...(shape === undefined ? {} : { shape }),
              },
              // The press approves what the sheet named, and nothing else: HQ ends at the release's
              // review where the release creates anything more.
              approves: model.where.creates?.map((service) => service.hostname) ?? [],
            },
          };
    const plan = { intent, changes };
    setPress({ kind: "sending", ...plan });
    const requestId = intent.start.id;
    try {
      if (press.kind === "uncertain") await operations.askAgain(requestId);
      const { progress, evidence } = await operations.submit(intent, requestId);
      const trouble = writeTrouble(progress, evidence);
      if (trouble === null) {
        close();
        return;
      }
      setPress(
        progress.stage === "uncertain"
          ? { kind: "uncertain", ...plan, reason: trouble }
          : { kind: "refused", reason: trouble },
      );
    } catch {
      setPress({ kind: "uncertain", ...plan, reason: HQ_UNFOLLOWED });
    }
  };
  const sheet = putLiveSheetNow(model, {
    pressedHere: press.kind === "sending",
    going: standing.kind === "going",
    // HQ's record of production, a Git branch's included, whichever device's press made it.
    placed: held.production || release?.releaseTarget !== undefined,
    otherSetup,
    zeropsProduction: offers?.zerops?.production,
    setUpOffered,
    outsideOffered: outside.editable === true && flow !== undefined && flow.outside === undefined,
    waits,
    refused: press.kind === "uncertain" || press.kind === "refused" ? press.reason : undefined,
  });
  return (
    <PutLiveSheet
      model={sheet}
      onSetUpYourself={
        sheet.setUpYourself === true
          ? () => {
              onSetUpYourself();
              close();
            }
          : undefined
      }
      onAlreadyLive={
        sheet.alreadyLive === true
          ? () => {
              onAlreadyLive();
              close();
            }
          : undefined
      }
      onShape={setShape}
      onPutLive={() => {
        if (sheet.placed === true) {
          close();
          void navigate({ to: "/group/$groupId/settings", params: { groupId: ask.groupId } });
          return;
        }
        void putLive();
      }}
      onSeeCode={
        seeCode === undefined
          ? undefined
          : () => {
              close();
              openReview({
                kind: "change",
                groupId: ask.groupId,
                repository: seeCode.repository,
                number: seeCode.number,
              });
            }
      }
    />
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
  const { entry, flow, offers, people, recipe, running, create } = useSheetProject(
    ask.groupId,
    "stage",
  );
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
