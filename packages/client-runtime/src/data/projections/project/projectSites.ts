/**
 * `project.sites`: a project's places on its menu row, the one tag that speaks only when a place is
 * not calm. It says one thing, the highest of: Production down; a place that did not come up; a
 * Stage missing a value; a Stage deploy or release that failed; a setup waiting for its maker; a
 * push that needs attention or runs; a release going out or Production deploying; a place coming
 * up; a Stage deploy after a merge; a setup HQ runs. What this tab watched land is the tab's own
 * (`headingLanding`) and speaks only where the tag is calm. A row whose own Work is a merged
 * change leaves that change's Stage deploys to the Work's line, and Production's failed release
 * where HQ says that release carries the Work (`sitesBesideWork`).
 *
 * It reads the facts, never a place's one word: a place says its worst fact alone, so a refused
 * deploy key there hides neither how the last release ended nor the change a Stage did not take.
 *
 * @module data/projections/project/projectSites
 */
import type { GitDelivery } from "../../../zerops/gitDelivery.ts";
import type { GroupFlow, GroupFlowStop } from "../../../zerops/groupFlow.ts";
import type { HqOperation } from "../../../zerops/hq/client.ts";
import type { HqDeliveryEnvironment, HqJob } from "../../../zerops/hq/environments.ts";
import { deployFollowText } from "../../../zerops/hq/deployAnswer.ts";
import { buildWords } from "../../../zerops/buildWords.ts";
import {
  STAGE_RESTARTING,
  stageLacksSentence,
  stageLacksState,
  type StageLacks,
} from "../../../zerops/stageLacks.ts";
import { changeOnStage } from "../../../zerops/stageMarks.ts";
import {
  comingLine,
  listedStopComing,
  stageMadeSaid,
  type StageMade,
  stopServes,
  type ListedStop,
  type StopComing,
} from "../../../zerops/stopComing.ts";
import {
  PRODUCTION_FAILED,
  PRODUCTION_RELEASING,
  environmentTitle,
  productionStanding,
} from "../../../zerops/work/placeLine.ts";
import type { ProjectionReads } from "../../store.ts";
import type { ApplicationFlowKey } from "../applicationFlow.ts";
import { hqNavigation } from "../hqNavigation.ts";
import { hqOperationOf } from "../hqOperation.ts";
import {
  applicationPlaceRead,
  chipWords,
  type PlaceLineRead,
  type PlatformItem,
  type ProductionChip,
} from "../place/placeLine.ts";
import { runningWork } from "../processes.ts";
import { projectFlow } from "../projectFlow.ts";
import { placedServicesGone } from "../placedServices.ts";
import { placeCreations } from "../placeOperations.ts";
import { setupOfProject } from "./projectSetup.ts";
import { environmentNameOf, placeBeingRemoved } from "./stagesBeingRemoved.ts";
import { appEnvironments } from "../appEnvironments.ts";

/** The tag's ink: red while Production is down, amber for trouble, busy while moving, ok once landed. */
export type SitesTone = "red" | "amber" | "neutral" | "busy" | "ok";

/** The places tag: its ink, its word and the whole state in a sentence (its tooltip and name). */
export interface SitesTag {
  readonly tone: SitesTone;
  readonly word: string;
  readonly sentence: string;
  /** A quiet mark: its dot alone, its sentence its name (a Stage being created). */
  readonly quiet?: true;
}

