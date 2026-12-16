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
 * a service the platform says stopped or failed comes back in red with its
 * fix; one removed, or deployed past by someone else since, leaves.
 *
 * Pure: the rows are read off the run's outcome (`deriveOutcome`) and the
 * facts from outside it, each undefined while unread — a row stays as the run
 * left it until its fact is known.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import {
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
import { changeWorkProcess } from "@t3tools/client-runtime/zerops/work/changeWork";
import {
  changeHoldRepo,
  headOffer,
  type HeadOffer,
} from "@t3tools/client-runtime/zerops/work/workStep";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { ChangeLink } from "@t3tools/shared/hqChanges";
import type { WorkChange, WorkReading } from "@t3tools/client-runtime/data/projections/work";
import type { VaultView } from "@t3tools/client-runtime/data";
import type { EnvironmentId, OrchestrationThreadActivity } from "@t3tools/contracts";
import {
  browserCheckCaption,
  browserCheckUrl,
  revisionKey,
  type ZeropsOperation,
  type ZeropsStandupStop,
} from "@t3tools/client-runtime/zerops/model";
import {
  bareStatus,
  platformLabel,
  platformTone,
  serviceStatusIn,
  type BareServiceWord,
  type ServiceStatus,
} from "@t3tools/client-runtime/zerops/platformStatus";

import type { FixProblem } from "../../zerops/fixRequest";
import {
  engineVaultAskFor,
  vaultAskRestartWords,
  vaultAskResult,
  type VaultAskRestart,
} from "../zerops/vault/vaultRequest.logic";
import type { ReviewTarget } from "../../zerops/review";
import {
  browserCheckFailure,
  browserCheckPage,
  browserCheckPassed,
  pageView,
  browserTakeState,
  turnChangeKey,
  unsettledUnfinishedChecks,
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
export interface ResultTask {
  readonly id: string;
  readonly state: string;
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
        readonly clock: (iso: string) => string;
      }
    | undefined;
  /** The Mate's project's services, by hostname. */
  readonly services?: ReadonlyMap<string, ResultServiceNow> | undefined;
  /** The Mate's drafts setting says One draft (`ServerSettings.drafts`): its replies carry heads. */
  readonly oneDraft?: true | undefined;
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

/** Where a row stands: broken first, then what waits for the person, then what runs. */
export type ResultGroup = "broken" | "waiting" | "running";

const GROUP_ORDER: Readonly<Record<ResultGroup, number>> = { broken: 0, waiting: 1, running: 2 };

/** What stands in the mark column: a state's dot, or a glyph for what the thing is. */
export type ResultMark = "dot" | "alert" | "change" | "task" | "asleep";

/** The mark's ink: green runs, a spinner works, blue asks, amber needs attention, red is broken. */
export type ResultTone = "ok" | "busy" | "asks" | "attention" | "failed" | "muted";

export type ResultSub =
  | { readonly kind: "text"; readonly text: string }
  /** Broken since then: "Since 23:10". */
  | { readonly kind: "since"; readonly at: string };

export type ResultAction =
  /** Review: the one door to merging and landing (R1). */
  | {
      readonly kind: "review";
      readonly target: ReviewTarget;
      readonly label?: "View" | "Review" | `Ask ${string} to merge`;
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
   * report draws it as a part tile, unless a change's card in the conversation draws it.
   */
  readonly service?: string;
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
    /** The repository its GitHub connection is mended in, of those it touches (`changeHoldRepo`). */
    readonly repository: string;
    /** Its work's moment, the one its card and its task's head draw (`changeWork`). */
    readonly work: ChangeWork;
    /** It closed without merging (HQ's Work `ended`): its card is the ended row. */
    readonly dropped?: true;
    /**
     * Its reply's head carries it instead of a card (`headOffer`): the reader's ready Draft HQ
     * offers them to Accept, with what this reply's hand-over saved.
     */
    readonly head?: ReplyHead;
  };
}

/** One page the run checked, with every take of it and how the last of them ended. */
interface CheckedPage {
  readonly page: string;
  readonly caption: string;
  /** Null for a check of the page already open, which named no address. */
  readonly host: string | null;
  readonly url: string | null;
  readonly takes: ReadonlyArray<ZeropsOperation>;
  /** Why its check failed, while it stays failed; null once a take passed. */
  readonly failure: string | null;
  readonly failedAt: string | null;
  /** The device its failed take emulated, where it named one. */
  readonly failedOn: string | null;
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
  const unfinished = unsettledUnfinishedChecks(takes);
  return [...byPage].map(([page, list]) => {
    const url = browserCheckUrl(list[0]!);
    const failed = list.findLast((take) => browserTakeState(take, takes) === "failed");
    return {
      page,
      caption: browserCheckCaption(list[0]!),
      host: url?.host ?? null,
      url: url?.href ?? null,
      takes: list,
      failure: failed === undefined ? null : (browserCheckFailure(failed) ?? "failed"),
      failedAt: failed === undefined ? null : (failed.settledAt ?? failed.anchorAt),
      failedOn: failed?.deviceName ?? null,
      unfinished: list.filter((take) => unfinished.includes(take)).length,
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

function checksWord(count: number): string {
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
function checkedLine(pages: ReadonlyArray<CheckedPage>): string | null {
  const count = pages.reduce((sum, page) => sum + page.takes.filter(browserCheckPassed).length, 0);
  const unfinished = pages.reduce((sum, page) => sum + page.unfinished, 0);
  if (pages.length === 0 || count + unfinished === 0) return null;
  if (pages.length === 1) {
    const caption = pages[0]!.caption;
    if (unfinished > 0) {
      if (count > 0) {
        const tally = unfinishedTally(count, unfinished);
        return caption === "/" ? tally : `${caption} checked, ${tally}`;
      }
      const checks = oneOrMany(unfinished, "check", `${unfinished} checks`);
      return caption === "/" ? `${checks} not finished` : `${caption}: ${checks} not finished`;
    }
    if (caption === "/") return count === 1 ? "checked ✓" : checksWord(count);
    return oneOrMany(count, `${caption} checked ✓`, `${caption} checked, ${checksWord(count)}`);
  }
  return `${pages.length} pages checked, ${
    unfinished > 0 ? unfinishedTally(count, unfinished) : checksWord(count)
  }`;
}

function checkedOf(line: string | null): { readonly checked?: string } {
  return line === null ? {} : { checked: line };
}

function textSub(text: string | null): ResultSub | null {
  return text === null ? null : { kind: "text", text };
}

const NOT_RUNNING_STATUSES: ReadonlySet<BareServiceWord> = new Set(["STOPPED", "READY_TO_DEPLOY"]);
const GONE_STATUSES: ReadonlySet<BareServiceWord> = new Set(["DELETED", "DELETING"]);
/** A pool stopped or on its way there: asleep until a press or a turn wakes it (§2.8f). */
const ASLEEP_STATUSES: ReadonlySet<BareServiceWord> = new Set(["STOPPED", "STOPPING"]);

/** Later than `than`, both read as times; false where either is unknown. */
function after(at: string | null, than: string): boolean {
  if (at === null) return false;
  const atMs = Date.parse(at);
  const thanMs = Date.parse(than);
  return Number.isFinite(atMs) && Number.isFinite(thanMs) && atMs > thanMs;
}

/**
 * What a broken service asks of its Mate: what failed and where, and what to
 * do about it — a build is fixed and deployed again, a dev server started.
 */
function serviceProblem(service: OutcomeService): FixProblem {
  const failure = service.failure!;
  const building = service.word === "Build failing";
  const what = building
    ? `The build of ${service.hostname} is failing`
    : service.word === "Not healthy"
      ? `${service.hostname} isn't healthy`
      : service.word.startsWith("Dev server")
        ? `The dev server on ${service.hostname} isn't running`
        : `The deploy to ${service.hostname} failed`;
  return {
    what,
    at: failure.at,
    error: failure.reason,
    ...(failure.logLines.length > 0
      ? {
          logLines: failure.logLines,
          logName: `${building ? "Build log" : "Log"} · ${service.hostname}`,
        }
      : {}),
    ask: service.word.startsWith("Dev server")
      ? "Find out why, fix it, and start it again."
      : service.word === "Not healthy"
        ? "Find out why, fix it, and check it again."
        : "Find out why, fix it, and deploy it again.",
  };
}

/** What a service the platform says is down asks of its Mate, by how it is down. */
const PLATFORM_PROBLEM: Readonly<
  Record<"stopped" | "empty" | "failed", (hostname: string, word: string) => FixProblem>
> = {
  stopped: (hostname) => ({
    what: `${hostname} stopped`,
    ask: "Find out why it stopped, fix it, and start it again.",
  }),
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
  if (status !== null && serviceStatusIn(status, GONE_STATUSES)) return null;
  // Deployed past since, by someone else — fixed, or running because of them.
  if (now !== undefined && after(now.versionAt, service.at)) return null;
  const base = {
    key: `service:${service.hostname}`,
    title: service.hostname,
    service: service.hostname,
    url: service.url ?? pages[0]?.url ?? null,
  };
  // A dev pool asleep was put to sleep, unused for an hour: asleep, with nothing to fix or open.
  if (now?.pool === true && status !== null && serviceStatusIn(status, ASLEEP_STATUSES)) {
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
    (platformTone(status) === "failed" || serviceStatusIn(status, NOT_RUNNING_STATUSES))
  ) {
    const word = platformLabel(status);
    const bare = bareStatus(status);
    const since = now?.since ?? null;
    return {
      ...base,
      group: "broken",
      mark: "alert",
      tone: "failed",
      // It leads with its fix: what it would open is down.
      url: null,
      words: word,
      sub: since === null ? null : { kind: "since", at: since },
      action: {
        kind: "fix",
        problem: {
          ...PLATFORM_PROBLEM[
            bare === "STOPPED" ? "stopped" : bare === "READY_TO_DEPLOY" ? "empty" : "failed"
          ](service.hostname, word),
          ...(since === null ? {} : { at: since }),
        },
      },
    };
  }
  if (service.tone === "failed") {
    return {
      ...base,
      group: "broken",
      mark: "alert",
      tone: "failed",
      url: null,
      words: service.word,
      sub: textSub(service.failure?.reason ?? null),
      // A refused sign-in is the person's to fix: asking the Mate does not help.
      action:
        service.failure === null || service.failure.forPerson === true
          ? null
          : { kind: "fix", problem: serviceProblem(service) },
    };
  }
  const ok = service.tone === "ok";
  // Not running where nothing is meant to run — stopped, holding nothing — says so, never amber.
  const atRest =
    service.tone === "attention" &&
    status !== null &&
    serviceStatusIn(status, NOT_RUNNING_STATUSES);
  return {
    ...base,
    group: ok ? "running" : "waiting",
    mark: "dot",
    tone: atRest ? "muted" : service.tone,
    words: service.word,
    sub: null,
    ...checkedOf(ok ? checkedLine(pages) : null),
    action: null,
  };
}

/**
 * A page whose check stayed failed, under its service when known, or the
 * browser and device otherwise. A workspace host is not a name to keep.
 */
function failedPageRow(page: CheckedPage, owner: string | null): ResultRow {
  const on = page.failedOn === null ? "" : ` on ${page.failedOn}`;
  return {
    key: `page:${page.page}`,
    group: "broken",
    mark: "alert",
    tone: "failed",
    title: owner ?? "Browser check",
    words: owner === null ? `Failed${on}` : `Check of ${page.caption} failed`,
    // A failure with no word of why is said once, by the row's own words.
    sub: textSub(page.failure === "failed" ? null : page.failure),
    url: page.url,
    action: {
      kind: "fix",
      problem: {
        what:
          owner === null
            ? `A check in the browser${on} failed`
            : `The check of ${page.caption} on ${owner} failed`,
        ...(page.failedAt === null ? {} : { at: page.failedAt }),
        ...(page.failure === null ? {} : { error: page.failure }),
        ask: "Find out why, fix it, and check the page again.",
      },
    },
  };
}

function pagesRow(host: string, pages: ReadonlyArray<CheckedPage>, failedHere: boolean): ResultRow {
  // A host whose checks only did not finish stands neutral: nothing says it works. So does one
  // whose check of another page failed, its row above: a green dot under it said all was well.
  const passedOne = pages.some((page) => page.takes.some(browserCheckPassed));
  return {
    key: `pages:${host}`,
    group: "running",
    mark: "dot",
    tone: passedOne && !failedHere ? "ok" : "muted",
    title: "Browser check",
    words: null,
    sub: null,
    ...checkedOf(checkedLine(pages)),
    url: pages.length === 1 ? pages[0]!.url : null,
    action: null,
  };
}

/** Who reads a Mate's changes, and the Mate whose changes they are: its project, name and face. */
export type ChangeReader = StandingReader & { readonly mate: ProcessMate };

/** A change's work as its card and its task's head read it: its moment, and who reads it. */
export interface ChangeWork {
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
  { people, presses, step }: Pick<ChangeStandingLine, "people" | "presses" | "step">,
  reader: ChangeReader,
  builtMs: number | undefined,
  ladder: ChangePlacement["ladder"],
): ChangeWork {
  const taskId = change.task?.id;
  return {
    // Where its work stands, and in which words, is the Work step's (`workStep`), read once.
    process: changeWorkProcess(change, { step, people, presses }, reader, {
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
  if (change.repos.some(({ repo }) => repo === RECIPE_REPO)) return null;
  const { live, ...facts } = change;
  const line = changeStandingLine({ ...facts, liveTag: live?.tag }, reader, placement);
  if (line === undefined) return null;
  // Ended with its work gone into another change (folded, or carried by its landing): no Dropped
  // row, the other's card carries it. An open Draft another holds keeps its card, saying so.
  if (line.step.state === "ended" && change.fold !== undefined) return null;
  const { step, ink, status, number, title, button, askToMerge } = line;
  const repository = changeHoldRepo(change) ?? "";
  const label = status.press === "Stop" ? "View" : (askToMerge?.label ?? button);
  const review = status.press === "Review";
  // Ended, a change keeps its box: its line says where it went; nothing is left to press.
  const ended = step.state === "merged" || step.state === "live" || step.state === "ended";
  return {
    key: `change:${turnChangeKey(line)}`,
    group: step.waits ? "waiting" : "running",
    mark: "change",
    tone: status.kind === "failed" ? "failed" : step.waits ? "asks" : CHANGE_RESULT_TONES[ink],
    title: `${title} #${number}`,
    change: {
      numberLabel: `#${number}`,
      title,
      status,
      link: { appId: groupId, number },
      repository,
      work: changeWork(change, line, reader, builtMs, placement?.ladder),
      ...(step.state === "ended" ? { dropped: true as const } : {}),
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
            sentence: status.press === "Stop" ? undefined : askToMerge?.sentence,
            target: { kind: "change", groupId, number },
          },
  };
}

/**
 * What a reply head draws of its Draft: HQ's first Accept offer, and what the reply saved. The
 * head's Accept stands only where HQ's current revision is the one this reply saved (`decides`);
 * else the head keeps #N and Try, and the card under the turn carries Accept.
 */
export interface ReplyHead {
  readonly offer: HeadOffer;
  readonly decides: boolean;
  /** The commit the reply's hand-over described; absent where zcp named none. */
  readonly saved: string | undefined;
  /** HQ's whole revision the reply saved (`revisionKey`); absent from an older zcp or a push. */
  readonly revision: string | undefined;
  /** The Drafts HQ combined into it, as its card says them: accepting it accepts them too. */
  readonly includes?: ReadonlyArray<number> | undefined;
}

/**
 * Each change this run still owns, in the standing HQ gives this reader: a change its turn's
 * hand-over named in another application (its Mate moved since) is that application's #N, never
 * this one's. The reader's ready Draft is its head's (`headOffer`), the rest are cards.
 */
function changeRows(outcome: OutcomeModel, facts: ResultFacts): ResultRow[] {
  const changes = facts.changes;
  if (changes === undefined) return [];
  return (outcome.cards ?? []).flatMap((own) => {
    if (own.appId !== undefined && own.appId !== changes.groupId) return [];
    const row = changeRow(own, changes, outcome.workedMs);
    if (row?.change === undefined) return row === null ? [] : [row];
    if (facts.oneDraft !== true) return [row];
    // The card's decision holds for both: a Draft its Mate is changing, held, or still checking
    // keeps its card, so the head never offers Accept on a save that is being replaced.
    const process = row.change.work.process;
    if (
      process?.at !== "draft" ||
      process.changing === true ||
      process.hold !== undefined ||
      process.stageCheck !== undefined
    )
      return [row];
    const change = changes.reading.changes.find(({ number }) => number === own.number);
    const offer = change === undefined ? undefined : headOffer(change, changes.reading.userId);
    if (offer === undefined) return [row];
    const current =
      change?.revision === undefined
        ? undefined
        : revisionKey(change.revision.heads, change.revision.text);
    const decides = own.revision !== undefined && own.revision === current;
    const head: ReplyHead = {
      offer,
      decides,
      saved: own.head,
      revision: own.revision,
      ...(process.includes === undefined
        ? {}
        : { includes: process.includes.map(({ number }) => number) }),
    };
    return [{ ...row, change: { ...row.change, head } }];
  });
}

/**
 * Whether a run's change row draws its work card (`ChangeWorkCard`): a reply head that decides is
 * its control instead, and a change HQ gives no moment yet draws nothing but its ended row.
 */
export function drawsChangeCard(row: ResultRow): boolean {
  const change = row.change;
  return (
    change !== undefined &&
    change.head?.decides !== true &&
    (change.work.process !== null || change.dropped === true)
  );
}

/** Where a run's changes are drawn, by number: its work cards, and the Drafts its reply's head decides. */
export interface DrawnChanges {
  readonly cards: ReadonlyArray<number>;
  readonly heads: ReadonlyArray<number>;
}

/**
 * Where each run's changes are drawn (`drawnWork`), by its outcome, read from the HQ reading its
 * cards and head are drawn from. Absent while HQ is unread: no card is drawn, and none is claimed.
 */
export type DrawnWork = (outcome: OutcomeModel) => DrawnChanges;

/**
 * Where a run's changes are drawn, by number: the cards its answer or result row draws
 * (`drawsChangeCard`) and the Drafts its reply's head decides (`ReplyHead.decides`). The one answer
 * the conversation's rows claim a change by (`rowCardAnchors`), read from the rows the head and the
 * cards are drawn from: a row claims a change only where it draws it.
 */
export function drawnWork(outcome: OutcomeModel, facts: ResultFacts): DrawnChanges {
  const rows = changeRows(outcome, facts);
  return {
    cards: rows.flatMap((row) =>
      row.change !== undefined && drawsChangeCard(row) ? [row.change.link.number] : [],
    ),
    heads: rows.flatMap((row) =>
      row.change?.head?.decides === true ? [row.change.link.number] : [],
    ),
  };
}

/** Who reads a Mate's changes, as its reading names them, told by the reader's clock. */
function changeReaderOf({ reading, clock }: NonNullable<ResultFacts["changes"]>): ChangeReader {
  return {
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
export function changeRow(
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
 * touched anything offers no fix (nothing ran, so nothing broke for its Mate to mend); anything
 * else that did not go through is its Mate's to find out why and try again.
 */
function notDoneRow(item: OutcomeNotDone, facts: ResultFacts): ResultRow {
  if (item.standupStop !== undefined) return standupStopRow(item, item.standupStop, facts);
  return {
    key: `not-done:${item.key}`,
    group: "waiting",
    mark: "dot",
    tone: "attention",
    title: item.subject,
    words: item.word,
    sub: textSub(item.reason),
    url: null,
    action: {
      kind: "fix",
      problem: {
        what: `${item.word}: ${item.subject}`,
        at: item.at,
        ...(item.reason === null ? {} : { error: item.reason }),
        ask: "Find out why it didn't go through, fix it, and try again.",
      },
    },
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
  const shown = new Set<string>();
  for (const service of services) {
    if (gone(service.hostname)) continue;
    const own = pages.filter(
      (page) => page.failure === null && owners.get(page) === service.hostname,
    );
    const row = serviceRow(service, own, facts.services?.get(service.hostname));
    if (row === null) continue;
    shown.add(service.hostname);
    // A dev server that simply runs, with no address to open and no page checked on it: the
    // turn left nothing there for the reader to open or decide.
    const opensNothing = row.url === null && row.action === null && own.length === 0;
    if (opensNothing && service.word === DEV_SERVER_RUNS) continue;
    rows.push(row);
  }
  const standing = (page: CheckedPage) => {
    const owner = owners.get(page);
    return owner === undefined || shown.has(owner);
  };
  const failedHosts = new Set<string>();
  for (const page of pages) {
    if (page.failure !== null && standing(page)) {
      rows.push(failedPageRow(page, owners.get(page) ?? null));
      if (page.host !== null) failedHosts.add(page.host);
    }
  }
  // Group checks by host without showing it: a workspace address can end
  // when the draft does. A page with no address is in the picture strip.
  const loose = new Map<string, CheckedPage[]>();
  for (const page of pages) {
    if (page.failure !== null || owners.get(page) !== undefined || page.host === null) continue;
    const list = loose.get(page.host);
    if (list) list.push(page);
    else loose.set(page.host, [page]);
  }
  for (const [host, list] of loose) {
    // Every check finished: the name line already counts the pages the browser checked, and a row
    // saying they passed is that line again (a page of a service opens from the service's row).
    if (list.every((page) => page.unfinished === 0)) continue;
    rows.push(pagesRow(host, list, failedHosts.has(host)));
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
    // A service it created is a part like one it left running: its report draws it as a tile.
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

/**
 * A run's report still reads a fact it draws from outside the run, so it is not drawn at its own
 * height yet: the services, where it lists one left running (a service since deleted goes); HQ's
 * changes, where the run recorded a change (its card comes with them); the Mate's runs report,
 * where it draws part tiles (their states come with it). Outside a Zerops project it reads nothing.
 */
export function resultReading(
  /** What the run left, as its outcome records it (`OutcomeModel`). */
  outcome: {
    readonly cards?: ReadonlyArray<unknown> | undefined;
    readonly live: ReadonlyArray<{ readonly hostname: string }>;
    readonly later: { readonly services: ReadonlyArray<string> };
  },
  /** What it read outside the run, each `undefined` while unread (`ResultFacts`). */
  facts: { readonly mate?: unknown; readonly services?: unknown; readonly changes?: unknown },
  /** It draws part tiles, and the Mate's runs report is read. */
  parts: { readonly drawn: boolean; readonly read: boolean },
): boolean {
  if (facts.mate === undefined) return false;
  const listsLive = outcome.live.some(
    (service) => !outcome.later.services.includes(service.hostname),
  );
  return (
    (listsLive && facts.services === undefined) ||
    ((outcome.cards?.length ?? 0) > 0 && facts.changes === undefined) ||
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

/** All result pictures keep their place, including files that are now unavailable. */
export function placeResultPictures(
  outcome: OutcomeModel,
  rows: ReadonlyArray<ResultRow>,
  hasWorkspace: boolean,
): ReturnType<typeof rowPictures> {
  const all = resultPictures(outcome);
  return rowPictures(
    outcome,
    rows,
    hasWorkspace ? all : all.filter((picture) => picture.kind === "check"),
  );
}

/**
 * The run's pictures by the row they stand under (the owner, 2026-09-30:
 * "showing only one of the images", under another service's row): each
 * page's pictures under the row of the service the page is at, in the order
 * they were taken; the rest — a file the Mate looked at, a page of no service
 * the result shows — in the strip under the rows.
 */
export function rowPictures(
  outcome: OutcomeModel,
  rows: ReadonlyArray<ResultRow>,
  pictures: ReadonlyArray<ResultPicture>,
): {
  readonly byRow: ReadonlyMap<string, ReadonlyArray<ResultPicture>>;
  readonly rest: ReadonlyArray<ResultPicture>;
} {
  const shown = new Set(rows.map((row) => row.key));
  const byRow = new Map<string, ResultPicture[]>();
  const rest: ResultPicture[] = [];
  for (const picture of pictures) {
    const host = picture.kind === "check" ? pageHost(picture.page) : null;
    const service = host === null ? undefined : serviceAtHost(host, outcome.live);
    const key = service === undefined ? null : `service:${service.hostname}`;
    if (key === null || !shown.has(key)) {
      rest.push(picture);
      continue;
    }
    byRow.set(key, [...(byRow.get(key) ?? []), picture]);
  }
  return { byRow, rest };
}

/** A page's host, where its page names one: `host/path`; null for "the page". */
function pageHost(page: string): string | null {
  const host = page.split("/")[0] ?? "";
  return host.includes(".") ? host : null;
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
  browser: (count) =>
    oneOrMany(count, "1 page checked in the browser", `${count} pages checked in the browser`),
  workflow: () => null,
  guides: () => "the Zerops guides read",
  tool: (count) => oneOrMany(count, "1 tool used", `${count} tools used`),
  helpers: (count) => oneOrMany(count, "1 helper", `${count} helpers`),
};

/**
 * What a finished run leaves in its card's foot, beside its time: the effort,
 * counting only what its result doesn't already show as a row — "2 commands ·
 * 1 file read" (K6). Checks and deploys are result rows and never calls; its
 * edits are counted when they were not already named by the run's change.
 */
export function runEffortWords(outcome: OutcomeModel | null | undefined): string | null {
  const parts = effortParts(outcome);
  return parts.length === 0 ? null : parts.map((part) => part.words).join(" · ");
}

/** The effort in its parts, in the order it is said; `changed` what changed something for the person. */
function effortParts(outcome: OutcomeModel | null | undefined): ReadonlyArray<{
  readonly words: string;
  readonly changed: boolean;
  readonly bookkeeping: boolean;
}> {
  if (outcome === null || outcome === undefined) return [];
  const changed = outcome.changes.length > 0 || outcome.landed.length > 0;
  return outcome.activity.flatMap((activity) => {
    if (activity.count <= 0 || (activity.kind === "edit" && changed)) return [];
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
}

/** How many facts a finished run's closed line holds beside its time. */
const WORKED_LINE_FACTS = 2;

/**
 * A finished run's effort as its line shows it (the board, 2026-11-10: five
 * counts in one line, "none of them what changed for you"): at most two facts
 * stand on the closed line. File edits come first, then the counts in the
 * order they are said. The rest appear in the opened work.
 */
export function runEffortFacts(outcome: OutcomeModel | null | undefined): {
  readonly facts: ReadonlyArray<string>;
  readonly rest: ReadonlyArray<string>;
} {
  const parts = effortParts(outcome);
  // The Mate's own bookkeeping (its workflow calls, "the Zerops guides read") is never one of the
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
