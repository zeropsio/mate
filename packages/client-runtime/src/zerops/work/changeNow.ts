/**
 * What goes on with a change now: one situation, read once from its moment (`WorkProcess`). Where it
 * stands is HQ's (`work.state`, the path's stop) and what the reader may press is HQ's offers; this
 * says what happens there, and the order of `openNow` is the one precedence every surface shares.
 * The card and a row draw a situation; none of them decides it.
 */
import {
  CHECK_NOT_PASSED_WORD,
  STOP_WORDS,
  workPhaseLine,
  type WorkCellId,
  PROCESS_STEP_WORDS as PROCESS_STEP,
  ROLE_ACTORS,
} from "../phaseWords.ts";
import type { ProcessMergeAsk } from "./mergeAsk.ts";
import {
  draftAcceptor,
  whoIsReader,
  type ProcessAct,
  type ProcessCrew,
  type ProcessHold,
  type ProcessNamedDraft,
  type ProcessPart,
  type ProcessPerson,
  type ProcessReader,
  type WorkProcess,
} from "./processSteps.ts";

/** What is wrong with it, said after one cross. */
export type ChangeTrouble =
  /** Git judges its head clashes with the merged code, and in which repositories of several. */
  | { readonly is: "clash"; readonly repo?: string | undefined }
  /** Its check failed: why, and in which repository of several, where HQ says. */
  | {
      readonly is: "failed";
      /** HQ's word for it, where it is no failed check (GitHub refused the push). */
      readonly word?: string | undefined;
      readonly why?: string | undefined;
      readonly repo?: string | undefined;
    }
  /** Its check passed and its merge did not land. */
  | {
      readonly is: "not-merged";
      readonly why?: string | undefined;
      readonly repo?: string | undefined;
      /** It merges by itself once its Mate fixed it. */
      readonly onceFixed?: true | undefined;
    };

/** A quiet fact beside the next step. */
export type ChangeNote =
  | { readonly is: "includes"; readonly drafts: ReadonlyArray<ProcessNamedDraft> }
  | { readonly is: "check-stopped"; readonly by?: ProcessPerson | undefined }
  | {
      readonly is: "not-checked";
      readonly drafts?: ReadonlyArray<ProcessNamedDraft> | undefined;
    }
  | { readonly is: "changed-since" }
  | { readonly is: "rule-stopped" }
  | { readonly is: "update-mate" }
  | { readonly is: "main-moved"; readonly repo?: string | undefined }
  | { readonly is: "nothing-to-merge" }
  | { readonly is: "waits-for"; readonly draft: ProcessNamedDraft }
  | { readonly is: "turn"; readonly who: ProcessPerson | string }
  | { readonly is: "github" };

