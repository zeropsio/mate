import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { followPhoneKeyboard, keyboardInset } from "./phoneKeyboard";

describe("keyboardInset", () => {
  it("is what an iPhone's keyboard covers of the page", () => {
    expect(keyboardInset(844, 508, 1)).toBe(336);
  });

  it("is nothing where the page shrank for the keyboard, or only a browser bar moved", () => {
    expect(keyboardInset(508, 508, 1)).toBe(0);
    expect(keyboardInset(844, 760, 1)).toBe(0);
  });

  it("is nothing while the page is zoomed in", () => {
    expect(keyboardInset(844, 422, 2)).toBe(0);
  });
});

describe("followPhoneKeyboard", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A phone's page with a field in hand: what the page was told, and its two heights. */
  function phone() {
    const told: string[] = [];
    class Field {
      isContentEditable = false;
      matches = () => true;
      scrollIntoView = () => told.push("field in view");
    }
    const view = Object.assign(new EventTarget(), { height: 844, scale: 1, offsetTop: 0 });
    const page = {
      innerHeight: 844,
      innerWidth: 390,
      matchMedia: () => ({ matches: true }),
      scrollTo: () => undefined,
      scrollY: 0,
      visualViewport: view,
    };
    vi.stubGlobal("HTMLElement", Field);
    vi.stubGlobal("window", page);
    vi.stubGlobal(
      "document",
      Object.assign(new EventTarget(), {
        activeElement: new Field(),
        documentElement: {
          style: {
            removeProperty: () => told.push("keys gone"),
            setProperty: (_name: string, value: string) => told.push(`keys ${value}`),
          },
          toggleAttribute: () => undefined,
        },
      }),
    );
    followPhoneKeyboard();
    const heights = (innerHeight: number, seen: number) => {
      page.innerHeight = innerHeight;
      view.height = seen;
      view.dispatchEvent(new Event("resize"));
    };
    return { told, heights };
  }

  // witness: apps/web/src/lib/phoneKeyboard.ts | taken > before && typing → taken < before && typing
  it("MN-FIELDOVERKEYS: The field in hand is brought into view once its sheet ends over the keys; breaks: on an iPhone a field low in a sheet is typed into unseen.", () => {
    const { told, heights } = phone();
    heights(844, 508);
    heights(844, 844);
    expect(told).toEqual(["keys 336px", "field in view", "keys gone"]);
  });

  // witness: apps/web/src/lib/phoneKeyboard.ts | inset + (shrunk ? lost : 0) → inset
  it("MN-FIELDOVERKEYS-APP: The field in hand is brought into view where the page itself ended over the keys; breaks: in the iPhone app, which ends the page there, a field low in a sheet is typed into unseen.", () => {
    const { told, heights } = phone();
    heights(844, 844);
    heights(508, 508);
    heights(508, 508);
    heights(844, 844);
    expect(told).toEqual(["field in view"]);
  });
});
