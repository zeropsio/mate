/**
 * The conversation's strip and header share rows from HQ's change standing.
 * The legacy project and menu flow still uses `mateNextStep`.
 *
 * @module mateNextStep
 */

import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { ConversationWorkingOn } from "@t3tools/contracts";
import type { StopBuildPin } from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import { changeActBusy, changeActWords, worksOnChange, type ChangeAct } from "./changeAct.ts";
import { changeTheirs, type ChangeStanding, type ChangeStandingRead } from "./changeStanding.ts";
import {
  byNewest,
  changeShowsReview,
  changeState,
  READY_TO_MERGE,
  type FlowPullRequest,
  type MateFlowChange,
} from "./projectFlow.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import {
  addingLine,
  changeMergeVerdict,
  type ReviewFixProblem,
  waitsForGithub,
} from "./reviewVerdict.ts";
import { standingRow, type StandingPhraseKey, type StandingRow } from "./standingTable.ts";

/** How many of its waiting changes the strip lists, each with its own Review. */
const MATE_NEXT_STEP_LINES = 3;

type GitHubLink = Pick<HqPullRequest, "number" | "url">;
type StandingDetail = string | { readonly github: GitHubLink; readonly after?: string };
type RowButton = "Review" | "View";
type StripButton = RowButton | "Stop" | "Ask to merge" | `Ask ${string} to merge main into it`;

interface StandingWords {
  readonly title: string;
  readonly detail: StandingDetail;
  readonly summary?: string;
  readonly button?: StripButton | null;
  readonly namedAsk?: true;
}

export interface MateStandingLine {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly kind: "draft" | "change";
  readonly phraseKey: StandingPhraseKey;
  readonly asks: boolean;
  readonly busy: boolean;
  readonly button: RowButton;
  readonly github?: GitHubLink;
  readonly stop?: StopBuildPin;
  readonly words: StandingWords;
}

export interface StandingReader {
  readonly mateName: string;
  readonly ownerName?: string | undefined;
  readonly userId?: string | undefined;
  readonly person: (userId: string) => string | undefined;
  readonly clock: (iso: string) => string;
}

type ChangeStandingFacts = Pick<MateFlowChange, "repo" | "number" | "title"> & {
  readonly [
    Field in
      | "standing"
      | "may"
      | "asks"
      | "authorUserId"
      | "pullRequest"
      | "previewBuild"
      | "conflictPaths"
      | "asked"
      | "mergeCandidates"
      | "checksGivenUp"
      | "acceptedVersion"
  ]?: MateFlowChange[Field] | undefined;
};

/** The code changes that HQ includes in the reader's Waiting on you. */
export function changeWaitsOnViewer(
  change: Pick<ChangeStandingFacts, "repo" | "standing" | "may" | "asks">,
): boolean {
  return change.repo !== RECIPE_REPO && standingRow(change)?.tone === "asks";
}

export interface ChangeStandingLine extends StandingRow {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly words?: string | undefined;
  readonly button?: RowButton | undefined;
}

const unnamedReader: StandingReader = {
  mateName: "Its Mate",
  person: () => undefined,
  clock: (iso) => iso,
};

/** The same row when a surface reads a change through the application flow. */
export function flowStandingLine(
  pull: FlowPullRequest,
  reader: StandingReader = unnamedReader,
): ChangeStandingLine | undefined {
  return changeStandingLine({ ...pull, repo: pull.repository }, reader);
}

/** The status colour for a compact change line. */
export function changeLineTone(row: StandingRow | undefined): ServiceStatusToneId {
  const phrase = row?.phraseKey;
  if (phrase === undefined || phrase === null) return "off";
  if (phrase.startsWith("merged-")) return "ok";
  if (
    phrase.startsWith("accepting-") ||
    phrase.startsWith("merging-") ||
    phrase === "sending-pending"
  )
    return "busy";
  if (
    phrase === "failed" ||
    phrase === "rebuild-failed" ||
    phrase === "conflict" ||
    phrase === "github-wait-checks" ||
    phrase.startsWith("blocked-")
  )
    return "attention";
  return "off";
}

