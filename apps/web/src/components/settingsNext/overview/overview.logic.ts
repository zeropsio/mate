import type { AddMateDoor } from "~/zerops/addMateDoor";

interface OverviewFacts {
  /** The place owner found a problem that can be asked about. */
  readonly failing: boolean;
  readonly releaseWaiting: boolean;
  readonly changeReady: boolean;
  readonly boardWaiting: number;
  /** Absent while the Mates list is still arriving. */
  readonly mateCount: number | undefined;
  readonly notLive: boolean;
}

interface OverviewViewer {
  readonly readOnly: boolean;
  readonly canAskFixer: boolean;
  readonly addMate: AddMateDoor;
  readonly canPutLive: boolean;
}

/** A higher-priority step keeps its place even when the viewer has no press for it. */
export function overviewNextStep(facts: OverviewFacts, viewer: OverviewViewer) {
  if (viewer.readOnly) return "none";
  if (facts.failing) return viewer.canAskFixer ? "failing" : "none";
  if (facts.releaseWaiting) return "release";
  if (facts.changeReady) return "ready";
  if (facts.boardWaiting > 0) return "board";
  if (facts.mateCount === 0) return viewer.addMate.kind === "offered" ? "add" : "none";
  if (facts.notLive && viewer.canPutLive) return "not-live";
  return "none";
}
