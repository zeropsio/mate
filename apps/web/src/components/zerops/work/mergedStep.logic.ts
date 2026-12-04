import {
  releaseEndedWords,
  WORK_PLACE_WORDS,
  type ReleaseOutcome,
} from "@t3tools/client-runtime/zerops";

import {
  putLiveDisabled,
  putLiveProgress,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";

import type { ReviewButton, ReviewPrimaryButton } from "../review/ZeropsReviewSurface";
import { workActivity } from "./ActivityLine";
import type { WorkBarButton, WorkBarInput, WorkBarModel } from "./workBar.logic";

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
): WorkBarInput<"put-live"> {
  switch (run?.kind) {
    case "pending":
    case "going":
      return {
        state: "",
        tone: "busy",
        activity: workReleaseActivity({
          tag: run.tag ?? project,
          outcome: "releasing",
          step: run.kind === "going" ? run.step : undefined,
          of: 2,
        }),
        presses: [],
      };
    case "stopped": {
      const { title } = putLiveProgress(project, run.standing);
      return {
        state: title,
        tone: run.standing.kind === "failed" ? "failed" : "quiet",
        presses: [],
      };
    }
    case "ended":
      return {
        state: releaseEndedWords(run.event),
        tone: run.event.outcome === "failed" ? "failed" : "quiet",
        presses: [],
      };
    default:
      return {
        state: model.hold ?? model.refused ?? "",
        tone: model.refused === undefined ? "quiet" : "failed",
        presses: [{ id: "put-live", action: "put-live", label: model.button }],
        blocked: putLiveDisabled(model),
      };
  }
}

/** Use the review's own presses and running step in the Merged bar. */
export function releaseStepBar({
  outcome,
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
    return {
      state,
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
    tone: stopped ? "failed" : tone,
    activity,
    primary: stopped ? (fix ?? main) : (main ?? fix),
    secondary: stopped || main === undefined ? undefined : fix,
    menu: stopped && fix !== undefined && main !== undefined ? [main, ...more] : more,
    pending,
  };
}
