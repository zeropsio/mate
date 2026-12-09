/**
 * The process block's one derivation: the steps of the stop a piece of work stands at, each with
 * its mark, its act, who does it, how long it took, its rows and, on the reader's own step, its
 * presses. One function feeds a work's card, its sheet's Now, the release sheet and a crew's
 * set-up; surfaces draw its answer (`ProcessSteps density="block"`) and never pick a step, a press
 * or an open row of their own.
 *
 * Its input is what the work's readers already know, said once per moment: a work in progress,
 * in review, merged or live; a release; a crew being set up. Each moment carries only its own
 * facts, so a step is never implied by a mix of flags.
 */
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { elapsedWords } from "@t3tools/shared/timeWords";

import { changePressWords } from "../applicationLadder.ts";
import { baseNote, baseNoteSummary } from "../baseNote.ts";
import { statusLabel } from "../statusPresentation.ts";
import type { ReleaseStepFact } from "./releaseSteps.ts";
import { crewPiecesCounted } from "../crew/crewRunStanding.ts";
import { CREW_PROCESS_WORDS, CREW_ROW_VERBS, crewRowVerbLine } from "../crew/phrases.ts";
import {
  PLACE_WORDS,
  PROCESS_NEED_WORDS as PROCESS_NEED,
  PROCESS_PRESS_WORDS as PROCESS_PRESS,
  PROCESS_STEP_WORDS as PROCESS_STEP,
  WORK_PRESS_WORDS,
  type WorkCellId,
} from "../phaseWords.ts";

/* ------------------------------------------------------------ input */

export interface ProcessMate {
  readonly id: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
}

export interface ProcessPerson {
  readonly id: string;
  readonly name: string;
  readonly picture?: string | null | undefined;
}

/**
 * Whose a step is, as HQ names them: a person, the work's own Mate, or a role HQ names in place of
 * people (any merger, an Owner or Admin), by its words. Only a person wears a person's face.
 */
export type ProcessWho =
  | { readonly kind: "person"; readonly person: ProcessPerson }
  | { readonly kind: "mate" }
  | { readonly kind: "role"; readonly words: string };

/** A crew: its name, its lead (if it has one) and its builders, faces in that order. */
export interface ProcessCrew {
  readonly name: string;
  readonly lead?: ProcessMate | undefined;
  readonly builders: ReadonlyArray<ProcessMate>;
}

/** Who reads the block, the time it is read at, and how a clock time is written for them. */
export interface ProcessReader {
  readonly person: ProcessPerson;
  readonly now: number;
  readonly clock: (iso: string) => string;
}

export interface ProcessQuestion {
  readonly id: string;
  readonly text: string;
  /** What the asker offers to pick from; none: the person writes the answer. */
  readonly choices: ReadonlyArray<string>;
  readonly answer?: { readonly choice: string; readonly at: string } | undefined;
}

/** A crew's piece of a task, by where its builder stands with it. */
export type ProcessPiece = {
  readonly id: string;
  readonly title: string;
  readonly builder: ProcessMate;
  /** What the person already answered about it; a running piece shows the latest at its end. */
  readonly questions?: ReadonlyArray<ProcessQuestion> | undefined;
} & (
  | { readonly state: "queued" | "running" }
  /** In the Mate's code; how long it took where that is known. */
  | { readonly state: "done"; readonly tookMs?: number | undefined }
  /** It waits on the person since `since`: a question, or a finished piece to accept. */
  | { readonly state: "asks" | "review"; readonly since: string }
  /**
   * It stopped, since `since`: `word` says what happened at its row's end ("Check failed",
   * "Stopped mid-way"), `reason` what explains it in its open box; `null` where the word says it all.
   */
  | {
      readonly state: "failed";
      readonly since: string;
      readonly word: string;
      readonly reason: string | null;
    }
);

/**
 * A need that is no piece's: it stands at the top of its step. A value the step needs, asked by the
 * Mate, or a question the crew's lead asks the person, each led by its asker's face.
 */
export type ProcessNeed =
  | {
      readonly kind: "value";
      readonly id: string;
      readonly title: string;
      readonly text: string;
      readonly vault: string;
      readonly key: string;
      readonly since: string;
    }
  | {
      readonly kind: "question";
      readonly id: string;
      readonly asker: ProcessMate;
      readonly question: ProcessQuestion;
      readonly since: string;
    };

export interface ProcessCheckPart {
  readonly name: string;
  readonly state: "queued" | "running" | "done" | "failed";
  readonly tookMs?: number | undefined;
}

/** Where Stage stands with a merged change; none where HQ holds no Stage evidence: it draws no row. */
export type ProcessStage = "running" | "done" | "failed";

/** The pull request its Accept opened on GitHub; `at` only where HQ says when. */
export interface ProcessPullRequest {
  readonly number: number;
  readonly at?: string | undefined;
}

/** The plan a crew's lead made, at `at`: once accepted it stands as Plan's done row. */
export interface ProcessAcceptedPlan {
  readonly at: string;
}

/**
 * HQ's Work step of a change, as its line stands it: its Work state, which lights the line's stop,
 * and its cell's word, ink and turn (`workStep`). Every moment HQ stands carries it.
 */
export interface ProcessWorkStep {
  readonly state: "making" | "checked" | "merged" | "live";
  readonly word: string;
  readonly summary?: string | undefined;
  readonly tone: "busy" | "failed" | "quiet";
  /** Its step is the reader's turn. */
  readonly waits: boolean;
  /** HQ's cell for its step (`workStep`): a rule's stopped Accept (D7) is no failed check. */
  readonly cell?: WorkCellId | undefined;
}

