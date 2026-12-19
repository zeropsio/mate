import { expect, it } from "vite-plus/test";

import { appAddressesRead } from "./appAddressesRead.logic";

const application = { groupId: "app", groupRead: "known", detailReading: false } as const;
const conversation = (copies: "unread" | "reading" | "known" | undefined) => ({
  topologyRead: true,
  routesRead: true,
  readsCopies: true,
  copies,
});

// witness: apps/web/src/zerops/appAddressesRead.logic.ts | return groupRead === "reading" || detailReading || mateReading ? "reading" : "ready"; → return groupRead === "reading" || detailReading ? "reading" : "ready";
it("CDS16: A conversation's application addresses stay reading while its Mate's copies are unread, so a pooled Draft's address opened in its browser waits instead of being called foreign", () => {
  expect(appAddressesRead({ ...application, conversation: conversation(undefined) })).toBe(
    "reading",
  );
  expect(appAddressesRead({ ...application, conversation: conversation("reading") })).toBe(
    "reading",
  );
  expect(appAddressesRead({ ...application, conversation: conversation("known") })).toBe("ready");
});

// witness: apps/web/src/zerops/appAddressesRead.logic.ts |     (!conversation.routesRead || → (false ||
it("CDS-ROUTES: A conversation's application addresses stay reading while its Mate's routes are unread, so the dev site its browser kept across a reload waits instead of being called ended; breaks: after a reload the side panel's Browser says nothing runs at the Draft it showed", () => {
  expect(
    appAddressesRead({
      ...application,
      conversation: { ...conversation("known"), routesRead: false },
    }),
  ).toBe("reading");
  expect(
    appAddressesRead({
      groupId: undefined,
      groupRead: "known",
      detailReading: false,
      conversation: { ...conversation("known"), readsCopies: false, routesRead: false },
    }),
  ).toBe("reading");
});
