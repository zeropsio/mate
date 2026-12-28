import { describe, expect, it } from "vite-plus/test";

import { keyboardInset } from "./phoneKeyboard";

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
