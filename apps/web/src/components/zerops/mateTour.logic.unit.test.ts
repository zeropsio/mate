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

  // witness: apps/web/src/components/zerops/mateTour.logic.ts | if (message.origin !== new URL(frame.url).origin) return null; → if (message.origin === "") return null;
  it("MN-TOURFRAME: The tour's dialog heeds ready and close only from the docs' page in its own frame; breaks: another site's page closes the dialog or passes for the running tour", () => {
    expect(tourWord(ready, frame)).toBe("ready");
    expect(tourWord({ ...ready, data: { mateTour: "close" } }, frame)).toBe("close");
    expect(tourWord({ ...ready, origin: "https://evil.example.com" }, frame)).toBeNull();
    expect(tourWord({ ...ready, source: {} }, frame)).toBeNull();
    expect(tourWord({ ...ready, source: null }, { ...frame, window: null })).toBeNull();
    expect(tourWord({ ...ready, data: "ready" }, frame)).toBeNull();
    expect(tourWord({ ...ready, data: { mateTour: "other" } }, frame)).toBeNull();
  });
});
