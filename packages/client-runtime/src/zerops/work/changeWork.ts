/**
 * A change's moment, assembled once from HQ's record of it: its card in the conversation, its
 * task's head and its sheet all read this one answer. Each surface hands over HQ's record, its
 * standing (`changeWorkStep`'s step, `changeWorkPeople`, the presses HQ offers the reader) and
 * what only that surface knows (the crew that built it, a Merge this tab pressed); none builds the
 * moment's facts itself.
 */
import type { HqChange, HqChangePress, HqMergeRoute } from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";

import { changeUsesGithub, type PressContext } from "../applicationLadder.ts";
import { baseNote } from "../baseNote.ts";
import { changeRepoWords, isDesignChange, isRecipeChange } from "../projectFlow.ts";
import type { StandingReader } from "../standingReader.ts";
import { mergedByOf } from "./changeByline.ts";
import { standingFacts } from "../standingTable.ts";
import type {
  ProcessCrew,
  ProcessHold,
  ProcessMainCheck,
  ProcessMate,
  ProcessMateWait,
  ProcessNamedDraft,
  WorkProcess,
} from "./processSteps.ts";
import {
  draftAccepts,
  namedPerson,
  openedPullRequest,
  previewCheck,
  workHold,
  workMoment,
  workNamed,
  type ChangeWorkPeople,
  type WorkChangeFacts,
  type WorkChangeRecord,
  type WorkNextRelease,
} from "./workCard.ts";
import { workRevisionInProgress } from "./changeReviewOffers.ts";
import { reposToldApart } from "./changeRepos.ts";
import { mergeAskOf } from "./mergeAsk.ts";
import type { DraftWork } from "./turnSubject.ts";
import {
  clashTurn,
  copyStanding,
  draftClashes,
  previewFailedRepo,
  previewFailureReason,
  type WorkStep,
} from "./workStep.ts";

/** HQ's record of a change, as far as its moment reads it: its navigation row or its detail. */
export interface ChangeWorkRecord extends WorkChangeRecord {
  readonly number: number;
  readonly title?: string | undefined;
  /** HQ's Work verdict: its detail record's, which navigation never carries. */
  readonly work?: HqChange["work"] | undefined;
  /** Each repository it touches, in its merge order, with its route and pull request there. */
  readonly repos?:
    | ReadonlyArray<{
        readonly repo: string;
        readonly mergeRoute?: HqMergeRoute | undefined;
        readonly pullRequest?: Pick<HqPullRequest, "number" | "state" | "url"> | undefined;
        /** Its landing there, `null` until it merged; its detail carries it, navigation does not. */
        readonly mergedSha?: string | null | undefined;
        /** How it merges there, as HQ judged it; its detail carries it, navigation does not. */
        readonly mergeability?: HqChange["repos"][number]["mergeability"] | undefined;
        /** Once merged there: whether GitHub merged a head no person merged in Mate. */
        readonly landedOutside?: boolean | undefined;
      }>
    | undefined;
  readonly merge?: Pick<NonNullable<HqChange["merge"]>, "repos" | "state" | "by"> | undefined;
  /** Why HQ refused its last Merge, and in which repository. */
  readonly mergeRefusal?: Pick<NonNullable<HqChange["mergeRefusal"]>, "repo"> | undefined;
  readonly mergedAt?: string | null | undefined;
  /** Who is asked to merge it, and whom a reader who may not could ask. */
  readonly mergeAsks?: HqChange["mergeAsks"] | undefined;
  readonly mergeCandidates?: HqChange["mergeCandidates"] | undefined;
  readonly heldBy?: number | undefined;
  /** The Drafts HQ combined into it, among those it holds. */
  readonly holds?: HqChange["holds"] | undefined;
  /** The Accepted change it is built on, which merges first (HQ's `base`). */
  readonly base?: HqChange["base"] | undefined;
  /** The titles of the Drafts it holds, by number. */
  readonly named?: Readonly<Record<number, string>> | undefined;
  /** HQ's standing, offers and turn: whether its Mate took the notice of a failure. */
  readonly standing?: HqChange["standing"] | undefined;
  readonly may?: HqChange["may"] | undefined;
  readonly asks?: HqChange["asks"] | undefined;
  /** HQ's next move on it: who is on a clash with main. */
  readonly next?: HqChange["next"] | undefined;
  /** Its way through Production's releases (`changeReleaseHistory`). */
  readonly releases?: WorkChangeFacts["releases"];
  /** The application's next release, which may carry it once merged. */
  readonly nextRelease?: WorkNextRelease | undefined;
}

