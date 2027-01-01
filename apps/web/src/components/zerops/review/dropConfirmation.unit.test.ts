import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { handOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import {
  CHANGE_SHEET_KIT,
  changeSheetKit,
  kitDrop,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { ChangeReviewView } from "./ZeropsChangeReview";

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.tsx | offeredDrop === undefined ? undefined : (confirmation ?? undefined) → confirmation ?? undefined
it("RV-DROPASKED: A review opened on Drop's question asks it only while what it shows offers Drop; breaks: a person looks at an old version and the question there closes the newer Draft and ends its task", () => {
  const { detail, sources } = changeSheetKit(
    CHANGE_SHEET_KIT.find(({ id }) => id === "B-rebuilding")!,
  );
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const asked = (...acts: Parameters<typeof handOffers>) =>
    renderToStaticMarkup(
      createElement(RouterContextProvider, {
        router,
        children: createElement(ChangeReviewView, {
          confirmsDrop: kitDrop(detail.change),
          detail: { ...detail, change: { ...detail.change, said: handOffers(...acts) } },
          sources,
          titleId: "title",
        }),
      }),
    ).includes("Drop it</button>");
  expect(asked("drop")).toBe(true);
  expect(asked("review")).toBe(false);
});
