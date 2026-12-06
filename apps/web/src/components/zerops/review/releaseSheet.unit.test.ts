import { expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { rollbackCommitFacts } from "../../../design/rollback.fixtures";
import { RollbackReviewView } from "./ZeropsReleaseReview.tsx";

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | meta={model.meta} → meta={<>{model.meta} {props.where[0]?.line}</>}
it("RV23: A rollback sheet puts the target commits under Where so its production header names only what is running", () => {
  const empty = { state: "known", rows: [], count: 0, atLeast: false } as const;
  const view = createElement(RollbackReviewView, {
    ...rollbackCommitFacts,
    leaving: empty,
    comingBack: empty,
    nextTag: "v0.1.58",
    name: "Beviro",
    untold: [],
    permission: { allowed: true },
    press: { kind: "idle" },
    outcome: { kind: "offered" },
    now: 0,
    onClose: () => {},
    onRollBack: () => {},
  });
  const markup = renderToStaticMarkup(view);
  const end = markup.indexOf("</header>");
  const header = markup.slice(0, end);
  const body = markup.slice(end);
  expect(header).toContain("v0.1.57");
  expect(header).not.toContain("7e1c0d2");
  expect(body).toContain("7e1c0d2");
});
