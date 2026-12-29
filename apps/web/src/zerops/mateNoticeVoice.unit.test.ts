import {
  containerVerdict,
  initialContainer,
  initialEnvironment,
  selectReachability,
  transitionContainer,
  type ContainerEvent,
} from "@t3tools/client-runtime/zerops/environments";
import { expect, it } from "vite-plus/test";

import { spokenPastTimestamp } from "../timestampFormat";
import { mateNoticeVoice } from "./mateNoticeVoice";

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | ? change → ? (reachability?.kind === "container" ? reachability.container.level : change)
it("CDS-UPDATE-NOTICE: If the socket or HQ announces an update, the conversation banner and opening stage both say updating.", () => {
  const connected = { type: "LINK", connected: true } as const;
  const close = { type: "LINK", connected: false, mateClosed: "restart" } as const;
  const update = { type: "HQ", presence: "updating" } as const;
  const check = (word: string, ...events: ContainerEvent[]) => {
    let machine = initialContainer();
    let ms = 0;
    for (const event of events) {
      ms += 1;
      machine = transitionContainer(machine, event, {
        now: { wall: ms, mono: ms },
        watched: true,
      }).state;
    }
    const reachability = selectReachability(
      { ...initialEnvironment({ record: null }), container: containerVerdict(machine) },
      null,
    );
    for (const conversationShown of [true, false]) {
      const voice = mateNoticeVoice({
        reachability,
        conversationShown,
        nowMs: ms,
        mateName: "The Mate",
      });
      expect(voice).toMatchObject({
        surface: conversationShown ? "banner" : "stage",
        headline: expect.stringContaining(word),
      });
    }
  };
  check("updating", connected, { ...close, mateClosed: "update" });
  check("updating", update);
  check("updating", connected, close, update);
  check("updating", connected, update, close);
  check("restarting", connected, close);
});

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

// witness: apps/web/src/zerops/mateNoticeVoice.ts | if (reachability.sinceMs !== undefined) → if (false)
it("CDS-ACCESS-UNCHECKED: A page paused because Zerops or HQ gives no answer says who has been silent since when and that it comes back by itself, with nothing to press, on the stage and over an open conversation; breaks: a silent Zerops reads as the Mate reconnecting in 8 s", () => {
  const sinceMs = new Date(2026, 11, 27, 14, 5).getTime();
  for (const conversationShown of [false, true]) {
    for (const [by, name] of [
      ["zerops", "Zerops hasn't"],
      ["hq", "Mate's servers haven't"],
    ] as const) {
      const voice = mateNoticeVoice({
        reachability: { kind: "unanswered", by, sinceMs },
        conversationShown,
        mateName: "Wren",
        nowMs: new Date(2026, 11, 27, 14, 20).getTime(),
        timestampFormat: "24-hour",
      });
      expect(voice).toMatchObject({
        surface: conversationShown ? "banner" : "stage",
        headline: `${name} answered since 14:05, so your access can't be checked.`,
        secondary: "This page comes back by itself.",
        actions: [],
      });
    }
  }
});

// witness: apps/web/src/zerops/mateNoticeVoice.ts |   if (surface === "banner" && leavesQuietly(reachability)) { →   if (surface === "banner" && reachability.kind !== "address-unreachable" && leavesQuietly(reachability)) {
it("CDS-ADDRESS-SILENT: Over an open conversation a running Mate whose address stops answering is only reconnecting, beside its name, with what to check behind it, and where none is open the page says so with both ways on; breaks: a phone on a weak signal is told over the composer to repair the Mate's public access", () => {
  const voice = (conversationShown: boolean, linkHeld: boolean, linkSlow: boolean) =>
    mateNoticeVoice({
      reachability: { kind: "address-unreachable" },
      conversationShown,
      linkHeld,
      linkSlow,
      mateName: "Wren",
      nowMs: 0,
      operates: true,
    });
  const connectionFirst = expect.stringContaining("check your connection first");
  expect(voice(true, false, false)).toEqual({ surface: "none" });
  expect(voice(true, true, false)).toMatchObject({
    surface: "header",
    headline: "Reconnecting to Wren…",
    details: connectionFirst,
    actions: [],
  });
  expect(voice(true, true, true)).toMatchObject({ surface: "header", actions: ["try-now"] });
  expect(voice(false, true, true)).toMatchObject({
    surface: "stage",
    headline: "This browser can't reach Wren.",
    secondary: connectionFirst,
    actions: ["try-now", "open-in-zerops"],
  });
});
