import { expect, it } from "vite-plus/test";

import { dataPickerState } from "./dataPicker.logic.ts";

const DB = { hostname: "db" };
const STORAGE = { hostname: "storage" };

// witness: apps/web/src/components/zerops/dataPicker.logic.ts |     if (listingFailed !== undefined) return { kind: "failed", reason: listingFailed }; →     if (listingFailed === undefined) return { kind: "failed", reason: listingFailed };
it("MN-DATAFAIL: The Data place reads while the console has not listed its services, stands Zerops' own data services in for them, says it failed with the read's words once the listing's read fails, and says no database once the console listed none; breaks: a first listing that fails leaves Data reading forever", () => {
  const nothing = { unavailable: null, listingFailed: undefined, standIn: [] } as const;
  expect(dataPickerState({ ...nothing, listed: null })).toEqual({ kind: "reading" });
  expect(dataPickerState({ ...nothing, listed: null, standIn: [DB] })).toEqual({
    kind: "listed",
    rows: [DB],
  });
  expect(dataPickerState({ ...nothing, listed: null, listingFailed: "Timed out" })).toEqual({
    kind: "failed",
    reason: "Timed out",
  });
  expect(dataPickerState({ ...nothing, listed: null, unavailable: { reason: "Stopped" } })).toEqual(
    { kind: "failed", reason: "Stopped" },
  );
  expect(dataPickerState({ ...nothing, listed: [] })).toEqual({ kind: "none" });
  expect(dataPickerState({ ...nothing, listed: [DB, STORAGE] })).toEqual({
    kind: "listed",
    rows: [DB, STORAGE],
  });
});
