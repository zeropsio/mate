import type { AppWorkRead } from "@t3tools/client-runtime/data";
import {
  releaseEndedWords,
  WORK_PLACE_WORDS,
  type ReleaseOutcome,
} from "@t3tools/client-runtime/zerops";
import { workCellText, workStepWords } from "@t3tools/client-runtime/zerops/phaseWords";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

import {
  putLiveDisabled,
  putLiveProgress,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";

import type { ReviewButton, ReviewPrimaryButton } from "../review/ZeropsReviewSurface";
import { workActivity } from "./ActivityLine";
import { workBar, type WorkBarButton, type WorkBarModel } from "./workBar.logic";

/** Leave a submitted review when the selected Work can show the accepted release itself. */
export function releaseWorkHandoff(
  work: AppWorkRead,
  key: string | undefined,
  tag: string,
  outcome: ReleaseOutcome["kind"],
): boolean {
  const row = key === undefined ? undefined : work.rows.get(key);
  if (outcome === "released")
    return key === undefined ? work.answer?.live?.tag === tag : row?.stands?.liveIn === tag;
  if (outcome === "failed" || outcome === "stalled")
    return key === undefined || row?.failed.includes("release") === true;
  return (
    work.answer?.release.inFlight === tag &&
    (key === undefined || row?.stands?.release === "carried")
  );
}

/** Reviewed code standing outside HQ's first release candidate. */
export function putLiveExcludedWorks(work: AppWorkRead) {
  return (
    work.answer?.phases.merged.flatMap((key) => {
      const row = work.rows.get(key);
      if (
        row?.stands?.release !== "not-carried" ||
        row.change === null ||
        row.change.repo === RECIPE_REPO ||
        // The zcp B-10 seed has this title and no accepted version.
        (row.title === "Set up the pooled parts" &&
          row.acceptedAt === undefined &&
          row.acceptedBy === undefined)
      )
        return [];
      return [{ key, title: row.title }];
    }) ?? []
  );
}

export function workReleaseActivity({
  tag,
  outcome,
  since,
  step,
  of,
  now,
}: {
  readonly tag: string;
  readonly outcome: ReleaseOutcome["kind"];
  readonly since?: string | undefined;
  readonly step?: number | undefined;
  readonly of?: number | undefined;
  readonly now?: number | undefined;
}) {
  if (outcome === "releasing") {
    return workActivity({ busy: [{ kind: "release", tag, since, step, of }], failed: [] }, now);
  }
  if (outcome === "failed" || outcome === "stalled") {
    const reason = step === undefined ? undefined : WORK_PLACE_WORDS.stoppedAt(step);
    return workActivity({ busy: [], failed: [{ kind: "release", tag, reason }] });
  }
  return undefined;
}

export function firstReleaseBar(
  project: string,
  model: PutLiveSheetModel,
  run: PutLiveRun | undefined,
): WorkBarModel<"put-live"> {
  const start = { id: "put-live", action: "put-live", label: model.button } as const;
  switch (run?.kind) {
    case "pending":
      return {
        ...workBar({ state: "", tone: "quiet", primary: start, blocked: true }),
        pending: start.id,
      };
    case "going": {
      const progress = workStepWords(run.step, 2);
      const { word, explain } = workCellText("M12", {
        mate: "Mate",
        app: project,
        first: true,
        progress,
        tag: run.tag,
      });
      return workBar({
        state: word,
        explain,
        tone: "busy",
      });
    }
    case "stopped": {
      const { title } = putLiveProgress(project, run.standing);
      return workBar({
        state: title,
        tone: run.standing.kind === "failed" ? "failed" : "quiet",
      });
    }
    case "ended":
      return workBar({
        state: releaseEndedWords(run.event),
        tone: run.event.outcome === "failed" ? "failed" : "quiet",
      });
    default:
      return workBar({
        state: model.hold ?? model.refused ?? "",
        tone: model.refused === undefined ? "quiet" : "failed",
        primary: start,
        blocked: putLiveDisabled(model),
      });
  }
}

/** Use the review's own presses and running step in the Merged bar. */
export function releaseStepBar({
  outcome,
  tag,
  oldTag,
  reason,
  state,
  tone = "quiet",
  activity,
  primary,
  ask,
  stageFix,
  next,
  sentence,
}: {
  readonly outcome: ReleaseOutcome["kind"];
  readonly tag?: string | undefined;
  readonly oldTag?: string | undefined;
  readonly reason?: string | undefined;
  readonly state: string;
  readonly tone?: WorkBarModel<() => void>["tone"];
  readonly activity?: WorkBarModel<() => void>["activity"];
  readonly primary: ReviewPrimaryButton | undefined;
  readonly ask: ReviewButton | undefined;
  readonly stageFix?: ReviewButton | undefined;
  readonly next?: ReviewButton | undefined;
  readonly sentence?: string | undefined;
}): WorkBarModel<() => void> {
  const button = (
    id: string,
    press: ReviewButton,
    enabled = true,
    sentence?: string,
  ): WorkBarButton<() => void> => ({
    id,
    label: press.label,
    sentence,
    intent: enabled ? { kind: "press", action: press.onPress } : null,
  });
  if (outcome === "releasing") {
    const explain = workCellText("M12", { mate: "Mate", tag, oldTag }).explain;
    return {
      state,
      explain,
      tone: "busy",
      activity,
      primary: undefined,
      secondary: undefined,
      menu: [],
      pending: null,
    };
  }
  const stopped = outcome === "failed" || outcome === "stalled";
  const pending = primary?.busy === true ? "release" : null;
  const main =
    primary === undefined
      ? undefined
      : button("release", primary, primary.enabled && primary.busy !== true, sentence);
  const fix = ask === undefined ? undefined : button("fix", ask, pending === null);
  const more = next === undefined ? [] : [button("next", next, pending === null)];
  if (outcome === "offered" && stageFix !== undefined) {
    return {
      state,
      tone,
      activity,
      primary: button("fix", stageFix, pending === null),
      secondary: undefined,
      menu: main === undefined ? more : [main, ...more],
      pending,
    };
  }
  return {
    state,
    explain: stopped
      ? workCellText("M14", { mate: "Mate", tag, reason, oldTag }).explain
      : undefined,
    tone: stopped ? "failed" : tone,
    activity,
    primary: stopped ? (fix ?? main) : (main ?? fix),
    secondary: stopped || main === undefined ? undefined : fix,
    menu: stopped && fix !== undefined && main !== undefined ? [main, ...more] : more,
    pending,
  };
}
