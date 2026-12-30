import { createElement } from "react";
import { NotificationOffer } from "./NotificationOffer";
import { renderToStaticMarkup } from "react-dom/server";
import { stateElement } from "~/design/mount";
import browsers from "~/design/browsers.flow";
import { expect, it } from "vite-plus/test";
import { known, fresh, unproved, only, question, pressed } from "~/design/browsers.fixtures";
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
  canOfferBell,
  browserNotices,
  browserRows,
  missingEnds,
  browserOutcome,
  takeOut,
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
  expect(missingEnds({ ...known, presses })).toHaveLength(0);
  expect(missingEnds({ ...only, presses }).map(([id]) => id)).toEqual([question.id]);
  const ending = pressed("ending");
  expect(missingEnds({ ...only, presses: new Map([[question.id, ending]]) })).toHaveLength(0);
  const again = { ...ending, unsure: true as const };
  expect(missingEnds({ ...only, presses: new Map([[question.id, again]]) })).toHaveLength(1);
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
    expect(browserOutcome(pressed(state), false, [])).toBeNull();
  expect(browserOutcome(pressed("ended"), false, [])).toMatchObject({
    title: "Safari on iPhone is signed out here",
    timeout: 0,
  });
  expect(browserOutcome(pressed("gone", "Already ended"), false, [])).toMatchObject({
    description: "Already ended",
  });
  expect(browserOutcome(pressed("confirmed"), false, ["Juno"])).toMatchObject({
    title: "Safari on iPhone can give Juno work",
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
it("BRUI-TAKEOUT: Taking out this browser asks first and signs out here only on an ended answer", async () => {
  const unregister = registerConfirmDialogHost();
  try {
    for (const yes of [false, true]) {
      const ended: string[] = [];
      const pending = takeOut(only.rows[0]!, true, async (id) => {
        ended.push(id);
      });
      expect(readConfirmDialogState()).toMatchObject({
        status: "confirming",
        ask: {
          title: "Take out this browser?",
          description:
            "You will be signed out here. It comes back as known when you sign in again.",
        },
      });
      expect(ended).toEqual([]);
      respondToConfirmDialog(yes);
      completeConfirmDialogClose();
      await pending;
      expect(ended).toEqual(yes ? ["laptop"] : []);
    }
    expect(browserOutcome(pressed("ended"), true, [])).toBe("signOut");
    expect(browserOutcome(pressed("unknown"), true, [])).toBeNull();
  } finally {
    unregister();
  }
});

// witness: apps/web/src/components/zerops/browsers/browserDisplay.ts | claims === "known" → claims !== "new"
it("BRUI-READER: Only a proved known browser can answer or take out, with the most recently used first", () => {
  const page = (id: string) => renderToStaticMarkup(stateElement(browsers, id));
  expect(page("known")).toContain("Not me");
  expect(page("known")).toContain("012 345");
  expect(page("new")).toContain("012 345");
  expect(page("only")).toContain("Take out");
  expect(page("failed")).toContain("Try again");
  expect(page("unproved")).not.toContain("Take out");
  expect(page("unproved")).not.toContain("Not me");
  expect(page("new")).not.toContain("Not me");
  expect(browserRows(known).map((row) => row.action)).toEqual(["compare", "take"]);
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
