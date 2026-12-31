import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { CardBody, CardRow } from "./projects/ProjectCards";

/** Every geometry read and scroll write a card's element took, in order. */
let touched: Array<string> = [];
let notices: Array<() => void> = [];
/** What the observers watch now, and what waits for the next frame. */
let watched: Array<unknown> = [];
let frames: Array<() => void> = [];

class NoticedResizeObserver {
  readonly #notice: () => void;
  constructor(notice: () => void) {
    this.#notice = notice;
  }
  observe(element: unknown) {
    notices.push(this.#notice);
    watched.push(element);
  }
  disconnect() {
    watched = [];
  }
}

function measuredElement(size: { scrollHeight: number; clientHeight: number }) {
  const read =
    <T>(name: string, value: T) =>
    () => {
      touched.push(name);
      return value;
    };
  return {
    dataset: {} as Record<string, string>,
    children: [],
    parentElement: null,
    style: { setProperty: () => touched.push("style") },
    addEventListener: () => {},
    removeEventListener: () => {},
    get scrollTop() {
      return read("scrollTop", 0)();
    },
    get scrollHeight() {
      return read("scrollHeight", size.scrollHeight)();
    },
    get clientHeight() {
      return read("clientHeight", size.clientHeight)();
    },
    get scrollWidth() {
      return read("scrollWidth", 1200)();
    },
    get clientWidth() {
      return read("clientWidth", 400)();
    },
    get scrollLeft() {
      return read("scrollLeft", 0)();
    },
    set scrollLeft(_value: number) {
      touched.push("scrollLeft=");
    },
    get offsetHeight() {
      return read("offsetHeight", 300)();
    },
    getBoundingClientRect: () => {
      touched.push("rect");
      return { top: 100 };
    },
  };
}

const globals = globalThis as Record<string, unknown>;
const kept = {
  ResizeObserver: globals.ResizeObserver,
  window: globals.window,
  document: globals.document,
  requestAnimationFrame: globals.requestAnimationFrame,
  cancelAnimationFrame: globals.cancelAnimationFrame,
};

beforeEach(() => {
  touched = [];
  notices = [];
  watched = [];
  frames = [];
  globals.requestAnimationFrame = (frame: () => void) => frames.push(frame);
  globals.cancelAnimationFrame = () => {};
  globals.ResizeObserver = NoticedResizeObserver;
  globals.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    innerHeight: 800,
    scrollY: 0,
  };
  globals.document = { documentElement: { scrollHeight: 800 } };
});

afterEach(() => {
  Object.assign(globals, kept);
});

function mount(node: Parameters<typeof create>[0], element: object): ReactTestRenderer {
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(node, { createNodeMock: () => element });
  });
  return renderer!;
}

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | if (observer === null) mark(); → mark();
it("MN-CARDBODYNOTICE: A card body reads its size on the observer's first notice, never in the pass that drew it; breaks: each card mounted forces a layout of its own while the overview's reads arrive.", () => {
  const element = measuredElement({ scrollHeight: 900, clientHeight: 400 });
  mount(createElement(CardBody, { children: null }), element);
  expect(touched).toEqual([]);
  for (const notice of notices) notice();
  expect(element.dataset.more).toBe("");
});

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | else observer = new ResizeObserver(settle); → else { observer = new ResizeObserver(settle); settle(); }
it("MN-CARDROWNOTICE: A row of cards is measured and set back to its first card on the observer's first notice; breaks: every pass that draws cards forces a layout before the frame's own.", () => {
  const element = measuredElement({ scrollHeight: 300, clientHeight: 300 });
  mount(createElement(CardRow, { contentsKey: "a,b", children: null }), element);
  expect(touched).toEqual([]);
  act(() => notices[0]?.());
  expect(touched[0]).toBe("scrollLeft=");
  expect(touched).toContain("scrollWidth");
  expect(touched).toContain("style");
});

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | observer.disconnect(); // until the next frame → void 0;
it("MN-CARDROWQUIET: A row that sets its own height is watched again from the next frame, with the boxes around it; breaks: every load of the overview reports a ResizeObserver loop error.", () => {
  const page = { parentElement: null };
  const element = { ...measuredElement({ scrollHeight: 300, clientHeight: 300 }) };
  Object.assign(element, { parentElement: page });
  Object.assign(globals, { getComputedStyle: () => ({ overflowY: "visible" }) });
  mount(createElement(CardRow, { contentsKey: "a,b", children: null }), element);
  const notice = notices[0];
  act(() => notice?.());
  expect(watched).toEqual([]);
  for (const frame of frames.splice(0)) frame();
  expect(watched).toEqual([element, page]);
  // The same height again: nothing to wait for.
  act(() => notice?.());
  expect(watched).toEqual([element, page]);
  expect(frames).toEqual([]);
});

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | const start = startsAt(); → const start = undefined;
it("MN-CARDROWLANDING: A row whose address names a card starts at that card on the observer's first notice; breaks: a pressed release request opens the overview at another project's card.", () => {
  const element = measuredElement({ scrollHeight: 300, clientHeight: 300 });
  const document = globals.document as Record<string, unknown>;
  document.getElementById = (id: string) => ({
    scrollIntoView: () => touched.push(`into view: ${id}`),
  });
  mount(
    createElement(CardRow, { contentsKey: "a,b", children: null, startsAt: () => "card-b" }),
    element,
  );
  act(() => notices[0]?.());
  expect(touched[0]).toBe("into view: card-b");
  expect(touched).not.toContain("scrollLeft=");
});

/** A mounted row whose own scrolls and whose page's gestures the test sends by hand. */
function heldRow() {
  const heard = new Map<string, () => void>();
  const addEventListener = (name: string, listener: () => void) => heard.set(name, listener);
  const element = {
    ...measuredElement({ scrollHeight: 300, clientHeight: 300 }),
    addEventListener,
    scrollLeft: 0,
  };
  Object.assign(globals.window as object, { addEventListener });
  mount(createElement(CardRow, { contentsKey: "a,b", children: null }), element);
  act(() => notices[0]?.());
  return {
    element,
    /** The browser moves the row by itself, as Safari does when cards land before the one it snapped to. */
    moved: (left: number) => {
      element.scrollLeft = left;
      act(() => heard.get("scroll")?.());
    },
    press: () => act(() => heard.get("pointerdown")?.()),
  };
}

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | addEventListener("scroll", scrolled → addEventListener("scroll", measure
it("MN-CARDROWHELD: A row the browser moves right after its cards landed goes back to its first card; breaks: on an iPhone the overview opens at its third project after a change of organization.", () => {
  const row = heldRow();
  row.moved(792);
  expect(row.element.scrollLeft).toBe(0);
});

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | window.addEventListener(intent, release, { passive: true, capture: true }); → void 0;
it("MN-CARDROWRELEASED: A row a person moves right after its cards landed stays where they moved it; breaks: a swipe between projects jumps back to the first one.", () => {
  const row = heldRow();
  row.press();
  row.moved(396);
  expect(row.element.scrollLeft).toBe(396);
});
