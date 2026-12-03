import {
  WORK_PLACE_WORDS,
  workActivityWords,
  type AppAddress,
} from "@t3tools/client-runtime/zerops";

import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";

export type WorkStageStanding = "same" | "ahead" | "building" | "failed" | "none";

type WorkPlaceSource =
  | {
      readonly kind: "stage";
      readonly stage: WorkStageStanding | undefined;
      readonly liveTag: string | null;
      readonly carries: number;
      readonly address: AppAddress | undefined;
    }
  | {
      readonly kind: "live";
      readonly live: boolean;
      readonly address: AppAddress | undefined;
    }
  | { readonly kind: "work"; readonly view: WorkPreviewWindow["view"] };

export type WorkPlaceChoice =
  | {
      readonly kind: "picture";
      readonly address?: AppAddress | undefined;
      readonly work?: WorkPreviewWindow["view"] | undefined;
      readonly words?: string | undefined;
    }
  | { readonly kind: "quiet"; readonly words?: string | undefined };

/** Put a picture first only when the owning read says this place has something to show. */
export function workPlace(source: WorkPlaceSource): WorkPlaceChoice | null {
  switch (source.kind) {
    case "stage": {
      const { stage, address, liveTag, carries } = source;
      const words =
        stage === "same" && liveTag !== null
          ? WORK_PLACE_WORDS.same(liveTag)
          : stage === "building"
            ? WORK_PLACE_WORDS.building
            : stage === "ahead" && liveTag !== null
              ? carries > 0
                ? WORK_PLACE_WORDS.ahead(carries, liveTag)
                : WORK_PLACE_WORDS.different
              : stage === "failed"
                ? workActivityWords("stage", true)
                : stage === "none"
                  ? WORK_PLACE_WORDS.none
                  : undefined;
      return (stage === "ahead" || stage === "building") && address !== undefined
        ? { kind: "picture", address, words }
        : { kind: "quiet", words };
    }
    case "live":
      if (!source.live) return null;
      return source.address === undefined
        ? { kind: "quiet" }
        : { kind: "picture", address: source.address };
    case "work": {
      const { view } = source;
      if (view.kind === "running" || view.kind === "target")
        return {
          kind: "picture",
          address: view.target,
          work: view.kind === "running" ? view : undefined,
        };
      if (view.kind === "did-not-start" || (view.kind === "stopped" && view.start))
        return { kind: "picture", work: view };
      return {
        kind: "quiet",
        words:
          view.kind === "unavailable" ? WORK_PLACE_WORDS.unavailable : WORK_PLACE_WORDS.noPicture,
      };
    }
  }
}