type WorkMoment =
  /** The crew's lead writes its plan; a question it asks the person stands under Plan. */
  | { readonly at: "planning"; readonly needs?: ReadonlyArray<ProcessNeed> | undefined }
  /**
   * The crew's lead proposed a plan: the person accepts it. Proposed while the crew already
   * builds, Work runs under it with the pieces under way (`built`).
   */
  | {
      readonly at: "plan";
      readonly pieces: ReadonlyArray<{
        readonly id: string;
        readonly title: string;
        readonly builder: ProcessMate;
      }>;
      readonly built?: ReadonlyArray<ProcessPiece> | undefined;
      readonly needs?: ReadonlyArray<ProcessNeed> | undefined;
    }
  /** Being built: by the Mate, or by a crew piece by piece. */
  | {
      readonly at: "building";
      readonly plan?: ProcessAcceptedPlan | undefined;
      readonly tookMs?: number | undefined;
      readonly pieces?: ReadonlyArray<ProcessPiece> | undefined;
      readonly needs?: ReadonlyArray<ProcessNeed> | undefined;
    }
  /**
   * Worked; the Mate is opening its Draft. A crew's run whose pieces are all in waits for its finish
   * first: by its lead (`lead`), the person's Finish behind ··· only a fallback; with no lead, the
   * person's step (`person`). A crew run already finishing names none.
   */
  | {
      readonly at: "opening";
      readonly tookMs?: number | undefined;
      readonly plan?: ProcessAcceptedPlan | undefined;
      readonly finish?: "lead" | "person" | undefined;
    }
  /** A Draft that waits for the person's Accept. */
  | {
      readonly at: "draft";
      readonly step: ProcessWorkStep;
      readonly tookMs?: number | undefined;
      readonly draft: number;
      /**
       * The Accepts HQ offers the reader, where its host read them, in HQ's order and their words:
       * the first is the step's main press, a second (Accept and merge beside Accept) stands
       * beside it. Empty: HQ offers the reader none. Not read: one Accept, its owner's.
       */
      readonly accepts?: ReadonlyArray<ProcessAccept> | undefined;
      /** The Draft that holds it (HQ's `heldBy`): its work was combined into that one. */
      readonly heldBy?: number | undefined;
      /** The press for its Draft's site, once that address is known. */
      readonly site?: DraftSiteAct | undefined;
      /** HQ offers the reader Drop on it: the Accept step offers it last, quiet. */
      readonly mayDrop?: true | undefined;
      /** HQ offers the reader Let it try again, where its rule stopped its automatic Accept. */
      readonly mayTryAgain?: true | undefined;
      /** Its Mate is pushing to it now (HQ's D1, D10): Accept comes back once the push lands. */
      readonly changing?: true | undefined;
      /** An earlier version was accepted, by `by` where HQ names a person, and it changed since. */
      readonly changedSinceAccept?: { readonly by?: ProcessPerson | undefined } | undefined;
      /** The Drafts HQ combined into it (`baseNote`'s includes): accepting it accepts them too. */
      readonly includes?: ReadonlyArray<ProcessNamedDraft> | undefined;
      /** Its Accept's check failed before HQ recorded an accepted version: what holds it. */
      readonly hold?: ProcessHold | undefined;
    }
  /** Accepted: its check runs. */
  | {
      readonly at: "checking";
      readonly step: ProcessWorkStep;
      /** Who accepted it; none where a rule did: no act is put on a person who did not do it. */
      readonly accepted: {
        readonly by?: ProcessPerson | undefined;
        readonly at?: string | undefined;
      };
      readonly pullRequest?: ProcessPullRequest | undefined;
      readonly check: ReadonlyArray<ProcessCheckPart>;
      readonly hold?: ProcessHold | undefined;
      /** Its check failed and its Mate pushes to it again. */
      readonly changing?: true | undefined;
    }
  /** Its check passed: it waits for its merger. */
  | {
      readonly at: "checked";
      readonly step: ProcessWorkStep;
      /** Who accepted it; none where a rule did: no act is put on a person who did not do it. */
      readonly accepted: {
        readonly by?: ProcessPerson | undefined;
        readonly at?: string | undefined;
      };
      readonly pullRequest?: ProcessPullRequest | undefined;
      readonly checkTookMs?: number | undefined;
      readonly checkParts: number;
      /**
       * HQ's latest check of its accepted version did not pass (`rebuild-failed`): it failed, the
       * build service did not answer, or it was brought over before the Preview existed and never
       * ran there. Its Check step stands where its hold says, never done.
       */
      readonly checkNotPassed?: true | undefined;
      readonly merger: ProcessWho;
      /** What Merge does here, where HQ's delivery says more than the plain words (Stage follows). */
      readonly mergeSays?: string | undefined;
      readonly hold?: ProcessHold | undefined;
      /** Its check failed and its Mate pushes to it again. */
      readonly changing?: true | undefined;
      /** Its merge is under way (pressed, or HQ merging it) before main holds it: Merge runs in place. */
      readonly merging?: true | undefined;
      /** The unmerged Draft it is built on, which must merge first (HQ's C6c). */
      readonly waitsOn?: ProcessNamedDraft | undefined;
    }
  /** Merged: GitHub's checks run before it is in main. */
  | {
      readonly at: "merging";
      readonly step: ProcessWorkStep;
      readonly merge: { readonly by: ProcessPerson; readonly at: string };
      readonly githubChecks: ReadonlyArray<ProcessCheckPart>;
    }
  /** In main and built on Stage: it goes out with the next release. */
  | {
      readonly at: "merged";
      readonly step: ProcessWorkStep;
      /** When main took it, once its change says (HQ may call it merged a moment before). */
      readonly inMainAt?: string | undefined;
      /** It reached main through GitHub (its pull request merged there): GitHub is the step's actor. */
      readonly onGithub?: boolean | undefined;
      readonly stage?: ProcessStage | undefined;
      readonly stageBuildMs?: number | undefined;
      /** The release that carries it next, where the application's releases say it. */
      readonly release?: {
        readonly tag: string;
        readonly state: "ready" | "running" | "failed";
        readonly done?: number | undefined;
        readonly total?: number | undefined;
      };
    }
  | {
      readonly at: "live";
      readonly step: ProcessWorkStep;
      readonly inMainAt?: string | undefined;
      /** It reached main through GitHub (its pull request merged there): GitHub is the step's actor. */
      readonly onGithub?: boolean | undefined;
      readonly stage?: ProcessStage | undefined;
      readonly stageBuildMs?: number | undefined;
      readonly live: { readonly tag: string; readonly at?: string | undefined };
      /** Its host can open its live site: the live step offers Open its site. */
      readonly site?: true | undefined;
    };

/** One Accept HQ offers on a Draft: a plain Accept, or one that merges once its check passes. */
export interface ProcessAccept {
  readonly act: "accept-draft" | "accept-merge";
  readonly label: string;
  readonly sentence?: string | undefined;
}

/**
 * A builder's own piece, worked on its part: the builder who builds it, the place its check runs
 * on, and where that check stands. The Mate still opens its Draft.
 */
export interface ProcessPart {
  readonly builder: ProcessMate;
  readonly place: string;
  readonly check: "waiting" | "running" | "done" | "failed";
  readonly checkTookMs?: number | undefined;
  /** The Mate's Draft holds it already: its landing went out on a branch of the origin. */
  readonly drafted?: true | undefined;
}

/** A piece of work: whose it is, who builds it and the moment it stands at. */
export type WorkProcess = {
  readonly process: "work";
  /** The Mate whose work it is: it opens the Draft. */
  readonly mate: ProcessMate;
  /** The person whose steps the person's steps are: who accepts it. */
  readonly owner: ProcessPerson;
  readonly crew?: ProcessCrew | undefined;
  /** A builder's own piece on its part: Work is the builder's, then its check on the part. */
  readonly part?: ProcessPart | undefined;
  /** Whether its line has a Live stop: HQ says it can reach Production (`workLiveStop`). */
  readonly liveStop?: boolean | undefined;
} & WorkMoment;

/** An application's release: offered, running, failed or live. */
export interface ReleaseProcess {
  readonly process: "release";
  readonly tag: string;
  /** The version production runs now. */
  readonly from?: string | undefined;
  readonly at: "ready" | "running" | "failed" | "live";
  /** Who pressed Release, and when; absent while it is offered. */
  readonly released?: { readonly by: ProcessPerson; readonly at: string } | undefined;
  /** Whether the reader may release (an offer is no ask: it stands only for who may take it). */
  readonly mayRelease: boolean;
  /** Who may, where the reader may not (`PROCESS_STEP.releaser`): its first step names them. */
  readonly releaser?: string | undefined;
  /** A roll back: an earlier version released again, its first step named so. */
  readonly rollback?: boolean | undefined;
  /** The Mate a failure is told to. */
  readonly fixer: ProcessMate;
  readonly steps: ReadonlyArray<ReleaseStepFact>;
}

/** A crew being set up: a working copy per builder, then its first task. */
export interface CrewSetupProcess {
  readonly process: "crew-setup";
  readonly crew: ProcessCrew;
  /** The Mate that sets it up. */
  readonly mate: ProcessMate;
  /**
   * Who created it and when, where known: a crew records neither, so a surface says the person
   * whose sign-ins its crewmates run on (the one who could press Create crew), or nobody.
   */
  readonly created: { readonly by?: ProcessPerson | undefined; readonly at?: string | undefined };
  readonly builders: ReadonlyArray<{
    readonly mate: ProcessMate;
    readonly state: "queued" | "running" | "done" | "failed";
    readonly tookMs?: number | undefined;
    readonly reason?: string | undefined;
    /** A failed copy that was made and is gone since: the crew makes it again on Rebuild its copy. */
    readonly gone?: true | undefined;
  }>;
  /** `plan`: it was made for a task, whose plan its lead writes next; `task`: it waits for one. */
  readonly next: "plan" | "task";
}

