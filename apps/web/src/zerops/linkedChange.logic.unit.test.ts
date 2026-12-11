import { expect, it } from "vite-plus/test";

import { asksOwnChangeRead } from "./linkedChange.logic";

// witness: apps/web/src/zerops/linkedChange.logic.ts | return !input.carried && (input.detail === "read" || input.failed); → return !input.carried;
it("CDS-CHANGEREAD: A change a conversation names is asked of HQ on its own only once its application's detail answered without it, so the changes that detail lists cost no read each", () => {
  expect(asksOwnChangeRead({ carried: false, detail: "reading", failed: false })).toBe(false);
  expect(asksOwnChangeRead({ carried: false, detail: "unread", failed: false })).toBe(false);
  expect(asksOwnChangeRead({ carried: true, detail: "read", failed: false })).toBe(false);
  expect(asksOwnChangeRead({ carried: false, detail: "read", failed: false })).toBe(true);
  expect(asksOwnChangeRead({ carried: false, detail: "reading", failed: true })).toBe(true);
});
