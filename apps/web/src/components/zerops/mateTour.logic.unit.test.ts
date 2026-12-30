import { describe, expect, it } from "vite-plus/test";

import { advanceTour, tourWord } from "./mateTour.logic";

// witness: apps/web/src/components/zerops/mateTour.logic.ts | { ...state, phase: "slow" } → { attempt: state.attempt + 1, phase: "slow" }
it("MN-TOURLATE: The tour can start after the retry offer appears; breaks: a slow browser discards the player before it can answer", () => {
  const waiting = { attempt: 0, phase: "waiting" } as const;
  const slow = { attempt: 0, phase: "slow" } as const;
  const playing = { attempt: 0, phase: "ready" } as const;
  const retried = { attempt: 1, phase: "waiting" } as const;
  for (const [state, event, expected] of [
    [waiting, "timeout", slow],
    [waiting, "ready", playing],
    [waiting, "retry", retried],
    [slow, "timeout", slow],
    [slow, "ready", playing],
    [slow, "retry", retried],
    [playing, "timeout", playing],
    [playing, "ready", playing],
    [playing, "retry", retried],
  ] as const) {
    expect(advanceTour(state, event)).toEqual(expected);
  }
});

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