/**
 * One crew piece in its own sheet: its builder builds it, then it waits for the person's Accept,
 * which adds it to the task's work.
 */
export interface PieceProcess {
  readonly process: "piece";
  readonly id: string;
  readonly builder: ProcessMate;
  /** Who accepts it: the task's owner. */
  readonly owner: ProcessPerson;
  readonly at: "building" | "review" | "done";
  readonly tookMs?: number | undefined;
}

export type ProcessInput = WorkProcess | ReleaseProcess | CrewSetupProcess | PieceProcess;

/** Who the surface's head already names: its steps drop their actor line. */
export type ProcessSaid =
  | { readonly kind: "crew" }
  | { readonly kind: "mate"; readonly id: string };

/* ------------------------------------------------------------ answer */

export type ProcessActor =
  | {
      readonly kind: "person";
      readonly name: string;
      readonly person: ProcessPerson;
    }
  | {
      readonly kind: "mate";
      readonly name: string;
      readonly mate: ProcessMate;
      readonly state: "idle" | "working" | "needs";
    }
  | { readonly kind: "crew"; readonly name: string; readonly crew: ProcessCrew }
  | { readonly kind: "place"; readonly name: string }
  | { readonly kind: "github"; readonly name: string }
  /** A role HQ names in place of people: its words, never a person's face. */
  | { readonly kind: "role"; readonly name: string };

/** Another Draft a moment names: its number, and its title once its own Work is read. */
export interface ProcessNamedDraft {
  readonly number: number;
  readonly title?: string | undefined;
}

/**
 * What stops an accepted change short of its merge, as HQ says it (a version that no longer builds
 * on main, a clash with main): its words, whose step it is, and their press. The check stops where
 * it stands and the step is theirs, in place of a check shown running and a merge it cannot reach.
 */
export interface ProcessHold {
  /** HQ's words for it, its turn left out ("no longer builds on main"). */
  readonly word: string;
  /** Something went wrong, rather than something to do. */
  readonly failed: boolean;
  /** Whose step it is. */
  readonly who: ProcessWho;
  /** What they press, where HQ asks it of them. */
  readonly press?: ProcessPress | undefined;
  /** Why its check failed, where its build says. */
  readonly reason?: string | undefined;
  /** Its Mate took HQ's notice of the failure: it knows and is on it. */
  readonly told?: true | undefined;
}

export type ProcessAct =
  | "accept-draft"
  | "accept-merge"
  | "open-draft-site"
  | "ask-to-change"
  | "drop"
  | "accept-plan"
  | "answer"
  | "ask-to-fix"
  | "try-again"
  | "accept-piece"
  | "open-piece-site"
  | "open-piece"
  | "add-value"
  | "open-conversation"
  | "merge"
  | "open-site"
  | "stop-check"
  | "what-changed"
  | "release"
  | "release-again"
  | "open-log"
  | "open-release"
  | "reconnect-github"
  | "rebuild-copy"
  | "finish-run";

type DraftSiteAct = "open-draft-site";

/**
 * A press: what it does, its label and what happens on click. `primary` is the step's one filled
 * press, `secondary` beside it, `site` a secondary that opens a site, `quiet` a ghost, `more` a
 * quiet word with a chevron. `target` names the row it acts on, `choice` an answer's choice.
 */
export interface ProcessPress {
  readonly act: ProcessAct;
  readonly label: string;
  readonly tip?: string | undefined;
  readonly look: "primary" | "secondary" | "site" | "quiet" | "more";
  readonly target?: string | undefined;
  readonly choice?: string | undefined;
}

export type ProcessBodyLine =
  /** A question the person answers in their own words: the written answer goes as `press.choice`. */
  | { readonly kind: "reply"; readonly key: string; readonly press: ProcessPress }
  | {
      readonly kind: "answered";
      readonly key: string;
      readonly question: string;
      readonly choice: string;
      readonly by: ProcessPerson;
      readonly at: string;
    }
  | { readonly kind: "said"; readonly key: string; readonly text: string; readonly muted: boolean }
  | {
      readonly kind: "presses";
      readonly key: string;
      readonly presses: ReadonlyArray<ProcessPress>;
      readonly quiet?: ReadonlyArray<ProcessPress> | undefined;
    };

export interface ProcessRow {
  readonly key: string;
  /** None on a plan's pieces before they are built. */
  readonly glyph?: "waiting" | "running" | "waits" | "done" | "failed" | undefined;
  readonly actor?: ProcessActor | undefined;
  /** The actor's face opens its own conversation (a crewmate's). */
  readonly facePress?: ProcessPress | undefined;
  readonly title: string;
  /** The title opens the row's own sheet. */
  readonly titlePress?: ProcessPress | undefined;
  /** An answer at the row's end, with who gave it. */
  readonly record?: { readonly choice: string; readonly by: ProcessPerson } | undefined;
  readonly need?: string | undefined;
  readonly time?: string | undefined;
  readonly body?:
    | {
        readonly tone: "attention" | "failed";
        readonly lines: ReadonlyArray<ProcessBodyLine>;
        /** The box is the reader's step: their face and "You" head it, as the person's step's do. */
        readonly head?: { readonly person: ProcessPerson; readonly title: string } | undefined;
      }
    | undefined;
  /** The one row of its step that opens in place. */
  readonly open: boolean;
}

export type ProcessStepMark = "done" | "running" | "waiting" | "yours" | "failed" | "stopped";

export type ProcessStepView =
  | {
      readonly kind: "step";
      readonly key: string;
      readonly mark: ProcessStepMark;
      readonly act: string;
      readonly actor?: ProcessActor | undefined;
      readonly meter?: { readonly done: number; readonly total: number } | undefined;
      readonly tag?: string | undefined;
      readonly figure?: string | undefined;
      readonly time?: string | undefined;
      readonly word?: string | undefined;
      readonly presses: ReadonlyArray<ProcessPress>;
      readonly rows?: ReadonlyArray<ProcessRow> | undefined;
    }
  | {
      /**
       * The reader's own step: "You", its presses naming the act; titled by what went wrong where
       * it is a failure or a hold to clear.
       */
      readonly kind: "person";
      readonly key: string;
      readonly title: string;
      readonly person: ProcessPerson;
      readonly tone: "attention" | "failed";
      readonly cause?: string | undefined;
      readonly rows?: ReadonlyArray<ProcessRow> | undefined;
      readonly presses: ReadonlyArray<ProcessPress>;
      /** Its quiet presses, in order, at the line's end after `presses`. */
      readonly quiet?: ReadonlyArray<ProcessPress> | undefined;
      readonly opens?: ProcessPress | undefined;
    }
  | {
      readonly kind: "link";
      readonly key: string;
      readonly title: string;
      readonly meter?: { readonly done: number; readonly total: number } | undefined;
      readonly word?: string | undefined;
      readonly press: ProcessPress;
    };

export interface ProcessView {
  readonly steps: ReadonlyArray<ProcessStepView>;
  /** The step under way or waiting: a folded card shows it alone. */
  readonly current: number;
}

/* ------------------------------------------------------------ the derivation */

/** How long a step took: `40s`, `6m 20s`, `2m 05s`; whole minutes alone (`6m`), and from ten minutes on (`38m`). */
function processTook(ms: number): string;
function processTook(ms: number | undefined): string | undefined;
function processTook(ms: number | undefined): string | undefined {
  if (ms === undefined) return undefined;
  return ms >= 10 * 60_000 || (ms >= 60_000 && ms % 60_000 < 1000)
    ? elapsedWords(ms, { style: "compact", precision: "minute" })
    : elapsedWords(ms, { style: "clock", notation: "units" });
}

/** How long a step took, where something recorded it. */
function tookOf(ms: number | undefined): string | undefined {
  return ms === undefined ? undefined : processTook(ms);
}

