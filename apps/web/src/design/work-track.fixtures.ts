import type { MateHeaderReview } from "~/components/zerops/SidebarProjectReview.logic";
import type { WorkStop, WorkTrackView } from "~/components/zerops/workTrack/WorkTrack";

/** A made-up plant shop's places, and the latest change of its Mate, Wren. */
const CHANGE = "Offer pick-up at the greenhouse";
const DRAFT = { host: "draft-58.plantshop.example", url: "https://draft-58.plantshop.example" };
const PREVIEW = {
  host: "preview-58.plantshop.example",
  url: "https://preview-58.plantshop.example",
};
const STAGE = { host: "web-stage.plantshop.example", url: "https://web-stage.plantshop.example" };
const PRODUCTION = { host: "plantshop.example", url: "https://plantshop.example" };

const stop = (
  id: WorkStop["id"],
  at: WorkStop["at"],
  more: Pick<WorkStop, "note" | "address"> = {},
): WorkStop => ({
  id,
  name: { draft: "Draft", preview: "Preview", stage: "Stage", production: "Production" }[id],
  at,
  ...more,
});

export const WORK_TRACKS = {
  none: {
    where: "Nothing made yet",
    stops: [
      stop("draft", "ahead"),
      stop("preview", "ahead"),
      stop("stage", "ahead"),
      stop("production", "ahead"),
    ],
  },
  draft: {
    where: "Draft",
    change: CHANGE,
    stops: [
      stop("draft", "here", { note: "Building", address: DRAFT }),
      stop("preview", "ahead"),
      stop("stage", "ahead", { address: STAGE }),
      stop("production", "ahead", { address: PRODUCTION }),
    ],
  },
  preview: {
    where: "Preview",
    change: CHANGE,
    stops: [
      stop("draft", "passed"),
      stop("preview", "here", { note: "Ready to merge", address: PREVIEW }),
      stop("stage", "ahead", { address: STAGE }),
      stop("production", "ahead", { address: PRODUCTION }),
    ],
  },
  stage: {
    where: "On stage",
    change: CHANGE,
    stops: [
      stop("draft", "passed"),
      stop("preview", "passed"),
      stop("stage", "here", { note: "v0.4.2", address: STAGE }),
      stop("production", "ahead", { note: "v0.4.1", address: PRODUCTION }),
    ],
  },
  live: {
    where: "Live",
    change: CHANGE,
    stops: [
      stop("draft", "passed"),
      stop("preview", "passed"),
      stop("stage", "passed", { note: "v0.4.2", address: STAGE }),
      stop("production", "here", { note: "v0.4.2", address: PRODUCTION }),
    ],
  },
  noStage: {
    where: "Merged, not released yet",
    change: CHANGE,
    stops: [
      stop("draft", "passed"),
      stop("preview", "passed"),
      stop("stage", "none"),
      stop("production", "ahead", { note: "v0.4.1", address: PRODUCTION }),
    ],
  },
} satisfies Record<string, WorkTrackView>;

/** Wren's Review pill while its change waits on the person. */
export const WREN_REVIEW: MateHeaderReview = {
  rows: [],
  inventory: undefined,
  opensList: true,
  word: "Review",
  quiet: false,
  count: 1,
  label: "Review Wren's change",
};
