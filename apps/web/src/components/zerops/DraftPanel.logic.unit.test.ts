import { expect, it } from "vite-plus/test";
import type { AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import {
  draftPane,
  draftPaneFace,
  draftPaneHandover,
  type DraftPaneState,
} from "./DraftPanel.logic.ts";

// witness: apps/web/src/components/zerops/DraftPanel.logic.ts | if (state.invalidated === true) return { kind: "ended" }; → if (false) return { kind: "ended" };
it("MN123: Opening a draft holds one request per act and shows only zcp's answer; an ended draft returns to availability instead of keeping its frame; breaks: a late answer shows an old copy or two openings overlap.", () => {
  const copy = { kind: "service", hostname: "appdev", branch: "feature" } as const;
  const idle: DraftPaneState = { kind: "idle" };
  const opening = draftPane(idle, { type: "mount", copy });
  expect(opening).toEqual({ kind: "opening", copy });
  expect(draftPane(opening, { type: "mount", copy })).toBe(opening);
  expect(draftPane(opening, { type: "reload", copy })).toBe(opening);
  expect(
    draftPane(opening, {
      type: "answer",
      answer: { status: "running", url: "https://draft.example" },
    }),
  ).toEqual({ kind: "showing", copy, url: "https://draft.example" });
  expect(
    draftPane(opening, { type: "answer", answer: { status: "failed", reason: "draft ended" } }),
  ).toEqual({ kind: "ended", copy });
  const failed = draftPane(opening, {
    type: "answer",
    answer: { status: "failed", reason: "no preview server is declared for this draft" },
  });
  expect(failed).toEqual({
    kind: "failed",
    copy,
    reason: "no preview server is declared for this draft",
  });
  expect(draftPane(failed, { type: "retry", copy })).toEqual({ kind: "opening", copy });
  const showing = draftPane(opening, {
    type: "answer",
    answer: { status: "running", url: "https://draft.example" },
  });
  expect(draftPane(showing, { type: "invalidate", inFlight: false })).toEqual({ kind: "ended" });
  expect(draftPane(opening, { type: "invalidate", inFlight: false })).toEqual({ kind: "ended" });
  const invalidated = draftPane(opening, { type: "invalidate", inFlight: true });
  expect(invalidated).toEqual({ kind: "opening", copy, invalidated: true });
  expect(draftPane(invalidated, { type: "invalidate", inFlight: false })).toBe(invalidated);
  expect(draftPane(invalidated, { type: "reload", copy })).toBe(invalidated);
  expect(
    draftPane(invalidated, {
      type: "answer",
      answer: { status: "running", url: "https://draft.example" },
    }),
  ).toEqual({ kind: "ended" });
});

// witness: apps/web/src/components/zerops/DraftPanel.logic.ts | look.kind === "accepted" && acceptedVersion !== undefined → look.kind === "dropped" && acceptedVersion !== undefined
it("MN199: A retained Draft pane opens its Accepted version for review and drops the old frame when the Draft ends; breaks: an accepted Draft's pane keeps its old frame and offers no Accepted version", () => {
  const state: DraftPaneState = {
    kind: "showing",
    copy: { kind: "service", hostname: "appdev", branch: "feature" },
    url: "https://draft.example",
  };
  expect(draftPaneFace({ kind: "accepted" }, state, "Wren", 3)).toMatchObject({
    frame: undefined,
    acceptedVersion: 3,
    reload: false,
  });
  expect(draftPaneFace({ kind: "accepted" }, state, "Wren").acceptedVersion).toBeUndefined();
  expect(draftPaneFace({ kind: "dropped" }, state, "Wren", 3).acceptedVersion).toBeUndefined();
});

// witness: apps/web/src/components/zerops/DraftPanel.logic.ts | if (look.kind !== "accepted") return undefined; → if (look.kind !== "dropped") return undefined;
it("MN134: An accepted Draft pane hands over to an offered Preview of its accepted version.", () => {
  const change = { mateProjectId: "wren", repo: "appdev", number: 8 };
  const preview: AppAddress = {
    key: "preview",
    host: "preview.example",
    url: "https://preview.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "wren", name: "Wren" },
    change: { repo: "appdev", number: 8, preview: { kind: "version", number: 3 } },
    answers: "serves",
    tab: "Preview · Wren v3",
    line: ["Preview", "Wren", "v3"],
    versionKey: undefined,
  };
  const version = { number: 3 };
  const accepted = { kind: "accepted" } as const;
  const copy = { kind: "service", hostname: "appdev", branch: "feature" } as const;
  expect(draftPaneHandover(accepted, [preview], change, version)?.tab).toBe("Preview · Wren v3");
  expect(
    draftPaneHandover(accepted, [{ ...preview, answers: "empty" }], change, version),
  ).toBeUndefined();
  expect(draftPaneHandover(accepted, [preview], change, { number: 2 })).toBeUndefined();
  expect(draftPaneHandover({ kind: "dropped" }, [preview], change, version)).toBeUndefined();
  expect(draftPaneHandover({ kind: "openable", copy }, [preview], change, version)).toBeUndefined();
});