/** Each place's standing as a tab watches what lands on it (`headingLanding`). */
export interface SitesLine {
  /** `undefined` where the project has no Production. */
  readonly production:
    | {
        readonly git: GitDelivery | undefined;
        /** Its chip (`placeLine`); `undefined` while unread. */
        readonly chip: ProductionChip | undefined;
        readonly coming: StopComing | undefined;
        /** A build or deploy of it runs now, as Zerops says (`runningWork`). */
        readonly building: boolean;
        /** The platform marks a service of it failed. */
        readonly down: boolean;
        /** What the platform says of it lets its releases speak: it is not stopped, moved, checked or unread. */
        readonly stands: boolean;
        /** A release or a deploy of it is under way: how the one before ended is not said. */
        readonly moves: boolean;
        /** The version it runs, by name (`PlaceLineFacts.version`). */
        readonly runs: string | undefined;
      }
    | undefined;
  readonly stages: ReadonlyArray<{
    readonly projectId: string;
    readonly git: GitDelivery | undefined;
    /** How the tag names it: "Stage", or its own name where the project has several. */
    readonly word: string;
    readonly coming: StopComing | undefined;
    /** It serves: a deploy ran and it has a public address (`stopServes`). */
    readonly serves: boolean;
    /** It is still being made, and how far (`GroupFlowStop.beingMade`). */
    readonly made: StageMade | undefined;
    /** The values it waits for, whatever its place's one word says; none asked of one that is stopped. */
    readonly lacks?: StageLacks | undefined;
    /** Its name as its page heads it ("Stage 2"). */
    readonly title: string;
  }>;
}

/** A merged change as HQ names it on its jobs and a Work names it: its number and title. */
export interface SitesChange {
  readonly number: number;
  readonly title: string;
}

/**
 * A row's own Work as the tag leaves it to its line: its change, and whether HQ's Work row says the
 * release carrying it failed (its `failed` holds `release`).
 */
export interface SitesWork extends SitesChange {
  readonly releaseFailed: boolean;
}

/** What the tag says of the places. */
export interface SitesAnswer {
  /** The tag every device says; `undefined` while every place is calm or the release speaks. */
  readonly tag: SitesTag | undefined;
  /** Nothing is to be said of the places: what this tab watched land may say itself. */
  readonly calm: boolean;
  /**
   * The answer where the tag says Production's last release failed and the row's own Work is
   * carried by that release: its line says the failure; the other places still speak.
   */
  readonly besideRelease?: Omit<SitesAnswer, "besideRelease"> | undefined;
}

export interface ProjectSitesRead extends SitesAnswer {
  /**
   * The answer on a row whose own Work is `change`, where it differs: that change's Stage deploys
   * are the Work's to say (its line says how Stage took it); any other merged change still speaks.
   */
  readonly besideWork: ReadonlyArray<SitesAnswer & { readonly change: SitesChange }>;
  readonly line: SitesLine;
}

/** A tag and the place it speaks of: `production`, or a Stage by its word. */
interface PlaceTag extends SitesTag {
  readonly section: string;
  /** It says Production's last release failed. */
  readonly failedRelease?: true;
}

const PRODUCTION = "production";
/** A Stage being made, in the menu mark's name: "Stage 2 being created". */
const STAGE_BEING_CREATED = "being created";
const stageKey = (word: string) => `stage:${word.toLocaleLowerCase("en")}`;

const tagOf = (tone: SitesTone, word: string, sentence: string, section: string): PlaceTag => ({
  tone,
  word,
  sentence,
  section,
});

/** "fact · rest", the tag's way of saying a fact and what follows it. */
const sentenceOf = (fact: string, rest: string | undefined) =>
  rest === undefined || rest.length === 0 ? fact : `${fact} · ${rest}`;

/** What the tag says of each setup `projectSetup` answers: running, and waiting for its maker. */
const SETUP_WORDS: Readonly<
  Partial<Record<string, { readonly going: string; readonly waiting: string }>>
> = {
  environment: {
    going: "An environment is being set up",
    waiting: "Setting up an environment stopped",
  },
  deploy_key: {
    going: "Its deploy key is being set up",
    waiting: "Setting up its deploy key stopped",
  },
};

/** The Stage jobs a merged change speaks through, with each Stage's word. */
interface StageDeploys {
  readonly tier: "stage";
  readonly name: string;
  readonly jobs: ReadonlyArray<HqJob>;
  readonly gone?: ReadonlyArray<string> | undefined;
}

const sameChange = (one: SitesChange, other: SitesChange | undefined) =>
  one.number === other?.number && one.title === other.title;

/** The merged changes HQ names on the Stages' merge jobs, each once. */
function mergedChanges(deploys: ReadonlyArray<StageDeploys>): ReadonlyArray<SitesChange> {
  const changes: SitesChange[] = [];
  for (const { jobs } of deploys)
    for (const { cause, change } of jobs)
      if (cause === "merge" && change != null && !changes.some((one) => sameChange(one, change)))
        changes.push({ number: change.number, title: change.title });
  return changes;
}

