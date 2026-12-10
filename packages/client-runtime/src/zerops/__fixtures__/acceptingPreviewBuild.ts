import type { HqChange } from "@t3tools/shared/hqChanges";

// The first step follows the Preview report seen on 2026-12-01 at 19:53:27 and the
// step in stoppedAcceptBuild. The build identity belongs to the local standing fixture.
export const acceptingPreviewBuild = {
  id: "preview-1",
  number: 1,
  repos: [{ repo: "web", head: "a".repeat(40) }],
  origin: "accept",
  state: "building",
  steps: [{ part: "appstage", phase: "build", state: "started" }],
  at: "2026-01-15T08:15:00.000Z",
} as const satisfies NonNullable<HqChange["previewBuild"]>;
