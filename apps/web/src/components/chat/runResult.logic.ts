/**
 * What a finished run leaves in its card: what is still open or still running
 * because of it, in its state now, as rows in the card's grid, most important
 * first — anything still broken, then what waits for the person, then what
 * runs — and nothing it came back from on the way, nothing since fixed,
 * finished or taken over (the owner, 2026-09-29: "when something fails, the
 * agent tries again, it doesn't make sense to keep log of things that were
 * fixed later … only show like live things, tasks"). How it got there,
 * failures and retries included, is the work, one click away. Under the
 * rows, the pictures the run took and looked at, in one strip.
 *
 * Each row follows the real thing. A later run of the conversation that
 * deploys, starts or stops the same service, works the same crew task or
 * checks the same page takes the row over; a change stays with the first run
 * that left it, its work card updating there; the
 * person writing again answers what waited on them. From outside the run:
 * the timeline places the change lifecycle facts where they happened;
 * a service the platform says failed comes back in red with its fix, one
 * somebody stopped stands stopped; one removed, or deployed past by someone else since, leaves.
 *
 * Pure: the rows are read off the run's outcome (`deriveOutcome`) and the
 * facts from outside it, each undefined while unread — a row stays as the run
 * left it until its fact is known.
 */
import { pagesDrawn } from "../zerops/designs/app/drawnFiles.logic";
import { oneOrMany } from "@t3tools/shared/listWords";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import {
  changeReviewActions,
  changeStandingLine,
  type ChangeStandingLine,
  type ChangePlacement,
  type ChangeStatus,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";
import type {
  ProcessMate,
  ProcessPerson,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { changeWorkProcess } from "@t3tools/client-runtime/zerops/work/changeWork";
import { foldedStop, foldLead } from "@t3tools/client-runtime/zerops/work/changeFold";
import { reviewedRepo } from "@t3tools/client-runtime/zerops/work/changeRepos";
import { heldRepositoryOf } from "@t3tools/client-runtime/zerops/work/workStep";
import type { ChangeLink } from "@t3tools/shared/hqChanges";
import type { WorkChange, WorkReading } from "@t3tools/client-runtime/data/projections/work";
import type { VaultView } from "@t3tools/client-runtime/data";
import type { EnvironmentId, OrchestrationThreadActivity } from "@t3tools/contracts";
import {
  browserCheckCaption,
  browserCheckPage,
  browserChecks,
  browserCheckUrl,
  type BrowserChecks,
  type ZeropsOperation,
  type ZeropsStandupStop,
} from "@t3tools/client-runtime/zerops/model";
import {
  platformLabel,
  type ServiceStatus,
  serviceStands,
} from "@t3tools/client-runtime/zerops/platformStatus";

import type { FixProblem } from "../../zerops/fixRequest";
import {
  engineVaultAskFor,
  vaultAskRestartWords,
  vaultAskResult,
  type VaultAskRestart,
} from "../zerops/vault/vaultRequest.logic";
import type { ReviewTarget } from "../../zerops/review";
import { changeAnchor } from "./cardAnchors";
import {
  pageView,
  type ActivityKind,
  type OutcomeModel,
  type OutcomeNotDone,
  type OutcomePicture,
  type OutcomeService,
  DEV_SERVER_RUNS,
} from "./conversation.logic";

// ---------------------------------------------------------------------------
// The facts from outside the run
// ---------------------------------------------------------------------------

/** A service of the Mate's project, as the platform has it now. */
export interface ResultServiceNow {
  /** The platform's status: ACTIVE, STOPPED, a *FAILED one. */
  readonly status: ServiceStatus;
  /** When its status last changed. */
  readonly since: string | null;
  /** When the version it runs was made: one made after the run is someone else's. */
  readonly versionAt: string | null;
  /** A dev pool: stopped, it is asleep (zcp `docs/spec-mate.md` §2.8f), never broken. */
  readonly pool: boolean;
}

/** A crew task now. */
interface ResultTask {
  readonly id: string;
  readonly state: string;
  /** It waits for the person to accept it (`crewPieceStands`): nothing lands it by itself. */
  readonly yours: boolean;
  /** The crewmate whose task it is. */
  readonly owner: string;
}

/** What is true now outside the run; each undefined while unread. */
export interface ResultFacts {
  /** Whose run it is: its Mate's project, and the project (group) that is in. */
  readonly mate?: { readonly projectId: string; readonly groupId: string | undefined } | undefined;
  /**
   * This Mate's changes as HQ reads them for the reader (`workReading`), in its application, and
   * the reader's clock their times are told by.
   */
  readonly changes?:
    | {
        readonly groupId: string;
        readonly reading: WorkReading;
        readonly now?: number;
        readonly clock: (iso: string) => string;
      }
    | undefined;
  /** The Mate's project's services, by hostname. */
  readonly services?: ReadonlyMap<string, ResultServiceNow> | undefined;
  /**
   * What became of the values the run asked the person for: the engine's records of them (the
   * thread's `vault.requested` activities) and the project's vault, for where each went and who
   * reads it. Absent while not read.
   */
  readonly asks?:
    | {
        readonly activities: ReadonlyArray<OrchestrationThreadActivity>;
        readonly vault: VaultView;
      }
    | undefined;
  /** The crew's tasks by number, and where they land. */
  readonly crew?:
    | {
        readonly environmentId: EnvironmentId;
        /** The crew that holds the tasks: a task row's Review and Try it reach it by name. */
        readonly crewId: string;
        readonly tasks: ReadonlyMap<number, ResultTask>;
      }
    | undefined;
}

const NO_FACTS: ResultFacts = {};

// ---------------------------------------------------------------------------
// The rows
// ---------------------------------------------------------------------------

/**
 * Where a row stands: broken first, then what waits for the person, then what runs and what the
 * run tried that did not work. A step of the run that failed is its Mate's evidence, never broken:
 * its Mate saw it, and its answer says what it did about it.
 */
type ResultGroup = "broken" | "waiting" | "running";

const GROUP_ORDER: Readonly<Record<ResultGroup, number>> = { broken: 0, waiting: 1, running: 2 };

/** What stands in the mark column: a state's dot, or a glyph for what the thing is. */
type ResultMark = "dot" | "alert" | "change" | "task" | "asleep";

/** The mark's ink: green runs, a spinner works, blue asks, amber needs attention, red is broken. */
type ResultTone = "ok" | "busy" | "asks" | "attention" | "failed" | "muted";

type ResultSub =
  | { readonly kind: "text"; readonly text: string }
  /** Broken since then: "Since 23:10". */
  | { readonly kind: "since"; readonly at: string };

type ResultAction =
  /** Review: the one door to merging and landing (R1). */
  | {
      readonly kind: "review";
      readonly target: ReviewTarget;
      readonly label?: string;
      /** The press asks for its merge: the review opens on the list of whom to ask. */
      readonly asksMerge?: true | undefined;
      readonly sentence?: string | undefined;
    }
  /** Ask the person's Mate to fix it, the problem written for it (S6). */
  | { readonly kind: "fix"; readonly problem: FixProblem }
  /** Restart the apps that run a value's old copy, so they use the new one. */
  | { readonly kind: "restart"; readonly services: ReadonlyArray<VaultAskRestart> };

export interface ResultRow {
  readonly key: string;
  readonly group: ResultGroup;
  readonly mark: ResultMark;
  readonly tone: ResultTone;
  /** What the row is about, in weight: "appdev", "#2 Add a /status page". */
  readonly title: string;
  /**
   * The service it is about, by hostname, on a row about one it left running or created: its
   * report opens it, unless a change's card in the conversation draws it.
   */
  readonly service?: string;
  /** That service runs main since the run's setup stood it up (`OutcomeService.main`). */
  readonly main?: true;
  /** Its state now, quieter: "Dev server running", "Build failing". */
  readonly words: string | null;
  /** The line under it: why it is broken, since when, what changed. */
  readonly sub: ResultSub | null;
  /**
   * What its checks found, on its one line after its state:
   * "Deployed · both checks passed" — never a line of its own that
   * starts with a "/" (the owner, 2026-09-30).
   */
  readonly checked?: string;
  /** Where it runs, opened from the row's end. */
  readonly url: string | null;
  readonly action: ResultAction | null;
  /**
   * *Try it* beside *Review*: a crew task ready to land, its crewmate's work
   * tried before it lands (`useCrewTry`). Absent on every other row.
   */
  readonly tryIt?: {
    readonly environmentId: EnvironmentId;
    readonly crewId: string;
    readonly handle: string;
  };
  /**
   * The two lines of a change box name the work and then give its current status; what happened to
   * it unfolds under them (`changeHistory`, over these facts).
   */
  readonly change?: {
    readonly numberLabel: string;
    readonly title: string;
    /** Where it stands: its Preview build's Stop pin is the card's Stop. */
    readonly status: ChangeStatus;
    readonly link: ChangeLink;
    /** The repository its GitHub connection is mended in, of those it touches (`heldRepositoryOf`). */
    readonly repository: string | undefined;
    /** The repository its review opens in, whose checks time its own (`reviewedRepo`). */
    readonly reviewed: string | undefined;
    /** Its work's moment, the one its card and its task's head draw (`changeWork`). */
    readonly work: ChangeWork;
    /**
     * Its card is the ended row (`EndedChangeCard`): it closed without merging (HQ's Work `ended`),
     * or a landing carried it (`ChangeFold`). The row says how, and opens the change its work is in.
     */
    readonly ended?: {
      readonly word: string;
      /** The change the row opens: its own, or the one whose landing carried it. */
      readonly opens: number;
      /** Where its work stands in the change that carried it (`foldedStop`); absent, it was dropped. */
      readonly stop?: ReturnType<typeof foldedStop>;
    };
  };
}

/** One page the run checked, with every take of it and how the last of them ended. */
interface CheckedPage {
  readonly page: string;
  /** Null for a check of the page already open, which named no address. */
  readonly host: string | null;
  readonly url: string | null;
  readonly takes: ReadonlyArray<ZeropsOperation>;
  /** Its check stays failed: no later take of it passed. */
  readonly failed: boolean;
  /** Its takes that did not finish and no later take of it settled. */
  readonly unfinished: number;
}

function checkedPages(takes: ReadonlyArray<ZeropsOperation>): CheckedPage[] {
  const byPage = new Map<string, ZeropsOperation[]>();
  for (const take of takes) {
    if (take.phase === "running") continue;
    const page = browserCheckPage(take);
    const list = byPage.get(page);
    if (list) list.push(take);
    else byPage.set(page, [take]);
  }
  return [...byPage].flatMap(([page, list]) => {
    const { passed, failures, unfinished } = browserChecks(list);
    if (passed + failures + unfinished === 0) return [];
    const url = browserCheckUrl(list[0]!);
    return {
      page,
      host: url?.host ?? null,
      url: url?.href ?? null,
      takes: list,
      failed: failures > 0,
      unfinished,
    };
  });
}

/**
 * The service a page belongs to: the one at its address, else the one its
 * subdomain is named after (`appdev-1f3c-3000.…` is appdev's) — the longest
 * name, so `api-gateway` is never `api`'s.
 */
function serviceOfPage(
  page: CheckedPage,
  services: ReadonlyArray<OutcomeService>,
): OutcomeService | undefined {
  return page.host === null ? undefined : serviceAtHost(page.host, services);
}

/** The service at a page's host: at its address, else the one its subdomain is named after. */
function serviceAtHost(
  host: string,
  services: ReadonlyArray<OutcomeService>,
): OutcomeService | undefined {
  const atAddress = services.find(
    (candidate) =>
      candidate.url !== null && URL.canParse(candidate.url) && new URL(candidate.url).host === host,
  );
  if (atAddress !== undefined) return atAddress;
  const label = host.split(".")[0]!.toLowerCase();
  return services
    .filter((candidate) => {
      const name = candidate.hostname.toLowerCase();
      return label === name || label.startsWith(`${name}-`);
    })
    .toSorted((left, right) => right.hostname.length - left.hostname.length)[0];
}

function checksWord({ passed: count, allPassed }: BrowserChecks): string {
  if (!allPassed) return `${count} passed`;
  return count === 2 ? "both checks passed" : `all ${count} checks passed`;
}

/** A tally beside what did not finish: "2 passed, 1 not finished", "1 not finished". */
function unfinishedTally(count: number, unfinished: number): string {
  return count === 0 ? `${unfinished} not finished` : `${count} passed, ${unfinished} not finished`;
}

/**
 * "/status checked ✓", "both checks passed", or "2 pages checked, all 5
 * checks passed": only what passed. A check that did not finish is never
 * one of them — "2 pages checked, 1 passed, 1 not finished", "check not
 * finished". The home page is the service itself, so its checks need no
 * page named.
 */
function checkedLine(verdict: BrowserChecks): string | null {
  const { passed: count, unfinished, views, takes } = verdict;
  if (count + unfinished === 0) return null;
  if (views === 1) {
    const caption = browserCheckCaption(takes[0]!);
    if (unfinished > 0) {
      if (count > 0) {
        const tally = unfinishedTally(count, unfinished);
        return caption === "/" ? tally : `${caption} checked, ${tally}`;
      }
      const checks = oneOrMany(unfinished, "check", `${unfinished} checks`);
      return caption === "/" ? `${checks} not finished` : `${caption}: ${checks} not finished`;
    }
    if (caption === "/") return count === 1 ? "checked ✓" : checksWord(verdict);
    return oneOrMany(count, `${caption} checked ✓`, `${caption} checked, ${checksWord(verdict)}`);
  }
  return `${views} pages checked, ${
    unfinished > 0 ? unfinishedTally(count, unfinished) : checksWord(verdict)
  }`;
}

function checkedOf(line: string | null): { readonly checked?: string } {
  return line === null ? {} : { checked: line };
}

function textSub(text: string | null): ResultSub | null {
  return text === null ? null : { kind: "text", text };
}

/** Later than `than`, both read as times; false where either is unknown. */
function after(at: string | null, than: string): boolean {
  if (at === null) return false;
  const atMs = Date.parse(at);
  const thanMs = Date.parse(than);
  return Number.isFinite(atMs) && Number.isFinite(thanMs) && atMs > thanMs;
}

/** What a service the platform says is down asks of its Mate, by how it is down. */
const PLATFORM_PROBLEM: Readonly<
  Record<"empty" | "failed", (hostname: string, word: string) => FixProblem>
> = {
  empty: (hostname) => ({
    what: `${hostname} has nothing deployed`,
    ask: "Find out why, fix it, and deploy it again.",
  }),
  failed: (hostname, word) => ({
    what: `${hostname}: ${word.toLowerCase()}`,
    ask: "Find out why it failed, fix it, and get it running again.",
  }),
};

/** A service as the result shows it now, or null once it is no longer this run's to show. */
function serviceRow(
  service: OutcomeService,
  pages: ReadonlyArray<CheckedPage>,
  now: ResultServiceNow | undefined,
): ResultRow | null {
  const status = now === undefined ? null : now.status;
  const stands = status === null ? "not known" : serviceStands(status);
  if (stands === "gone") return null;
  // Deployed past since, by someone else — fixed, or running because of them. One that runs main
  // stays the run's: a later merge builds it on.
  if (service.main !== true && now !== undefined && after(now.versionAt, service.at)) return null;
  const base = {
    key: `service:${service.hostname}`,
    title: service.hostname,
    service: service.hostname,
    ...(service.main === true ? { main: true as const } : {}),
    url: service.url ?? pages[0]?.url ?? null,
  };
  // A dev pool stopped or on its way there was put to sleep, unused for an hour: asleep until a
  // press or a turn wakes it (§2.8f), with nothing to fix or open.
  if (now?.pool === true && (stands === "stopped" || stands === "stopping")) {
    return {
      ...base,
      group: "running",
      mark: "asleep",
      tone: "muted",
      url: null,
      words: "Asleep",
      sub: null,
      action: null,
    };
  }
  // The platform's word follows only what the run left running. One the run
  // left broken stays its own failure — a first deploy that failed leaves the
  // service ready to deploy, and the run's words say why.
  if (
    service.tone === "ok" &&
    status !== null &&
    (stands === "failed" || stands === "stopped" || stands === "empty")
  ) {
    const word = platformLabel(status);
    const since = now?.since ?? null;
    const sub = since === null ? null : ({ kind: "since", at: since } as const);
    // Zerops stops a service only when it is asked to: it rests, with nothing to fix.
    if (stands === "stopped") {
      return {
        ...base,
        group: "running",
        mark: "dot",
        tone: "muted",
        url: null,
        words: word,
        sub,
        action: null,
      };
    }
    return {
      ...base,
      group: "broken",
      mark: "alert",
      tone: "failed",
      // It leads with its fix: what it would open is down.
      url: null,
      words: word,
      sub,
      action: {
        kind: "fix",
        problem: {
          ...PLATFORM_PROBLEM[stands](service.hostname, word),
          ...(since === null ? {} : { at: since }),
        },
      },
    };
  }
  if (service.tone === "failed") {
    // A refused sign-in is the person's to fix, and stays broken; any other is the run's own step
    // that did not work, which its Mate saw: said plainly, never an alarm nor a press to ask it.
    const persons = service.failure?.forPerson === true;
    // Left failing, never running: a line with its reason, never a part it opens.
    return {
      key: base.key,
      title: base.title,
      group: persons ? "broken" : "running",
      mark: persons ? "alert" : "dot",
      tone: persons ? "failed" : "muted",
      url: null,
      words: service.word,
      sub: textSub(service.failure?.reason ?? null),
      action: null,
    };
  }
  const ok = service.tone === "ok";
  // Not running where nothing is meant to run — stopped, holding nothing — says so, never amber.
  const atRest = service.tone === "attention" && (stands === "stopped" || stands === "empty");
  return {
    ...base,
    group: ok ? "running" : "waiting",
    mark: "dot",
    tone: atRest ? "muted" : service.tone,
    words: service.word,
    sub: null,
    ...checkedOf(ok ? checkedLine(browserChecks(pages.flatMap((page) => page.takes))) : null),
    action: null,
  };
}

function pagesRow(host: string, pages: ReadonlyArray<CheckedPage>): ResultRow {
  // A host whose checks only did not finish stands neutral: nothing says it works.
  const verdict = browserChecks(pages.flatMap((page) => page.takes));
  return {
    key: `pages:${host}`,
    group: "running",
    mark: "dot",
    tone: verdict.passed > 0 ? "ok" : "muted",
    title: "Browser check",
    words: null,
    sub: null,
    ...checkedOf(checkedLine(verdict)),
    url: pages.length === 1 ? pages[0]!.url : null,
    action: null,
  };
}

/** Who reads a Mate's changes, and the Mate whose changes they are: its project, name and face. */
export type ChangeReader = StandingReader & { readonly mate: ProcessMate };

/** A change's work as its card and its task's head read it: its moment, and who reads it. */
interface ChangeWork {
  readonly actions?: ReturnType<typeof changeReviewActions>;
  /** The moment it stands at (`changeWorkProcess`); `null` where it has no steps. */
  readonly process: WorkProcess | null;
  readonly reader: ProcessPerson;
  /** How long the run that opened it worked: its Draft's build. */
  readonly builtMs: number | undefined;
  /** HQ says this work can reach Production (its Work's `reach`). */
  readonly production: boolean;
  /** The Board task HQ links it to, if any: its card stands in that task's chapter alone. */
  readonly taskId?: string | undefined;
}

/**
 * A change's work in its Mate's conversation: the one moment HQ's facts give it
 * (`changeWorkProcess`, which its sheet reads too), for its Mate and the reader its standing line
 * names (`changeWorkPeople`).
 */
function changeWork(
  change: WorkChange,
  { people, step, title }: Pick<ChangeStandingLine, "people" | "title" | "step">,
  appId: string,
  reader: ChangeReader,
  builtMs: number | undefined,
  ladder: ChangePlacement["ladder"],
): ChangeWork {
  const taskId = change.task?.id;
  const actions = changeReviewActions(
    { ...change, appId },
    { title, version: change.acceptedVersion },
    {
      mate: reader.mateName,
      reader: reader.userId ?? "",
      person: reader.person,
      time: reader.clock,
      now: 0,
      atWork: change.atWork,
      crewActive: change.crew?.run !== undefined,
    },
  );
  const presses = actions.map(({ press }) => press);
  return {
    actions,
    // Where its work stands, and in which words, is the Work step's (`workStep`), read once.
    process: changeWorkProcess(change, { step, people, presses, actions }, reader, {
      builtMs,
      ladder,
      atWork: change.atWork,
      crew: change.crew,
      merging: change.ending,
    }).process,
    reader: people.reader,
    builtMs,
    production: change.work?.reach?.production === true,
    ...(taskId === undefined ? {} : { taskId }),
  };
}

const CHANGE_RESULT_TONES = {
  ok: "ok",
  busy: "busy",
  attention: "attention",
  failed: "failed",
  off: "muted",
} as const satisfies Record<ServiceStatusToneId, ResultTone>;

/** The change row as HQ reads it for this conversation's reader. */
export function chatStandingRow(
  change: WorkChange,
  groupId: string,
  reader: ChangeReader,
  placement?: ChangePlacement,
  /** How long the run that opened it worked: its Draft's build. */
  builtMs?: number,
): ResultRow | null {
  const { releases, ...facts } = change;
  const line = changeStandingLine({ ...facts, liveTag: releases?.live?.tag }, reader, placement);
  if (line === undefined) return null;
  const { fold } = change;
  // Another change's landing carried it, as HQ settled it (`landedWith`): it went out merged with
  // that change.
  const carried = fold?.carried === true ? fold : undefined;
  const { step, ink, status, number, title, button, askToMerge } = line;
  const repository = heldRepositoryOf(change);
  const label = askToMerge ?? button;
  const review = status.press === "Review";
  // Ended, a change keeps its box: its line says where it went; nothing is left to press.
  const ended =
    carried !== undefined ||
    step.state === "merged" ||
    step.state === "live" ||
    step.state === "ended";
  return {
    key: changeAnchor({ appId: groupId, number }),
    group: line.waits ? "waiting" : "running",
    mark: "change",
    tone: status.kind === "failed" ? "failed" : line.waits ? "asks" : CHANGE_RESULT_TONES[ink],
    title: `${title} #${number}`,
    change: {
      numberLabel: `#${number}`,
      title,
      status,
      link: { appId: groupId, number },
      repository,
      reviewed: reviewedRepo(change.repos),
      work: changeWork(change, line, groupId, reader, builtMs, placement?.ladder),
      ...(carried !== undefined
        ? {
            ended: {
              word: WORK_CARD_WORDS.foldedInto(carried),
              opens: foldLead(number, carried),
              stop: foldedStop(carried),
            },
          }
        : step.state === "ended"
          ? { ended: { word: status.word, opens: number } }
          : {}),
    },
    words: line.words ?? null,
    sub: null,
    url: null,
    action:
      ended || (!review && label === undefined)
        ? null
        : {
            kind: "review",
            label: review && askToMerge === undefined ? "Review" : (label ?? "Review"),
            ...(askToMerge === undefined ? {} : { asksMerge: true as const }),
            target: { kind: "change", groupId, number },
          },
  };
}

/**
 * Each change this run still owns, in the standing HQ gives this reader: a change its turn's
 * hand-over named in another application (its Mate moved since) is that application's #N, never
 * this one's.
 */
export function changeRows(
  outcome: Pick<OutcomeModel, "cards" | "workedMs">,
  facts: ResultFacts,
): ResultRow[] {
  const changes = facts.changes;
  if (changes === undefined) return [];
  return (outcome.cards ?? []).flatMap((own) => {
    if (own.appId !== undefined && own.appId !== changes.groupId) return [];
    const row = resultRow(own, changes, outcome.workedMs);
    return row === null ? [] : [row];
  });
}

/** Who reads a Mate's changes, as its reading names them, told by the reader's clock. */
function changeReaderOf({
  reading,
  clock,
  now,
}: NonNullable<ResultFacts["changes"]>): ChangeReader {
  return {
    ...(now !== undefined && { now }),
    mateName: reading.mate.name,
    mate: reading.mate,
    userId: reading.userId,
    person: (userId) => reading.people[userId],
    picture: (userId) => reading.pictures[userId],
    clock,
  };
}

/**
 * One change in the standing HQ gives this reader, as its Mate's work reading joins it
 * (`workReading`). `null` while HQ lists it nowhere.
 */
export function resultRow(
  own: { readonly number: number },
  changes: NonNullable<ResultFacts["changes"]>,
  /** How long the run that opened it worked: its Draft's build. */
  builtMs?: number,
): ResultRow | null {
  const change = changes.reading.changes.find(({ number }) => number === own.number);
  return change === undefined
    ? null
    : chatStandingRow(
        change,
        changes.groupId,
        changeReaderOf(changes),
        changes.reading.placement,
        builtMs,
      );
}

/** zcp's code for a stand-up stopped because something it needs is not there yet. */
const PREREQUISITE_MISSING = "PREREQUISITE_MISSING";

/** What a stand-up stopped before it touched anything says, by zcp's code, in the person's words. */
function standupStopRow(
  item: OutcomeNotDone,
  stop: ZeropsStandupStop,
  facts: ResultFacts,
): ResultRow {
  const base = {
    key: `not-done:${item.key}`,
    group: "waiting",
    mark: "dot",
    tone: "attention",
    // The half it set up, never a repository, a file or a branch.
    title: `${item.subject.charAt(0).toUpperCase()}${item.subject.slice(1)} setup`,
    words: "Didn't start",
    url: null,
  } as const;
  const missing = stop.code === PREREQUISITE_MISSING;
  // The open change that holds the project's setup, where the result reads one.
  const change = missing ? facts.changes?.reading.setup : undefined;
  const line =
    change === undefined || facts.changes === undefined
      ? undefined
      : changeStandingLine(change, changeReaderOf(facts.changes), facts.changes.reading.placement);
  // What it waits on is the setup change: its Review, where the person may act on it.
  if (change !== undefined && line !== undefined && facts.changes !== undefined) {
    return {
      ...base,
      sub: textSub("The project's setup change isn't merged yet."),
      action:
        line.button === undefined || line.step.state === "ended"
          ? null
          : {
              kind: "review",
              label: line.button,
              target: {
                kind: "change",
                groupId: facts.changes.groupId,
                number: change.number,
              },
            },
    };
  }
  // zcp's words name its repository, file and branch for the agent: the person reads what the
  // code says, and the answer above says the rest. Asking the Mate to fix it changes nothing.
  return {
    ...base,
    sub: textSub(
      missing
        ? "Something it needs isn't in place yet. Nothing was changed."
        : "Nothing was changed.",
    ),
    action: null,
  };
}

/**
 * Something the run set out to do and did not, as its row: a stand-up zcp stopped before it
 * touched anything has its own row; anything else that did not go through its Mate saw, and its
 * answer says what it did about it: a plain line, never a press to ask it.
 */
function notDoneRow(item: OutcomeNotDone, facts: ResultFacts): ResultRow {
  if (item.standupStop !== undefined) return standupStopRow(item, item.standupStop, facts);
  return {
    key: `not-done:${item.key}`,
    group: "running",
    mark: "dot",
    tone: "muted",
    title: item.subject,
    words: item.word,
    sub: textSub(item.reason),
    url: null,
    action: null,
  };
}

/** Crew tasks that wait on the person's press, in the result's words. */
const TASK_WAITING: Readonly<Record<string, string>> = {
  ready: "Ready to land",
  "waiting-on-you": "Waits on your edits to land",
};

/** The crew task a run worked, while it waits to land and no later run took it up. */
function taskRow(outcome: OutcomeModel, facts: ResultFacts): ResultRow | null {
  const task = outcome.crewTask;
  const crew = facts.crew;
  if (task === null || crew === undefined || outcome.later.tasks.includes(task.number)) {
    return null;
  }
  const now = crew.tasks.get(task.number);
  const words = now === undefined ? undefined : TASK_WAITING[now.state];
  if (now === undefined || words === undefined) return null;
  if (!now.yours) return null;
  return {
    key: `task:${task.number}`,
    group: "waiting",
    mark: "task",
    tone: "muted",
    title: `#${task.number} ${task.title}`,
    words,
    sub: null,
    url: null,
    action: {
      kind: "review",
      target: {
        kind: "crew-task",
        environmentId: crew.environmentId,
        crewId: crew.crewId,
        taskId: now.id,
      },
    },
    ...(now.state === "ready"
      ? { tryIt: { environmentId: crew.environmentId, crewId: crew.crewId, handle: now.owner } }
      : {}),
  };
}

/**
 * The rows a run's result shows now, most important first — broken, then
 * waiting for the person (its changes, a crew task, what did not go through,
 * steps of its plan it left), then running; within each, in the order the
 * run left them.
 */
export function resultRows(outcome: OutcomeModel, facts: ResultFacts = NO_FACTS): ResultRow[] {
  const { later } = outcome;
  const rows = changeRows(outcome, facts);
  const task = taskRow(outcome, facts);
  if (task !== null) rows.push(task);
  // What waited on the person is answered once they write again.
  if (!later.answered) {
    for (const item of outcome.notDone) rows.push(notDoneRow(item, facts));
    outcome.planLeft.forEach((step, index) => {
      rows.push({
        key: `plan:${index}`,
        group: "waiting",
        mark: "dot",
        tone: "attention",
        title: step,
        words: "Not done",
        sub: null,
        url: null,
        action: null,
      });
    });
  }

  const services = outcome.live.filter((service) => !later.services.includes(service.hostname));
  const gone = (hostname: string) => facts.services !== undefined && !facts.services.has(hostname);
  const pages = checkedPages(outcome.checks?.takes ?? []).filter(
    (page) => !later.pages.includes(page.page),
  );
  // Each page stands with the service it belongs to, and goes where it goes.
  const owners = new Map(
    pages.map((page) => [page, serviceOfPage(page, outcome.live)?.hostname] as const),
  );
  for (const service of services) {
    if (gone(service.hostname)) continue;
    const own = pages.filter((page) => !page.failed && owners.get(page) === service.hostname);
    const row = serviceRow(service, own, facts.services?.get(service.hostname));
    if (row === null) continue;
    // A dev server that simply runs, with no address to open and no page checked on it: the
    // turn left nothing there for the reader to open or decide.
    const opensNothing = row.url === null && row.action === null && own.length === 0;
    if (opensNothing && service.word === DEV_SERVER_RUNS) continue;
    rows.push(row);
  }
  // A check that stayed failed is its Mate's own step: it saw the failure and its answer says what
  // it did about it, and its run's log keeps it. The report holds only what the person can open or
  // decide, so a failed check stands nowhere in it: no row, no page to open, no tool's error.
  // Group checks by host without showing it: a workspace address can end
  // when the draft does. A page with no address is in the picture strip.
  const loose = new Map<string, CheckedPage[]>();
  for (const page of pages) {
    if (page.failed || owners.get(page) !== undefined || page.host === null) continue;
    const list = loose.get(page.host);
    if (list) list.push(page);
    else loose.set(page.host, [page]);
  }
  for (const [host, list] of loose) {
    // Every check finished: the name line already counts the pages the browser checked, and a row
    // saying they passed is that line again (a page of a service opens from the service's row).
    if (list.every((page) => page.unfinished === 0)) continue;
    rows.push(pagesRow(host, list));
  }

  // What a value it asked the person for still needs: its own card says how the ask ended.
  if (facts.asks !== undefined) {
    for (const ask of outcome.asks ?? []) {
      const record = engineVaultAskFor(facts.asks.activities, ask);
      const result = record === null ? null : vaultAskResult(ask, record.state, facts.asks.vault);
      if (result === null) continue;
      rows.push({
        key: `ask:${ask.key}:${ask.askedAt}`,
        group: "running",
        mark: "dot",
        tone: "attention",
        title: result.title,
        words: vaultAskRestartWords(result.restart),
        sub: null,
        url: null,
        action: { kind: "restart", services: result.restart },
      });
    }
  }

  const running = new Set(outcome.live.map((service) => service.hostname));
  for (const name of outcome.created.flatMap((subject) => subject.split(/,\s*/u))) {
    if (name.length === 0 || name === "the services" || running.has(name)) continue;
    running.add(name);
    if (later.services.includes(name) || gone(name)) continue;
    // A service it created is a part like one it left running: its report opens it.
    rows.push({
      key: `created:${name}`,
      group: "running",
      mark: "dot",
      tone: "ok",
      title: name,
      service: name,
      words: "Created",
      sub: null,
      url: null,
      action: null,
    });
  }

  return rows
    .map((row, index) => ({ row, index }))
    .toSorted(
      (left, right) =>
        GROUP_ORDER[left.row.group] - GROUP_ORDER[right.row.group] || left.index - right.index,
    )
    .map(({ row }) => row);
}

// ---------------------------------------------------------------------------
// The pictures
// ---------------------------------------------------------------------------

/** The narrowest and the widest a tile stands: past them a picture shows its top. */
const TILE_RATIO_MIN = 0.45;
const TILE_RATIO_MAX = 2.4;
/** The room a picture takes while its shape is not known: a desktop's. */
const TILE_RATIO_UNKNOWN = 1.6;

/**
 * A tile's shape, width over height, at the strip's one height: the
 * picture's own (the owner, 2026-09-29, of a phone's screenshot cut into a
 * 16:10 tile: "why these has different ration than the result?") — a phone's
 * whole and narrow, a desktop's whole and wide — within what a tile can hold:
 * past it, a full-page capture or a panorama shows its top. A shape not
 * known yet takes a desktop's room.
 */
export function tileRatio(ratio: number | null): number {
  if (ratio === null || !Number.isFinite(ratio) || ratio <= 0) return TILE_RATIO_UNKNOWN;
  return Math.min(TILE_RATIO_MAX, Math.max(TILE_RATIO_MIN, ratio));
}

/** A picture as the result shows it, with what it is in words: its tooltip's and the viewer's. */
export type ResultPicture = OutcomePicture & { readonly label: string };

/** A platform subdomain, `<service>-<id>[-<port>].<region>.zerops.app`: its service names the site. */
const ZEROPS_SUBDOMAIN = /^([a-z][a-z0-9]*)-[0-9a-f]{4}(?:-\d+)?\.[a-z0-9-]+\.zerops\.app$/u;

/** The site a page is on, as a person names it: a platform address by its service, else its host. */
function siteOf(picture: Extract<OutcomePicture, { kind: "check" }>): string | null {
  if (!picture.page.endsWith(picture.caption)) return null;
  const host = picture.page.slice(0, picture.page.length - picture.caption.length).split(":")[0]!;
  if (host === "") return null;
  return ZEROPS_SUBDOMAIN.exec(host)?.[1] ?? host.replace(/^www\./u, "");
}

/**
 * "The home page of docs in the browser", "/status on docs on iPhone 16", "/admin on docs in the
 * browser, failed", "home-mobile.png": the page and its site, never a bare path.
 */
function pictureLabel(picture: OutcomePicture): string {
  if (picture.kind === "file") return picture.name;
  const site = siteOf(picture);
  const page =
    picture.caption !== "/"
      ? `${picture.caption}${site === null ? "" : ` on ${site}`}`
      : `The home page${site === null ? "" : ` of ${site}`}`;
  const where = picture.device === null ? "in the browser" : `on ${picture.device}`;
  return `${page} ${where}${picture.failed ? ", failed" : ""}`;
}

/**
 * The pictures a run's result shows, in the order they were taken: what its
 * checks took and what the Mate looked at (the owner, 2026-09-29: "if
 * anything it should show the screenshots") — less what a later run took
 * again: a page checked since, or a file looked at since, is that run's
 * picture now.
 */
/** At most this many tiles stand in the strip; the last says how many more the viewer holds. */
export const STRIP_TILES = 6;

/**
 * The files a result's strip draws: those among its first tiles, of the pictures that stand and
 * are placed under no row (`placeResultPictures`). An opened card leaves those to the result and
 * draws the rest in their steps — never a picture twice, never one only behind "+N".
 */
export function stripShowsFiles(strip: ReadonlyArray<ResultPicture>): ReadonlySet<string> {
  return new Set(
    strip
      .slice(0, STRIP_TILES)
      .flatMap((picture) => (picture.kind === "file" ? [picture.path] : [])),
  );
}

export function resultPictures(outcome: OutcomeModel): ReadonlyArray<ResultPicture> {
  const { later } = outcome;
  return outcome.pictures.flatMap((picture) =>
    (
      picture.kind === "check"
        ? later.views.includes(pageView(picture.page, picture.device))
        : later.files.includes(picture.path)
    )
      ? []
      : [{ ...picture, label: pictureLabel(picture) }],
  );
}

/**
 * The pictures under a reply's words. A run that left a change leaves its site to that change's
 * card, whose preview is the site's one picture: the pages it checked stand there, and only the
 * files the Mate looked at stand under the words. Whether it left one is the run's own record
 * (`cards`), known as the reply is first drawn, not HQ's answer, which comes later: a page drawn
 * and then handed to the card would be taken back under the reader. Only once HQ, read, lists none
 * of its changes does the reply keep its pages.
 */
export function replyPictures<Picture extends { readonly kind: "check" | "file" }>(
  pictures: ReadonlyArray<Picture>,
  /** The run's own record of the changes it left (`OutcomeModel.cards`). */
  outcome: { readonly cards?: ReadonlyArray<unknown> | undefined },
  /** HQ's changes, `undefined` while unread (`ResultFacts.changes`). */
  facts: { readonly changes?: unknown },
  rows: ReadonlyArray<{ readonly change?: object }>,
): ReadonlyArray<Picture> {
  const leftChange =
    (outcome.cards?.length ?? 0) > 0 &&
    (facts.changes === undefined || rows.some((row) => row.change !== undefined));
  return leftChange ? pictures.filter((picture) => picture.kind === "file") : pictures;
}

/** The changes a run left, as its outcome records them (`OutcomeModel.cards`). */
type ChangesUnreadCards = ReadonlyArray<{
  readonly number: number;
  readonly appId?: string | undefined;
}>;

/** What `changesUnread` reads of HQ's changes (`ResultFacts.changes`). */
interface ChangesUnreadFacts {
  readonly changes?:
    | { readonly groupId: string; readonly reading: { readonly unread: ReadonlyArray<number> } }
    | undefined;
}

/**
 * The changes runs left whose Work verdict HQ has not read yet (`workUnreadOf`), by number: until
 * it is read, whether a card of theirs is drawn is not known. Another application's change is read
 * by its own application's reading, never this one's.
 */
export function changesUnread(
  cards: ChangesUnreadCards,
  facts: ChangesUnreadFacts,
): ReadonlyArray<number> {
  const changes = facts.changes;
  return cards.flatMap(({ number, appId }) =>
    changes !== undefined &&
    (appId === undefined || appId === changes.groupId) &&
    changes.reading.unread.includes(number)
      ? [number]
      : [],
  );
}

/**
 * A run's report still reads a fact it draws from outside the run, so it is not drawn at its own
 * height yet: the services, where it lists one left running (a service since deleted goes); HQ's
 * changes, where the run recorded a change, until HQ's detail has read each of them
 * (`changesUnread`: its card comes with them); the Mate's runs report, where it opens parts (their states come with it).
 * Outside a Zerops project it reads nothing. HQ's open changes read before its detail drew a
 * merged change's card and its "#15" 130 ms after the conversation showed, 212 px under the reader
 * (Aya, 2026-12-21).
 */
export function resultReading(
  /** What the run left, as its outcome records it (`OutcomeModel`). */
  outcome: {
    readonly cards?: ChangesUnreadCards | undefined;
    readonly live: ReadonlyArray<{ readonly hostname: string }>;
    readonly later: { readonly services: ReadonlyArray<string> };
  },
  /** What it read outside the run, each `undefined` while unread (`ResultFacts`). */
  facts: ChangesUnreadFacts & { readonly mate?: unknown; readonly services?: unknown },
  /** It opens parts, and the Mate's runs report is read. */
  parts: { readonly drawn: boolean; readonly read: boolean },
): boolean {
  if (facts.mate === undefined) return false;
  const listsLive = outcome.live.some(
    (service) => !outcome.later.services.includes(service.hostname),
  );
  return (
    (listsLive && facts.services === undefined) ||
    ((outcome.cards?.length ?? 0) > 0 &&
      (facts.changes === undefined || changesUnread(outcome.cards ?? [], facts).length > 0)) ||
    (parts.drawn && !parts.read)
  );
}

/**
 * The words show a picture: the Mate chose what to show, and its result shows none again
 * (`TurnReport.wordsShowPictures`).
 */
export function wordsShowPicture(text: string): boolean {
  return /!\[[^\]]*\]\([^)\s]+/.test(text);
}

// ---------------------------------------------------------------------------
// The effort
// ---------------------------------------------------------------------------

/**
 * Each kind of call, as the effort counts it: "2 commands". A workflow call says nothing: it is
 * the Mate's bookkeeping, and a run's summary names none of its actions.
 */
const EFFORT_WORDS: Readonly<Record<ActivityKind, (count: number) => string | null>> = {
  edit: (count) => oneOrMany(count, "1 file edited", `${count} files edited`),
  command: (count) => oneOrMany(count, "1 command", `${count} commands`),
  read: (count) => oneOrMany(count, "1 file read", `${count} files read`),
  look: (count) => oneOrMany(count, "1 picture looked at", `${count} pictures looked at`),
  "code-search": (count) => oneOrMany(count, "1 code search", `${count} code searches`),
  search: (count) => oneOrMany(count, "1 web search", `${count} web searches`),
  fetch: (count) => oneOrMany(count, "1 page fetched", `${count} pages fetched`),
  design: (count) => oneOrMany(count, "1 screen looked at", `${count} screens looked at`),
  browser: (count) =>
    oneOrMany(count, "1 page checked in the browser", `${count} pages checked in the browser`),
  workflow: () => null,
  guides: () => "Zerops guides read",
  tool: (count) => oneOrMany(count, "1 tool used", `${count} tools used`),
  helpers: (count) => oneOrMany(count, "1 subagent", `${count} subagents`),
};

/**
 * What a finished run leaves in its card's foot, beside its time: the effort,
 * counting only what its result doesn't already show as a row — "2 commands ·
 * 1 file read" (K6). Checks and deploys are result rows and never calls; its
 * edits are counted when they were not already named by the run's change.
 */
export function runEffortWords(
  outcome: OutcomeModel | null | undefined,
  shownPages: number | null = null,
): string | null {
  const parts = effortParts(outcome, shownPages);
  return parts.length === 0 ? null : parts.map((part) => part.words).join(" · ");
}

/** The effort in its parts, in the order it is said; `changed` what changed something for the person. */
function effortParts(
  outcome: OutcomeModel | null | undefined,
  /** The pages its reply shows, once its sheets have said (`shownPages`): the count they hold. */
  shownPages: number | null = null,
): ReadonlyArray<{
  readonly words: string;
  readonly changed: boolean;
  readonly bookkeeping: boolean;
}> {
  if (outcome === null || outcome === undefined) return [];
  const changed = outcome.changes.length > 0 || outcome.landed.length > 0;
  // A turn that drew pages of a design says them, in place of the files it edited: the pages are
  // those files, and "3 pages" is what the reader got.
  const drew = pagesDrawn(outcome.wrote ?? [], outcome.drew);
  const pages = drew === 0 ? 0 : (shownPages ?? drew);
  const drawn =
    pages === 0
      ? []
      : [
          {
            words: oneOrMany(pages, "1 page", `${pages} pages`),
            changed: true,
            bookkeeping: false,
          },
        ];
  const rest = outcome.activity.flatMap((activity) => {
    if (activity.count <= 0 || (activity.kind === "edit" && (changed || drew > 0))) return [];
    const words = EFFORT_WORDS[activity.kind](activity.count);
    return words === null
      ? []
      : [
          {
            words,
            changed: activity.kind === "edit",
            bookkeeping: activity.kind === "workflow" || activity.kind === "guides",
          },
        ];
  });
  return [...drawn, ...rest];
}

/** How many facts a finished run's closed line holds beside its time. */
const WORKED_LINE_FACTS = 2;

/**
 * A finished run's effort as its line shows it (the board, 2026-11-10: five
 * counts in one line, "none of them what changed for you"): at most two facts
 * stand on the closed line. File edits come first, then the counts in the
 * order they are said. The rest appear in the opened work.
 */
export function runEffortFacts(
  outcome: OutcomeModel | null | undefined,
  shownPages: number | null = null,
): {
  readonly facts: ReadonlyArray<string>;
  readonly rest: ReadonlyArray<string>;
} {
  const parts = effortParts(outcome, shownPages);
  // The Mate's own bookkeeping (its workflow calls, "Zerops guides read") is never one of the
  // line's facts: it said nothing the reader acts on, on every line of a page of tasks.
  const first = [
    ...parts.filter((part) => part.changed),
    ...parts.filter((part) => !part.changed && !part.bookkeeping),
  ].slice(0, WORKED_LINE_FACTS);
  return {
    facts: first.map((part) => part.words),
    rest: parts.filter((part) => !first.includes(part)).map((part) => part.words),
  };
}