export type ChangeNow =
  /** No Draft yet: not begun, its Mate at it, or a builder's piece on its own part. */
  | { readonly is: "not-started" }
  | { readonly is: "making" }
  | { readonly is: "piece"; readonly part: ProcessPart }
  /** Accept or Merge was pressed, or HQ merges it: nothing else is said until it lands. */
  | { readonly is: "pressed"; readonly press: "accept" | "merge" }
  /** Somebody works on it: nobody accepts or merges what is still being changed. */
  | {
      readonly is: "worked-on";
      /** The crew whose run is in it; else its Mate. */
      readonly by?: Pick<ProcessCrew, "name" | "lead"> | undefined;
      /** `busy`: its copy's conversation goes on, which says nothing of this change. */
      readonly does: "changing" | "fixing" | "busy";
      readonly trouble?: ChangeTrouble | undefined;
    }
  /** Its Mate waits out a usage limit and goes on after. */
  | {
      readonly is: "paused";
      readonly until: number | null;
      readonly trouble?: ChangeTrouble | undefined;
    }
  /** HQ waits for its Mate to finish it, and no turn of it is known at work. */
  | { readonly is: "unfinished"; readonly trouble?: ChangeTrouble | undefined }
  /** Its Mate asked a person something about it: it goes on once somebody answers. */
  | { readonly is: "asks"; readonly trouble?: ChangeTrouble | undefined }
  /** HQ told its Mate what is wrong: taken, or not picked up yet. */
  | { readonly is: "told"; readonly taken: boolean; readonly trouble: ChangeTrouble }
  /** Its check: its build waits its turn, its Mate or its next try, or runs part by part. */
  | { readonly is: "queued"; readonly since?: string | undefined; readonly merges: boolean }
  | { readonly is: "waits-for-mate"; readonly merges: boolean }
  | { readonly is: "retries"; readonly at?: string | undefined; readonly merges: boolean }
  | {
      readonly is: "checking";
      readonly parts: ReadonlyArray<string>;
      readonly index: number;
      readonly since?: string | undefined;
      readonly again: boolean;
      readonly merges: boolean;
    }
  /** The reader's step: their presses stand, with a trouble or a note beside them. */
  | {
      readonly is: "yours";
      readonly hold?: ProcessHold | undefined;
      readonly trouble?: ChangeTrouble | undefined;
      readonly note?: ChangeNote | undefined;
    }
  /** Somebody else's step, or another Draft's. */
  | {
      readonly is: "waits-for";
      readonly who: ProcessPerson | ProcessNamedDraft | string;
      readonly trouble?: ChangeTrouble | undefined;
      readonly note?: ChangeNote | undefined;
    }
  /** Its merge waits for somebody else: whom the reader may ask for it, and who is asked. */
  | {
      readonly is: "merge-ask";
      readonly ask: ProcessMergeAsk;
      readonly trouble?: ChangeTrouble | undefined;
    }
  /** GitHub holds its merge until someone else frees it. */
  | { readonly is: "github"; readonly hold: ProcessHold }
  /** One of `SaidCell`: HQ's own words for its step. */
  | {
      readonly is: "said";
      readonly trouble?: ChangeTrouble | undefined;
      readonly words?: string | undefined;
      /** Something runs for it now, as HQ's step says: sent to GitHub, a check of theirs. */
      readonly runs?: true | undefined;
    }
  /** Merged: a release carries it out, stopped, or Stage did not build it. */
  | {
      readonly is: "releasing";
      readonly tag?: string | undefined;
      readonly done?: number | undefined;
      readonly total?: number | undefined;
    }
  | { readonly is: "stage-failed" }
  | { readonly is: "release-failed"; readonly tag?: string | undefined }
  | { readonly is: "merged-setup" }
  | {
      readonly is: "goes-live";
      readonly tag?: string | undefined;
      readonly others?: number | undefined;
    }
  | { readonly is: "goes-out-elsewhere" }
  | { readonly is: "live"; readonly tag?: string | undefined; readonly again: boolean };

/** What goes on, by name alone: what a mark beside a change's number carries of it. */
export type ChangeSituation = ChangeNow["is"];

const IN_MATES_HANDS: ReadonlySet<ChangeSituation> = new Set([
  "worked-on",
  "asks",
  "paused",
  "unfinished",
]);

/** Its Mate or a crew has it in hand, or owes it: nobody accepts or merges it until they are done. */
export const inMatesHands = (now: ChangeSituation): boolean => IN_MATES_HANDS.has(now);

const ON_ITS_WAY: ReadonlySet<ChangeSituation> = new Set([
  "pressed",
  "told",
  "queued",
  "waits-for-mate",
  "retries",
  "checking",
]);

/** It goes on with no press of anybody on the change itself: in its Mate's hands, or on its way by itself. */
export const goesOnAlone = (now: ChangeSituation): boolean =>
  inMatesHands(now) || ON_ITS_WAY.has(now);

