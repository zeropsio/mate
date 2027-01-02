import { previewBuildInProgress } from "../buildProgress.ts";
import type { BuildState } from "../buildWords.ts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { CheckAdditions } from "@t3tools/shared/hqChangeSaid";
import { BUILD_PHASE_WORDS, shortFailureWords } from "../buildWords.ts";

type SelectedBuild = Pick<
  NonNullable<HqChange["previewBuild"]>,
  "id" | "origin" | "version" | "steps" | "parts" | "stoppedBy" | "retryAt" | "reason"
> &
  CheckAdditions;

export interface CheckContext {
  readonly mate: string;
  readonly person?: (id: string) => string | undefined;
  readonly time?: (instant: string) => string;
  readonly mainPreviewBuilding?: boolean;
  readonly host?: { readonly stopped: boolean; readonly canStart: boolean };
  readonly wish?: { readonly buildId: string; readonly action: "merge" };
  readonly force?: { readonly buildId: string; readonly by: string };
  readonly mainMoved?: boolean;
}

const ENDED = new Set([
  "stopped",
  "failed",
  "passed",
  "voided",
  "skipped",
  "clash",
  "not_checked",
  "never_checked",
]);
const OPEN = new Set(["queued", "mate_offline", "retrying", "checking", "checking_again"]);

/** What failed in the selected check, in one short name; undefined keeps HQ's own "Check failed". */
function causeOf(
  { parts = [] }: SelectedBuild,
  { says, reason }: NonNullable<CheckAdditions["check"]>,
) {
  const first = parts.find((part) => part.outcome === "failed");
  return first && (says.word === "failed" || says.word === "clash")
    ? shortFailureWords(
        {
          part: first.part,
          ...(first.reason && { reason: first.reason }),
          ...(says.word === "failed" && { phase: reason }),
        },
        parts.length > 1,
      )
    : undefined;
}

/** The selected check in words that add what this client knows; undefined keeps HQ's own answer. */
function describe(
  build: SelectedBuild,
  check: NonNullable<CheckAdditions["check"]>,
  context: CheckContext,
) {
  const { says, reason, total, done } = check;
  const { mate, time, host } = context;
  const { word } = says;
  const say = (line: string, label = says.label) => ({ label, line });
  switch (word) {
    case "queued":
      return reason === "waiting" && context.mainPreviewBuilding
        ? {
            ...say("Waits its turn · The last merge builds first", "Waits its turn"),
            word: "queued_main",
          }
        : reason === "waiting"
          ? say("Waits its turn", "Waits its turn")
          : undefined;
    case "mate_offline": {
      if (reason === "queued") {
        const line = host?.stopped
          ? `${mate} is stopped${host.canStart ? " · start it and it checks this" : ""}`
          : `${mate} is offline · checks it once it is back`;
        return say(line, line);
      }
      if (reason !== "checking") return;
      const seen = says.seen && time?.(says.seen);
      const last = seen ? ` Last report ${seen}.` : "";
      return say(`${mate} went offline while checking.${last}`);
    }
    case "retrying":
      return reason === "unavailable" && build.retryAt && time
        ? say(`A preview didn’t answer · ${mate} tries again at ${time(build.retryAt)}`)
        : undefined;
    case "checking":
    case "checking_again": {
      if (!["taken", "progress", "build", "deploy", "health"].includes(reason)) return;
      const title = word === "checking" ? "Checking" : "Checking again";
      const label =
        total !== null && total > 1 && done !== null && done >= 0 && done < total
          ? `${title} ${done + 1} of ${total}`
          : title;
      if (total && done === total) return say("Waiting for the result.", label);
      const step = build.steps?.find((step) => step.phase === reason && step.state === "started");
      if (word === "checking_again" && context.mainMoved)
        return say("Other work reached main since it was built.", label);
      return say(step ? `${BUILD_PHASE_WORDS[step.phase]} · ${step.part}` : says.line, label);
    }
    case "not_checked": {
      const unavailable = build.parts?.find((part) => part.outcome === "unavailable");
      let cause: string;
      switch (reason) {
        case "not_taken":
        case "no_report":
          cause =
            reason === "not_taken"
              ? `${mate} didn’t take it in two hours`
              : `${mate} stopped reporting`;
          break;
        case "part_unavailable":
          cause = `${unavailable?.part ?? "A part"} couldn’t be checked`;
          break;
        case "reported":
          cause = `${mate} couldn’t complete the check`;
          break;
        default:
          return;
      }
      return say(`${cause}.`, "Couldn’t be checked");
    }
    case "never_checked":
      return reason === "before_preview"
        ? say(`${mate} built it before the Preview existed.`, "Not on the Preview yet")
        : undefined;
    case "failed":
    case "clash": {
      const cause = causeOf(build, check);
      return cause ? say(`${cause}.`) : undefined;
    }
    case "stopped": {
      const who = reason === "by_person" && build.stoppedBy && context.person?.(build.stoppedBy);
      return who ? say(`${who} stopped its check.`) : undefined;
    }
    case "skipped": {
      const { force } = context;
      const who = reason === "force" && force?.buildId === build.id && context.person?.(force.by);
      return who ? say(`Check skipped · ${who} forced it`) : undefined;
    }
  }
}

