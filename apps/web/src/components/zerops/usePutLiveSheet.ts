/**
 * What the *Put it live* sheet reads and does for one application, its every face: the steps from
 * the press to live (`putLiveSheetOf`, `processSteps`' `put-live`), who production is for, what
 * goes out, and the press, a start HQ runs as its `put_live` operation on the person's token; its
 * other answer, *Already live elsewhere…* (who may say so, and the repositories Mate may push to);
 * and the Git form's inputs for a repository's branch. The sheet's faces draw this answer.
 */
import { applicationEnvironments } from "@t3tools/client-runtime/zerops";
import { RELEASE_STEPS_AHEAD } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { PutLiveProcess } from "@t3tools/client-runtime/zerops/work/processSteps";
import { useAtomValue } from "@effect/atom-react";
import { hqOperationOf } from "@t3tools/client-runtime/data";
import { problemSaid, problemsFix } from "@t3tools/client-runtime/zerops/hq";
import { useMemo, useState } from "react";

import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import {
  PEOPLE_UNREADABLE,
  proposedEnvironmentName,
  READING_PEOPLE,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { useDraftPeople } from "./projects/ProjectPeople";
import { outsideAddressOf } from "./project/outsideProduction.logic";
import { randomUUID } from "~/lib/utils";

import { useAccountOrgId } from "~/zerops/accountData";
import {
  HQ_UNFOLLOWED,
  useAccountOperations,
  type AccountOperations,
} from "~/zerops/accountOperations";
import { placeLineAtom } from "~/zerops/applicationFlow";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useFixMates } from "~/zerops/fixMates";
import { useCompactProjectFlows, useMateNames, useProductionPlace } from "~/zerops/projectFlows";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { usePutLiveStanding } from "~/zerops/putLive";
import {
  lacksProblem,
  partsProductionLacks,
  putLiveCause,
  putLiveCorePackage,
  putLiveServices,
  putLiveShapes,
  putLiveSheetOf,
  type FirstRelease,
  type PutLiveShapeChoice,
} from "~/zerops/putLive.logic";
import { useReleaseServicePlan } from "~/zerops/useReleaseServicePlan";
import { useApplicationEnvironmentFacts, useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";
import { useAppWork } from "~/zerops/useAppWork";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNowMs } from "~/zerops/useNowMs";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { releaseOfferRows, reviewRowsOf, useReleaseSheetReader } from "~/zerops/useReleaseSheet";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { writeTrouble } from "~/zerops/zeropsWrite";

const NOTHING_ON_MAIN = "The project has nothing on main to put live yet.";
const RECIPE_READING = "Reading how the project runs…";
const SETUP_MISSING =
  "The project has no setup files for production yet: ask the Mate to add them.";
const SETUP_UNREADABLE = "The project's setup files can't be read right now.";
const OTHER_SETUP = "Another setup on this application is running.";
const READING_WHAT_GOES_LIVE = "Reading what goes live…";

type PutLiveIntent = Extract<
  Parameters<AccountOperations["submit"]>[0],
  { kind: "start-put-live" }
>;

/**
 * The press as this sheet holds it: sent and on its way; HQ took it and has not shown the run yet;
 * an answer lost, sent again as the same start; or refused.
 */
type PutLivePress =
  | { readonly kind: "idle" }
  | { readonly kind: "sending"; readonly intent: PutLiveIntent }
  | { readonly kind: "taken" }
  | { readonly kind: "uncertain"; readonly intent: PutLiveIntent; readonly reason: string }
  | {
      readonly kind: "refused";
      readonly reason: string;
      /** HQ's findings where its start refused on its review (`release_review_blocked`). */
      readonly problems?: ReadonlyArray<Parameters<typeof problemSaid>[0]> | undefined;
    };

/** The repositories of *Already live elsewhere…*'s second answer, as the Git form reads them. */
export type ElsewhereRepositories = NonNullable<
  NonNullable<ReturnType<typeof useGitEnvironmentFormInputs>>["repos"]
>;

