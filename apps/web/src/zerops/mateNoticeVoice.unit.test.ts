import { expect, it } from "vite-plus/test";

import { mateNoticeVoice } from "./mateNoticeVoice";

// witness: apps/web/src/zerops/mateNoticeVoice.ts | const lastKnown = surface === "banner" ? undefined : input.lastKnown; → const lastKnown = input.lastKnown;
it("CDS-CONVERSATION-NOTICE: A stopped Mate's notice over its conversation says it is stopped and how to start it, and only where no conversation is shown what it was last known to do; breaks: the banner repeats, cut short, the answer standing right above it", () => {
  const said = (conversationShown: boolean) => {
    const voice = mateNoticeVoice({
      reachability: { kind: "container", container: { level: "inactive", status: "STOPPED" } },
      recovery: {
        standing: { kind: "unknown" },
        status: "STOPPED",
        process: undefined,
        stop: "stopped",
      },
      lastKnown: "Last known 12:10 AM: Wren had no active work.",
      conversationShown,
      mateName: "Wren",
      nowMs: 0,
      operates: true,
    });
    return voice.surface === "none" ? undefined : voice.text;
  };
  expect(said(false)).toContain("Last known 12:10 AM");
  expect(said(true)).toMatch(/^Wren is stopped\./);
  expect(said(true)).not.toContain("Last known");
});