/** How long a row has waited on the person, in whole minutes (`9m`), never under one. */
function processWaited(ms: number): string {
  return elapsedWords(Math.max(ms, 60_000), { style: "compact", precision: "minute" });
}

const you = (reader: ProcessReader): ProcessActor => ({
  kind: "person",
  name: PROCESS_STEP.you,
  person: reader.person,
});
const personActor = (person: ProcessPerson, reader: ProcessReader): ProcessActor =>
  person.id === reader.person.id ? you(reader) : { kind: "person", name: person.name, person };
const mateActor = (
  mate: ProcessMate,
  state: "idle" | "working" | "needs" = "idle",
): ProcessActor => ({ kind: "mate", name: mate.name, mate, state });
/** Whose step it is, as its actor line names them: the work's Mate by its face, a role by its words. */
const whoActor = (who: ProcessWho, mate: ProcessMate, reader: ProcessReader): ProcessActor =>
  who.kind === "person"
    ? personActor(who.person, reader)
    : who.kind === "mate"
      ? mateActor(mate)
      : { kind: "role", name: who.words };
/**
 * Who merges, as the Merge step names them: the person HQ names, or its Mate; a role HQ names in
 * place of people ("a merger") names nobody, so the step says none.
 */
const mergerActor = (
  who: ProcessWho,
  mate: ProcessMate,
  reader: ProcessReader,
): ProcessActor | undefined => (who.kind === "role" ? undefined : whoActor(who, mate, reader));
/** The step is the reader's: only a person HQ names can be them. */
export const whoIsReader = (who: ProcessWho, reader: ProcessReader): boolean =>
  who.kind === "person" && who.person.id === reader.person.id;
const place = (name: string): ProcessActor => ({ kind: "place", name });
const GITHUB: ProcessActor = { kind: "github", name: PROCESS_STEP.github };

type StepOf<Kind extends ProcessStepView["kind"]> = Extract<ProcessStepView, { kind: Kind }>;

function step(
  key: string,
  mark: ProcessStepMark,
  act: string,
  rest: Partial<Omit<StepOf<"step">, "kind" | "key" | "mark" | "act">> = {},
): StepOf<"step"> {
  return { kind: "step", key, mark, act, presses: [], ...rest };
}

/** Rows that wait on the person, by when they began to. */
function waitingSince(row: ProcessPiece | ProcessNeed): string | undefined {
  if ("state" in row)
    return row.state === "asks" || row.state === "review" || row.state === "failed"
      ? row.since
      : undefined;
  return row.since;
}

/** Of a step's waiting rows only one opens: the one the person began answering, else the one waiting longest. */
function openRowKey(
  pieces: ReadonlyArray<ProcessPiece>,
  needs: ReadonlyArray<ProcessNeed>,
): string | undefined {
  const begun = pieces.find(
    (piece) =>
      piece.state === "asks" &&
      piece.questions?.some(({ answer }) => answer !== undefined) === true &&
      piece.questions.some(({ answer }) => answer === undefined),
  );
  if (begun !== undefined) return begun.id;
  let oldest: { readonly key: string; readonly since: number } | undefined;
  for (const row of [...needs, ...pieces]) {
    const since = waitingSince(row);
    if (since === undefined) continue;
    const at = Date.parse(since);
    if (oldest === undefined || at < oldest.since) oldest = { key: row.id, since: at };
  }
  return oldest?.key;
}

/** A crewmate's face opens its own conversation. */
const conversationOf = (mate: ProcessMate): ProcessPress => ({
  act: "open-conversation",
  label: mate.name,
  look: "quiet",
  target: mate.id,
});

/**
 * An open body's questions: those answered, muted with the answer at their end, then each open
 * one with its choices, or a field for the person's own words where it offers none.
 */
function questionLines(
  questions: ReadonlyArray<ProcessQuestion>,
  reader: ProcessReader,
  mine: boolean,
): ReadonlyArray<ProcessBodyLine> {
  const answered = questions.filter(
    (
      question,
    ): question is ProcessQuestion & { readonly answer: NonNullable<ProcessQuestion["answer"]> } =>
      question.answer !== undefined,
  );
  const open = questions.filter(({ answer }) => answer === undefined);
  return [
    ...answered.map((question): ProcessBodyLine => ({
      kind: "answered",
      key: question.id,
      question: question.text,
      choice: question.answer.choice,
      by: reader.person,
      at: reader.clock(question.answer.at),
    })),
    ...open.flatMap((question): ReadonlyArray<ProcessBodyLine> => [
      { kind: "said", key: question.id, text: question.text, muted: false },
      ...(!mine
        ? []
        : question.choices.length > 0
          ? [
              {
                kind: "presses" as const,
                key: `${question.id}:choices`,
                presses: question.choices.map((choice): ProcessPress => ({
                  act: "answer",
                  label: choice,
                  look: "secondary",
                  target: question.id,
                  choice,
                })),
              },
            ]
          : [
              {
                kind: "reply" as const,
                key: `${question.id}:reply`,
                press: {
                  act: "answer" as const,
                  label: PROCESS_NEED.answer,
                  look: "primary" as const,
                  target: question.id,
                },
              },
            ]),
    ]),
  ];
}

function pieceRow(
  piece: ProcessPiece,
  reader: ProcessReader,
  mine: boolean,
  open: boolean,
): ProcessRow {
  const questions = piece.questions ?? [];
  const answered = questions.filter(({ answer }) => answer !== undefined);
  const base = {
    key: piece.id,
    actor: mateActor(
      piece.builder,
      piece.state === "running"
        ? "working"
        : piece.state === "queued" || piece.state === "done"
          ? "idle"
          : "needs",
    ),
    facePress: conversationOf(piece.builder),
    title: piece.title,
    open,
  };
  const waited = (since: string) => processWaited(reader.now - Date.parse(since));
  switch (piece.state) {
    case "queued":
      return { ...base, glyph: "waiting" };
    case "running": {
      const last = answered.at(-1)?.answer;
      return {
        ...base,
        glyph: "running",
        record: last === undefined ? undefined : { choice: last.choice, by: reader.person },
      };
    }
    case "done":
      return { ...base, glyph: "done", time: processTook(piece.tookMs) };
    case "asks": {
      const waiting = questions.filter(({ answer }) => answer === undefined).length;
      return {
        ...base,
        glyph: "waits",
        need: waiting > 1 ? PROCESS_NEED.questions(waiting) : PROCESS_NEED.answer,
        time: waited(piece.since),
        body: { tone: "attention", lines: questionLines(questions, reader, mine) },
      };
    }
    case "review": {
      const accept = {
        label: WORK_PRESS_WORDS.accept,
        tip: CREW_PROCESS_WORDS.acceptPieceTip(piece.builder.name),
      };
      const change = {
        label: WORK_PRESS_WORDS.change(piece.builder.name),
        tip: CREW_PROCESS_WORDS.changePieceTip(piece.builder.name),
      };
      return {
        ...base,
        glyph: "waits",
        titlePress: { act: "open-piece", label: piece.title, look: "quiet", target: piece.id },
        need: PROCESS_NEED.accept,
        time: waited(piece.since),
        body: {
          tone: "attention",
          head: mine ? { person: reader.person, title: PROCESS_STEP.you } : undefined,
          lines: mine
            ? [
                {
                  kind: "presses",
                  key: "presses",
                  presses: [
                    { act: "accept-piece", ...accept, look: "primary", target: piece.id },
                    {
                      act: "open-piece-site",
                      ...PROCESS_PRESS.openSite,
                      look: "site",
                      target: piece.id,
                    },
                  ],
                  quiet: [{ act: "ask-to-change", ...change, look: "quiet", target: piece.id }],
                },
              ]
            : [],
        },
      };
    }
    case "failed": {
      const fix = PROCESS_PRESS.askToFix(piece.builder.name);
      return {
        ...base,
        glyph: "failed",
        need: piece.word,
        time: waited(piece.since),
        body: {
          tone: "failed",
          lines: [
            ...(piece.reason === null
              ? []
              : [{ kind: "said" as const, key: "reason", text: piece.reason, muted: true }]),
            ...(mine
              ? [
                  {
                    kind: "presses" as const,
                    key: "presses",
                    presses: [
                      {
                        act: "ask-to-fix" as const,
                        ...fix,
                        look: "primary" as const,
                        target: piece.id,
                      },
                    ],
                  },
                ]
              : []),
          ],
        },
      };
    }
  }
}