/** Where HQ stands the change for this reader: its step, whom it names, what it offers them. */
export interface ChangeWorkStanding {
  readonly step: WorkStep;
  readonly people: ChangeWorkPeople;
  readonly presses: ReadonlyArray<HqChangePress>;
}

/** What only the surface drawing the change knows. */
export interface ChangeWorkLocal {
  /** How long the run that opened it worked: its Draft's build. */
  readonly builtMs?: number | undefined;
  /** The Stage environments a merge feeds, for the Accept and Merge words. */
  readonly ladder?: Pick<PressContext, "mainStages"> | undefined;
  readonly crew?: ProcessCrew | undefined;
  /** What HQ's Merge does here, where its delivery says more than the plain words. */
  readonly mergeSays?: string | undefined;
  /** This tab pressed its Merge. */
  readonly merging?: boolean | undefined;
  /**
   * Its Mate is at work on it (`draftAtWork`), though it has pushed nothing HQ knows of yet: known to
   * be changing it, or only its copy's conversation goes on.
   */
  readonly atWork?: DraftWork | null | undefined;
}

/** A change's moment and what holds it short of its merge (`workHold`). */
export interface ChangeWorkMoment {
  /** The moment it stands at; `null` where it has no steps. */
  readonly process: WorkProcess | null;
  readonly hold: ProcessHold | undefined;
}

/**
 * Whether its Mate is at work on a change, the one answer its card and Needs you read: its Mate's
 * turn is known to work on it (`draftAtWork`'s `changing`, or its `resumesAt`: a rework paused for
 * a usage limit, which resumes on it), before any push, so nobody accepts what is still being
 * worked on, nor presses an ask the paused rework would be replaced by at its reset. Where HQ asks
 * someone (a failed check's fix, bringing main in), that ask stands until a turn of its Mate takes
 * it up: a standing left over from the notice its Mate took and set aside is no work, and neither
 * is a conversation that only holds its copy (`waits`), which claims no change. Where HQ asks
 * nobody for its next step, also HQ's word: its Mate pushes to its Draft, a watcher sees it at
 * work that is not ready yet, or its standing says a failed check is being revised; else its
 * copy's conversation goes on (`waits`).
 */
export function changeBeingChanged(input: {
  readonly atWork: DraftWork | null | undefined;
  readonly cell: WorkStep["cell"];
  readonly readyDraft: boolean;
  readonly hold: ProcessHold | undefined;
  readonly revising: boolean;
}): boolean {
  const known = input.atWork !== null && input.atWork !== undefined && input.atWork !== "waits";
  if (known) return true;
  if (input.hold?.press !== undefined) return false;
  return (
    input.atWork === "waits" ||
    input.cell === "D1" ||
    input.cell === "D10" ||
    input.cell === "D11" ||
    (input.cell === "D9" && !input.readyDraft) ||
    (input.hold?.failed === true && input.revising)
  );
}

const ACCEPTS: ReadonlySet<HqWorkAsk["kind"]> = new Set(["accept", "accept-merge", "review"]);
const REPAIRS: ReadonlySet<HqWorkAsk["kind"]> = new Set(["fix", "retry", "rebuild"]);

/**
 * Whether its Mate has a change in hand while HQ asks somebody about it, where only navigation's
 * record of it is held: that record carries no Work verdict, so the change has no steps to read
 * (`changeWorkProcess`). HQ's own rule (`waits`): a crew at work on it, a turn known to be about
 * it, or its copy's conversation going on, which leaves a press that frees the change to the reader.
 */
export function askInMatesHands(
  ask: HqWorkAsk["kind"],
  change: Parameters<typeof isRecipeChange>[0],
  local: Pick<ChangeWorkLocal, "atWork" | "crew">,
): boolean {
  if (isRecipeChange(change)) return false;
  if (local.crew !== undefined) return true;
  if (local.atWork === undefined || local.atWork === null) return false;
  return ACCEPTS.has(ask) || (local.atWork !== "waits" && REPAIRS.has(ask));
}

/**
 * The newer work its Draft holds that its Mate has not handed over (HQ stands the Draft working):
 * named for whom HQ asks to describe it, else its Mate, with the accepted version it stands beside.
 */
function newerWorkOf(
  change: Pick<ChangeWorkRecord, "standing" | "next" | "acceptedVersion">,
  reader: Pick<StandingReader, "mateName" | "person">,
): { readonly by: string; readonly version?: number | undefined } | undefined {
  if (change.standing?.draft?.kind !== "working") return undefined;
  const describer =
    change.next?.move === "describe" ? workNamed(change.next, reader)?.name : undefined;
  return { by: describer ?? reader.mateName, version: change.acceptedVersion?.number };
}

