/**
 * What the *Put live* sheet reads and does for one application, its every face: the steps from
 * the press to live (`putLiveSheetOf`, `processSteps`' `put-live`), who production is for, what
 * goes out, and the press, a start HQ runs as its `put_live` operation on the person's token; its
 * other answer, *Already live elsewhere…* (who may say so, and the repositories Mate may push to);
 * and the Git form's inputs for a repository's branch. The sheet's faces draw this answer.
 */
import { openFrontDoor } from "@t3tools/client-runtime/zerops";
import { RELEASE_STEPS_AHEAD } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type {
  ProcessPress,
  PutLiveProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { failedDeployWayOut, wayOutInputOf } from "@t3tools/client-runtime/zerops/flow";
import { useAtomValue } from "@effect/atom-react";
import type { RepositoryPressRead } from "@t3tools/client-runtime/data/projections/project";
import { problemSaid, problemsFix } from "@t3tools/client-runtime/zerops/hq";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useGitEnvironmentFormInputs } from "./useGitEnvironmentFormInputs";
import { proposedEnvironmentName } from "./ZeropsEnvironmentCreationDialog.logic";
import { outsideAddressOf } from "./project/outsideProduction.logic";

import { useAccountOrgId } from "~/zerops/accountData";
import { setupReread } from "~/zerops/addStage.logic";
import { PUT_LIVE_WORDS } from "~/zerops/addPlace.logic";
import { setupStepsAhead } from "~/zerops/firstMerge.logic";
import { useAccountOperations, type AccountOperations } from "~/zerops/accountOperations";
import { placeLineAtom } from "~/zerops/applicationFlow";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useFixMates } from "~/zerops/fixMates";
import { useMateNames, useProductionPlace } from "~/zerops/projectFlows";
import { usePutLiveStanding } from "~/zerops/putLive";
import {
  firstFindingsOf,
  answersRead,
  answersTheStop,
  firstReleaseOf,
  makerOf,
  mayStillOpen,
  pressedRuns,
  putLiveAddressFollows,
  putLiveApproves,
  putLiveChanges,
  putLiveCause,
  reviewMoved,
  putLiveCorePackage,
  putLiveSheetOf,
  startBefore,
  startRefusalStands,
  type PutLiveShapeChoice,
  type PutLiveStanding,
} from "~/zerops/putLive.logic";
import {
  editPlan,
  keptForGood,
  linesOn,
  linesStanding,
  productionPlan,
  productionServicesOf,
  shapesSaying,
  answersKnown,
  type AnswersKnown,
  type PlanEdits,
  type ServiceSettings,
} from "~/zerops/productionPlan.logic";
import { usePublicParts } from "~/zerops/usePublicParts";
import { useFirstReleaseReads } from "~/zerops/useFirstReleaseReads";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";
import { useNowMs, useSecondsNowMs } from "~/zerops/useNowMs";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { releaseOfferRows, reviewRowsOf, useReleaseSheetReader } from "~/zerops/useReleaseSheet";
import { releaseFailureFix, wayOutStepPresses } from "~/zerops/releaseSheet.logic";
import { useReleaseWayOut } from "~/zerops/useReleaseWayOut";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { useOperationPresses } from "~/zerops/useOperationPresses";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";

/** What the reader's Mate is asked where Production has no setup files. */
const SETUP_ASK = {
  what: "The project has no setup files for production yet",
  ask: "Add them in a change, so it can be put live.",
} as const;

type PutLiveIntent = Extract<
  Parameters<AccountOperations["submit"]>[0],
  { kind: "start-put-live" }
>;

/**
 * The press as this sheet holds it: sent and on its way; HQ took it and has not shown the run yet;
 * an answer lost, its press the person's again: the same start, which HQ applies once; or refused.
 */
type PutLivePress =
  | { readonly kind: "idle" }
  | { readonly kind: "sending" }
  /** `after`: when the stop it was pressed again over stopped; HQ shows that stop until it shows the run. */
  | { readonly kind: "taken"; readonly after: string | undefined }
  | {
      readonly kind: "uncertain" | "unsent";
      /** A new run supersedes the offer to try again. */
      readonly under: PutLiveStanding["kind"];
    }
  | {
      readonly kind: "refused";
      readonly reason: string;
      /** HQ's findings where its start refused on its review (`release_review_blocked`). */
      readonly problems?: ReadonlyArray<Parameters<typeof problemSaid>[0]> | undefined;
      /** What its review read moved meanwhile (`reviewMoved`): checked again, never held. */
      readonly moved?: true | undefined;
      /** The review it was refused over (its owner): a review of another request supersedes it. */
      readonly over: string | null;
      /** How HQ's run stood when it was refused (`startRefusalStands`). */
      readonly under: PutLiveStanding["kind"];
    };