/**
 * One tag for all the Stages: a failure, then an end not known, then a deploy under way. Each merged change is the one
 * HQ names on its merge's job, at the job's `ref`: a merge HQ named no change for (a push to main
 * on GitHub) says nothing here, nor the change a row's own Work says (`leave`).
 */
function stageDeployTag(
  deploys: ReadonlyArray<StageDeploys>,
  leave: SitesChange | undefined,
): PlaceTag | undefined {
  let unknown: PlaceTag | undefined;
  let busy: PlaceTag | undefined;
  for (const stage of deploys) {
    const merged = new Map<string, string>();
    for (const job of stage.jobs)
      if (
        job.cause === "merge" &&
        job.ref !== null &&
        job.change != null &&
        !sameChange(job.change, leave)
      )
        merged.set(job.ref, job.change.title);
    for (const [mergedSha, title] of merged) {
      const state = changeOnStage({ repos: [{ mergedSha }] }, [stage], "current-merge");
      if (state === undefined || state.kind === "live") continue;
      const section = stageKey(stage.name);
      if (state.kind === "not-known") {
        unknown ??= tagOf(
          "neutral",
          `It isn’t known whether Stage runs “${title}”`,
          sentenceOf(`“${title}” on Stage`, deployFollowText(state.job)),
          section,
        );
        continue;
      }
      const words = buildWords({ place: "stage", title, state });
      if (state.kind === "failed") return tagOf("amber", words.title, words.line, section);
      busy ??= tagOf("busy", "Deploying on Stage", words.line, section);
    }
  }
  return unknown ?? busy;
}