/** The repository HQ refused its Merge in, where it touches several (the one C9's words name). */
function mergeRefusedRepo(change: ChangeWorkRecord): string | undefined {
  return (change.repos?.length ?? 0) > 1 ? change.mergeRefusal?.repo : undefined;
}

/**
 * Who merged it, as HQ's standing says: GitHub only where it was merged there, outside Mate (a
 * Merge pressed in Mate may travel through GitHub, which is no merger); else the person HQ
 * recorded, and nobody where a rule merged it.
 */
function mergedWhoOf(
  change: ChangeWorkRecord,
  names: Parameters<typeof namedPerson>[1],
): Pick<WorkChangeFacts, "mergedOnGithub" | "mergedBy"> {
  const ended = change.standing?.change;
  if (ended?.kind !== "merged") return {};
  if (ended.reason === "on GitHub") return { mergedOnGithub: true };
  const by = ended.note === "by rule" ? undefined : mergedByOf(change.merge);
  return by === undefined ? {} : { mergedBy: namedPerson(by, names) };
}

/**
 * How far a change can go: HQ's reach of it, and none for a design's own change, which nothing
 * runs though a release tags the repository it is in.
 */
export const changeReach = (
  change: Pick<ChangeWorkRecord, "work" | "repos" | "title">,
): NonNullable<ChangeWorkRecord["work"]>["reach"] =>
  isDesignChange({ repos: change.repos ?? [], title: change.title })
    ? undefined
    : change.work?.reach;

/**
 * The one moment a change stands at, for its Mate and the reader: its Accepts as HQ offers them in
 * HQ's order, its pull request, its Preview check, its hold, its merge, Stage and release.
 */