export function usePutLiveSheet(groupId: string) {
  const entry = useProjectInventoryEntry(groupId);
  const flow = useCompactProjectFlows(useMemo(() => [groupId], [groupId])).flows.get(groupId);
  const environmentFacts = useApplicationEnvironmentFacts();
  const environments = useMemo(
    () => applicationEnvironments(environmentFacts(groupId, flow)),
    [groupId, environmentFacts, flow],
  );
  const offers = useEnvironmentOffers()(groupId);
  // Production gets the project's people at their level there, as the project's own form gives it.
  const people = useDraftPeople(groupId, "production");
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier: "production", enabled: true });
  const operation = useAtomValue(applicationOperationAtom(groupId));
  const operations = useAccountOperations();
  const outside = useAppOutsideProduction(groupId);
  const orgId = useAccountOrgId();
  const git = useGitEnvironmentFormInputs(orgId, groupId);
  const standing = usePutLiveStanding(groupId);
  const [press, setPress] = useState<PutLivePress>({ kind: "idle" });
  // Who production is for: never picked for the person.
  const [shape, setShape] = useState<PutLiveShapeChoice["shape"] | undefined>(undefined);
  const project = entry?.group.name ?? "The project";
  const work = useAppWork(groupId);
  const detail = useHqAppDetail(groupId);
  const mates = useZeropsReviewMates(groupId);
  const mateNames = useMateNames();
  const now = useNowMs();
  const { personOf, readerAt } = useReleaseSheetReader();
  const reader = readerAt(now);
  const release = flow?.release;
  const changes = useMemo(() => {
    const rows = releaseOfferRows(work, detail.changes, release?.repositories);
    return rows === undefined
      ? undefined
      : reviewRowsOf(rows, { mates, mateNames, now, ages: false });
  }, [detail.changes, mateNames, mates, now, release?.repositories, work]);
  const creates = useMemo(
    () => (recipe.tier === undefined ? undefined : putLiveServices(recipe.tier.yaml)),
    [recipe.tier],
  );
  const shapes = useMemo(
    () => (recipe.tier === undefined ? undefined : putLiveShapes(recipe.tier.yaml)),
    [recipe.tier],
  );
  // The parts stage runs that production's setup leaves out, from the environments the sheet reads.
  const environmentInputs = flow?.environmentInputs;
  const lacking = useMemo(
    () =>
      recipe.tier === undefined || environmentInputs === undefined
        ? []
        : partsProductionLacks({
            environments: environmentInputs,
            productionYaml: recipe.tier.yaml,
          }),
    [environmentInputs, recipe.tier],
  );
  // Asked to add them: the reader's own Mate in the project, the one they used last (`fixMates.ts`).
  const [asker] = useFixMates({ projectId: groupId, groupId });
  const askMateToFix = useAskMateToFix();
  // Production as HQ holds it: its first release's steps, where it answers, and its version.
  const production = useProductionPlace(groupId);
  const productionProject =
    production?.target.kind === "zerops" ? production.target.projectId : undefined;
  const site = usePlaceAddresses(productionProject).open[0];
  const version = useAtomValue(placeLineAtom(groupId)).production?.version;
  const placed = environments.tiers.production || release?.releaseTarget !== undefined;
  // Another operation HQ runs on the application refuses this start (`operation_in_flight`).
  const otherSetup =
    operation !== undefined &&
    operation.kind !== "put_live" &&
    hqOperationOf(operation, operation.kind).kind === "going";
  const hold =
    recipe.state === "loading"
      ? RECIPE_READING
      : recipe.state === "absent"
        ? SETUP_MISSING
        : recipe.state === "unreadable"
          ? SETUP_UNREADABLE
          : otherSetup
            ? OTHER_SETUP
            : work.answer === undefined || flow === undefined
              ? READING_WHAT_GOES_LIVE
              : release?.groupHead === undefined || release.entries.length === 0
                ? NOTHING_ON_MAIN
                : people.kind === "failed"
                  ? PEOPLE_UNREADABLE
                  : people.kind === "reading"
                    ? READING_PEOPLE
                    : press.kind === "uncertain" ||
                        (press.kind === "refused" && press.problems === undefined)
                      ? press.reason
                      : undefined;
  const gitOffered = git?.offered.add === true;
  // HQ's review of the first release, before anything is set up: production is set up only for a
  // release that can go out. Asked while the sheet could offer Put it live, with who it is for.
  const fresh = standing.kind === "none" && !placed && environments.production === "offered";
  const firstReview = useReleaseServicePlan(
    flow,
    release?.suggestion,
    fresh && hold === undefined && lacking.length === 0,
    work.answer?.release?.candidate ?? undefined,
    shape,
  );
  // The start's own refusal on its review first: it is the newer answer.
  const findings =
    press.kind === "refused" && press.problems !== undefined
      ? press.problems
      : firstReview.view.kind === "failed" && (firstReview.view.problems?.length ?? 0) > 0
        ? firstReview.view.problems
        : undefined;
  const firstRelease: FirstRelease =
    findings !== undefined
      ? findings.some((problem) => problemSaid(problem).asksMate)
        ? "blocked-mate"
        : "blocked"
      : firstReview.view.kind === "failed" && firstReview.view.refused === true
        ? { refused: firstReview.view.reason }
        : firstReview.asked && firstReview.view.kind === "pending"
          ? "checking"
          : "clear";
  const view = putLiveSheetOf({
    standing,
    // Pressed here: the run stands from the press until HQ shows it, on any device.
    pressedHere:
      press.kind === "sending" || (press.kind === "taken" && standing.kind === "none" && !placed),
    placed,
    version,
    offered:
      environments.production === "offered" ||
      (standing.kind === "failed" && offers?.production === true),
    shapes: shapes?.length,
    shape,
    hold,
    elsewhereOffered: outside.editable === true || gitOffered,
    elsewhereOnly: offers?.zerops?.production === false && gitOffered,
    lacking,
    asker: asker?.name,
    firstRelease,
  });
  const putLive = async () => {
    if (orgId === null || entry === undefined || press.kind === "sending") return;
    if (people.kind !== "ready" || release?.groupHead === undefined) return;
    const { group, environments: members } = entry;
    const intent: PutLiveIntent =
      press.kind === "uncertain"
        ? press.intent
        : {
            kind: "start-put-live",
            orgId,
            appId: groupId,
            start: {
              id: randomUUID(),
              production: {
                name: proposedEnvironmentName({
                  groupName: group.name,
                  roleLabel: "production",
                  taken: members.flatMap(({ item }) =>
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
              // review where the release creates anything more. HQ's own review names them where
              // it answered; else the setup files do.
              approves:
                firstReview.view.kind === "ready"
                  ? firstReview.view.plan.operations.flatMap((operation) =>
                      operation.kind === "create" ? [operation.service] : [],
                    )
                  : (creates?.map((service) => service.hostname) ?? []),
            },
          };
    setPress({ kind: "sending", intent });
    const requestId = intent.start.id;
    try {
      if (press.kind === "uncertain") await operations.askAgain(requestId);
      const { progress, evidence } = await operations.submit(intent, requestId);
      const trouble = writeTrouble(progress, evidence);
      setPress(
        trouble === null
          ? { kind: "taken" }
          : progress.stage === "uncertain"
            ? { kind: "uncertain", intent, reason: trouble }
            : {
                kind: "refused",
                reason: trouble,
                // HQ's start reviews the release again before it creates anything: its findings
                // stand in the sheet as the review's own would.
                ...(progress.stage === "refused" && (progress.problems?.length ?? 0) > 0
                  ? { problems: progress.problems }
                  : {}),
              },
      );
    } catch {
      setPress({ kind: "uncertain", intent, reason: HQ_UNFOLLOWED });
    }
  };
  const failure = standing.kind === "failed" ? standing.failure : undefined;
  // HQ's put_live phases before its release are production's own set-up.
  const releasing = (standing.kind === "going" && standing.releasing) || standing.kind === "review";
  const steps = releasing || view.at === "live" ? (production?.release?.steps ?? []) : [];
  const started =
    standing.kind === "going"
      ? {
          by: (standing.by === undefined ? undefined : personOf(standing.by)) ?? reader.person,
          at: new Date(standing.startedAt ?? now).toISOString(),
        }
      : view.at === "running"
        ? { by: reader.person, at: new Date(now).toISOString() }
        : undefined;
  const process: PutLiveProcess = {
    process: "put-live",
    ...(started === undefined ? {} : { started }),
    // The reader's step holds their press: Put it live, the ask that its setup be completed, or,
    // where the run stopped for them, its review or their Continue.
    mayPress: view.press !== undefined,
    waitsOnReader: view.press?.act === "review" || view.press?.act === "continue",
    setup:
      failure !== undefined
        ? { state: "failed", cause: putLiveCause(failure) }
        : standing.kind === "going" && !standing.releasing
          ? { state: "now", since: standing.startedAt }
          : view.at === "running" && standing.kind !== "going"
            ? { state: "now", since: now }
            : releasing || view.at === "live" || view.at === "review"
              ? { state: "done" }
              : { state: "next" },
    parts: creates?.map(({ hostname }) => hostname) ?? [],
    steps: steps.length > 0 ? steps : RELEASE_STEPS_AHEAD,
    tag: production?.release?.tag ?? release?.suggestion,
    ...(view.at === "live" && site !== undefined
      ? { site: { host: site.host, url: site.url } }
      : {}),
  };
  return {
    project,
    standing,
    view,
    process,
    reader,
    shapes,
    shape,
    setShape,
    changes,
    putLive,
    /** What HQ's review of the first release found, where it stops the release. */
    findings,
    /** The reader's Mate asked to fix what HQ's review of the first release found. */
    askToFix: () => {
      const fix = findings === undefined ? undefined : problemsFix(findings);
      if (asker !== undefined && fix !== undefined) askMateToFix(asker.mateProjectId, fix.problem);
    },
    /** The reader's Mate asked to add the parts production's setup lacks, its composer written. */
    askToAdd: () => {
      if (asker !== undefined && lacking.length > 0)
        askMateToFix(asker.mateProjectId, lacksProblem(lacking));
    },
    /** Its maker's Continue of a run that waits for them. */
    proceed: () => {
      if (standing.kind === "waiting" && orgId !== null)
        void operations.submit({
          kind: "continue-operation",
          orgId,
          id: standing.id,
          appId: groupId,
        });
    },
    elsewhere: {
      outside: outside.editable === true ? outside : undefined,
      repositories: gitOffered ? (git?.repos ?? []) : undefined,
      /** What the address typed says: an address, none, or why it is none. */
      addressOf: outsideAddressOf,
    },
    git:
      git === undefined
        ? undefined
        : {
            ...git,
            groupName: project,
            defaultName: proposedEnvironmentName({
              groupName: project,
              roleLabel: "production",
              taken: git.takenNames ?? [],
            }),
          },
    orgId,
    submit: operations.submit,
  };
}