function standingButton(row: StandingRow, words: StandingWords | undefined): RowButton {
  if (words?.button === "Review" || words?.button === "View") return words.button;
  return row.tone === "asks" || row.presses.includes("merge") || row.presses.includes("ask")
    ? "Review"
    : "View";
}

/** The same reading as the strip's list, including rows it has no reason to surface. */
export function changeStandingLine(
  change: ChangeStandingFacts,
  reader: StandingReader,
): ChangeStandingLine | undefined {
  const row = standingRow(change);
  if (row === undefined) return undefined;
  const github = change.pullRequest;
  const words =
    row.phraseKey === null
      ? undefined
      : standingWords(
          change,
          reader,
          row.phraseKey,
          row.tone === "asks",
          row.presses.includes("ask"),
          github !== undefined && isBrowsableUrl(github.url) ? github : undefined,
        );
  return {
    ...row,
    repository: change.repo,
    number: change.number,
    title: change.title,
    words:
      row.phraseKey === "unknown"
        ? "Change status unknown"
        : row.phraseKey === "working"
          ? "Draft"
          : (words?.summary ?? (words?.title === change.title ? undefined : words?.title)),
    button: row.presses.length === 0 ? undefined : standingButton(row, words),
  };
}

export function mateStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
): ReadonlyArray<MateStandingLine> {
  const lines = changes.flatMap((change) => {
    const row = standingRow(change);
    if (row === undefined || row.tone === "none" || row.phraseKey === null) return [];
    const { phraseKey, presses } = row;
    const asks = row.tone === "asks";
    const github = change.pullRequest;
    const link = github !== undefined && isBrowsableUrl(github.url) ? github : undefined;
    const stop =
      presses.includes("stop") &&
      change.previewBuild?.origin === "accept" &&
      change.revision?.head != null
        ? {
            buildId: change.previewBuild.id,
            expectedHead: change.revision.head,
            expectedText: change.revision.text,
          }
        : undefined;
    const words = standingWords(change, reader, phraseKey, asks, presses.includes("ask"), link);
    const line: MateStandingLine = {
      repository: change.repo,
      number: change.number,
      title: change.title,
      kind: change.standing?.draft == null ? "change" : "draft",
      phraseKey,
      asks,
      busy:
        phraseKey.startsWith("accepting-") ||
        phraseKey.startsWith("sending-") ||
        phraseKey.startsWith("merging-"),
      button: standingButton(row, words),
      ...(link === undefined ? {} : { github: link }),
      ...(stop === undefined ? {} : { stop }),
      words,
    };
    return [{ line, updatedAt: change.updatedAt }];
  });
  return lines
    .sort(
      (left, right) =>
        Number(right.line.asks) - Number(left.line.asks) ||
        Number(right.line.busy) - Number(left.line.busy) ||
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.line.number - left.line.number ||
        left.line.repository.localeCompare(right.line.repository),
    )
    .map(({ line }) => line);
}

export type MateStandingStrip = {
  readonly title: string;
  readonly detail: StandingDetail;
  readonly button?: StripButton | undefined;
  readonly lead: MateStandingLine;
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly lines: ReadonlyArray<MateStandingLine>;
  readonly more: number;
  readonly asking: ReadonlyArray<MateStandingLine>;
  readonly reviewAll: boolean;
};

