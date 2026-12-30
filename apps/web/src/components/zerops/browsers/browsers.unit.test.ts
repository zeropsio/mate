import { createElement } from "react";
import { BrowserList } from "./BrowserList";
import { NotificationOffer } from "./NotificationOffer";
import { renderToStaticMarkup } from "react-dom/server";
import { stateElement } from "~/design/mount";
import browsers from "~/design/browsers.flow";
import { expect, it } from "vite-plus/test";
import { known, fresh, unproved, only, empty, question, pressed } from "~/design/browsers.fixtures";
import { HERE } from "~/design/notification-settings.fixtures";
import { searchSettings } from "../../settings/settingsSearch";
import { SETTINGS_ROOMS } from "../../settings/settingsRooms";
import { toastDismissal } from "../../ui/toast.logic";
import {
  registerConfirmDialogHost,
  readConfirmDialogState,
  respondToConfirmDialog,
  completeConfirmDialogClose,
} from "~/confirmDialog";
import {
  askSignOut,
  canOfferBell,
  browserNotices,
  browserRows,
  missingEnds,
  browserOutcome,
  offersBell,
} from "./browserDisplay";

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | if (inSettings) → if (!inSettings)
it("BRUI-QUESTION: A question returns on remount until HQ drops it and appears only in the list while it is open", () => {
  for (const page of [known, { ...known }])
    expect(browserNotices(page, false, null).questions).toEqual([question]);
  expect(browserNotices(known, true, null).questions).toEqual([]);
  const waiting = renderToStaticMarkup(stateElement(browsers, "waiting"));
  expect(waiting).toContain("Signing out");
  expect(waiting.match(/disabled=""/g)).toHaveLength(2);
  const retry = renderToStaticMarkup(stateElement(browsers, "unknown"));
  expect(retry).toContain("Not me");
  expect(retry).not.toContain('disabled=""');
  const presses = new Map([[question.id, pressed("unknown")]]);
  expect(missingEnds({ ...known, presses }, false)).toHaveLength(0);
  expect(missingEnds({ ...only, presses }, false).map(([id]) => id)).toEqual([question.id]);
  const ending = pressed("ending");
  expect(missingEnds({ ...only, presses: new Map([[question.id, ending]]) }, false)).toHaveLength(
    0,
  );
  const again = { ...ending, unsure: true as const };
  expect(missingEnds({ ...only, presses: new Map([[question.id, again]]) }, false)).toHaveLength(1);
  expect(browserNotices({ ...known, questions: [] }, false, null).questions).toEqual([]);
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

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | own?.id === closed → closed !== null
it("BRUI-OWN: A closed code stays closed on remount for just that browser id", () => {
  expect(browserNotices(fresh, false, null).own).toEqual(fresh.own);
  expect(browserNotices({ ...fresh }, false, fresh.own.id).own).toBeNull();
  expect(browserNotices(fresh, false, "another").own).toEqual(fresh.own);
  expect(browserNotices(known, false, fresh.own.id).own).toBeNull();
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
    expect(browserNotices(reader, false, null).questions).toEqual([]);
  }
});

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | !closed && → closed &&
it("BRUI-OFFER: Only a connected computer offers a silent device notifications before dismissal and never asks permission on display", () => {
  let asked = false;
  const here = {
    ...HERE,
    onSet: () => {
      asked = true;
      return undefined;
    },
  };
  expect(canOfferBell([{ presence: "here" }], false)).toBe(true);
  expect(canOfferBell([], false)).toBe(false);
  expect(canOfferBell([{ presence: "away" }], false)).toBe(false);
  expect(canOfferBell([{ presence: "here" }], true)).toBe(false);
  expect(offersBell(here)).toBe(true);
  for (const change of [{ lone: false }, { on: true }, { blocked: "Blocked" }, { disabled: true }])
    expect(offersBell({ ...here, ...change })).toBe(false);
  const markup = renderToStaticMarkup(
    createElement(NotificationOffer, { here, close: () => {}, turnOn: () => here.onSet() }),
  );
  expect(markup).toContain("Turn on notifications");
  expect(asked).toBe(false);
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
