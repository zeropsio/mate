import { releaseEndedWords, type ReleaseOutcome } from "@t3tools/client-runtime/zerops";

import {
  putLiveDisabled,
  putLiveProgress,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";

import type { ReviewButton, ReviewPrimaryButton } from "../review/ZeropsReviewSurface";
import type { WorkBarButton, WorkBarInput, WorkBarModel } from "./workBar.logic";

export function firstReleaseBar(
  project: string,
  model: PutLiveSheetModel,
  run: PutLiveRun | undefined,
): WorkBarInput<"put-live"> {
  switch (run?.kind) {
    case "pending":
      return { state: `Putting ${run.tag} live…`, tone: "busy", presses: [] };
    case "going":
      return {
        state: `Putting ${run.tag ?? project} live · Step ${run.step} of 2`,
        tone: "busy",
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
  primary,
  ask,
  next,
  sentence,
}: {
  readonly outcome: ReleaseOutcome["kind"];
  readonly state: string;
  readonly tone?: WorkBarModel<() => void>["tone"];
  readonly primary: ReviewPrimaryButton | undefined;
  readonly ask: ReviewButton | undefined;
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
      primary: undefined,
      secondary: undefined,
      menu: [],
      pending: null,
    };
  }
  const stopped = outcome === "failed" || outcome === "stalled";
  const main =
    primary === undefined
      ? undefined
      : button("release", primary, primary.enabled && primary.busy !== true, sentence);
  const fix = ask === undefined ? undefined : button("fix", ask);
  const more = next === undefined ? [] : [button("next", next)];
  return {
    state,
    tone: stopped ? "failed" : tone,
    primary: stopped ? (fix ?? main) : (main ?? fix),
    secondary: stopped || main === undefined ? undefined : fix,
    menu: stopped && fix !== undefined && main !== undefined ? [main, ...more] : more,
    pending: null,
  };
}
