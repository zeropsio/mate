/**
 * *Put it live* over whatever is on screen (`putLive.ts`): the sheet when a door asks for it, and its
 * press, one start at HQ (`start-put-live`). HQ makes production with what the project already
 * says — its name after the project, who reaches it, no agent — and the one thing it cannot know,
 * who production is for, then releases to it as its `put_live` operation on the person's token;
 * closing the tab changes nothing. Production's line draws where HQ got (`ProductionRun`), on every
 * device. Where HQ ends it at the release's review, the review opens in every tab that watched it
 * run.
 */
import { applicationEnvironments } from "@t3tools/client-runtime/zerops";
import { useAtomValue } from "@effect/atom-react";
import { hqOperationOf } from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { randomUUID } from "~/lib/utils";
import {
  HQ_UNFOLLOWED,
  useAccountOperations,
  type AccountOperations,
} from "~/zerops/accountOperations";
import { useCompactProjectFlows } from "~/zerops/projectFlows";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { usePutLive, usePutLiveStanding, type PutLiveAsk } from "~/zerops/putLive";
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
import {
  useAddEnvironment,
  useApplicationEnvironmentFacts,
  useEnvironmentOffers,
} from "~/zerops/useAddEnvironment";
import {
  applicationOperationAtom,
  applicationOperationsAtom,
} from "~/zerops/useEnvironmentOperation";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";

import { Dialog } from "../ui/dialog";
import { PutLiveSheet } from "./PutLiveSheet";
import { OutsideProductionDialog } from "./project/OutsideProduction";
import { releaseOfferRows, type ReleaseChangeRow } from "./review/ZeropsReview.logic";
import { useDraftPeople } from "./projects/ProjectPeople";
import {
  PEOPLE_UNREADABLE,
  proposedEnvironmentName,
  READING_PEOPLE,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { useProjectOffers } from "~/zerops/projectDoor";

export function PutLiveFrame({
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

export function PutLiveHost() {
  const { status } = useZeropsSession();
  const asked = usePutLive((state) => state.asked);
  const close = usePutLive((state) => state.close);
  const [shown, setShown] = useState(asked);
  if (asked !== null && asked !== shown) setShown(asked);
  // Production's own form opens once the sheet has gone, as from any other door: the focus goes
  // back to what opened the sheet first, and the form takes it from there.
  const then = useRef<(() => void) | null>(null);
  // The project whose Already live elsewhere form the sheet left for, and whether it is open.
  const [outside, setOutside] = useState<{ readonly groupId: string; readonly open: boolean }>();
  if (status !== "signed-in") return null;
  return (
    <>
      <PutLiveFrame
        onClose={close}
        onClosed={() => {
          if (usePutLive.getState().asked !== null) return;
          setShown(null);
          const next = then.current;
          then.current = null;
          next?.();
        }}
        open={asked !== null}
      >
        {shown === null ? null : (
          <PutLiveSheetContainer
            ask={shown}
            key={shown.groupId}
            onAlreadyLive={() => {
              then.current = () => setOutside({ groupId: shown.groupId, open: true });
            }}
            onLeave={(next) => {
              then.current = next;
            }}
          />
        )}
      </PutLiveFrame>
      {outside === undefined ? null : (
        <PutLiveOutside
          groupId={outside.groupId}
          key={outside.groupId}
          onClose={() => setOutside({ ...outside, open: false })}
          open={outside.open}
        />
      )}
      <PutLiveReviews />
    </>
  );
}

/**
 * A *Put it live* HQ ended at the release's review opens that review, once, in a tab that watched
 * it run: its press approved only what its sheet named, and the rest is the person's decision.
 */
function PutLiveReviews() {
  const operations = useAtomValue(applicationOperationsAtom);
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
  onLeave,
}: {
  readonly ask: PutLiveAsk;
  /** Asks for the outside form once the sheet has gone. */
  readonly onAlreadyLive: () => void;
  /** What runs once the sheet has gone. */
  readonly onLeave: (next: () => void) => void;
}) {
  const entry = useProjectInventoryEntry(ask.groupId);
  const recipe = useZeropsGroupRecipe({ appId: ask.groupId, tier: "production", enabled: true });
  const flow = useCompactProjectFlows(useMemo(() => [ask.groupId], [ask.groupId])).flows.get(
    ask.groupId,
  );
  const offers = useEnvironmentOffers()(ask.groupId);
  const environmentFacts = useApplicationEnvironmentFacts();
  // What the application holds of each tier, the one answer every door reads.
  const held = useMemo(
    () =>
      applicationEnvironments(
        environmentFacts(
          ask.groupId,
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
    [ask.groupId, environmentFacts, flow],
  );
  const addEnvironment = useAddEnvironment();
  const close = usePutLive((state) => state.close);
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const operations = useAccountOperations();
  // Production gets the project's people at their level there, as a stage added from it does.
  const people = useDraftPeople(ask.groupId, "production");
  const outside = useAppOutsideProduction(ask.groupId);
  const standing = usePutLiveStanding(ask.groupId);
  // Another operation HQ runs on the application refuses this start (`operation_in_flight`).
  const operation = useAtomValue(applicationOperationAtom(ask.groupId));
  const otherSetup =
    operation !== undefined &&
    operation.kind !== "put_live" &&
    hqOperationOf(operation, operation.kind).kind === "going";
  const [press, setPress] = useState<PutLivePress>({ kind: "idle" });
  // Who production is for: never picked for the person.
  const [shape, setShape] = useState<ProductionShape | undefined>(undefined);
  const orgId = useZeropsSession().activeOrganization?.id;
  const project = entry?.group.name ?? "The project";
  const work = useAppWork(ask.groupId);
  const setUpOffered = useProjectOffers(ask.groupId).putLive;
  const detail = useHqAppDetail(ask.groupId);
  const current = useMemo(() => releaseOfferRows(work), [work]);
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
              onLeave(() => {
                addEnvironment(ask.groupId, "production");
              });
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