export function mateStandingStrip(
  rows: ReadonlyArray<MateStandingLine>,
  mateName: string,
  colleague: boolean,
): MateStandingStrip | undefined {
  const [lead] = rows;
  if (lead === undefined) return undefined;
  const asking = rows.filter((row) => row.asks);
  if (rows.length === 1) {
    const { title, detail, button } = lead.words;
    return {
      title,
      detail,
      button:
        button === null
          ? undefined
          : button === "Stop" && lead.stop === undefined
            ? "View"
            : (button ?? lead.button),
      lead,
      rows,
      lines: [],
      more: 0,
      asking,
      reviewAll: false,
    };
  }

  const drafts = rows.filter((row) => row.kind === "draft").length;
  const changes = rows.length - drafts;
  const counts = [
    drafts > 0 ? `${String(drafts)} ${drafts === 1 ? "draft" : "drafts"}` : "",
    changes > 0 ? `${String(changes)} ${changes === 1 ? "change" : "changes"}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  const namedAsk = colleague && asking.length === 1 && lead.words.namedAsk === true;
  const title = namedAsk
    ? lead.words.title
    : asking.length === 0 && !colleague
      ? `${mateName} has ${String(rows.length)} open`
      : `${mateName} has ${counts}${asking.length === 0 ? "" : " for you"}`;
  return {
    title,
    detail: "",
    lead,
    rows,
    lines: rows.slice(0, MATE_NEXT_STEP_LINES),
    more: Math.max(0, rows.length - MATE_NEXT_STEP_LINES),
    asking,
    reviewAll: asking.length > 1,
  };
}

const phaseWords = { build: "Build", deploy: "Deploy", health: "Health check" } as const;

function buildFailure(change: Pick<ChangeStandingFacts, "previewBuild">): string {
  const part = change.previewBuild?.parts?.find((result) => result.outcome === "failed");
  if (part === undefined) return "";
  return part.phase === undefined
    ? part.part
    : `${part.part} · ${phaseWords[part.phase].toLowerCase()} failed`;
}

function standingWords(
  change: ChangeStandingFacts,
  reader: StandingReader,
  phrase: StandingPhraseKey,
  asks: boolean,
  mayAsk: boolean,
  github: GitHubLink | undefined,
): StandingWords {
  const label = `"${change.title}"`;
  const { mateName } = reader;
  const authorId = change.authorUserId;
  const author = authorId == null ? undefined : reader.person(authorId);
  const someoneElses =
    authorId != null && reader.userId !== undefined && authorId !== reader.userId;
  const named = author === undefined ? "The change" : `${author}'s change`;
  const preview = { title: `${label} is on the Preview`, detail: "" };
  const accepting = {
    title: `Putting ${label} on the Preview`,
    summary: "on its way to the Preview",
  };
  const pr = (after?: string): StandingDetail =>
    github === undefined
      ? (after ?? "")
      : { github, ...(after === undefined ? {} : { after: ` · ${after}` }) };

  if (
    change.standing?.draft?.kind === "ready" &&
    change.standing.change?.kind === "newer-work" &&
    (phrase === "ready" ||
      phrase === "ready-first-version" ||
      phrase === "ready-built-while-working")
  ) {
    return {
      title: `New work since you accepted ${label}`,
      detail: "The change still has the version you accepted",
      summary: "new work since you accepted it",
    };
  }

  switch (phrase) {
    case "ready":
    case "ready-first-version":
    case "ready-built-while-working":
      return { title: "Draft ready", detail: change.title };
    case "ready-after-failure":
      return {
        title: "Draft ready",
        detail: `${change.title} · changed since it did not pass`,
        summary: "changed since it did not pass",
      };
    case "ready-stopped":
      return {
        title: "Draft ready",
        detail: `${change.title} · you stopped it`,
        summary: "stopped",
      };
    case "ready-could-not-build":
      return {
        title: "Draft ready",
        detail: `${change.title} · ${mateName} could not put it on the Preview`,
        summary: "could not go on the Preview",
      };
    case "accepting-building": {
      const steps = change.previewBuild?.steps ?? [];
      const active = steps.findLast((step) => step.state === "started");
      const alreadyBuilt =
        active?.phase === "health" &&
        !steps.some((step) => step.phase === "build" && step.state === "started");
      const detail = alreadyBuilt
        ? "Already built · checking that it answers"
        : active !== undefined
          ? `${active.part} · ${phaseWords[active.phase]}`
          : "";
      return { ...accepting, detail, button: "Stop" };
    }
    case "accepting-waiting-offline":
      return {
        ...accepting,
        detail: `${mateName} is offline`,
        summary: `${mateName} is offline`,
        button: "Stop",
      };
    case "accepting-waiting-stage":
      return {
        ...accepting,
        detail: `Waiting for a stage on ${mateName}`,
        summary: "waits for a stage",
        button: "Stop",
      };
    case "accepting-unavailable": {
      const standing = change.standing?.draft;
      const time =
        standing?.kind === "accepting" && standing.reason === "unavailable"
          ? reader.clock(standing.retryAt)
          : "";
      return {
        ...accepting,
        detail: `A stage did not answer.${time === "" ? "" : ` ${mateName} tries again at ${time}.`}`,
        summary: "a stage did not answer",
        button: "Stop",
      };
    }
    case "failed": {
      const failure = buildFailure(change);
      const health = change.previewBuild?.parts?.some(
        (part) => part.outcome === "failed" && part.phase === "health",
      );
      return {
        title: `${label} did not pass on the Preview`,
        detail: [failure, health ? `Tell ${mateName} what to change` : `${mateName} was told`]
          .filter(Boolean)
          .join(" · "),
        summary: "did not pass on the Preview",
      };
    }
    case "blocked-not-your-mate":
      return {
        title:
          reader.ownerName === undefined
            ? `${mateName}'s draft needs its owner`
            : `${mateName} works with ${reader.ownerName} now`,
        detail: `Only ${reader.ownerName ?? `${mateName}'s owner`} can accept its drafts`,
        summary: "waits for its Mate's owner",
      };
    case "sending-pending":
      return {
        ...preview,
        detail: "GitHub does not have this version yet",
        summary: "on its way to GitHub",
      };
    case "sending-behind":
      return {
        ...preview,
        detail:
          github === undefined
            ? "GitHub still has the earlier version"
            : { github, after: " still has the earlier version" },
        summary: "GitHub has an earlier version",
      };
    case "sending-diverged":
      return {
        ...preview,
        detail: "The version on GitHub differs",
        summary: "differs from GitHub",
      };
    case "mergeable": {
      const recipient = change.asked?.userId;
      const candidates = change.mergeCandidates ?? [];
      const waitingOn = recipient ?? (candidates.length === 1 ? candidates[0] : undefined);
      const waitingOnName = waitingOn === undefined ? undefined : reader.person(waitingOn);
      if (mayAsk && recipient === undefined) {
        const names = candidates.map(reader.person);
        const people =
          names.length > 0 && names.every((name) => name !== undefined)
            ? new Intl.ListFormat("en", { type: "disjunction" }).format(names)
            : "a merger";
        return {
          ...preview,
          detail: `It is a change now · ${people} can merge it`,
          summary: "ready to merge",
          button: "Ask to merge",
        };
      }
      if (recipient !== undefined && recipient === reader.userId && asks) {
        return {
          title:
            author === undefined
              ? `You were asked to merge ${label}`
              : `${author} asks you to merge ${label}`,
          detail: change.title,
          summary: "ready to merge",
          namedAsk: true,
        };
      }
      if (!asks && (mayAsk || (someoneElses === false && waitingOn !== undefined))) {
        const wait = `Waits for ${waitingOnName ?? "a merger"}`;
        return {
          ...preview,
          detail: wait,
          summary: `waits for ${waitingOnName ?? "a merger"}`,
          button: "View",
        };
      }
      const checks = change.pullRequest?.checks;
      return {
        title: someoneElses ? `${named} is ready to merge` : `${label} is ready to merge`,
        detail: someoneElses
          ? change.title
          : github === undefined
            ? "On the Preview"
            : pr(
                checks === undefined
                  ? "no checks"
                  : checks === "pending"
                    ? "checks running"
                    : `checks ${checks === "passing" ? "passing" : "failed"}`,
              ),
        summary: "ready to merge",
      };
    }
    case "github-wait-checks": {
      const failed = change.pullRequest?.checks === "failing";
      const handoff =
        change.checksGivenUp != null && authorId != null && authorId === reader.userId;
      return failed
        ? {
            title: `GitHub's checks failed on ${label}`,
            detail: pr(handoff ? `Tell ${mateName} what to change` : `${mateName} was told`),
            summary: "GitHub's checks failed",
            ...(handoff ? { button: "Review" as const } : {}),
          }
        : {
            title: `${label} waits for GitHub's checks`,
            detail: pr(
              change.pullRequest?.checks === "pending"
                ? "required checks running"
                : "required checks have not passed",
            ),
            summary: "waits for GitHub's checks",
          };
    }
    case "github-wait-review":
      return {
        title: `${label} needs a review on GitHub`,
        detail: pr(),
        summary: "needs a review on GitHub",
      };
    case "conflict": {
      const files = change.conflictPaths?.length;
      const count =
        files === undefined || files === 0
          ? ""
          : `${String(files)} ${files === 1 ? "file" : "files"}`;
      const fix = !asks && author !== undefined ? `${author}'s ${mateName} fixes it` : "";
      return {
        title: `${label} conflicts with main`,
        detail: [count, fix].filter(Boolean).join(" · "),
        summary: "conflicts with main",
        button: asks ? `Ask ${mateName} to merge main into it` : "View",
      };
    }
    case "rebuild-failed":
      return {
        title: `${label} did not pass on the current main`,
        detail: buildFailure(change),
        summary: "did not pass on the current main",
      };
    case "newer-work": {
      const time =
        change.acceptedVersion === undefined ? "" : reader.clock(change.acceptedVersion.acceptedAt);
      return {
        ...preview,
        detail: `${author ?? "Its author"} has newer work${time === "" ? "" : ` · you see the version accepted at ${time}`}`,
        summary: "has newer work",
      };
    }
    case "merging-claimed":
    case "merging-unknown":
      return {
        title: `Merging ${label}`,
        detail: phrase === "merging-unknown" ? "Waiting for GitHub's answer" : "",
        summary: "merging",
        button: null,
      };
    case "merged-in-mate":
      return { title: "Merged", detail: "" };
    case "merged-on-github":
      return { title: "Merged on GitHub", detail: "" };
    case "merged-as-part-of":
      return { title: "Merged as part of another change", detail: "" };
    case "dropped-in-mate":
      return { title: "Dropped", detail: "" };
    case "dropped-on-github":
      return { title: "Dropped on GitHub", detail: "" };
    default:
      return { title: change.title, detail: "" };
  }
}

/**
 * What a change that does not merge as it stands says on its line: the word its row says
 * (`changeState` — `Conflicts with main`, `Checking`), and the fix its review offers
 * (`changeMergeVerdict`), where the Mate is the viewer's and its name is known.
 */
interface MateNextStepVerdict {
  readonly title: string;
  /** `Ask Wren to resolve it`, and what goes into the Mate's composer; else its line offers Review. */
  readonly fix?: { readonly label: string; readonly problem: ReviewFixProblem } | undefined;
}

export interface MateNextStepLine {
  readonly pull: FlowPullRequest;
  /**
   * Its title, as the chat script names a draft (row 4), never by its number; one HQ is adding,
   * what its addition says (`addingLine`, row 5), in place of its title and its standing.
   */
  readonly label: string;
  /** Where it does not merge as it stands; absent on a change that merges. */
  readonly verdict?: MateNextStepVerdict | undefined;
  /** {@link MateNextStepStanding} of a change that merges; absent where it is theirs to review. */
  readonly standing?: MateNextStepStanding | undefined;
  /**
   * What a change that merges says of its standing after its name (`standingWord`): "Dana L. asks
   * to merge", "Ready", "Waiting for Ada K. or Sam R."; absent on today's words.
   */
  readonly says?: string | undefined;
  /** What is being done to it now (`changeActOf`): said in place of its standing, its press quiet. */
  readonly act?: ChangeAct | undefined;
  /** A colleague's, and not the person's move (`changeTheirs`): its press a plain *View*. */
  readonly theirs?: true | undefined;
}

/**
 * Where a change that merges stands for the person looking where its application limits who
 * merges (`changeStanding`), past theirs to review: its press says *Ask to merge*, a plain *View*
 * where it only waits on the people who merge, or stays *Review* where somebody asked them.
 */
export type MateNextStepStanding = Exclude<ChangeStanding["kind"], "to-merge">;

export type MateNextStep =
  | {
      readonly kind: "review";
      /**
       * The change on the conversation's own branch, else the newest of those that merge, else the
       * newest of the rest.
       */
      readonly pull: FlowPullRequest;
      /**
       * `Draft ready`, its change's title under it — or `Wren has 2 drafts for you` where the header
       * counts more than one (the chat script's rows 2 and 4); what is being done to one listed alone,
       * `Adding "Colours" to your app: checking it builds… A few minutes.` (row 5).
       */
      readonly title: string;
      /** What the leading change is: its own title. */
      readonly detail: string;
      /**
       * Where more than one is listed, or one that does not merge, the first three — the
       * conversation's own branch's, then those that merge, then the rest, each newest first — each
       * on its line (`MateNextStepLine.label`); none where one change waits and merges, which the
       * title names.
       */
      readonly lines: ReadonlyArray<MateNextStepLine>;
      /** How many more are listed past the lines. */
      readonly more: number;
      /**
       * Where several are listed, those the person reviews themselves — HQ said they merge, nothing
       * is being done to them, the person has not already asked for them, and they are not a
       * colleague's — every one, past the lines too: what reviewing them together goes through.
       */
      readonly queue?: ReadonlyArray<FlowPullRequest> | undefined;
      /**
       * How many of them wait on the person: HQ said they merge, and the person has not already
       * asked the people who merge. The rest wait on the Mate, on HQ, or on those people.
       */
      readonly waiting: number;
      /** The leading change's {@link MateNextStepStanding}, where it merges. */
      readonly standing?: MateNextStepStanding | undefined;
      /** The leading change is a colleague's, and not the person's move (`changeTheirs`). */
      readonly theirs?: true | undefined;
      /**
       * What is being done to the leading change now, where one change is listed: its merge on its
       * way ("Merging #7…"), just merged, refused ("Couldn't merge #7"), or its Mate fixing it.
       */
      readonly act?: ChangeAct | undefined;
      /**
       * Nothing listed asks the person: every change merges and waits on the people who merge. The
       * strip says so quietly, with no press of its own.
       */
      readonly quiet?: true | undefined;
    }
  | { readonly kind: "none" };

const NONE: MateNextStep = { kind: "none" };

export function mateNextStep(input: {
  readonly now?: number | undefined;
  /** The project's open changes, as its flow reads them; `undefined` before it is read. */
  readonly pullRequests: ReadonlyArray<FlowPullRequest> | undefined;
  /** The Zerops project of the Mate whose conversation this is. */
  readonly mateProjectId: string | undefined;
  /** What that Mate is called; the strip says its name, never a bot login. */
  readonly mateName: string | undefined;
  /**
   * It works in one of its chats (`changeShowsReview`). The composer's top leaves it out and gives
   * way by its own hold instead, which keeps what it remembers of the strip (a dismissal).
   */
  readonly working?: boolean;
  /** Whether the Mate is the viewer's; a colleague's waits for a review, not the viewer's. */
  readonly yours?: boolean;
  /**
   * The branch of the lease this conversation is bound to (zcp's lease binding), where it is bound
   * to one: its change leads.
   */
  readonly boundBranch?: string | undefined;
  /**
   * Where each change stands for the person looking (`changeStandingOf`, by the Mate's
   * application); absent, every change is theirs to review, as without a limit on who merges.
   */
  readonly standingOf?: ((pull: FlowPullRequest) => ChangeStandingRead) | undefined;
  /** What the Mate's conversations work on (`mateWorkingOnAtom`): a change it fixes says so. */
  readonly workingOn?: ReadonlyArray<ConversationWorkingOn> | undefined;
}): MateNextStep {
  const { pullRequests, mateProjectId } = input;
  if (pullRequests === undefined || mateProjectId === undefined) return NONE;

  // The conversation's own branch's change first; then those that merge, which wait on the person,
  // before those that do not; within each, the newest by its last move where a Mate has two — its
  // number is per repository, so two repositories' #1s would tie — and by number after that, so
  // the strip is stable.
  // Among those that merge: what somebody asked the person to merge first, and what they asked
  // for themselves — it waits on the people who merge, not on them — last.
  const merges = (entry: FlowPullRequest) =>
    entry.mergeability === "mergeable" && !waitsForGithub(entry);
  const rank = (entry: FlowPullRequest) => {
    if (input.boundBranch !== undefined && entry.branch === input.boundBranch) return 0;
    if (!merges(entry)) return 4;
    const kind = input.standingOf?.(entry).standing.kind;
    return kind === "asked-of-me" ? 1 : kind === "waiting" ? 3 : 2;
  };
  const listed = pullRequests
    .filter(
      (entry) =>
        entry.kind === "code" &&
        entry.mateProjectId === mateProjectId &&
        !entry.merged &&
        changeShowsReview(entry, { working: input.working }),
    )
    .sort((left, right) => rank(left) - rank(right) || byNewest(left, right));
  const [pull] = listed;
  if (pull === undefined) return NONE;
  const name = input.mateName ?? "This Mate";
  const reads = new Map(listed.map((entry) => [entry, input.standingOf?.(entry)]));
  // What is being done to each now: HQ adding it, else a press on its way, else its Mate fixing it,
  // else how its merge ended (`changeActOf`'s order). A change on its way waits on HQ or its Mate,
  // never on the person.
  const actOf = (entry: FlowPullRequest): ChangeAct | undefined => {
    const adding = addingLine(entry, input.now);
    if (adding !== undefined) return { kind: "adding", line: adding };
    const pressed = reads.get(entry)?.act;
    if (changeActBusy(pressed) || !worksOnChange(input.workingOn, entry)) return pressed;
    return { kind: "fixing", mateName: name };
  };
  const busy = (entry: FlowPullRequest) => changeActBusy(actOf(entry));
  // A change that merges, by whose press it waits for; one that does not waits on its Mate or HQ.
  const standingOf = (entry: FlowPullRequest): MateNextStepStanding | undefined => {
    const kind = merges(entry) ? reads.get(entry)?.standing.kind : undefined;
    return kind === "to-merge" ? undefined : kind;
  };
  // A colleague's Mate's change is theirs, unless somebody asked the person to merge it.
  const isTheirs = (entry: FlowPullRequest) =>
    changeTheirs({ mine: input.yours !== false, standing: standingOf(entry) });
  const theirs = (entry: FlowPullRequest) => (isTheirs(entry) ? { theirs: true as const } : {});
  // A comment its person has not read hands a change they asked for back to them.
  const commentOf = (entry: FlowPullRequest) =>
    merges(entry) ? reads.get(entry)?.comment : undefined;
  const asked = listed.filter(
    (entry) => standingOf(entry) === "waiting" && commentOf(entry) === undefined,
  );
  const ready = listed.filter((entry) => standingOf(entry) === "to-ask");
  const waiting = listed.filter(
    (entry) => merges(entry) && !busy(entry) && !asked.includes(entry),
  ).length;
  // The person cannot merge here (`ViewerMerges` "held"), whatever stops each change.
  const held = listed.some((entry) => {
    const kind = reads.get(entry)?.standing.kind;
    return kind === "to-ask" || kind === "waiting";
  });
  const who = held
    ? heldTitle({
        name,
        ready: ready.length,
        asked: asked.length,
        listed: listed.length,
        mergers: reads.get(asked[0] ?? pull)?.who ?? "an Owner or Admin",
      })
    : listed.length === 1
      ? "Draft ready"
      : `${name} has ${String(listed.length)} drafts${input.yours === false ? "" : " for you"}`;
  const lead = standingOf(pull);
  const standing = {
    ...(lead === undefined ? {} : { standing: lead }),
    ...theirs(pull),
    ...(listed.every((entry) => asked.includes(entry) || busy(entry))
      ? { quiet: true as const }
      : {}),
  };
  const leadAct = actOf(pull);
  // One change listed, and something being done to it: its title says what.
  const actTitle =
    listed.length === 1 && leadAct !== undefined
      ? changeActWords(leadAct, pull.number).title
      : undefined;
  if (listed.length === 1 && merges(pull)) {
    // The change goes by its title, on the line under this one — or, refused, why.
    return {
      kind: "review",
      pull,
      title:
        actTitle !== undefined
          ? actTitle
          : commentOf(pull) !== undefined
            ? `${commentOf(pull) ?? ""} on ${name}'s change`
            : lead === "asked-of-me"
              ? `${reads.get(pull)?.asker ?? "Someone"} asks you to merge ${name}'s change`
              : who,
      detail:
        leadAct?.kind === "merge-failed"
          ? leadAct.reason
          : leadAct?.kind === "adding"
            ? "Your app keeps its current version until it is added."
            : pull.title,
      lines: [],
      more: 0,
      waiting,
      ...standing,
      ...(leadAct === undefined ? {} : { act: leadAct }),
    };
  }
  return {
    kind: "review",
    pull,
    title: actTitle ?? who,
    detail: pull.title,
    lines: listed.slice(0, MATE_NEXT_STEP_LINES).map((entry) => {
      const act = actOf(entry);
      // One being added says so whole, in place of its title and its standing.
      if (act?.kind === "adding") return { pull: entry, label: act.line, act, ...theirs(entry) };
      const line = { pull: entry, label: entry.title };
      // What is being done to it is said over its word; its word stays, so putting the strip away
      // holds through it (`composerStripKey`).
      const acted = { ...line, ...(act === undefined ? {} : { act }), ...theirs(entry) };
      if (!merges(entry)) return { ...acted, verdict: notMerging(entry, input) };
      const kind = standingOf(entry);
      const says = commentOf(entry) ?? reads.get(entry)?.word;
      return {
        ...acted,
        ...(kind === undefined ? {} : { standing: kind }),
        // Where every line waits on the same people, the title has said so once.
        ...(says === undefined || says === READY_TO_MERGE || standing.quiet === true
          ? {}
          : { says }),
      };
    }),
    more: Math.max(0, listed.length - MATE_NEXT_STEP_LINES),
    waiting,
    queue: listed.filter(
      (entry) => merges(entry) && !busy(entry) && !asked.includes(entry) && !isTheirs(entry),
    ),
    ...standing,
  };
}

/**
 * The strip's title for a person who cannot merge in the Mate's application: what is ready for
 * their ask — "Nova's change is ready", "Nova has 2 changes ready" — else, once they asked, whom
 * it waits for — "Waiting for Ada K. or Sam R. to merge it", "2 changes are waiting for Ada K. or
 * Sam R." — else that nothing of it is ready yet. Never a review: that is not theirs to give.
 */
function heldTitle(input: {
  readonly name: string;
  readonly ready: number;
  readonly asked: number;
  readonly listed: number;
  readonly mergers: string;
}): string {
  const { name, ready, asked, listed } = input;
  if (ready === 1) return `${name}'s change is ready`;
  if (ready > 1) return `${name} has ${String(ready)} changes ready`;
  if (asked === 1) return `Waiting for ${input.mergers} to merge it`;
  if (asked > 1) return `${String(asked)} changes are waiting for ${input.mergers}`;
  return listed === 1
    ? `${name}'s change is not ready yet`
    : `${name} has ${String(listed)} changes not ready yet`;
}

/**
 * A change that does not merge as it stands: its row's word, and its review's fix — offered only to
 * the Mate's own person, who alone writes to it, by the Mate's name.
 */
function notMerging(
  pull: FlowPullRequest,
  mate: {
    readonly mateName: string | undefined;
    readonly yours?: boolean;
    readonly now?: number | undefined;
  },
): MateNextStepVerdict {
  const { verdict } = changeMergeVerdict({
    pull,
    mateName: mate.mateName ?? "This Mate",
    ...(mate.now === undefined ? {} : { now: mate.now }),
  });
  const title = changeState(pull, mate.now)?.word ?? verdict.title;
  if (verdict.fix === undefined || mate.yours === false || mate.mateName === undefined) {
    return { title };
  }
  return {
    title,
    fix: { label: `Ask ${mate.mateName} to ${verdict.fix.verb}`, problem: verdict.fix.problem },
  };
}
