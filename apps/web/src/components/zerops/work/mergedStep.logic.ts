import { releaseEndedWords } from "@t3tools/client-runtime/zerops";

import {
  putLiveDisabled,
  putLiveProgress,
  type PutLiveRun,
  type PutLiveSheetModel,
} from "~/zerops/putLive.logic";

import type { WorkBarInput } from "./workBar.logic";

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