export function checkWords(
  build: SelectedBuild | undefined,
  context: CheckContext = { mate: "Its Mate" },
) {
  if (!build?.check) return;
  const { check, id, origin, version, parts } = build;
  const reading = describe(build, check, context);
  const active = ENDED.has(check.says.word) ? false : OPEN.has(check.says.word) ? true : null;
  const wish =
    active && check.says.word !== "mate_offline" && context.wish && context.wish.buildId === id
      ? context.wish.action
      : undefined;
  // While it builds, that it merges after counts for more than the step it is at, which the sheet lists.
  const builds = check.says.word === "checking" || check.says.word === "checking_again";
  const line = reading?.line ?? check.says.line;
  const first = parts?.find((part) => part.outcome === "failed");
  const failure = first ?? build.steps?.find((step) => step.state === "failed");
  const progress: BuildState | undefined =
    check.says.word === "queued"
      ? { kind: "waiting", reason: { kind: "queued" } }
      : check.says.word === "mate_offline"
        ? {
            kind: "waiting",
            reason: {
              kind: check.reason === "queued" && context.host?.stopped ? "stopped" : "offline",
              mate: context.mate,
            },
          }
        : check.says.word === "retrying"
          ? {
              kind: "waiting",
              reason: {
                kind: "retry",
                mate: context.mate,
                ...(build.retryAt && { at: build.retryAt }),
              },
            }
          : active && check.says.moving
            ? previewBuildInProgress(build.steps)
            : check.says.word === "failed"
              ? {
                  kind: "failed",
                  ...(failure && {
                    step: { part: failure.part, ...(failure.phase && { phase: failure.phase }) },
                  }),
                  reason: first?.reason ?? build.reason ?? null,
                }
              : undefined;
  const steps = build.steps?.map((step) => {
    if (active !== false || step.state !== "started") return step;
    return {
      ...step,
      state: check.says.word === "stopped" ? ("stopped" as const) : ("unfinished" as const),
    };
  });
  return {
    id,
    origin,
    version,
    active,
    progress,
    source: build,
    wish,
    failure: check.says.word === "failed" || check.says.word === "clash",
    steps,
    parts,
    reason: check.reason,
    detail: build.reason,
    cause: causeOf(build, check),
    total: check.total,
    done: check.done,
    retryAt: active && check.says.word === "retrying" ? build.retryAt : undefined,
    failed: parts?.filter((part) => part.outcome === "failed"),
    says: {
      ...check.says,
      label: reading?.label ?? check.says.label,
      word: reading && "word" in reading ? reading.word : check.says.word,
      line: wish
        ? `${builds ? "" : `${line}${/[.!?]$/u.test(line) ? " " : ". "}`}It merges if it passes.`
        : line,
    },
  };
}

export type CheckWords = NonNullable<ReturnType<typeof checkWords>>;

export interface CheckSubject {
  readonly said?: HqChange["said"];
  readonly previewBuild?: HqChange["previewBuild"];
  readonly acceptedVersion?:
    | {
        readonly number?: number | undefined;
        readonly buildId?: string | undefined;
        readonly acceptedBy?: string | undefined;
        readonly byRule?: boolean | undefined;
      }
    | undefined;
  readonly acceptWish?: string | undefined;
  readonly automaticMerge?: boolean | undefined;
}

export function changeCheck(change: CheckSubject, context: CheckContext = { mate: "Its Mate" }) {
  const { said, previewBuild: build } = change;
  if (!build || !said) return;
  const draft = build.origin === "accept" && build.version === undefined;
  const side = draft ? "draft" : "change";
  if (said.facts.side !== side && said.besideFacts?.side !== side) return;
  if (!draft && (!build.version || build.version !== change.acceptedVersion?.number)) return;
  const merge = draft ? change.acceptWish === "merge" : change.automaticMerge;
  const version = change.acceptedVersion;
  const force =
    build.origin === "accept" &&
    version?.buildId === build.id &&
    !version?.byRule &&
    version?.acceptedBy;
  return checkWords(build, {
    ...context,
    ...(force && { force: { buildId: build.id, by: force } }),
    ...(merge && { wish: { buildId: build.id, action: "merge" } }),
  });
}
