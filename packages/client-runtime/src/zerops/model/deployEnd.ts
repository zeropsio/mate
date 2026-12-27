/**
 * How did this deploy of this service end? zcp answers it once, as the `end` of every result about
 * a deploy (`internal/deployend`); this file reads it, and nothing else reads a result's status.
 */
import { readRecord, readRecordArray, readString } from "../cards/decode.ts";
import type { DeployBuildRead } from "../activity/deployBuild.ts";
import type { ZeropsOperationPhase } from "./types.ts";

declare const read: unique symbol; // not exported: only this file makes a DeployEnd

type Word =
  | "not-known"
  | "running"
  | "deployed"
  | "failed-by-change"
  | "failed-by-zerops"
  | "failed-unclear"
  | "cancelled";

/** The pipeline step a deploy failed in. */
type FailedIn = "build" | "prepare" | "init";

/** The mark repeats the word, so a copy with another word does not compile either. */
interface EndOf<W extends Word> {
  readonly word: W;
  readonly service: string;
  readonly version: string | undefined;
  /** The process that puts an older version up again, or the one Zerops itself failed. */
  readonly process: string | undefined;
  readonly failedIn: FailedIn | undefined;
  /** zcp's category of the failure. */
  readonly class: string | undefined;
  readonly why: string | undefined;
  readonly [read]: W;
}
export type DeployEnd = { [W in Word]: EndOf<W> }[Word];

/** How a card draws each end, and its sentence where the word alone gives the reason. */
const TABLE = {
  "not-known": { phase: "uncertain", says: undefined },
  running: { phase: "running", says: undefined },
  deployed: { phase: "done", says: undefined },
  "failed-by-change": { phase: "failed", says: undefined },
  "failed-by-zerops": {
    phase: "failed",
    says: "Zerops itself failed, so nothing new was deployed.",
  },
  "failed-unclear": { phase: "failed", says: undefined },
  cancelled: { phase: "failed", says: "The deploy was cancelled." },
} satisfies Record<
  Word,
  { readonly phase: ZeropsOperationPhase; readonly says: string | undefined }
>;

export const phaseOfEnd = (end: DeployEnd): (typeof TABLE)[Word]["phase"] => TABLE[end.word].phase;
export const saysOfEnd = (end: DeployEnd): string | undefined => TABLE[end.word].says;

/** Whether the deploy may still go up. */
const isOpen = (end: DeployEnd): boolean => end.word === "running" || end.word === "not-known";

const isWord = (word: string | undefined): word is Word =>
  word !== undefined && Object.hasOwn(TABLE, word);

const FAILED_IN: ReadonlySet<string | undefined> = new Set(["build", "prepare", "init"]);
const isFailedIn = (phase: string | undefined): phase is FailedIn => FAILED_IN.has(phase);

const NOTHING_SAID = {
  version: undefined,
  process: undefined,
  failedIn: undefined,
  class: undefined,
  why: undefined,
};

const made = (word: Word, end: Partial<Omit<DeployEnd, "word">>): DeployEnd =>
  ({ service: "", ...NOTHING_SAID, ...end, word }) as DeployEnd;

/** What zcp sent. A word this build does not know is not known. */
function readEnd(wire: Record<string, unknown>): DeployEnd {
  const sent = readString(wire.word);
  const word = isWord(sent) ? sent : "not-known";
  const failedIn = readString(wire.phase);
  return made(word, {
    service: readString(wire.service) ?? "",
    version: readString(wire.version),
    process: readString(wire.process),
    failedIn: isFailedIn(failedIn) ? failedIn : undefined,
    class: readString(wire.class),
    // Of an end it did not see, zcp tells the agent what it missed; a person needs only a refusal.
    why: word === "not-known" && wire.refused !== true ? undefined : readString(wire.why),
  });
}

/** Zerops' words of a version that did not go up, as results before `end` carried them. */
const OLD_FAILED_IN: Readonly<Record<string, FailedIn>> = {
  BUILD_FAILED: "build",
  BUILD_VALIDATION_FAILED: "build",
  PREPARING_RUNTIME_FAILED: "prepare",
  DEPLOY_FAILED: "init",
};

function oldWord(status: string, failedPhase: string | undefined): Word {
  if (status === "CANCELED") return "cancelled";
  if (failedPhase !== undefined || status.endsWith("FAILED")) return "failed-unclear";
  if (status === "DEPLOYED" || status === "ACTIVE" || status === "BACKUP") return "deployed";
  return status === "BUILD_TRIGGERED" ? "running" : "not-known";
}

