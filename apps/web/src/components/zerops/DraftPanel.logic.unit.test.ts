import { expect, it } from "vite-plus/test";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { draftPaneHandover } from "./DraftPanel.logic.ts";

// witness: apps/web/src/components/zerops/DraftPanel.logic.ts | if (disposition !== "accepted") return undefined; → if (disposition !== "dropped") return undefined;
it("MN434: An accepted Draft pane hands over to an offered Preview of its accepted version.", () => {
  const change = { mateProjectId: "wren", repo: "appdev", number: 8 };
  const preview: AppAddress = {
    key: "preview",
    host: "preview.example",
    url: "https://preview.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "wren", name: "Wren" },
    change: { repo: "appdev", number: 8, preview: { kind: "version", number: 3 } },
    state: "live",
    answers: "serves",
    open: true,
    tab: "Preview · Wren v3",
    line: ["Preview", "Wren", "v3"],
    versionKey: undefined,
  };
  const version = { number: 3 };
  const accepted = "accepted";
  expect(draftPaneHandover(accepted, [preview], change, version)?.tab).toBe("Preview · Wren v3");
  expect(
    draftPaneHandover(accepted, [{ ...preview, answers: "empty", open: false }], change, version),
  ).toBeUndefined();
  expect(draftPaneHandover(accepted, [preview], change, { number: 2 })).toBeUndefined();
  expect(draftPaneHandover("dropped", [preview], change, version)).toBeUndefined();
  expect(draftPaneHandover("open", [preview], change, version)).toBeUndefined();
});