function needRow(
  need: ProcessNeed,
  mate: ProcessMate,
  reader: ProcessReader,
  mine: boolean,
  open: boolean,
): ProcessRow {
  const waited = processWaited(reader.now - Date.parse(need.since));
  if (need.kind === "question")
    return {
      key: need.id,
      glyph: "waits",
      actor: mateActor(need.asker, "needs"),
      facePress: conversationOf(need.asker),
      title: CREW_PROCESS_WORDS.leadAsks(need.asker.name),
      need: PROCESS_NEED.answer,
      time: waited,
      open,
      body: { tone: "attention", lines: questionLines([need.question], reader, mine) },
    };
  return {
    key: need.id,
    glyph: "waits",
    actor: mateActor(mate, "needs"),
    title: need.title,
    need: PROCESS_NEED.add,
    time: waited,
    open,
    body: {
      tone: "attention",
      lines: [
        { kind: "said", key: "text", text: need.text, muted: false },
        ...(mine
          ? [
              {
                kind: "presses" as const,
                key: "presses",
                presses: [
                  {
                    act: "add-value" as const,
                    ...PROCESS_PRESS.addValue(need.vault, need.key),
                    look: "primary" as const,
                    target: need.id,
                  },
                ],
              },
            ]
          : []),
      ],
    },
  };
}

function checkRows(parts: ReadonlyArray<ProcessCheckPart>): ReadonlyArray<ProcessRow> {
  return parts.map((part) => ({
    key: part.name,
    glyph: part.state === "queued" ? "waiting" : part.state,
    title: part.name,
    time: part.tookMs === undefined ? undefined : processTook(part.tookMs),
    open: false,
  }));
}

const doneCount = (parts: ReadonlyArray<{ readonly state: string }>) =>
  parts.filter(({ state }) => state === "done").length;

/**
 * Description ›, on the step that stands for the work's code at each stop until it is live: Worked
 * on a Draft, Accepted, Merge, In main.
 */
const whatChanged: ProcessPress = {
  act: "what-changed",
  ...PROCESS_PRESS.whatChanged,
  look: "more",
};

/**
 * A work's steps as its sheet stands them: the sheet holds its Description as a section of its own
 * right under its steps, so no step offers it there again.
 */
function sheetSteps(steps: ReadonlyArray<ProcessStepView>): ReadonlyArray<ProcessStepView> {
  return steps.map((item) =>
    item.kind === "step" && item.presses.some(({ act }) => act === whatChanged.act)
      ? { ...item, presses: item.presses.filter(({ act }) => act !== whatChanged.act) }
      : item,
  );
}

/**
 * Its Preview check, passed: the tick and its word, and how many parts passed where it checked
 * more than one (a count wholly done draws its figures, never a bar); how long it took.
 */
function checked(parts: number, tookMs: number | undefined): StepOf<"step"> {
  return step("check", "done", PROCESS_STEP.checked, {
    actor: place(PLACE_WORDS.preview),
    meter: parts > 1 ? { done: parts, total: parts } : undefined,
    time: tookOf(tookMs),
  });
}

/** A hold's words as a step's title: HQ says them in lower case, within a line. */
function holdTitle(hold: ProcessHold): string {
  return hold.word.charAt(0).toUpperCase() + hold.word.slice(1);
}

/**
 * The person's step: for the reader it waits on, the one block of theirs — their face, "You" (or
 * the `title` that says what is wrong), their presses, the main one naming the act; for anyone
 * else, a row that names the act and who it waits on, with no presses.
 */
function personsStep(
  key: string,
  act: string,
  owner: ProcessPerson,
  reader: ProcessReader,
  block: Omit<StepOf<"person">, "kind" | "key" | "title" | "person" | "tone"> & {
    readonly tone?: StepOf<"person">["tone"];
    readonly title?: string | undefined;
  },
): ProcessStepView {
  if (owner.id !== reader.person.id)
    return step(key, block.tone === "failed" ? "failed" : "waiting", block.title ?? act, {
      actor: personActor(owner, reader),
      rows: block.rows,
    });
  const { title = PROCESS_STEP.you, tone = "attention", ...rest } = block;
  return { kind: "person", key, title, person: reader.person, tone, ...rest };
}

/** A step HQ names someone for: a person's step as `personsStep` draws it, else a waiting row naming the Mate or the role. */
function whoseStep(
  key: string,
  title: string,
  who: ProcessWho,
  mate: ProcessMate,
  reader: ProcessReader,
  block: Parameters<typeof personsStep>[4],
): ProcessStepView {
  if (who.kind === "person") return personsStep(key, title, who.person, reader, block);
  return step(key, block.tone === "failed" ? "failed" : "waiting", title, {
    actor: whoActor(who, mate, reader),
    rows: block.rows,
  });
}

/** Drop, in the words every surface gives it, in the look its step gives it. */
function dropPress(look: ProcessPress["look"]): ProcessPress {
  const { label, sentence } = changePressWords("drop");
  return { act: "drop", label, tip: sentence, look };
}

/** An openable Draft names its own site; nothing else stands for it, a Preview least of all. */
export function draftSiteAct(hasDraft: boolean): DraftSiteAct | undefined {
  return hasDraft ? "open-draft-site" : undefined;
}

type DraftWork = Extract<WorkProcess, { readonly at: "draft" }>;

/**
 * Who takes a Draft's Accept. Where its host read what HQ offers the reader (`accepts` given),
 * only HQ's offer makes it the reader's, whoever authored the work; without one it is its owner's
 * where that is someone else, its holder's where another Draft holds it (`held`), else nobody's.
 * Where its host read no offers, its owner's, with one plain Accept.
 */
export type DraftAcceptor =
  | { readonly kind: "reader"; readonly accepts: ReadonlyArray<ProcessAccept> }
  | { readonly kind: "person"; readonly person: ProcessPerson }
  | { readonly kind: "held"; readonly by: number }
  | { readonly kind: "nobody" };

export function draftAcceptor(work: DraftWork, reader: ProcessReader): DraftAcceptor {
  const owns = work.owner.id === reader.person.id;
  if (work.accepts === undefined) {
    const plain = changePressWords("accept");
    return owns
      ? {
          kind: "reader",
          accepts: [{ act: "accept-draft", label: plain.label, sentence: plain.sentence }],
        }
      : { kind: "person", person: work.owner };
  }
  if (work.accepts.length > 0) return { kind: "reader", accepts: work.accepts };
  if (work.heldBy !== undefined) return { kind: "held", by: work.heldBy };
  return owns ? { kind: "nobody" } : { kind: "person", person: work.owner };
}

/** A Draft another Draft holds, in the words its relation has everywhere (`baseNote`). */
const heldDraftWords = (by: number): string => baseNoteSummary(baseNote({ heldBy: by }));

/**
 * The Accept step on a Draft, by who takes it (`draftAcceptor`): the reader's block with HQ's
 * Accepts (Accept and merge beside Accept where HQ offers both), its site beside them and, quiet,
 * asking `changer` to change it, then Drop where HQ offers it; anyone else's a waiting row naming
 * them; a held Draft's a waiting row that says its holder; nobody's a waiting row naming nobody.
 */