const NO_START = Atom.make<RepositoryPressRead | null>(null);

/** The repositories of *Already live elsewhere…*'s second answer, as the Git form reads them. */
export type ElsewhereRepositories = NonNullable<
  NonNullable<ReturnType<typeof useGitEnvironmentFormInputs>>["repos"]
>;

export function usePutLiveSheet(groupId: string) {
  const operations = useAccountOperations();
  const outside = useAppOutsideProduction(groupId);
  const orgId = useAccountOrgId();
  const git = useGitEnvironmentFormInputs(orgId, groupId);
  const standing = usePutLiveStanding(groupId);
  // Its maker's Continue of a run that waits for them, and the End HQ offers of it: one press
  // each, said and held from the account's state of it (`useOperationPresses`).
  const waiting = useOperationPresses(
    standing.kind === "waiting" && orgId !== null
      ? { kind: "continue-operation", orgId, id: standing.id, appId: groupId }
      : undefined,
    endOperationIntent(standing, orgId ?? undefined, groupId),
    standing.kind === "waiting" ? standing.press : undefined,
  );
  const [pressed, setPress] = useState<PutLivePress>({ kind: "idle" });
  const before = startBefore(
    useAtomValue(
      orgId === null
        ? NO_START
        : operations.progressOf({ kind: "start-put-live", orgId, appId: groupId } as PutLiveIntent),
    ),
    standing,
  );
  const press: PutLivePress =
    "under" in pressed && !startRefusalStands(pressed.under, standing)
      ? { kind: "idle" }
      : pressed.kind !== "idle"
        ? pressed
        : before === "uncertain"
          ? { kind: "uncertain", under: standing.kind }
          : { kind: before };
  // How production runs, as picked; until then Standard, the lower cost (Karel 12-20 19:24:
  // a press held for an unpicked answer reads as broken, never as a choice to make).
  const [picked, setShape] = useState<PutLiveShapeChoice["shape"] | undefined>(undefined);
  const mates = useZeropsReviewMates(groupId);
  const mateNames = useMateNames();
  const now = useNowMs();
  const { viewer, nameOf, personOf, readerAt } = useReleaseSheetReader();
  const reader = readerAt(now);
  // What the window's answer stands on, which the project's page already asked for.
  const reads = useFirstReleaseReads(groupId, {
    standing,
    picked,
    refused:
      press.kind === "refused" && press.problems === undefined && press.moved !== true
        ? press.reason
        : undefined,
  });
  const { entry, flow, offers, recipe, work, shapes, shape, planServices, creates } = reads;
  const { placed, hold, reading, nothingMerged, offered, wanted, firstReview } = reads;
  const project = entry?.group.name ?? "The project";
  const release = flow?.release;
  const offeredChanges = useMemo(() => {
    const rows = releaseOfferRows(work, flow);
    return rows === undefined
      ? undefined
      : reviewRowsOf(rows, { mates, mateNames, now, ages: false });
  }, [flow, mateNames, mates, now, work]);
  const [went, setWent] = useState<{
    readonly by: string | undefined;
    readonly changes: typeof offeredChanges;
    /** No part of it gets a public address, as the press sent it. */
    readonly unreached: boolean | undefined;
    /** The run's start: the page's own clock (`now`) stands up to a minute back, and its release
     * is tagged only once production is set up. */
    readonly at: number;
  }>();
  const pressedAt = went?.at;
  // Each service's settings as the person set them over the answer (Karel 12-21 14:39, 14:40): the
  // press creates production with them.
  const [planEdits, setPlanEdits] = useState<PlanEdits>({});
  // Asked to fix what HQ found: the reader's own Mate in the project, the one they used last (`fixMates.ts`).
  const [asker] = useFixMates({ projectId: groupId, groupId });
  const askMateToFix = useAskMateToFix();
  // Production as HQ holds it: its first release's steps, where it answers, and its version.
  const production = useProductionPlace(groupId);
  const productionProject =
    production?.target.kind === "zerops" ? production.target.projectId : undefined;
  const address = usePlaceAddresses(productionProject);
  const site = openFrontDoor(address.addresses);
  // Counts the moment after it goes live in which its address still follows.
  const second = useSecondsNowMs(mayStillOpen(address));
  const version = useAtomValue(placeLineAtom(groupId)).production?.version;
  // Its release's failed step offers the way out a release's sheet offers, from the same facts.
  const wayOut = useReleaseWayOut(flow, production?.release?.tag);
  const gitOffered = git?.offered.add === true;
  // How many containers each part can run, and who can reach it, is the merged code's, whoever
  // production is for: held while another review is read, the other answer's or a newer merge's, so
  // no row loses its number.
  const mergedKey =
    release === undefined
      ? ""
      : [
          release.groupHead,
          ...release.entries.map(({ service, commit }) => `${service}@${commit}`),
        ].join();
  const reviewed = firstReview.view.kind === "ready" ? firstReview.view.plan : undefined;
  const [kept, setLines] = useState<{
    readonly of: string;
    readonly containers: NonNullable<typeof reviewed>["containers"];
    readonly answered: NonNullable<typeof reviewed>["public"];
  }>();
  if (reviewed !== undefined && kept?.of !== mergedKey)
    setLines({ of: mergedKey, containers: reviewed.containers, answered: reviewed.public });
  const first = {
    wanted,
    reviewing: firstReview.owner,
    review: firstReview.view,
    start:
      press.kind === "refused"
        ? { problems: press.problems, moved: press.moved === true, over: press.over }
        : undefined,
  };
  const firstRelease = firstReleaseOf(first);
  const said = linesStanding({
    of: mergedKey,
    kept,
    read:
      reviewed === undefined
        ? undefined
        : { of: mergedKey, containers: reviewed.containers, answered: reviewed.public },
    checking: firstRelease === "checking",
  });
  const services = useMemo(
    () => linesOn(planServices, said?.containers),
    [planServices, said?.containers],
  );
  const plan =
    shape === undefined || services.length === 0
      ? undefined
      : productionPlan(services, shape, planEdits);
  // Whether there is anything to ask, once everything that could take the question back is read.
  const [asked, setAsked] = useState<AnswersKnown>("unknown");
  const known = answersKnown(
    asked,
    answersRead({
      limits: reads.limitsRead,
      reading,
      told: offers !== null,
      offered,
      wanted,
      firstRelease,
    }),
    services,
  );
  // What HQ does not offer (yet) it never reviewed: nothing to stand by once it does.
  if (offered && known !== asked) setAsked(known);
  const publicParts = usePublicParts(known === "unknown" ? undefined : said?.answered);
  // What HQ found, the start's own refusal first while no newer review answered.
  const findings = firstFindingsOf(first);
  // Pressed here: the run stands from the press until HQ shows it, on any device.
  const pressedHere =
    press.kind === "sending" ||
    (press.kind === "taken" &&
      (standing.kind === "failed"
        ? standing.failure?.at === press.after
        : standing.kind === "none" && !placed));
  const quote = {
    creates,
    plan,
    shape,
    shapes: shapesSaying(shapes, services, planEdits, known),
    kept: keptForGood(services),
    publicRow: publicParts.row,
    unreached: publicParts.unreached,
  };
  const [went, setWent] = useState<{
    /** The operation this press starts. */
    readonly id: string;
    readonly changes: typeof offeredChanges;
    readonly quote: typeof quote;
    /** The run's start: the page's own clock (`now`) stands up to a minute back, and its release
     * is tagged only once production is set up. */
    readonly at: number;
  }>();
  const pressedAt = went?.at;
  const shown =
    pressedHere || press.kind === "uncertain" || pressedRuns(standing, went)
      ? (went?.quote ?? quote)
      : quote;
  const changes = putLiveChanges({
    standing,
    starting: pressedHere || press.kind === "uncertain",
    recorded: production?.release != null,
    offered: offeredChanges,
    pressed: went,
  });
  const view = putLiveSheetOf({
    retry: press.kind === "uncertain" || press.kind === "unsent" ? press.kind : undefined,
    standing,
    pressedHere,
    placed,
    version,
    offered,
    // HQ's sentence where it refuses the reader Put live: who can, or nothing merged.
    refusal: offers?.productionRefusal?.reason ?? reads.refusal,
    shapes: shapes?.length,
    shape,
    hold,
    reading,
    elsewhereOffered: outside.editable === true || gitOffered,
    nameOf,
    asker: asker?.name,
    // Never a press over an answer still on its way.
    firstRelease: known === "unknown" && firstRelease === "clear" ? "checking" : firstRelease,
    release:
      production?.release == null
        ? undefined
        : { tag: production.release.tag, steps: production.release.steps },
  });
  const putLive = async () => {
    if (orgId === null || entry === undefined || view.press?.act !== "put-live" || view.press.held)
      return;
    const groupHead = release?.groupHead;
    if (release === undefined || groupHead === undefined || recipe.tier?.revision !== groupHead)
      return;
    const approves = putLiveApproves(reviewed, creates);
    if (approves === undefined) return;
    const { group, environments: members } = entry;
    const startOf = (id: string): PutLiveIntent => ({
      kind: "start-put-live",
      orgId,
      appId: groupId,
      start: {
        id,
        production: {
          name: proposedEnvironmentName({
            groupName: group.name,
            roleLabel: "production",
            taken: members.flatMap(({ item }) => (item === undefined ? [] : [item.project.name])),
          }),
          // Asked of nobody here: HQ reads who reaches the app as it starts.
          access: { changes: [] },
          ...(shape === undefined ? {} : { corePackage: putLiveCorePackage(shape) }),
        },
        release: {
          tag: release.suggestion,
          groupHead,
          entries: release.entries.map(({ service, commit }) => ({ service, sha: commit })),
          ...(shape === undefined ? {} : { shape }),
          ...(plan === undefined || shape === undefined
            ? {}
            : {
                services: productionServicesOf(plan, shape, publicParts.sent),
              }),
        },
        approves,
      },
    });
    // The answer it goes with is the person's from here, picked or left as it stood.
    setShape(shape);
    setPress({ kind: "sending" });
    setWent({
      by: viewer,
      changes: offeredChanges,
      unreached: publicParts.unreached,
      at: Date.now(),
    });
    try {
      let answer = await operations.press(startOf);
      if (
        answersTheStop(standing, answer.requestId) &&
        writeTrouble(answer.progress, answer.evidence) === null
      )
        answer = await operations.press(startOf);
      const { progress, evidence } = answer;
      const trouble = writeTrouble(progress, evidence);
      setPress(
        trouble === null
          ? { kind: "taken", after: standing.kind === "failed" ? standing.failure?.at : undefined }
          : progress.stage === "uncertain" || progress.stage === "unsent"
            ? { kind: progress.stage, under: standing.kind }
            : {
                kind: "refused",
                reason: trouble,
                under: standing.kind,
                over: firstReview.owner,
                // HQ's start reviews the release again before it creates anything: its findings
                // stand in the sheet as the review's own would.
                ...(progress.stage === "refused" && (progress.problems?.length ?? 0) > 0
                  ? { problems: progress.problems }
                  : {}),
                ...(progress.stage === "refused" && reviewMoved(progress.code)
                  ? { moved: true as const }
                  : {}),
              },
      );
    } catch {
      setPress({ kind: "uncertain", under: standing.kind });
    }
  };
  // HQ's put_live phases before its release are production's own set-up.
  const releasing = (standing.kind === "going" && standing.releasing) || standing.kind === "review";
  const steps = releasing || view.at === "live" ? (production?.release?.steps ?? []) : [];
  // HQ's put_live is over once production is placed; its first release says who made it and when.
  const releaseTag = production?.release?.tag;
  const made =
    releaseTag === undefined ? undefined : flow?.releases.find(({ tag }) => tag === releaseTag);
  const started =
    standing.kind === "going"
      ? {
          by: makerOf(standing.by, reader.person, personOf),
          at: new Date(standing.startedAt ?? now).toISOString(),
        }
      : view.at === "running"
        ? { by: reader.person, at: new Date(pressedAt ?? now).toISOString() }
        : view.at === "live" && made !== undefined
          ? {
              by: makerOf(made.by, reader.person, personOf),
              at: pressedAt === undefined ? made.taggedAt : new Date(pressedAt).toISOString(),
            }
          : undefined;
  // The deploy its release stopped on, with HQ's reason (`ReleaseRollout.failed`), as a release's
  // sheet reads it.
  const stoppedOn = production?.release?.failed[0];
  const reason =
    production?.jobs.find(({ id }) => id === stoppedOn?.job)?.says?.line || stoppedOn?.reason;
  const stepPresses: ReadonlyArray<ProcessPress> = steps.some((step) => step.state === "failed")
    ? wayOutStepPresses(
        failedDeployWayOut(
          wayOutInputOf({
            ...wayOut.facts,
            // The key is renewed from production's own page; this sheet holds no renewal.
            mayRenewKey: false,
            fixer: asker !== undefined,
            log: false,
          }),
        ),
        { runAgain: wayOut.runAgain, fixer: asker?.name },
      )
    : [];
  const liveSaid = steps.find(({ name, state }) => name === "live" && state === "done")?.at;
  const liveAt = liveSaid == null ? undefined : Date.parse(liveSaid);
  const process: PutLiveProcess = {
    process: "put-live",
    ...(started === undefined ? {} : { started }),
    // The reader's step holds their press: Put live, the ask that its setup be completed, or,
    // where the run stopped for them, its review or their Continue.
    mayPress: view.press !== undefined,
    waitsOnReader: view.press?.act === "review" || view.press?.act === "continue",
    setup:
      standing.kind === "failed"
        ? { state: "failed", cause: putLiveCause(standing) }
        : standing.kind === "going" && !standing.releasing
          ? { state: "now", since: standing.startedAt }
          : view.at === "running" && standing.kind !== "going"
            ? { state: "now", since: pressedAt ?? now }
            : releasing || view.at === "live" || view.at === "review"
              ? { state: "done" }
              : { state: "next" },
    parts: shown.creates?.map(({ hostname }) => hostname) ?? [],
    steps: steps.length > 0 ? steps : RELEASE_STEPS_AHEAD,
    ...(made === undefined ? {} : { releasedAt: Date.parse(made.taggedAt) }),
    tag: releaseTag ?? release?.suggestion,
    unreached: went === undefined ? publicParts.unreached : went.unreached,
    ...(stoppedOn?.reason == null ? {} : { cause: stoppedOn.reason }),
    ...(wayOut.finding === undefined ? {} : { finding: wayOut.finding }),
    ...(stepPresses.length === 0 ? {} : { failedYours: true }),
    ...(view.at === "live" && site !== undefined
      ? { site: { host: site.host, url: site.url } }
      : {}),
    ...(view.wentOut && putLiveAddressFollows(address, liveAt, second)
      ? { opening: true as const }
      : {}),
  };
  // The Zerops project the press makes, as its start names it.
  const zeropsName =
    entry === undefined
      ? undefined
      : proposedEnvironmentName({
          groupName: entry.group.name,
          roleLabel: "production",
          taken: entry.environments.flatMap(({ item }) =>
            item === undefined ? [] : [item.project.name],
          ),
        });
  return {
    project,
    /** Nothing is merged to main yet: the steps still ahead of a first release. */
    nothingMerged,
    /** Production as its page is addressed, once HQ holds it. */
    place:
      productionProject === undefined ? undefined : { groupId, environmentId: productionProject },
    standing,
    view,
    /** Reads the setup files again, where they could not be read. */
    reread: setupReread(view.hold, recipe),
    /** The press here: idle, on its way, taken by HQ, its answer lost, or refused. */
    pressed: press.kind,
    /** Each service the press creates; `undefined` while the setup files are read. */
    ...shown,
    /** Changes are merged and nothing says what production runs on: its setup stands ahead. */
    setupAhead:
      recipe.state !== "absent" || nothingMerged
        ? undefined
        : {
            steps: setupStepsAhead(project, asker?.name),
            press:
              asker === undefined
                ? undefined
                : {
                    label: PUT_LIVE_WORDS.askSetup(asker.name),
                    go: () => askMateToFix(asker.mateProjectId, SETUP_ASK),
                  },
          },
    zeropsName,
    process,
    /** Its release's failed step's way out (`failedDeployWayOut`): its presses and their acts. */
    stepPresses,
    onStepPress: (press: ProcessPress) => {
      if (press.act === "run-again") {
        if (wayOut.runAgain !== undefined && !wayOut.runAgain.running) wayOut.runAgain.onRunAgain();
        return;
      }
      if (press.act !== "ask-to-fix" || asker === undefined) return;
      const tag = production?.release?.tag;
      if (tag !== undefined)
        askMateToFix(
          asker.mateProjectId,
          releaseFailureFix(tag, stoppedOn?.service, reason ?? undefined),
        );
    },
    reader,
    chosen: shown.shapes?.find((choice) => choice.shape === picked),
    setShape,
    editPlan: (hostname: string, change: Partial<ServiceSettings>) => {
      const service = services.find((each) => each.hostname === hostname);
      if (service !== undefined && shape !== undefined)
        setPlanEdits((now) => editPlan(now, service, shape, change));
    },
    resetPlan: () => setPlanEdits({}),
    changes,
    putLive,
    /** What the sheet says beside its free press where the start's answer was lost. */
    lost: view.lost,
    /** What HQ's review of the first release found, where it stops the release. */
    findings,
    /** HQ asked its review of the first release again: its request moved, or someone acted. */
    checkAgain: () => {
      setPress({ kind: "idle" });
      firstReview.again();
    },
    /** The reader's Mate asked to fix what HQ's review of the first release found. */
    askToFix: () => {
      const fix = findings === undefined ? undefined : problemsFix(findings);
      if (asker !== undefined && fix !== undefined) askMateToFix(asker.mateProjectId, fix.problem);
    },
    /** Its maker's Continue of a run that waits for them. */
    proceed: () => waiting.continue?.press(),
    /** The Continue and End of a run that waits: their words, hold and what HQ said of them. */
    waiting,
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
