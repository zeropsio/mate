import { expect, it } from "vite-plus/test";

import { appAddressesRead } from "./appAddressesRead.logic";

const application = { groupId: "app", groupRead: "known", detailReading: false } as const;
const conversation = (copies: "unread" | "reading" | "known" | undefined) => ({
  topologyRead: true,
  readsCopies: true,
  copies,
});

// witness: apps/web/src/zerops/appAddressesRead.logic.ts | return groupRead === "reading" || detailReading || copiesReading ? "reading" : "ready"; → return groupRead === "reading" || detailReading ? "reading" : "ready";
it("CDS+1: A conversation's application addresses stay reading while its Mate's copies are unread, so a pooled Draft's address opened in its browser waits instead of being called foreign", () => {
  expect(appAddressesRead({ ...application, conversation: conversation(undefined) })).toBe(
    "reading",
  );
  expect(appAddressesRead({ ...application, conversation: conversation("reading") })).toBe(
    "reading",
  );
  expect(appAddressesRead({ ...application, conversation: conversation("known") })).toBe("ready");
});
