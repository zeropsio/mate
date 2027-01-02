/**
 * A change's moment, assembled once from HQ's record of it: its card in the conversation, its
 * task's head and its sheet all read this one answer. Each surface hands over HQ's record, its
 * standing (`workStep`'s step, `changeWorkPeople`, the presses HQ offers the reader) and
 * what only that surface knows (the crew that built it, a Merge this tab pressed); none builds the
 * moment's facts itself.
 */
import type { HqChange, HqChangePress, HqMergeRoute } from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";

import { changeUsesGithub, type PressContext } from "../applicationLadder.ts";
import { listChangeWords } from "../changeWords.ts";
import { changeCheck } from "./checkWords.ts";
import { baseNote } from "../baseNote.ts";
import { changeRepoWords, isDesignChange, isRecipeChange } from "../projectFlow.ts";
import type { StandingReader } from "../standingReader.ts";
import { mergedByOf } from "./changeByline.ts";
import type {
  ProcessCrew,
  ProcessHold,
  ProcessMainCheck,
  ProcessMate,
  ProcessNamedDraft,
  WorkProcess,
} from "./processSteps.ts";
import {
  draftAccepts,
  namedPerson,
  openedPullRequest,
  offeredHold,
  previewCheck,
  workMoment,
  type ChangeWorkPeople,
  type WorkChangeFacts,
  type WorkChangeRecord,
  type WorkNextRelease,
} from "./workCard.ts";
import { mergeAskOf } from "./mergeAsk.ts";
import type { DraftWork } from "./turnSubject.ts";
import type { WorkStep } from "./workStep.ts";
/** HQ's record of a change, as far as its moment reads it: its navigation row or its detail. */
export interface ChangeWorkRecord extends WorkChangeRecord {
  readonly mateWork?: HqChange["mateWork"];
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
  readonly mergeRefusal?: HqChange["mergeRefusal"];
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
  readonly actions?: ReadonlyArray<import("../changeAct.ts").ReviewAction>;
  readonly step: WorkStep;
  readonly people: ChangeWorkPeople;
  readonly presses: ReadonlyArray<HqChangePress>;
}

/** What only the surface drawing the change knows. */
export interface ChangeWorkLocal {
  readonly mainBuilding?: boolean | undefined;
  readonly reading?: ReturnType<typeof listChangeWords>;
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

/** A change's moment and what holds it short of its merge. */
export interface ChangeWorkMoment {
  /** The moment it stands at; `null` where it has no steps. */
  readonly process: WorkProcess | null;
  readonly hold: ProcessHold | undefined;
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
  { step, people, presses: admitted, actions }: ChangeWorkStanding,
  reader: Omit<StandingReader, "clock"> &
    Partial<Pick<StandingReader, "clock">> & {
      readonly mate: ProcessMate;
    },
  local: ChangeWorkLocal = {},
): ChangeWorkMoment {
  const open =
    change.said && (step.state === "making" || step.state === "checked") ? change.said : undefined;
  const check = open
    ? changeCheck(change, {
        mate: reader.mateName,
        person: reader.person,
        ...(reader.clock && { time: reader.clock }),
        ...(local.mainBuilding && { mainPreviewBuilding: true }),
        ...(reader.mate.stopped && { host: { stopped: true, canStart: true } }),
      })
    : undefined;
  const reading =
    open &&
    (local.reading ??
      listChangeWords(
        { ...change, atWork: local.atWork ?? undefined, crew: local.crew },
        {
          ...reader,
          userId: people.reader.id,
        },
        check,
      ));
  const presses = reading
    ? reading.may.flatMap(({ act }) => {
        if (!admitted.includes(act)) return [];
        if (act !== "stop") return [act];
        const shown =
          check?.active &&
          actions?.some(
            (action) =>
              "write" in action &&
              action.write.kind === "stop-preview-build" &&
              action.write.buildId === check.id,
          );
        return shown ? [act] : [];
      })
    : [];
  const ask = mergeAskOf(change, presses, reader);
  const offer = actions?.find((action) => action.press === "ask");
  const mergeAsking = ask && offer && "write" in offer ? { ...ask, offer } : ask;
  const hold = reading
    ? offeredHold(reading, step, people.holder, presses, change.standing, change.repos, check)
    : undefined;
  const word = reading?.now.word;
  // A Draft not handed over yet: its Work stands open, running only while its Mate is known to be at it.
  const unfinished = word === "making" && reading?.now.moving !== true;
  const changing =
    word === "making" ||
    (reading?.may.some(
      (item) =>
        "not" in item &&
        (item.not === "mate-works" || (item.not === "mate-repairs" && reading.now.moving)),
    ) ??
      false);
  const includes = baseNote({ holds: change.holds }).find(({ kind }) => kind === "includes");
  const waitsOn = word?.startsWith("waits-base") ? reading?.facts.related : undefined;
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
  const accepts = draftAccepts(presses, {
    ...local.ladder,
    github: changeUsesGithub(change),
    mateName: reader.mateName,
  });
  const facts: WorkChangeFacts = {
    number: change.number,
    builtMs: local.builtMs,
    step,
    ...(reading && {
      offered: {
        waits: change.asks === true && !changing,
        reading,
        order: presses,
        check,
        accepts,
        mergeAsking,
      },
    }),
    ...(reach === undefined ? {} : { reach }),
    ...(setupVerdict === undefined ? {} : { setupVerdict }),
    record: change,
    person: reader.person,
    picture: reader.picture,
    ...(pullRequest === undefined ? {} : { pullRequest }),
    check: previewCheck(
      check || step.state === "merged" || step.state === "live" ? change.previewBuild : undefined,
    ),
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
    // Nothing holds it any more and HQ merges it by itself: in the seconds before HQ takes it, its
    // merge is under way for every reader.
    merging: local.merging === true,
    mergedAt: change.mergedAt,
    ...mergedWhoOf(change, reader),
    ...mainChecksOf(change),
    ...(change.nextRelease === undefined ? {} : { nextRelease: change.nextRelease }),
    ...(change.releases === undefined ? {} : { releases: change.releases }),
    ...(hold === undefined ? {} : { hold }),
    // Every Accept HQ offers the reader, in HQ's order, in the words every surface gives them.
    accepts,
    ...(change.heldBy === undefined ? {} : { heldBy: change.heldBy }),
    mayDrop: presses.includes("drop"),
    nothingToMerge: repos.length > 0 && repos.every(({ mergeability }) => mergeability === "empty"),
    mayTryAgain: presses.includes("try-again"),
    maySendBack: presses.includes("send-back"),

    mayMerge: presses.includes("merge"),
    ...(mergeAsking === undefined ? {} : { mergeAsking }),
    changing,
    ...(unfinished && { mateWait: { on: "finish" } }),
    ...(includes === undefined ? {} : { includes: includes.numbers.map(named) }),
    ...(waitsOn === undefined ? {} : { waitsOn: named(waitsOn) }),
    setup: isRecipeChange({ repos }),
    ...(design ? { design } : {}),
    ...(word === "waits-setup" && reading?.facts.related
      ? { setupWith: reading.facts.related }
      : {}),
  };
  const process = workMoment({ mate: reader.mate, owner: people.owner, crew: local.crew }, facts);
  return { process, hold };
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
