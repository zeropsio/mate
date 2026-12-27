import { expect, it } from "vite-plus/test";

import { spokenPastTimestamp } from "../timestampFormat";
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

// witness: apps/web/src/zerops/mateNoticeVoice.ts |             case "failed": →             case "empty":
it("CDS-CONTAINERFAILED: A Mate whose container Zerops says failed is told so with its restart, never that it is stopped; breaks: a failed Mate reads stopped and offers a Start that Zerops refuses", () => {
  const voice = mateNoticeVoice({
    reachability: { kind: "container", container: { level: "inactive", status: "FAILED" } },
    conversationShown: false,
    mateName: "Wren",
    nowMs: 0,
    operates: true,
  });
  expect(voice.surface === "none" ? undefined : voice.headline).toBe("Wren's container failed.");
});

// witness: apps/web/src/timestampFormat.ts | day === "" || day === "yesterday" ? day : `on ${day}` → day
it("CDS-STOPPED-BY: A stopped Mate's notice names who stopped it and when, today by the clock alone and earlier by its day, and says only that it is stopped where nobody is named; breaks: the owner reads that their Mate is stopped and never who did it", () => {
  const nowMs = new Date(2026, 11, 26, 16, 0).getTime();
  const headline = (by: string | undefined, at = new Date(2026, 11, 26, 14, 14)) => {
    const voice = mateNoticeVoice({
      reachability: { kind: "container", container: { level: "inactive", status: "STOPPED" } },
      recovery: {
        standing: { kind: "unknown" },
        status: "STOPPED",
        process: undefined,
        stop: "stopped",
        stoppedBy:
          by === undefined
            ? undefined
            : {
                by,
                at: at.toISOString(),
                when: spokenPastTimestamp(at.toISOString(), "12-hour", nowMs),
              },
      },
      conversationShown: true,
      mateName: "Ana",
      nowMs,
      operates: true,
    });
    return voice.surface === "none" ? undefined : voice.headline;
  };
  expect(headline("Dispo")).toBe("Dispo stopped Ana at 2:14 PM.");
  expect(headline("you", new Date(2026, 11, 25, 9, 5))).toBe(
    "You stopped Ana yesterday at 9:05 AM.",
  );
  expect(headline("an access token", new Date(2026, 11, 17, 14, 14))).toBe(
    "An access token stopped Ana on Dec 17 at 2:14 PM.",
  );
  expect(headline("itself")).toBe("Ana stopped itself at 2:14 PM.");
  expect(headline(undefined)).toBe("Ana is stopped.");
});
