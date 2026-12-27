import { describe, expect, it } from "vite-plus/test";

import { tourWord } from "./mateTour.logic";

describe("tourWord", () => {
  const window = {};
  const frame = { url: "https://docs.example.com/mate/tour?docusaurus-theme=dark", window };
  const ready = {
    origin: "https://docs.example.com",
    source: window,
    data: { mateTour: "ready" },
  };

  it("T1: hears the tour's own page and nobody else", () => {
    expect(tourWord(ready, frame)).toBe("ready");
    expect(tourWord({ ...ready, data: { mateTour: "close" } }, frame)).toBe("close");
    expect(tourWord({ ...ready, origin: "https://evil.example.com" }, frame)).toBeNull();
    expect(tourWord({ ...ready, source: {} }, frame)).toBeNull();
    expect(tourWord({ ...ready, source: null }, { ...frame, window: null })).toBeNull();
    expect(tourWord({ ...ready, data: "ready" }, frame)).toBeNull();
    expect(tourWord({ ...ready, data: { mateTour: "other" } }, frame)).toBeNull();
  });
});
