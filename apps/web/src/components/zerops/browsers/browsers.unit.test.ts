import { createElement } from "react";
import { BrowserList } from "./BrowserList";
import { renderToStaticMarkup } from "react-dom/server";
import { stateElement } from "~/design/mount";
import browsers from "~/design/browsers.flow";
import { expect, it } from "vite-plus/test";
import { known, fresh, unproved, only, empty, question, pressed } from "~/design/browsers.fixtures";
import { searchSettings } from "../../settings/settingsSearch";
import { SETTINGS_ROOMS } from "../../settings/settingsRooms";
import { toastDismissal } from "../../ui/toast.logic";
import {
  registerConfirmDialogHost,
  readConfirmDialogState,
  respondToConfirmDialog,
  completeConfirmDialogClose,
} from "~/confirmDialog";
import { askSignOut, browserRows, missingEnds, browserOutcome } from "./browserDisplay";

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | row.known || questions.some((q) => q.id === id) → row.known
it("BRUI-QUESTION: A question stands in the list alone; outside it only its sign-out without an answer is told", () => {
  const waiting = renderToStaticMarkup(stateElement(browsers, "waiting"));
  expect(waiting).toContain("Signing out");
  expect(waiting.match(/disabled=""/g)).toHaveLength(2);
  const retry = renderToStaticMarkup(stateElement(browsers, "unknown"));
  expect(retry).toContain("Not me");
  expect(retry).not.toContain('disabled=""');
  expect(missingEnds(known, false)).toEqual([]);
  const of = (press: ReturnType<typeof pressed>) => new Map([[question.id, press]]);
  const unknown = { ...known, presses: of(pressed("unknown")) };
  expect(missingEnds(unknown, false).map(([id]) => id)).toEqual([question.id]);
  expect(missingEnds(unknown, true)).toEqual([]);
  const ending = pressed("ending");
  expect(missingEnds({ ...known, presses: of(ending) }, false)).toEqual([]);
  expect(missingEnds({ ...known, presses: of({ ...ending, unsure: true }) }, false)).toHaveLength(
    1,
  );
});

// witness: apps/web/src/components/ui/toast.logic.ts | if (standing) → if (!standing)
it("BRUI-STANDING: Only a standing notice refuses Escape, swipe and the close button", () => {
  for (const standing of [true, false]) {
    const policy = toastDismissal(standing, ["up"]);
    let stopped = false;
    policy.onKeyDownCapture?.({
      key: "Escape",
      stopPropagation: () => {
        stopped = true;
      },
    });
    expect([policy.close, policy.swipeDirection, stopped]).toEqual([
      !standing,
      standing ? [] : ["up"],
      standing,
    ]);
  }
});

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | case "ended": → case "unknown": case "ended":
it("BRUI-ENDED: Not me reports sign-out only after HQ confirms it", () => {
  for (const state of ["ending", "unknown", "refused"] as const)
    expect(browserOutcome(pressed(state))).toBeNull();
  expect(browserOutcome(pressed("ended"))).toMatchObject({
    title: "Safari on iPhone is signed out",
    timeout: 0,
  });
  expect(browserOutcome(pressed("gone", "Already ended"))).toMatchObject({
    description: "Already ended",
  });
  expect(browserOutcome(pressed("confirmed"))).toMatchObject({
    title: "Safari on iPhone is confirmed as yours",
  });
});

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | if (!accepted) return; → if (accepted) return;
it("BRUI-SIGNOUT: Signing out this browser asks first and signs out here only on an ended answer", async () => {
  const unregister = registerConfirmDialogHost();
  try {
    for (const yes of [false, true]) {
      const ended: string[] = [];
      const pending = askSignOut(only.rows[0]!, async (id) => {
        ended.push(id);
      });
      expect(readConfirmDialogState()).toMatchObject({
        status: "confirming",
        ask: {
          title: "Sign out this browser?",
          description: "You'll need to sign in again here.",
        },
      });
      expect(ended).toEqual([]);
      respondToConfirmDialog(yes);
      completeConfirmDialogClose();
      await pending;
      expect(ended).toEqual(yes ? ["laptop"] : []);
    }
    expect(browserOutcome({ ...pressed("ended"), own: true })).toBe("signOut");
    expect(browserOutcome({ ...pressed("unknown"), own: true })).toBeNull();
  } finally {
    unregister();
  }
});

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | claims === "known" → claims !== "new"
it("BRUI-READER: Only a proved known browser can answer or sign out, with the most recently used first", () => {
  const page = (id: string) => renderToStaticMarkup(stateElement(browsers, id));
  expect(page("known")).toContain("Not me");
  expect(page("known")).toContain("012 345");
  expect(page("new")).toContain("012 345");
  expect(page("only")).toContain("Sign out");
  expect(page("failed")).toContain("Try again");
  expect(page("unproved")).not.toContain("Sign out");
  expect(page("unproved")).not.toContain("Not me");
  expect(page("new")).not.toContain("Not me");
  expect(browserRows(known).map((row) => row.action)).toEqual(["compare", "signOut"]);
  for (const reader of [fresh, unproved]) {
    expect(browserRows(reader).map((row) => row.action)).toEqual([null, null]);
  }
});

// witness: apps/web/src/components/settings/settingsSearch.ts | "/settings/browsers": "Browsers" → "/settings/browsers": "Devices"
it("BRUI-SETTINGS: Browsers follows Notifications in You and can be found by search", () => {
  expect(searchSettings("Browsers")[0]?.to).toBe("/settings/browsers");
  const pages = SETTINGS_ROOMS.you;
  expect(pages[pages.findIndex((p) => p.to === "/settings/notifications") + 1]).toMatchObject({
    label: "Browsers",
    to: "/settings/browsers",
  });
});

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | !inSettings || → false ||
it("BRUI-RETRY: A known browser keeps its unanswered sign-out notice outside Settings and offers sign-out on its row inside", () => {
  const presses = new Map([[question.id, pressed("unknown")]]);
  const page = {
    ...known,
    questions: [],
    rows: known.rows.map((row) => ({ ...row, known: true })),
    presses,
  };
  expect(missingEnds(page, false).map(([id]) => id)).toEqual([question.id]);
  expect(missingEnds(page, true)).toHaveLength(0);
  expect(missingEnds({ ...page, claims: "unread" }, true)).toHaveLength(1);
});

// witness: apps/web/src/components/zerops/browsers/BrowserList.tsx | !page.empty → page.empty
it("BRUI-EMPTY: A completed empty browser list explains the missing browser without offering a retry", () => {
  const markup = renderToStaticMarkup(stateElement(browsers, "empty"));
  expect(markup).not.toContain("Try again");
  expect(markup).toContain("recognize this browser");
  for (const page of [
    { ...unproved, rows: [] },
    { ...empty, failure: "Offline" },
  ]) {
    const failed = renderToStaticMarkup(createElement(BrowserList, { page, windowOnly: false }));
    expect(failed).toContain("Try again");
  }
});