function acceptDraft(work: DraftWork, reader: ProcessReader, changer: string): ProcessStepView {
  const acceptor = draftAcceptor(work, reader);
  const plain = changePressWords("accept").label;
  switch (acceptor.kind) {
    case "person":
      return step("accept", "waiting", plain, {
        actor: personActor(acceptor.person, reader),
      });
    case "held":
      return step("accept", "waiting", heldDraftWords(acceptor.by));
    case "nobody":
      return step("accept", "waiting", plain);
    case "reader":
      break;
  }
  const accepts = acceptor.accepts.slice(0, 2).map((accept, index): ProcessPress => ({
    act: accept.act,
    label: accept.label,
    tip: accept.sentence,
    look: index === 0 ? "primary" : "secondary",
  }));
  if (work.site !== undefined) {
    accepts.push({
      act: work.site,
      ...PROCESS_PRESS.openDraftSite,
      look: "site",
    });
  }
  return personsStep("accept", accepts[0]?.label ?? plain, reader.person, reader, {
    presses: accepts,
    quiet: [
      ...(work.mayTryAgain === true
        ? [{ act: "try-again" as const, ...changePressWords("try-again"), look: "quiet" as const }]
        : []),
      { act: "ask-to-change", ...PROCESS_PRESS.askToChangeDraft(changer), look: "quiet" },
      ...(work.mayDrop === true ? [dropPress("quiet")] : []),
    ],
  });
}

/**
 * A builder's own piece through to its Draft: Work by the builder, its check on its part, then the
 * Mate opens the Draft, and the Draft waits for the person's Accept. Its other moments are any
 * work's.
 */