function placesTag(input: {
  readonly lines: PlaceLineRead;
  readonly line: SitesLine;
  readonly deploys: ReadonlyArray<StageDeploys>;
  readonly setup: ReadonlyArray<HqOperation>;
  readonly leave: SitesChange | undefined;
  /** Production's failed release is the row's Work's to say. */
  readonly leaveRelease: boolean;
}): PlaceTag | undefined {
  const { production, stages } = input.line;
  const prodChip = input.lines.production;
  const git = prodChip?.git ?? input.lines.stages?.git;
  if (prodChip !== undefined && production?.down === true)
    return tagOf("red", "Down", chipWords({ ...prodChip, state: "down" }), PRODUCTION);
  if (production?.coming?.kind === "failed") {
    const fact = sentenceOf("Production didn’t come up", production.coming.reason);
    return tagOf("amber", "Didn’t come up", fact, PRODUCTION);
  }
  const lacking = stages.find(({ lacks }) => lacks?.restarting === false);
  if (lacking?.lacks !== undefined)
    return tagOf(
      "amber",
      stageLacksState(lacking.lacks),
      stageLacksSentence(lacking.word, lacking.lacks),
      stageKey(lacking.word),
    );
  const stageDeploy = stageDeployTag(input.deploys, input.leave);
  if (stageDeploy?.tone === "amber") return stageDeploy;
  for (const stage of stages) {
    if (stage.coming?.kind !== "failed") continue;
    const fact = sentenceOf(`${stage.word} didn’t come up`, stage.coming.reason);
    return tagOf("amber", "Didn’t come up", fact, stageKey(stage.word));
  }
  const ended =
    production?.stands === true && !production.moves ? input.lines.releaseEnded : undefined;
  if (!input.leaveRelease && prodChip?.git === undefined && ended !== undefined) {
    const standing = productionStanding({
      chip: {
        state: "failed",
        ...(ended === "not-known" ? { releaseUnknown: true as const } : {}),
      },
    });
    const words =
      production?.runs === undefined
        ? standing.text
        : `${standing.text} · still runs ${production.runs}`;
    return {
      ...tagOf("amber", standing.label ?? PRODUCTION_FAILED, words, PRODUCTION),
      failedRelease: true,
    };
  }
  const stopped = input.setup.find((setup) => hqOperationOf(setup, setup.kind).kind === "waiting");
  const stoppedWords = stopped === undefined ? undefined : SETUP_WORDS[stopped.kind];
  if (stoppedWords !== undefined)
    return tagOf("amber", "Setting up stopped", stoppedWords.waiting, stageKey("Stage"));
  if (git !== undefined) {
    const section = prodChip?.git !== undefined ? PRODUCTION : stageKey("Stage");
    // A push under way holds the next release (`blocked`), yet nobody has anything to do about it.
    if (git.standing === "pushing") return tagOf("busy", "Pushing", git.line, section);
    return git.blocked || git.standing === "partly" || git.standing === "refused"
      ? tagOf("amber", "Push needs attention", git.line, section)
      : undefined;
  }
  if (prodChip?.state === "releasing" && production?.stands === true) {
    const standing = productionStanding({ chip: prodChip });
    const word =
      prodChip.next === undefined ? "Deploying" : (standing.label ?? PRODUCTION_RELEASING);
    return tagOf("busy", word, chipWords(prodChip), PRODUCTION);
  }
  if (production?.building === true)
    return tagOf("busy", "Deploying", "Production is deploying", PRODUCTION);
  if (production?.coming?.kind === "coming") {
    const line = comingLine("Production", production.coming);
    return tagOf("busy", "Coming up", sentenceOf(line.fact, line.rest), PRODUCTION);
  }
  if (stageDeploy !== undefined) return stageDeploy;
  const restarting = stages.find(({ lacks }) => lacks?.restarting === true);
  if (restarting?.lacks !== undefined)
    return tagOf(
      "busy",
      STAGE_RESTARTING,
      stageLacksSentence(restarting.word, restarting.lacks),
      stageKey(restarting.word),
    );
  // A Stage being made is said on its own row, with how far (`stageMadeSaid`); the menu, where
  // people look for what runs, marks it quietly: a dot with no word (Karel, 12-20 ~10:00).
  for (const stage of stages) {
    if (stage.made === undefined) continue;
    const said = stageMadeSaid(stage.made);
    const sentence = `${stage.title} ${STAGE_BEING_CREATED}`;
    return {
      ...tagOf(
        "busy",
        "Being created",
        said === undefined ? sentence : `${sentence} · ${said}`,
        stageKey(stage.word),
      ),
      quiet: true,
    };
  }
  // Each place's own setup, side by side: one says what it sets up, several how many.
  const open = input.setup.filter(
    (setup) =>
      SETUP_WORDS[setup.kind] !== undefined && hqOperationOf(setup, setup.kind).kind === "going",
  );
  const [first] = open;
  if (first === undefined) return undefined;
  const setupWords =
    open.length > 1
      ? `${open.length} places are being set up`
      : (SETUP_WORDS[first.kind]?.going ?? "An environment is being set up");
  // Said in the same quiet dot as the Stage being made it belongs to, so the menu's mark does
  // not flip between a word and a dot as HQ's setup and the Stage's steps take turns (#1340).
  return { ...tagOf("busy", "Setting up", setupWords, stageKey("Stage")), quiet: true };
}

/** Production being created, quietly; with a Stage being created too, both in one dot's name. */
function productionMadeTag(stageToo: boolean): PlaceTag {
  return {
    ...tagOf(
      "busy",
      "Being created",
      stageToo ? "2 places being created" : `Production ${STAGE_BEING_CREATED}`,
      PRODUCTION,
    ),
    quiet: true,
  };
}

/** Places HQ removes now, quietly, as one being created is marked. */
function removedTag(titles: ReadonlyArray<string>): PlaceTag {
  const [only] = titles;
  return {
    ...tagOf(
      "busy",
      "Being removed",
      titles.length === 1 && only !== undefined
        ? `${only} is being removed`
        : `${String(titles.length)} places being removed`,
      only === "Production" ? PRODUCTION : stageKey(only ?? "Stage"),
    ),
    quiet: true,
  };
}

/**
 * The places tag of one application, from its places as their lines say them: what each place is
 * doing (coming up, serving, deploying), HQ's merge deploys on its Stages, the setup HQ runs, and
 * whether HQ's Put live of the project runs, which says itself in the pill and on the Board, so
 * the tag says nothing of Production moving meanwhile.
 */
