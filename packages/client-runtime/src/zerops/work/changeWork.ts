/**
 * A change's moment, assembled once from HQ's record of it: its card in the conversation, its
 * task's head and its sheet all read this one answer. Each surface hands over HQ's record, its
 * standing (`changeWorkStep`'s step, `changeWorkPeople`, the presses HQ offers the reader) and
 * what only that surface knows (the crew that built it, a Merge this tab pressed, the Draft's site
 * it can open); none builds the moment's facts itself.
 */
import type { HqChange, HqChangePress } from "@t3tools/shared/hqChanges";

import type { PressContext } from "../applicationLadder.ts";
import type { StandingReader } from "../standingReader.ts";
import type { ProcessCrew, ProcessHold, ProcessMate, WorkProcess } from "./processSteps.ts";
import {
  draftAccepts,
  openedPullRequest,
  previewCheck,
  workHold,
  workMoment,
  type ChangeWorkPeople,
  type WorkChangeFacts,
  type WorkChangeRecord,
  type WorkNextRelease,
} from "./workCard.ts";
import type { WorkStep } from "./workStep.ts";

/** HQ's record of a change, as far as its moment reads it: its navigation row or its detail. */
export interface ChangeWorkRecord extends WorkChangeRecord {
  readonly number: number;
  readonly repo: string;
  /** HQ's Work verdict: its detail record's, which navigation never carries. */
  readonly work?: HqChange["work"] | undefined;
  readonly mergeRoute?: HqChange["mergeRoute"] | undefined;
  readonly pullRequest?: Pick<NonNullable<HqChange["pullRequest"]>, "number" | "state"> | undefined;
  readonly merge?: Pick<NonNullable<HqChange["merge"]>, "via"> | undefined;
  readonly mergedAt?: string | null | undefined;
  readonly heldBy?: number | undefined;
  /** The release it went live in. */
  readonly live?: WorkChangeFacts["live"];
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
  /** The offer to open its Draft's site during Accept. */
  readonly site?: WorkChangeFacts["site"];
}

/** A change's moment and what holds it short of its merge (`workHold`). */
export interface ChangeWorkMoment {
  /** The moment it stands at; `null` where it has no steps. */
  readonly process: WorkProcess | null;
  readonly hold: ProcessHold | undefined;
}

/**
 * The one moment a change stands at, for its Mate and the reader: its Accepts as HQ offers them in
 * HQ's order, its pull request, its Preview check, its hold, its merge, Stage and release.
 */
export function changeWorkProcess(
  change: ChangeWorkRecord,
  { step, people, presses }: ChangeWorkStanding,
  reader: Pick<StandingReader, "mateName" | "person"> & { readonly mate: ProcessMate },
  local: ChangeWorkLocal = {},
): ChangeWorkMoment {
  const hold = workHold(step, change.work?.ask, { mateName: reader.mateName, who: people.holder });
  const pullRequest = openedPullRequest(change.pullRequest);
  const reach = change.work?.reach;
  const facts: WorkChangeFacts = {
    number: change.number,
    builtMs: local.builtMs,
    step,
    ...(reach === undefined ? {} : { reach }),
    record: change,
    person: reader.person,
    ...(pullRequest === undefined ? {} : { pullRequest }),
    check: previewCheck(change.previewBuild),
    merger: people.merger,
    mergeSays: local.mergeSays,
    merging: local.merging,
    mergedAt: change.mergedAt,
    ...(change.merge?.via === "github" ? { mergedOnGithub: true } : {}),
    ...(change.nextRelease === undefined ? {} : { nextRelease: change.nextRelease }),
    ...(change.live === undefined ? {} : { live: change.live }),
    ...(hold === undefined ? {} : { hold }),
    // Every Accept HQ offers the reader, in HQ's order, in the words every surface gives them.
    accepts: draftAccepts(presses, {
      ...local.ladder,
      repo: change.repo,
      mergeRoute: change.mergeRoute,
      mateName: reader.mateName,
    }),
    ...(change.heldBy === undefined ? {} : { heldBy: change.heldBy }),
    ...(local.site === undefined ? {} : { site: local.site }),
    mayDrop: presses.includes("drop"),
    mayTryAgain: presses.includes("try-again"),
  };
  return {
    process: workMoment({ mate: reader.mate, owner: people.owner, crew: local.crew }, facts),
    hold,
  };
}
