import { WORK_PLACE_WORDS, type AppAddress } from "@t3tools/client-runtime/zerops";

import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";

export type WorkPlaceChoice =
  | {
      readonly kind: "picture";
      readonly address?: AppAddress | undefined;
      readonly work?: WorkPreviewWindow["view"] | undefined;
    }
  | { readonly kind: "quiet"; readonly words?: string | undefined };

export function workPlace(view: WorkPreviewWindow["view"]): WorkPlaceChoice {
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
    words: view.kind === "unavailable" ? WORK_PLACE_WORDS.unavailable : WORK_PLACE_WORDS.noPicture,
  };
}