export function applicationSites(input: {
  /** The application's places as its flow reads them (`groupFlow`). */
  readonly flow: Pick<GroupFlow, "production" | "stages">;
  /** Every place's line (`placeLine`). */
  readonly lines: PlaceLineRead;
  /** What the platform says of a stop's project, by the stop's id; `undefined` while unread. */
  readonly itemOf: (stopId: string) => PlatformItem | undefined;
  /** A build or deploy of the stop's project runs now, as Zerops says (`runningWork`). */
  readonly buildingOf: (stopId: string) => boolean;
  /** HQ's jobs on a Stage, its pushes among them, by its stop's id. */
  readonly jobsOf: (stopId: string) => HqDeliveryEnvironment["jobs"] | undefined;
  /** A Stage's services Zerops answers are gone (`placedServicesGone`). */
  readonly goneOf?: ((stopId: string) => ReadonlyArray<string> | undefined) | undefined;
  /** The setups HQ runs on the application, each place's own (`projectSetup`). */
  readonly setup: ReadonlyArray<HqOperation>;
  /** HQ's Put live of the project runs. */
  readonly releasing: boolean;
  /** The places HQ removes now, each as its page heads it ("Stage 2", "Production"). */
  readonly removing: ReadonlyArray<string>;
}): ProjectSitesRead {
  const { flow, lines } = input;
  const placeOf = (stop: GroupFlowStop) => lines.places[stop.id];
  const listedOf = (stop: GroupFlowStop): ListedStop => {
    const item = input.itemOf(stop.id);
    return {
      stop,
      projectStatus: item?.status,
      services: item?.services?.statuses,
      building: placeOf(stop)?.building === true,
      routes: stop.addresses.filter(({ state }) => state === "live").length,
      addressPending: placeOf(stop)?.addressPending,
    };
  };
  const stages = flow.stages.map((stop) => ({ stop, name: placeOf(stop)?.name ?? stop.name }));
  const wordOf = (name: string) => (stages.length > 1 ? environmentTitle("stage", name) : "Stage");
  const productionStop = "stop" in flow.production ? flow.production.stop : undefined;
  const productionServing = productionStop && placeOf(productionStop)?.serving;
  const line: SitesLine = {
    production:
      flow.production.kind === "absent" || flow.production.kind === "outside"
        ? undefined
        : {
            git: productionStop?.git,
            chip: lines.production,
            coming:
              productionStop === undefined || productionStop.git !== undefined
                ? undefined
                : listedStopComing("production", listedOf(productionStop)),
            building: productionStop !== undefined && input.buildingOf(productionStop.id),
            down: productionStop?.git === undefined && productionServing === "down",
            stands:
              flow.production.kind !== "checking" &&
              (productionServing === undefined || productionServing === "serving"),
            moves: flow.production.kind === "releasing" || flow.production.kind === "deploying",
            runs: productionStop === undefined ? undefined : placeOf(productionStop)?.version,
          },
    stages: stages.map(({ stop, name }) => ({
      projectId: stop.id,
      git: stop.git,
      word: wordOf(name),
      coming: stop.git === undefined ? listedStopComing("stage", listedOf(stop)) : undefined,
      serves: stopServes(listedOf(stop)),
      made: stop.beingMade,
      lacks: placeOf(stop)?.serving === "stopped" ? undefined : stop.lacks,
      title: environmentTitle("stage", name),
    })),
  };
  const deploys = stages.flatMap(({ stop, name }): ReadonlyArray<StageDeploys> => {
    const jobs = input.jobsOf(stop.id)?.filter((job): job is HqJob => job.kind !== "push") ?? [];
    return jobs.length === 0 ? [] : [{ tier: "stage", name, jobs, gone: input.goneOf?.(stop.id) }];
  });
  const tagOnly = (leave: SitesChange | undefined, leaveRelease: boolean) => {
    const placed = placesTag({ lines, line, deploys, setup: input.setup, leave, leaveRelease });
    // Production being created (HQ's Put live runs, or its first release goes out while it
    // serves nothing yet) is marked as a Stage being created is: a quiet dot, never a word over
    // what the pill and its row say (Karel, 12-20 10:55); a trouble tag still speaks over it.
    const prodChip = lines.production;
    const making =
      input.releasing ||
      (prodChip?.state === "releasing" &&
        prodChip.git === undefined &&
        prodChip.version === undefined);
    const quietOrNone = placed === undefined || placed.tone === "busy";
    // A place being removed is marked as one being created: the same quiet dot (Karel 12-20 14:11).
    const found =
      making && quietOrNone
        ? productionMadeTag(placed?.quiet === true)
        : input.removing.length > 0 && placed === undefined
          ? removedTag(input.removing)
          : placed;
    return {
      found,
      answer: {
        tag:
          found === undefined
            ? undefined
            : {
                tone: found.tone,
                word: found.word,
                sentence: found.sentence,
                ...(found.quiet === true ? { quiet: true as const } : {}),
              },
        calm: found === undefined,
      },
    };
  };
  const answerOf = (leave: SitesChange | undefined): SitesAnswer => {
    const { found, answer } = tagOnly(leave, false);
    return found?.failedRelease === true
      ? { ...answer, besideRelease: tagOnly(leave, true).answer }
      : answer;
  };
  const answer = answerOf(undefined);
  const besideWork = mergedChanges(deploys).flatMap((change) => {
    const beside = answerOf(change);
    return sameAnswer(beside, answer) ? [] : [{ ...beside, change }];
  });
  return { ...answer, besideWork, line };
}

