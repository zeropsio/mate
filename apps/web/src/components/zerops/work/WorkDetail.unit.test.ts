import { changeReviewActions } from "@t3tools/client-runtime/zerops";
import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { expect, it } from "vite-plus/test";

import { mergedWorkArrival, workTabAfterPress } from "./work.logic";

const [draft, checked] = overviewStandingLiterals.author;
const head = "d".repeat(40);
const ready = {
  ...draft,
  ...standingLiterals.readyAcceptFirst,
  head,
  revision: { head, text: "described", state: "ready" },
} as const;

// witness: apps/web/src/components/zerops/work/work.logic.ts | accepted.text !== write.expectedText → false
it("WK35: An acknowledged Accept follows the described revision into Checked", () => {
  const action = changeReviewActions(ready, changeReviewLook(ready, undefined)).find(
    (action) => action.press === "accept",
  );
  expect(action?.press).toBe("accept");
  if (action?.press !== "accept" || action.write.kind !== "accept-revision") {
    throw new Error("The Draft fixture must offer a pinned Accept");
  }
  const acceptedVersion = { ...checked.acceptedVersion, head: action.write.expectedHead };
  const accepted = {
    ...checked,
    appId: ready.appId,
    repo: ready.repo,
    number: ready.number,
    acceptedVersion: { ...acceptedVersion, text: action.write.expectedText },
  };

  expect(workTabAfterPress(undefined, accepted, "draft")).toBeUndefined();
  expect(workTabAfterPress(action, accepted, "draft")).toBe("preview");
  expect(
    workTabAfterPress(
      action,
      { ...accepted, acceptedVersion: { ...acceptedVersion, text: "a different description" } },
      "draft",
    ),
  ).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | repo === work.repository && number === work.number → number === work.number
it("WK67: An acknowledged merge follows into Merged only when the release offer holds that work", () => {
  const work = { repository: "web", number: 12 };
  const unrelated = { repo: "api", number: 12, title: "Change API response" };
  expect(mergedWorkArrival(work, { state: "pending" })).toBe("waiting");
  expect(mergedWorkArrival(work, { state: "known", changes: [unrelated] })).toBe("omitted");
  expect(
    mergedWorkArrival(work, {
      state: "known",
      changes: [unrelated, { repo: "web", number: 12, title: "Show API response" }],
    }),
  ).toBe("offered");
});
