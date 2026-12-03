import { expect, it } from "vite-plus/test";

import { releaseStepBar } from "./mergedStep.logic";

// witness: apps/web/src/components/zerops/work/mergedStep.logic.ts | primary.enabled && primary.busy !== true → primary.busy !== true
it("WK58: The release bar uses the review's own submit and keeps it disabled until the reviewed plan allows release", () => {
  const submit = () => {};
  const offer = {
    outcome: "offered",
    state: "Production runs v0.1.3",
    ask: undefined,
  } as const;
  const press = { label: "Release v0.2.0", onPress: submit, safe: false };

  const waiting = releaseStepBar({ ...offer, primary: { ...press, enabled: false } });
  const ready = releaseStepBar({ ...offer, primary: { ...press, enabled: true } });

  expect(waiting.primary?.intent).toBeNull();
  expect(ready.primary?.intent).toEqual({ kind: "press", action: submit });
});