/** The steps the card says in HQ's own words. */
type SaidCell =
  | `C6${"" | "b" | "c" | "d"}`
  | "C3-judging"
  | "C7"
  | "C9"
  | `C10${"" | "-not-yet" | "-unavailable"}`
  | "D6"
  | "D8"
  | "D9"
  | "D11"
  | "unknown"
  | `S${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;
/** The steps a situation above answers from the moment's facts. */
type FactCell =
  | `D${1 | 3 | 4 | 7 | 10 | 12}`
  | `C${1 | 2 | 3 | 4 | "4b" | 5 | 8 | "10-main-moved" | 11 | 12 | 13}`
  | `M${1 | "1g" | 2 | 6 | 7 | 10 | "14b" | 15 | 16 | 19 | 20}`
  | `L${1 | 2 | 3 | 4}`;
/** A task's steps: no change's. */
type TaskCell = `T${number}` | "T2b";
/** A new step of HQ's does not compile until it stands in one of the three. */
true satisfies [Exclude<WorkCellId, SaidCell | FactCell | TaskCell>] extends [never] ? true : false;

type Open = Extract<WorkProcess, { readonly at: "draft" | "checking" | "checked" | "setup" }>;

/** The situation of a change for this reader. */
export function changeNow(work: WorkProcess, reader: ProcessReader): ChangeNow {
  switch (work.at) {
    case "planning":
      return work.part === undefined ? { is: "not-started" } : { is: "piece", part: work.part };
    case "building":
    case "opening":
      return work.part === undefined ? { is: "making" } : { is: "piece", part: work.part };
    case "draft":
    case "checking":
    case "checked":
    case "setup":
      return openNow(work, reader);
    case "merged":
      return mergedNow(work);
    case "live":
      return { is: "live", tag: work.live?.tag, again: work.live?.again === true };
  }
}

/** An open change. The order is the precedence: the first that holds is what is said, alone. */
function openNow(work: Open, reader: ProcessReader): ChangeNow {
  if (work.at === "draft" && work.accepting === true) return { is: "pressed", press: "accept" };
  if (work.at !== "checking" && work.merging === true) return { is: "pressed", press: "merge" };
  const hold = work.hold;
  const trouble = troubleOf(work);

  if (work.mateAsks === true) return { is: "asks", trouble: trouble ?? saidBy(work).trouble };

  // Somebody is at it, or owes it.
  if (work.at !== "setup" && work.changing === true) {
    const crew = work.crew?.run === undefined ? undefined : work.crew;
    if (crew !== undefined)
      return {
        is: "worked-on",
        by: { name: crew.name, lead: crew.lead },
        does: "changing",
        trouble,
      };
    const wait = "mateWait" in work ? work.mateWait : undefined;
    if (wait?.on === "resume") return { is: "paused", until: wait.at, trouble };
    if (trouble?.is === "failed") return { is: "worked-on", does: "fixing", trouble };
    if (wait?.on === "finish") return { is: "unfinished", trouble };
    // Accepted, what its Mate pushes is the repair its Accept is kept for; a Draft, it changes.
    const does = wait?.on === "work" ? "busy" : work.at === "draft" ? "changing" : "fixing";
    return { is: "worked-on", does, trouble };
  }
  if (
    (trouble?.is === "clash" && work.clashes === "mate") ||
    (trouble?.is === "not-merged" && work.mateFixes === true)
  )
    return { is: "worked-on", does: "fixing", trouble };
  if (trouble?.is === "clash" && work.clashes === "mate-away")
    return { is: "told", taken: false, trouble };
  if (hold?.told === true && hold.press === undefined && trouble !== undefined)
    return { is: "told", taken: true, trouble };

  // HQ's check runs.
  if (work.at === "checking" && hold === undefined) return checkNow(work);

  // Something holds it: the reader's to free where HQ gives them its press, else said.
  const cell = work.step.cell;
  if (hold !== undefined) {
    if (hold.press !== undefined && (OFFERED.has(hold.press.act) || whoIsReader(hold.who, reader)))
      return { is: "yours", hold, trouble, note: holdNote(cell, work.movedIn) };
    if (cell === "C13") return { is: "github", hold };
    return cell === "C10-main-moved"
      ? { is: "said", words: mainMovedWords(work.movedIn) }
      : { is: "said", ...(trouble === undefined ? saidBy(work) : { trouble }) };
  }
  if (work.at === "checked" && work.waitsOn !== undefined)
    return { is: "waits-for", who: work.waitsOn };

  // Nothing holds it: whose step it is.
  return stepNow(work, reader, trouble);
}

export const mainMovedWords = (repo: string | undefined): string =>
  `Behind merged code${repo === undefined ? "" : ` in ${repo}`}`;

/** A hold's presses HQ offers the reader whoever's step it is; an ask of its Mate is only theirs. */
const OFFERED: ReadonlySet<ProcessAct> = new Set([
  "update-merge",
  "update-preview",
  "check-github",
]);

const holdNote = (
  cell: WorkCellId | undefined,
  movedIn: string | undefined,
): ChangeNote | undefined =>
  cell === "C10-main-moved"
    ? { is: "main-moved", ...(movedIn === undefined ? {} : { repo: movedIn }) }
    : cell === "C13"
      ? { is: "github" }
      : undefined;

/** Whose step it is where nothing holds it: the reader's, someone else's, or as HQ says it. */
function stepNow(work: Open, reader: ProcessReader, trouble: ChangeTrouble | undefined): ChangeNow {
  if (work.at === "draft") {
    const acceptor = draftAcceptor(work, reader);
    if (work.step.cell === "D12") return { is: "yours", trouble, note: { is: "update-mate" } };
    // Let it try again is HQ's offer of its own, whether or not it offers the Accept beside it.
    if (acceptor.kind === "reader" || work.mayTryAgain === true)
      return { is: "yours", trouble, note: draftNote(work) };
    if (acceptor.kind === "person" || acceptor.kind === "role")
      return {
        is: "waits-for",
        who: acceptor.kind === "person" ? acceptor.person : acceptor.words,
        trouble,
        note: endedCheckNote(work),
      };
    if (acceptor.kind === "held") return { is: "waits-for", who: { number: acceptor.by }, trouble };
    return { is: "said", ...saidBy(work), trouble };
  }
  if (work.at === "setup") {
    const note: ChangeNote | undefined =
      work.setupWith === undefined
        ? undefined
        : { is: "waits-for", draft: { number: work.setupWith } };
    // HQ merges it once that setup is in main: nobody's turn, whoever may merge it sooner.
    if (work.mergesItself === true)
      return {
        is: "waits-for",
        who: work.setupWith === undefined ? "the code it needs" : { number: work.setupWith },
        trouble,
      };
    if (work.mayMerge === true || setupDrop(work)) return { is: "yours", trouble, note };
    if (work.mergeAsking !== undefined) return { is: "merge-ask", ask: work.mergeAsking, trouble };
    return waitsFor(work, reader, trouble);
  }
  // Main already holds all of it: HQ offers nobody its Merge, so it waits for no merger.
  if (work.at === "checked" && work.nothingToMerge === true)
    return work.mayDrop === true
      ? { is: "yours", trouble, note: { is: "nothing-to-merge" } }
      : { is: "said", words: PROCESS_STEP.nothingToMerge, trouble };
  // HQ merges it by itself: nobody's turn, whoever may merge it sooner. What it waits on is said.
  if (work.at === "checked" && work.mergesItself === true)
    return { is: "said", ...(trouble === undefined ? saidBy(work) : { trouble }) };
  // HQ offers the reader its Merge, whoever it names for it: their press, and whose move it is.
  if (work.at === "checked" && whoIsReader(work.merger, reader))
    return { is: "yours", trouble, note: turnNote(work, reader) };
  return work.at === "checked" && work.mergeAsking !== undefined
    ? { is: "merge-ask", ask: work.mergeAsking, trouble }
    : waitsFor(work, reader, trouble);
}

/** While HQ asks a review of a setup change, Drop stands where HQ offers it to the reader. */
export const setupDrop = (work: Extract<Open, { readonly at: "setup" }>): boolean =>
  work.mayDrop === true && (work.by === "review" || work.by === "no-merger");

/** Whom HQ names next, where that is somebody else: one person, or several and a role in words. */
function awaited(work: Open, reader: ProcessReader): ProcessPerson | string | undefined {
  const { turn } = work;
  if (turn?.kind === "role") return turn.words;
  return turn?.kind === "person" && !whoIsReader(turn, reader) ? turn.person : undefined;
}

function turnNote(work: Open, reader: ProcessReader): ChangeNote | undefined {
  // "Waits for a merger" says nothing to one who may merge it.
  if (work.turn?.kind === "role" && work.turn.words === ROLE_ACTORS.mergers) return undefined;
  const who = awaited(work, reader);
  return who === undefined ? undefined : { is: "turn", who };
}

/** Whom it waits for, by HQ's next move alone; where HQ names nobody, or its Mate, what the step says. */
function waitsFor(
  work: Open,
  reader: ProcessReader,
  trouble: ChangeTrouble | undefined,
): ChangeNow {
  const who = awaited(work, reader);
  // GitHub's checks or its refusal hold it: the step says which, never that a merger is awaited.
  const held = /^C[67]/u.test(work.step.cell ?? "");
  return who === undefined || (held && typeof who === "string")
    ? { is: "said", ...(trouble === undefined ? saidBy(work) : { trouble }) }
    : { is: "waits-for", who, trouble };
}
/** What is wrong with it: its clash with the merged code, else why its check or merge did not pass. */
function troubleOf(work: Open): ChangeTrouble | undefined {
  const { hold } = work;
  if (work.clashes !== undefined || work.step.cell === "C8")
    return { is: "clash", ...(work.clashIn === undefined ? {} : { repo: work.clashIn }) };
  if (hold?.failed !== true) return undefined;
  if (hold.merge === true)
    return {
      is: "not-merged",
      why: hold.reason,
      repo: hold.repo,
      ...(work.fixMerges === true ? { onceFixed: true } : {}),
    };
  const word = hold.word === CHECK_NOT_PASSED_WORD ? undefined : hold.word;
  return {
    is: "failed",
    ...(word === undefined ? {} : { word }),
    why: hold.reason ?? word,
    repo: hold.repo,
  };
}

function endedCheckNote(work: Extract<Open, { readonly at: "draft" }>): ChangeNote | undefined {
  if (work.endedCheck?.is === "stopped") return { is: "check-stopped", by: work.endedCheck.by };
  if (work.endedCheck?.is === "not-checked") return { is: "not-checked", drafts: work.includes };
  return undefined;
}

function draftNote(work: Extract<Open, { readonly at: "draft" }>): ChangeNote | undefined {
  if (work.step.cell === "D7") return { is: "rule-stopped" };
  const ended = endedCheckNote(work);
  if (ended !== undefined) return ended;
  if (work.changedSinceAccept === true) return { is: "changed-since" };
  return work.includes === undefined ? undefined : { is: "includes", drafts: work.includes };
}

function checkNow(work: Extract<Open, { readonly at: "checking" }>): ChangeNow {
  // Its clock runs from the build that runs: a recheck's began long after its Accept.
  const since = work.checkFrom ?? work.accepted.at;
  const merges = work.step.cell === "C2";
  if (work.waitsForMate === true) return { is: "waits-for-mate", merges };
  if (work.queued === true) return { is: "queued", since, merges };
  if (work.retry !== undefined) return { is: "retries", at: work.retry.at, merges };
  const running = work.check.findIndex(({ state }) => state !== "done");
  return {
    is: "checking",
    parts: work.check.map(({ name }) => name),
    index: running === -1 ? Math.max(0, work.check.length - 1) : running,
    since,
    again: work.rebuilding === true,
    merges,
  };
}

/** Merged: what runs or failed on its way first, Stage's before its release's; else how it goes out. */
function mergedNow(work: Extract<WorkProcess, { readonly at: "merged" }>): ChangeNow {
  const elsewhere = work.outsideProduction === true;
  if (work.release?.state === "running" && work.setup !== true && !elsewhere)
    return { is: "releasing", ...work.release };
  if (work.stage === "failed") return { is: "stage-failed" };
  if (elsewhere) return { is: "goes-out-elsewhere" };
  if (work.release?.state === "failed") return { is: "release-failed", tag: work.release.tag };
  return work.setup === true
    ? { is: "merged-setup" }
    : { is: "goes-live", tag: work.release?.tag, others: work.others };
}

/** HQ's words for its step, unless they only name the stop it stands at. */
function saidBy(
  work: Open,
): Pick<Extract<ChangeNow, { readonly is: "said" }>, "words" | "trouble" | "runs"> {
  const words = workPhaseLine(work.step);
  if (words === "" || STOP_WORDS.some((stop) => stop === words)) return {};
  if (work.step.tone === "failed") return { trouble: { is: "failed", why: words } };
  return work.step.tone === "busy" ? { words, runs: true } : { words };
}