/** A deploy's result from a zcp before `end`; an old conversation keeps it for good. */
function readOldResult(service: string, document: Record<string, unknown>): DeployEnd | undefined {
  const status = readString(document.status);
  if (status === undefined) return undefined;
  const failedPhase = readString(document.failedPhase) ?? OLD_FAILED_IN[status];
  const word = oldWord(status, failedPhase);
  const gaveUp = document.timedOut === true;
  return made(word, {
    service,
    version: readString(document.appVersionId),
    failedIn: isFailedIn(failedPhase) ? failedPhase : undefined,
    class: readString(readRecord(document.failureClassification)?.category),
    // zcp's message on a deploy that did not fail is about its start.
    why: word === "failed-unclear" || gaveUp ? readString(document.message) : undefined,
  });
}

/** The end of the one deploy a result is about; undefined for a document about no deploy. */
export function readDeployEnd(document: Record<string, unknown>): DeployEnd | undefined {
  const end = readRecord(document.end);
  const service = readString(document.targetService);
  if (end !== undefined) return readEnd({ service, ...end });
  return service === undefined ? undefined : readOldResult(service, document);
}

/** A batch's service whose own answer is missing: it runs with the call, or nobody knows its end. */
export const unreportedDeploy = (service: string, word: "running" | "not-known"): DeployEnd =>
  made(word, { service });

/** A batch's entry whose deploy never began: zcp gave an error in place of a result. */
export const readNotSent = (service: string, entry: Record<string, unknown>): DeployEnd =>
  readDeployEnd({ targetService: service, end: entry.end }) ??
  made("failed-unclear", { service, why: readString(entry.error) });

/** The ends of the builds a push started, none for a push that started none. */
export function readPushEnds(document: Record<string, unknown>): ReadonlyArray<DeployEnd> {
  const ends = readRecordArray(document.ends);
  if (ends.length > 0) return ends.map(readEnd);
  const status = document.status === "DELIVERED" ? "DEPLOYED" : readString(document.buildStatus);
  if (status === undefined) return [];
  const service =
    (status === "DEPLOYED" ? readString(document.verifyTarget) : undefined) ??
    readString(document.buildTarget) ??
    "";
  const { failureClassification } = document;
  const end = readOldResult(service, { status, failureClassification });
  return end === undefined ? [] : [end];
}

const WORD_OF_STANDING: Readonly<Record<DeployBuildRead, Word>> = {
  unread: "running",
  running: "running",
  finished: "deployed",
  failed: "failed-unclear",
  cancelled: "cancelled",
  unobservable: "not-known",
};

/**
 * An open end brought up to date by what the platform says now; one that named neither a version
 * nor a process leaves nothing to ask by. What zcp said while it was open tells nothing of its end.
 */
export function endNow(
  end: DeployEnd,
  standing: {
    readonly version: (id: string) => DeployBuildRead;
    readonly process: (id: string) => DeployBuildRead;
  },
): DeployEnd {
  if (!isOpen(end)) return end;
  // A version put up again was built before: only the process tells of this deploy.
  const stands =
    end.process !== undefined
      ? standing.process(end.process)
      : end.version !== undefined
        ? standing.version(end.version)
        : "unobservable";
  const { service, version, process, why } = end;
  const now = made(WORD_OF_STANDING[stands], { service, version, process });
  return isOpen(now) ? made(now.word, { ...now, why }) : now;
}

const LEADS: Readonly<Record<Word, number>> = {
  running: 0,
  "failed-by-change": 1,
  "failed-by-zerops": 1,
  "failed-unclear": 1,
  cancelled: 2,
  "not-known": 3,
  deployed: 4,
};

const tellsWhy = (end: DeployEnd): boolean => end.class !== undefined || end.why !== undefined;

/**
 * Of several deploys the one their card speaks for: one that still runs, else one that failed, and
 * of those one that says why.
 */
export const leadingEnd = (ends: ReadonlyArray<DeployEnd>): DeployEnd | undefined =>
  ends.toSorted(
    (one, other) =>
      LEADS[one.word] - LEADS[other.word] || Number(tellsWhy(other)) - Number(tellsWhy(one)),
  )[0];

/**
 * The result a deploy would have, said from its process: it runs, and only its version tells how it
 * stands.
 */
export const startedDeploy = (targetService: string, version: string | undefined) => ({
  targetService,
  end: { word: "running" satisfies Word, version },
});

/** The same of a deploy whose process Zerops finished. */
export const finishedDeploy = (targetService: string) => ({
  targetService,
  end: { word: "deployed" satisfies Word },
});
