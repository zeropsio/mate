import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { needsYouFigure, needsYouList, type WaitingItem } from "~/zerops/waiting.logic";
import { browserNotifications } from "./ThreadNotificationCoordinator.logic";
import { NeedsYouBadge } from "./NeedsYouBadge";

let tree: ReactTestRenderer | undefined;
let badge = 0;
let tab: EventTarget;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const actFlag = "IS_REACT_ACT_ENVIRONMENT";
const originalAct = Object.getOwnPropertyDescriptor(globalThis, actFlag);

beforeEach(() => {
  tab = Object.assign(new EventTarget(), {
    desktopBridge: {
      setBadge(value: number) {
        badge = value;
      },
    },
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: tab });
  Object.defineProperty(globalThis, actFlag, { configurable: true, value: true });
});

function show(count: number | null, orgId = "a", reader = "1") {
  const element = createElement(NeedsYouBadge, { key: reader, orgId, count });
  act(() => {
    if (tree) tree.update(element);
    else tree = create(element);
  });
  return badge;
}

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  badge = 0;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
  if (originalAct) Object.defineProperty(globalThis, actFlag, originalAct);
  else Reflect.deleteProperty(globalThis, actFlag);
});

describe("C11.1", () => {
  // witness: apps/web/src/zerops/waiting.logic.ts | count: work.length + signIns.length, → count: work.length,
  it("RPB-PRESSES: Three pending presses including a sign-in show three without notifications", () => {
    const rows: WaitingItem[] = [
      {
        kind: "sign-in",
        key: "s",
        mate: {
          projectId: "p",
          name: "Mate",
          tint: "olive",
          shape: "hexagon",
          face: "needs",
          kind: "sign-in",
          signInNeed: "sign-in-again",
        },
      },
      { kind: "installation", key: "i", installationId: 1, unclear: true },
      { kind: "installation", key: "j", installationId: 2, unclear: true },
    ];
    expect(show(needsYouList(rows).count)).toBe(3);
  });
});

describe("C11.2", () => {
  // witness: apps/web/src/zerops/waiting.logic.ts | group.items.length < 2 → group.items.length < 4
  it("RPB-GROUPBADGE: Three changes freed by one press show one on the icon", () => {
    const rows = [1, 2, 3].map((number): WaitingItem => ({
      kind: "work",
      key: String(number),
      change: {
        groupId: "p",
        appName: "Project",
        repository: "repo",
        number,
        title: "Change",
        need: "reconnect",
      },
    }));
    expect(show(needsYouList(rows).count)).toBe(1);
  });
});

describe("C11.3", () => {
  // witness: apps/web/src/components/NeedsYouBadge.ts | if (count !== null) setNeedsYouBadge(count); → if (count !== null) setNeedsYouBadge(count); window.addEventListener("focus", () => setNeedsYouBadge(0));
  it("RPB-FOCUSBADGE: Clicking a notification and focusing the tab leave unanswered work counted", async () => {
    expect(show(1)).toBe(1);
    const shown = Promise.withResolvers<() => void>();
    const watch = browserNotifications(
      (_words, click) => {
        shown.resolve(click);
        return { close() {} };
      },
      () => tab.dispatchEvent(new Event("focus")),
      () => ({ getItem: () => null, setItem() {} }),
    );
    const mode = { desktop: true, alerts: true, foreground: false, push: false };
    watch([{ id: "question", name: "Phone", code: "123456" }], mode);
    try {
      const click = await shown.promise;
      click();
      expect(badge).toBe(1);
    } finally {
      watch([], mode);
    }
  });
});

describe("C11.4", () => {
  // witness: apps/web/src/components/NeedsYouBadge.ts | if (count !== null) → if (count)
  it("RPB-ANSWERBADGE: An answer on another device clears the last count", () => {
    expect(show(1)).toBe(1);
    expect(show(0)).toBe(0);
  });
});

describe("C11.5", () => {
  // witness: apps/web/src/components/NeedsYouBadge.ts | if (count !== null) setNeedsYouBadge(count); → setNeedsYouBadge(count ?? 0);
  it("RPB-KEPTBADGE: An interrupted reading retains the last count for this reader and organization", () => {
    expect(show(3)).toBe(3);
    expect(show(null)).toBe(3);
  });
});

describe("C11.6", () => {
  // witness: apps/web/src/components/NeedsYouBadge.ts | () => () => setNeedsYouBadge(0), [orgId] → () => () => setNeedsYouBadge(0), []
  it("RPB-LEAVEBADGE: Changing organization, changing reader and signing out clear the old count", () => {
    expect(show(3)).toBe(3);
    expect(show(null, "b")).toBe(0);
    expect(show(1, "b")).toBe(1);
    expect(show(null, "b", "2")).toBe(0);
    expect(show(3, "b", "2")).toBe(3);
    act(() => tree?.unmount());
    expect(badge).toBe(0);
  });
});

describe("C11.8", () => {
  // witness: apps/web/src/components/NeedsYouBadge.ts | context.fillText(figure, → context.fillText(count > 9 ? "9+" : figure,
  it("RPB-TABFIGURE: The tab's icon draws the menu's figure", () => {
    const drawn: string[] = [];
    const node = () => ({
      sizes: {},
      remove() {},
      getContext: () => ({
        beginPath() {},
        arc() {},
        fill() {},
        fillText: (figure: string) => drawn.push(figure),
      }),
      toDataURL: () => "data:,",
    });
    Reflect.deleteProperty(tab, "desktopBridge");
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { createElement: node, querySelector: () => null, head: { append() {} } },
    });
    try {
      show(10);
      show(100);
      expect(drawn).toEqual(["10", "99+"]);
      show(0);
    } finally {
      Reflect.deleteProperty(globalThis, "document");
    }
  });

  // witness: apps/web/src/zerops/waiting.logic.ts | count > 99 ? "99+" : String(count) → count > 9 ? "9+" : String(count)
  it("RPB-BADGEFIGURE: The tab and menu show two digits and cap larger counts at 99+", () => {
    expect([1, 3, 10, 99, 100].map(needsYouFigure)).toEqual(["1", "3", "10", "99", "99+"]);
  });
});