function partSteps(
  work: WorkProcess,
  part: ProcessPart,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> | undefined {
  const built = part.check !== "waiting";
  const build = (tookMs: number | undefined, presses: ReadonlyArray<ProcessPress> = []) =>
    step("build", built ? "done" : "running", built ? PROCESS_STEP.built : PROCESS_STEP.build, {
      actor: mateActor(part.builder, built ? "idle" : "working"),
      time: processTook(tookMs),
      presses,
    });
  const check = step(
    "check",
    part.check === "waiting" ? "waiting" : part.check,
    part.check === "done" ? PROCESS_STEP.checked : PROCESS_STEP.check,
    { actor: place(part.place), time: tookOf(part.checkTookMs) },
  );
  switch (work.at) {
    case "building":
      return [
        build(work.tookMs),
        check,
        step("open-draft", "waiting", PROCESS_STEP.openDraft, { actor: mateActor(work.mate) }),
      ];
    case "opening":
      return [
        build(work.tookMs),
        check,
        part.drafted === true
          ? step("open-draft", "done", PROCESS_STEP.draftOpened, { actor: mateActor(work.mate) })
          : step("open-draft", "running", PROCESS_STEP.openDraft, {
              actor: mateActor(work.mate, "working"),
            }),
      ];
    case "draft":
      return [
        build(work.tookMs, [whatChanged]),
        check,
        step("open-draft", "done", PROCESS_STEP.draftOpened, { actor: mateActor(work.mate) }),
        acceptDraft(work, reader, part.builder.name),
      ];
    default:
      return undefined;
  }
}

function workSteps(work: WorkProcess, reader: ProcessReader): ReadonlyArray<ProcessStepView> {
  const partOf = work.part === undefined ? undefined : partSteps(work, work.part, reader);
  if (partOf !== undefined) return partOf;
  const builder: ProcessActor =
    work.crew === undefined
      ? mateActor(work.mate, "working")
      : { kind: "crew", name: work.crew.name, crew: work.crew };
  const mine = work.owner.id === reader.person.id;
  const openDraft = (mark: "waiting" | "running" = "waiting") =>
    step("open-draft", mark, PROCESS_STEP.openDraft, {
      actor: mateActor(work.mate, mark === "running" ? "working" : "idle"),
    });
  const planDone = (plan: ProcessAcceptedPlan | undefined): ReadonlyArray<ProcessStepView> =>
    plan === undefined || work.crew?.lead === undefined
      ? []
      : [
          step("plan", "done", PROCESS_STEP.plan, {
            actor: mateActor(work.crew.lead),
            time: reader.clock(plan.at),
          }),
        ];
  /** Work's rows: the needs no piece holds first, then the pieces; of them only one opens. */
  const buildRows = (
    pieces: ReadonlyArray<ProcessPiece>,
    needs: ReadonlyArray<ProcessNeed>,
  ): { readonly rows: ReadonlyArray<ProcessRow>; readonly waits: boolean } => {
    const openKey = openRowKey(pieces, needs);
    return {
      rows: [
        ...needs.map((need) => needRow(need, work.mate, reader, mine, need.id === openKey)),
        ...pieces.map((piece) => pieceRow(piece, reader, mine, piece.id === openKey)),
      ],
      waits: openKey !== undefined && mine,
    };
  };
  const buildStep = (
    pieces: ReadonlyArray<ProcessPiece>,
    needs: ReadonlyArray<ProcessNeed>,
    tookMs?: number,
  ) => {
    const { rows, waits } = buildRows(pieces, needs);
    const meter = crewPiecesCounted(doneCount(pieces), pieces.length);
    return step("build", waits ? "yours" : "running", PROCESS_STEP.build, {
      actor: builder,
      ...(meter === null ? { time: processTook(tookMs) } : { meter }),
      rows: rows.length === 0 ? undefined : rows,
    });
  };
  switch (work.at) {
    case "planning": {
      const lead = work.crew?.lead;
      const { rows, waits } = buildRows([], work.needs ?? []);
      return [
        step("plan", waits ? "yours" : "running", PROCESS_STEP.plan, {
          actor: lead === undefined ? undefined : mateActor(lead, waits ? "needs" : "working"),
          rows: rows.length === 0 ? undefined : rows,
        }),
        step("build", "waiting", PROCESS_STEP.build, { actor: builder }),
        openDraft(),
      ];
    }
    case "plan": {
      const built = work.built ?? [];
      return [
        personsStep("plan", PROCESS_STEP.plan, work.owner, reader, {
          rows: work.pieces.map((piece) => ({
            key: piece.id,
            actor: mateActor(piece.builder),
            facePress: conversationOf(piece.builder),
            title: piece.title,
            open: false,
          })),
          presses: [
            {
              act: "accept-plan",
              label: WORK_PRESS_WORDS.accept,
              tip: CREW_PROCESS_WORDS.acceptPlanTip,
              look: "primary",
            },
          ],
        }),
        built.length > 0 || (work.needs ?? []).length > 0
          ? buildStep(built, work.needs ?? [])
          : step("build", "waiting", PROCESS_STEP.build, { actor: builder }),
        openDraft(),
      ];
    }
    case "building":
      return [
        ...planDone(work.plan),
        buildStep(work.pieces ?? [], work.needs ?? [], work.tookMs),
        openDraft(),
      ];
    case "opening":
      return [
        ...planDone(work.plan),
        step("build", "done", PROCESS_STEP.built, {
          actor: builder,
          time: tookOf(work.tookMs),
        }),
        work.finish === "person"
          ? personsStep("open-draft", PROCESS_STEP.openDraft, work.owner, reader, {
              presses: [
                {
                  act: "finish-run",
                  label: CREW_PROCESS_WORDS.finishRun,
                  tip: CREW_PROCESS_WORDS.finishRunTip(work.mate.name),
                  look: "primary",
                },
              ],
            })
          : openDraft("running"),
      ];
    case "draft":
      // Its Mate is at it again: its Work runs, and its Accept waits with no press until it stops.
      if (work.changing === true)
        return [
          step("build", "running", PROCESS_STEP.build, { actor: builder }),
          step("accept", "waiting", changePressWords("accept").label),
        ];
      return [
        step("build", "done", PROCESS_STEP.built, {
          actor: builder,
          time: tookOf(work.tookMs),
          presses: [whatChanged],
        }),
        acceptDraft(work, reader, work.mate.name),
      ];
    case "checking":
    case "checked": {
      const head = [
        step("accepted", "done", PROCESS_STEP.accepted, {
          ...(work.accepted.by === undefined
            ? {}
            : { actor: personActor(work.accepted.by, reader) }),
          time: work.accepted.at === undefined ? undefined : reader.clock(work.accepted.at),
          presses: [whatChanged],
        }),
        ...(work.pullRequest === undefined
          ? []
          : [
              step("pull-request", "done", PROCESS_STEP.pullRequest, {
                actor: GITHUB,
                tag: `#${String(work.pullRequest.number)}`,
                time:
                  work.pullRequest.at === undefined ? undefined : reader.clock(work.pullRequest.at),
              }),
            ]),
      ];
      const merge = changePressWords("merge");
      if (work.hold !== undefined) {
        const { hold } = work;
        return [
          ...head,
          work.at === "checking"
            ? step("check", hold.failed ? "failed" : "stopped", PROCESS_STEP.check, {
                actor: place(PLACE_WORDS.preview),
                // Held before any part ran, it has no parts to list: its place is already said.
                rows: work.check.some(({ state }) => state !== "queued")
                  ? checkRows(work.check)
                  : [],
              })
            : work.checkNotPassed === true
              ? step("check", hold.failed ? "failed" : "stopped", PROCESS_STEP.check, {
                  actor: place(PLACE_WORDS.preview),
                })
              : checked(work.checkParts, work.checkTookMs),
          whoseStep("hold", holdTitle(hold), hold.who, work.mate, reader, {
            title: holdTitle(hold),
            tone: hold.failed ? "failed" : "attention",
            presses: hold.press === undefined ? [] : [hold.press],
          }),
          step("merge", "waiting", merge.label, {
            actor:
              work.at === "checked"
                ? mergerActor(work.merger, work.mate, reader)
                : personActor(work.owner, reader),
          }),
        ];
      }
      if (work.at === "checking") {
        const stop = changePressWords("stop");
        return [
          ...head,
          step("check", "running", PROCESS_STEP.check, {
            actor: place(PLACE_WORDS.preview),
            // The check runs its parts one after another: its meter stands at the part under way.
            meter: {
              done:
                doneCount(work.check) +
                (work.check.some(({ state }) => state === "running") ? 1 : 0),
              total: work.check.length,
            },
            presses: [{ act: "stop-check", label: stop.label, tip: stop.sentence, look: "quiet" }],
            rows: checkRows(work.check),
          }),
          step("merge", "waiting", merge.label, { actor: personActor(work.owner, reader) }),
        ];
      }
      if (work.merging === true)
        return [
          ...head,
          checked(work.checkParts, work.checkTookMs),
          step("merge", "running", merge.label, {
            actor: mergerActor(work.merger, work.mate, reader),
          }),
        ];
      return [
        ...head,
        checked(work.checkParts, work.checkTookMs),
        work.merger.kind === "role"
          ? step("merge", "waiting", merge.label)
          : whoseStep("merge", merge.label, work.merger, work.mate, reader, {
              presses: [
                {
                  act: "merge",
                  label: merge.label,
                  tip: work.mergeSays ?? merge.sentence,
                  look: "primary",
                },
              ],
            }),
      ];
    }
    case "merging":
      return [
        step("merge", "done", changePressWords("merge").label, {
          actor: personActor(work.merge.by, reader),
          time: reader.clock(work.merge.at),
          presses: [whatChanged],
        }),
        step("github-checks", "running", PROCESS_STEP.githubChecks, {
          actor: GITHUB,
          meter: { done: doneCount(work.githubChecks), total: work.githubChecks.length },
          rows: checkRows(work.githubChecks),
        }),
        step("into-main", "waiting", PROCESS_STEP.intoMain, { actor: GITHUB }),
      ];
    case "merged":
    case "live": {
      const head = [
        step("in-main", "done", PROCESS_STEP.inMain, {
          ...(work.onGithub === true ? { actor: GITHUB } : {}),
          time: work.inMainAt === undefined ? undefined : reader.clock(work.inMainAt),
          presses: [whatChanged],
        }),
        ...(work.stage === undefined
          ? []
          : [
              step("stage-build", work.stage, PROCESS_STEP.stageBuild, {
                actor: place(PLACE_WORDS.stage),
                time: work.stage === "done" ? tookOf(work.stageBuildMs) : undefined,
              }),
            ]),
      ];
      if (work.at === "live")
        return [
          ...head,
          step("live", "done", PROCESS_STEP.liveIn(work.live.tag), {
            actor: place(PLACE_WORDS.production),
            time: work.live.at === undefined ? undefined : reader.clock(work.live.at),
            presses:
              work.site === true
                ? [{ act: "open-site", ...PROCESS_PRESS.openSite, look: "site" }]
                : [],
          }),
        ];
      const { release } = work;
      if (release === undefined) return head;
      return [
        ...head,
        {
          kind: "link",
          key: "goes-out",
          title: PROCESS_STEP.goesOut(release.tag),
          meter:
            release.state === "running" && release.total !== undefined
              ? { done: release.done ?? 0, total: release.total }
              : undefined,
          word: release.state === "failed" ? PROCESS_STEP.releaseFailed : undefined,
          press: { act: "open-release", ...PROCESS_PRESS.openRelease(release.tag), look: "quiet" },
        },
      ];
    }
  }
}

/**
 * A release's steps (`releaseStepFacts`) as its sheet draws them, whose head names Production:
 * its steps in production name no place of their own.
 */
function releaseStepViews(
  release: ReleaseProcess,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> {
  const figure = release.from === undefined ? undefined : `${release.from} → ${release.tag}`;
  const words = changePressWords("release", { tag: release.tag });
  const named = release.rollback === true ? PROCESS_STEP.rollback : PROCESS_STEP.release;
  const first: ProcessStepView =
    release.released === undefined
      ? release.mayRelease
        ? personsStep("release", named, reader.person, reader, {
            presses: [{ act: "release", label: words.label, tip: words.sentence, look: "primary" }],
          })
        : step(
            "release",
            "waiting",
            named,
            release.releaser === undefined
              ? {}
              : { actor: { kind: "role", name: release.releaser } },
          )
      : step(
          "release",
          "done",
          release.rollback === true ? PROCESS_STEP.rolledBack : PROCESS_STEP.released,
          {
            actor: personActor(release.released.by, reader),
            time: reader.clock(release.released.at),
          },
        );
  const presser = release.released?.by;
  const rest = release.steps.map((fact): ProcessStepView => {
    if (fact.kind === "live")
      return release.at === "live"
        ? step(fact.id, "done", PROCESS_STEP.liveAt(fact.host), {
            time: fact.at === undefined ? undefined : reader.clock(fact.at),
            presses: [{ act: "open-site", ...PROCESS_PRESS.openSite, look: "site" }],
          })
        : step(fact.id, "waiting", PROCESS_STEP.liveAt(fact.host));
    const act = PROCESS_STEP[fact.kind](fact.service, fact.state);
    // A service it creates goes from nothing: only a deploy moves one version to the next.
    const moves = fact.kind === "deploy" ? figure : undefined;
    const time = fact.tookMs === undefined ? undefined : processTook(fact.tookMs);
    if (fact.state === "failed") {
      // A failed release asks the person who pressed Release.
      const fix = PROCESS_PRESS.askToFix(release.fixer.name);
      if (presser !== undefined && presser.id === reader.person.id)
        return {
          kind: "person",
          key: fact.id,
          title: act,
          person: reader.person,
          tone: "failed",
          cause: fact.reason,
          presses: [{ act: "release-again", ...PROCESS_PRESS.releaseAgain, look: "primary" }],
          quiet: [{ act: "ask-to-fix", ...fix, look: "quiet" }],
          opens: { act: "open-log", ...PROCESS_PRESS.openLog, look: "quiet", target: fact.id },
        };
      return step(fact.id, "failed", act, { figure: moves, word: statusLabel("failed") });
    }
    return step(
      fact.id,
      fact.state === "done" ? "done" : fact.state === "running" ? "running" : "waiting",
      act,
      { figure: fact.state === "running" ? undefined : moves, time },
    );
  });
  return [first, ...rest];
}

function crewSetupSteps(
  setup: CrewSetupProcess,
  reader: ProcessReader,
): ReadonlyArray<ProcessStepView> {
  const failed = setup.builders.find(({ state }) => state === "failed");
  const done = doneCount(setup.builders);
  const ready = done === setup.builders.length;
  const fix = PROCESS_PRESS.askToFix(setup.mate.name);
  const by = setup.created.by;
  const mine = by !== undefined && by.id === reader.person.id;
  const rows = setup.builders.map((builder): ProcessRow =>
    builder.state === "failed"
      ? {
          key: builder.mate.id,
          glyph: "failed",
          actor: mateActor(builder.mate, "needs"),
          title: builder.mate.name,
          need: PROCESS_NEED.fix,
          open: builder === failed,
          body: {
            tone: "failed",
            lines: [
              { kind: "said", key: "reason", text: builder.reason ?? "", muted: true },
              ...(mine
                ? [
                    {
                      kind: "presses" as const,
                      key: "presses",
                      presses: [
                        builder.gone === true
                          ? {
                              act: "rebuild-copy" as const,
                              label: CREW_ROW_VERBS.rebuildCopy,
                              tip: crewRowVerbLine("rebuildCopy", setup.mate.name),
                              look: "primary" as const,
                              target: builder.mate.id,
                            }
                          : {
                              act: "ask-to-fix" as const,
                              ...fix,
                              look: "primary" as const,
                              target: builder.mate.id,
                            },
                      ],
                    },
                  ]
                : []),
            ],
          },
        }
      : {
          key: builder.mate.id,
          glyph: builder.state === "queued" ? "waiting" : builder.state,
          actor: mateActor(builder.mate, builder.state === "running" ? "working" : "idle"),
          title: builder.mate.name,
          time: builder.tookMs === undefined ? undefined : processTook(builder.tookMs),
          open: false,
        },
  );
  // The Mate makes the copies one after another, so the set-up took their times together.
  const took = setup.builders.every(({ tookMs }) => tookMs !== undefined)
    ? setup.builders.reduce((sum, { tookMs }) => sum + (tookMs ?? 0), 0)
    : undefined;
  // A task is given from the crew's own card once its copies stand (`crewTabLine`): here it
  // is only the step to come.
  const next: ProcessStepView =
    setup.next === "plan" && setup.crew.lead !== undefined
      ? step("plan", "waiting", PROCESS_STEP.plan, { actor: mateActor(setup.crew.lead) })
      : step("give-task", "waiting", CREW_PROCESS_WORDS.giveTask, {
          actor: by === undefined ? undefined : personActor(by, reader),
        });
  return [
    step("created", "done", CREW_PROCESS_WORDS.created, {
      actor: by === undefined ? undefined : personActor(by, reader),
      time: setup.created.at === undefined ? undefined : reader.clock(setup.created.at),
    }),
    step(
      "set-up",
      failed !== undefined ? "failed" : ready ? "done" : "running",
      CREW_PROCESS_WORDS.setUp,
      {
        actor: mateActor(setup.mate, ready || failed !== undefined ? "idle" : "working"),
        meter: failed !== undefined || ready ? undefined : { done, total: setup.builders.length },
        word: failed === undefined ? undefined : statusLabel("failed"),
        // Every copy stands: one row, how long it took; until then a row per builder. A time not
        // recorded, or copies that already stood, say none: no word reads as when it happened.
        ...(ready && failed === undefined
          ? { time: took === undefined || took < 1000 ? undefined : processTook(took) }
          : { rows }),
      },
    ),
    next,
  ];
}

/**
 * A piece's own steps: Work by its builder, with the owner's Review ahead of it, then the owner's
 * Review with Accept once built.
 */
function pieceSteps(piece: PieceProcess, reader: ProcessReader): ReadonlyArray<ProcessStepView> {
  if (piece.at === "building")
    return [
      step("build", "running", PROCESS_STEP.build, {
        actor: mateActor(piece.builder, "working"),
        time: tookOf(piece.tookMs),
      }),
      step("review", "waiting", PROCESS_STEP.review, {
        actor: personActor(piece.owner, reader),
      }),
    ];
  const built = step("build", "done", PROCESS_STEP.built, {
    actor: mateActor(piece.builder),
    time: tookOf(piece.tookMs),
  });
  if (piece.at === "done") return [built];
  return [
    built,
    personsStep("review", PROCESS_STEP.review, piece.owner, reader, {
      presses: [
        {
          act: "accept-piece",
          label: WORK_PRESS_WORDS.accept,
          tip: CREW_PROCESS_WORDS.acceptPieceTip(piece.builder.name),
          look: "primary",
          target: piece.id,
        },
        { act: "open-piece-site", ...PROCESS_PRESS.openSite, look: "site", target: piece.id },
      ],
      quiet: [
        {
          act: "ask-to-change",
          label: WORK_PRESS_WORDS.change(piece.builder.name),
          tip: CREW_PROCESS_WORDS.changePieceTip(piece.builder.name),
          look: "quiet",
          target: piece.id,
        },
      ],
    }),
  ];
}

/** The step under way or waiting: the first running or failed one, or the reader's; else the first ahead; else the last. */
function currentOf(steps: ReadonlyArray<ProcessStepView>): number {
  const live = steps.findIndex(
    (item) =>
      item.kind === "person" ||
      (item.kind === "step" &&
        (item.mark === "running" || item.mark === "yours" || item.mark === "failed")),
  );
  if (live >= 0) return live;
  const ahead = steps.findIndex((item) => item.kind === "step" && item.mark === "waiting");
  return ahead >= 0 ? ahead : steps.length - 1;
}

/** Drops the actor line of steps by whoever the surface's head already names. */
function unsaid(item: ProcessStepView, said: ProcessSaid | undefined): ProcessStepView {
  if (said === undefined || item.kind !== "step" || item.actor === undefined) return item;
  const same =
    said.kind === "crew"
      ? item.actor.kind === "crew"
      : item.actor.kind === "mate" && item.actor.mate.id === said.id;
  return same ? { ...item, actor: undefined } : item;
}

export function processSteps(
  process: ProcessInput,
  reader: ProcessReader,
  options: {
    readonly said?: ProcessSaid | undefined;
    /** The steps stand in the work's sheet, which holds its Description as a section of its own. */
    readonly sheet?: boolean | undefined;
    /**
     * Where the work stands, in the words the surface's head already says: the reader's step
     * titled with the same words says You instead, as their step does everywhere else.
     */
    readonly standing?: string | undefined;
  } = {},
): ProcessView {
  const steps =
    process.process === "work"
      ? workSteps(process, reader)
      : process.process === "release"
        ? releaseStepViews(process, reader)
        : process.process === "piece"
          ? pieceSteps(process, reader)
          : crewSetupSteps(process, reader);
  const named = steps.map((item) => {
    const step = unsaid(item, options.said);
    return step.kind === "person" && step.title === options.standing
      ? { ...step, title: PROCESS_STEP.you }
      : step;
  });
  const shown = options.sheet === true ? sheetSteps(named) : named;
  return { steps: shown, current: currentOf(shown) };
}