export function changeWorkProcess(
  change: ChangeWorkRecord,
  { step, people, presses }: ChangeWorkStanding,
  reader: Pick<StandingReader, "mateName" | "userId" | "person" | "picture"> & {
    readonly mate: ProcessMate;
  },
  local: ChangeWorkLocal = {},
): ChangeWorkMoment {
  const mergeAsking = mergeAskOf(change, presses, reader);
  const { clashes, behind } = copyStanding(change);
  // A Draft ready to accept: its own clash, never the accepted version's, which it may settle.
  const clashing = step.readyDraft === true ? draftClashes(change) : clashes;
  const clashIn = reposToldApart(clashing ?? [], change.repos);
  const movedIn = reposToldApart(behind ?? [], change.repos);
  const asked = workHold(step, change.work?.ask, {
    mateName: reader.mateName,
    who: people.holder,
    reason: previewFailureReason(change.previewBuild),
    repo: step.cell === "C9" ? mergeRefusedRepo(change) : previewFailedRepo(change.previewBuild),
    told:
      standingFacts({ standing: change.standing, may: change.may, asks: change.asks })?.notice ===
      "taken",
    clashIn,
    newer: newerWorkOf(change, reader),
    offers: presses,
  });
  const being = {
    cell: step.cell,
    readyDraft: step.readyDraft === true,
    hold: asked,
    revising: workRevisionInProgress(change.standing),
  };
  const changing = changeBeingChanged({ ...being, atWork: local.atWork });
  // A setup change waiting for the setup it builds on: the change HQ names as bringing it.
  const setupWaits = change.standing?.change;
  // Held only by its copy's conversation going on, or by its rework's usage limit: nothing else
  // says its Mate is changing it now. A Draft HQ stands not handed over (D1), or a newer version
  // beside its accepted one not handed over (D10), with no turn of its Mate known at work on it
  // waits for its Mate to finish it: its turn may have ended without a handover, and only a known
  // turn says its Mate is changing it now.
  const atWork = local.atWork;
  const mateWait: ProcessMateWait | undefined =
    !changing || atWork === "changing"
      ? undefined
      : atWork === undefined || atWork === null
        ? step.cell === "D1" || step.cell === "D10"
          ? { on: "finish" }
          : undefined
        : changeBeingChanged({ ...being, atWork: null })
          ? undefined
          : atWork === "waits"
            ? { on: "work" }
            : { on: "resume", at: atWork.resumesAt };
  // A turn of its Mate at work on it takes up what HQ asked: the ask's press waits until it stops.
  // A failed check says so itself (`failedModel`).
  const hold =
    changing && asked?.press !== undefined && !asked.failed
      ? { ...asked, press: undefined }
      : asked;
  const includes = baseNote({ holds: change.holds }).find(({ kind }) => kind === "includes");
  const waitsOn = step.cell === "C6c" ? change.base?.number : undefined;
  const named = (number: number): ProcessNamedDraft => {
    const title = change.named?.[number];
    return title === undefined ? { number } : { number, title };
  };
  // The card names one pull request: its first repository's that has one, as HQ's task fields do.
  const pullRequest = openedPullRequest(
    change.repos?.find((entry) => entry.pullRequest !== undefined)?.pullRequest,
  );
  const repos = change.repos ?? [];
  const design = isDesignChange({ repos, title: change.title });
  const reach = changeReach(change);
  const setupVerdict = change.work?.setup;
  const facts: WorkChangeFacts = {
    number: change.number,
    builtMs: local.builtMs,
    step,
    ...(reach === undefined ? {} : { reach }),
    ...(setupVerdict === undefined ? {} : { setupVerdict }),
    record: change,
    person: reader.person,
    picture: reader.picture,
    ...(pullRequest === undefined ? {} : { pullRequest }),
    check: previewCheck(change.previewBuild),
    merger: people.merger,
    turn: people.turn,
    // Several repositories merge one after another, in HQ's order: the Merge step names those left
    // and each merged, in Mate or on GitHub outside it (HQ's `landedOutside`).
    ...(change.repos !== undefined && change.repos.length > 1
      ? {
          repoMerges: change.repos.map(({ repo, mergedSha, landedOutside }) =>
            mergedSha == null
              ? { repo: changeRepoWords(repo) }
              : {
                  repo: changeRepoWords(repo),
                  merged: landedOutside === true ? "on GitHub" : "in Mate",
                },
          ),
        }
      : {}),
    mergeSays: local.mergeSays,
    merging: local.merging,
    mergedAt: change.mergedAt,
    ...mergedWhoOf(change, reader),
    ...mainChecksOf(change),
    ...(change.nextRelease === undefined ? {} : { nextRelease: change.nextRelease }),
    ...(change.releases === undefined ? {} : { releases: change.releases }),
    ...(hold === undefined ? {} : { hold }),
    // Every Accept HQ offers the reader, in HQ's order, in the words every surface gives them.
    accepts: draftAccepts(presses, {
      ...local.ladder,
      github: changeUsesGithub(change),
      mateName: reader.mateName,
    }),
    ...(change.heldBy === undefined ? {} : { heldBy: change.heldBy }),
    mayDrop: presses.includes("drop"),
    nothingToMerge: repos.length > 0 && repos.every(({ mergeability }) => mergeability === "empty"),
    mayTryAgain: presses.includes("try-again"),
    maySendBack: presses.includes("send-back"),
    ...(clashing === undefined ? {} : { clashes: clashTurn(change) }),
    ...(clashIn === undefined ? {} : { clashIn }),
    ...(movedIn === undefined ? {} : { movedIn }),
    mayStop: presses.includes("stop"),
    mayMerge: presses.includes("merge"),
    ...(mergeAsking === undefined ? {} : { mergeAsking }),
    changing,
    mateWait,
    ...(includes === undefined ? {} : { includes: includes.numbers.map(named) }),
    ...(waitsOn === undefined ? {} : { waitsOn: named(waitsOn) }),
    setup: isRecipeChange({ repos }),
    ...(design ? { design } : {}),
    ...(setupWaits?.kind === "merge-waits" &&
    setupWaits.reason === "setup" &&
    setupWaits.with != null
      ? { setupWith: setupWaits.with }
      : {}),
  };
  return {
    process: workMoment({ mate: reader.mate, owner: people.owner, crew: local.crew }, facts),
    hold,
  };
}

/**
 * Main's GitHub checks after a forced merge, each repository HQ reads them on (`merge.repos[].ci`),
 * the repository named where the change merged several; none before HQ's first read.
 */
function mainChecksOf(change: Pick<ChangeWorkRecord, "merge">): {
  readonly mainChecks?: ReadonlyArray<ProcessMainCheck>;
} {
  const repos = change.merge?.repos ?? [];
  const several = repos.length > 1;
  const mainChecks = repos.flatMap(({ repo, ci }) =>
    ci === undefined
      ? []
      : [
          {
            ...(several ? { repo } : {}),
            verdict: ci.verdict,
            done: ci.done,
            total: ci.total,
            failed: ci.failed,
            reason: ci.reason,
            watch: ci.watch,
          },
        ],
  );
  return mainChecks.length === 0 ? {} : { mainChecks };
}
