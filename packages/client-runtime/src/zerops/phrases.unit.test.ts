import { expect, it } from "vite-plus/test";

import type { ZeropsOperation } from "./model/types.ts";
import { browserCheckCaption, operationLineWords } from "./operations/phrases.ts";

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

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | : `Import of ${services} ${short}`; → : voice;
it("ZV587: A settled import's line says how it ended, a failed one that the import of its services failed, never the words it ran with; breaks: a failed import's card heads its running words beside its failure", () => {
  expect(operationLineWords(failedImport)).toBe("Import of appdev and appstage failed");
});

// witness: packages/client-runtime/src/zerops/operations/phrases.ts |         ? "unconfirmed" →         ? undefined
it('ZV-UNREADEND: A call whose end nobody read is named first and then as unconfirmed, whatever its kind; breaks: a card heads "Unconfirmed db and cache", as if that were done to them', () => {
  const line = (operation: Partial<ZeropsOperation>) =>
    operationLineWords({
      ...failedImport,
      phase: "uncertain",
      statusWord: "Unconfirmed",
      ...operation,
    });
  expect(line({})).toBe("Import of appdev and appstage unconfirmed");
  expect(line({ kind: "deploy", batch: true })).toBe("Deploy to appdev, appstage unconfirmed");
  expect(line({ kind: "deploy", subject: "appdev" })).toBe("Deploy to appdev unconfirmed");
  expect(line({ kind: "subdomain", subject: "appdev" })).toBe(
    "The subdomain of appdev unconfirmed",
  );
  expect(line({ kind: "scale", subject: "appdev" })).toBe("appdev: unconfirmed");
});

// witness: packages/client-runtime/src/zerops/operations/phrases.ts |   return HEX_ID.test(segment) || MIXED_ID.test(segment) ? "…" : segment; →   return segment;
it("ZV-PAGEID: A checked page is named by its path without the opaque ids in it, a UUID or a platform id, while a page's own words stay; breaks: a picture's tooltip reads \"/service-stack/Xq7Lm2Pz9Rt4Vb8Nc1Kd5w in the browser\"", () => {
  const caption = (subject: string) =>
    browserCheckCaption({ ...failedImport, kind: "browser", subject });
  expect(caption("https://app.example.io/service-stack/Xq7Lm2Pz9Rt4Vb8Nc1Kd5w/overview")).toBe(
    "/service-stack/…/overview",
  );
  expect(caption("https://app.example.io/0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0")).toBe("/…");
  expect(caption("https://shop.example.app/blog/my-first-post-2024")).toBe(
    "/blog/my-first-post-2024",
  );
  expect(caption("https://shop.example.app/")).toBe("/");
});

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | if (operation.phase !== "done") return `Standing ${subject} up ${statusWord.toLowerCase()}`; → if (operation.phase === "failed") return voice;
it("ZV-LINE-CUT: A check or a stand-up cut off before its end says so, never the end it did not reach; breaks: a stand-up the person stopped reads Stood development up", () => {
  const cut = (kind: "standup" | "verify", subject: string) =>
    operationLineWords({
      ...failedImport,
      kind,
      phase: "stopped",
      statusWord: "Stopped",
      subject,
      steps: [],
    });
  expect(cut("standup", "development")).toBe("Standing development up stopped");
  expect(cut("verify", "app")).toBe("app: stopped");
  expect(cut("verify", "all services")).toBe("Checks stopped");
});
