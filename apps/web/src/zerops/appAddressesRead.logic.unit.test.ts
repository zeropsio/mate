import { expect, it } from "vite-plus/test";

import { appAddressesRead, mateAddressesRead } from "./appAddressesRead.logic";

const application = { groupId: "app", groupRead: "known", detailReading: false } as const;
const conversation = (copies: "unread" | "reading" | "known" | undefined) => ({
  topologyRead: true,
  readsCopies: true,
  copies,
});

// witness: apps/web/src/zerops/appAddressesRead.logic.ts | return groupRead === "reading" || detailReading || copiesReading ? "reading" : "ready"; → return groupRead === "reading" || detailReading ? "reading" : "ready";
it("CDS16: A conversation's application addresses stay reading while its Mate's copies are unread, so a pooled Draft's address opened in its browser waits instead of being called foreign", () => {
  expect(appAddressesRead({ ...application, conversation: conversation(undefined) })).toBe(
    "reading",
  );
  expect(appAddressesRead({ ...application, conversation: conversation("reading") })).toBe(
    "reading",
  );
  expect(appAddressesRead({ ...application, conversation: conversation("known") })).toBe("ready");
});

// witness: apps/web/src/zerops/appAddressesRead.logic.ts |   return read === "ready" && unreadMates.has(mateProjectId) ? "reading" : read; →   return read;
it("CDS-MATE: A Mate's own addresses stay reading while its routes are unread, though the application's are known, so its page never says it has no public address before it knows; breaks: a Mate's settings say No public address yet for seconds, then show its address", () => {
  const unread = new Set(["lark"]);
  expect([
    mateAddressesRead("ready", unread, "lark"),
    mateAddressesRead("ready", unread, "wren"),
    mateAddressesRead("unavailable", unread, "lark"),
  ]).toEqual(["reading", "ready", "unavailable"]);
});
