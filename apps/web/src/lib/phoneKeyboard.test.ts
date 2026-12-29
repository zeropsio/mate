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

  // witness: apps/web/src/lib/phoneKeyboard.ts | inset > 0 && typesIn → inset < 0 && typesIn
  it("MN-FIELDOVERKEYS: The field in hand is brought into view once its sheet ends over the keys; breaks: on an iPhone a field low in a sheet is typed into unseen.", () => {
    const told: string[] = [];
    class Field {
      isContentEditable = false;
      matches = () => true;
      scrollIntoView = () => told.push("field in view");
    }
    const view = Object.assign(new EventTarget(), { height: 844, scale: 1, offsetTop: 0 });
    vi.stubGlobal("HTMLElement", Field);
    vi.stubGlobal("window", {
      innerHeight: 844,
      innerWidth: 390,
      matchMedia: () => ({ matches: true }),
      scrollTo: () => undefined,
      scrollY: 0,
      visualViewport: view,
    });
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
    view.height = 508;
    view.dispatchEvent(new Event("resize"));
    view.height = 844;
    view.dispatchEvent(new Event("resize"));
    expect(told).toEqual(["keys 336px", "field in view", "keys gone"]);
  });
});