const sameAnswer = (one: SitesAnswer | undefined, other: SitesAnswer | undefined): boolean =>
  one === undefined || other === undefined
    ? one === other
    : one.calm === other.calm &&
      one.tag?.tone === other.tag?.tone &&
      one.tag?.word === other.tag?.word &&
      one.tag?.sentence === other.tag?.sentence &&
      one.tag?.quiet === other.tag?.quiet &&
      sameAnswer(one.besideRelease, other.besideRelease);

/**
 * What the tag says on a row whose own Work is `work`: the answer beside its change, and beside the
 * failed release HQ says carries it. Elsewhere (no Work, or one no place speaks of) the tag's own.
 */
export function sitesBesideWork(
  sites: ProjectSitesRead,
  work: SitesWork | undefined,
): Omit<SitesAnswer, "besideRelease"> {
  if (work === undefined) return sites;
  const answer = sites.besideWork.find(({ change }) => sameChange(change, work)) ?? sites;
  return work.releaseFailed ? (answer.besideRelease ?? answer) : answer;
}

/**
 * `project.sites` · the application's places' lines, its flow and the platform's projects, the
 * builds Zerops runs, HQ's Stage jobs and the operation HQ runs on it · the places tag.
 */
export function sitesOfApplication(
  read: ProjectionReads,
  key: ApplicationFlowKey,
): ProjectSitesRead {
  const orgId = key.organization.organizationId;
  const { appId, hqAddress, viewer } = key;
  const { flow, projectOf, itemOf, line } = applicationPlaceRead(read, key);
  const environments =
    read.derived(projectFlow, { orgId, appId, hqAddress, viewer })?.stageEnvironments ?? [];
  const gone = read.derived(placedServicesGone, { orgId, appId });
  const app = read.derived(hqNavigation, orgId).structure?.apps.find(({ id }) => id === appId);
  return applicationSites({
    flow,
    lines: line,
    itemOf,
    buildingOf: (stopId) => {
      const projectId = projectOf(stopId);
      return (
        projectId !== undefined &&
        read.derived(runningWork, { orgId, projectId }).kind === "running"
      );
    },
    jobsOf: (stopId) => environments.find(({ id }) => id === stopId)?.jobs,
    goneOf: (stopId) => gone[stopId],
    setup: read.derived(setupOfProject, { orgId, appId }),
    releasing:
      hqOperationOf(placeCreations(app, "production").at(-1)?.operation, "put_live").kind ===
      "going",
    removing: (read.derived(appEnvironments, { orgId, appId }).environments ?? []).flatMap(
      (entry) =>
        placeBeingRemoved(read, entry)
          ? [environmentTitle(entry.tier, environmentNameOf(read, entry, app?.name))]
          : [],
    ),
  });
}
