import { expect, it } from "vite-plus/test";

import type { ZeropsOperation } from "./model/types.ts";
import { operationLineWords } from "./operations/phrases.ts";

const failedImport: ZeropsOperation = {
  key: "op:import",
  kind: "import",
  phase: "failed",
  anchorAt: "2026-12-09T10:00:00.000Z",
  settledAt: "2026-12-09T10:01:01.000Z",
  anchorActivityId: "import",
  turnId: "turn-1",
  subject: "appdev, appstage",
  kicker: "Import · appdev, appstage",
  voice: "Creating appdev, appstage.",
  voiceSource: "mate",
  statusWord: "Import failed",
  steps: [
    { id: "appdev", label: "appdev", state: "failed", stateLabel: "Failed" },
    { id: "appstage", label: "appstage", state: "done", stateLabel: "Done" },
  ],
  links: [],
  callIds: ["import"],
  target: { hostname: "appdev" },
  hasResult: true,
};

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | return failed ? `Import of ${services} failed` : `${statusWord} ${services}`; → return voice;
it("ZV587: A settled import's line says how it ended, a failed one that the import of its services failed, never the words it ran with; breaks: a failed import's card heads its running words beside its failure", () => {
  expect(operationLineWords(failedImport)).toBe("Import of appdev and appstage failed");
});
