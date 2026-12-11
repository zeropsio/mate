import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import { changeSites, type ChangePart } from "./changeSites.ts";
import status from "./fixtures/zcp/status.runs.json" with { type: "json" };

const recorded = Schema.decodeUnknownSync(Schema.Array(HqRun))(status.runs);
/** A person's Mate value names the open change a dev copy holds (HQ's protocol, Runs). */
const devCopy = Schema.decodeUnknownSync(HqRun)({
  slot: "dev",
  repo: "app",
  part: "webstage",
  host: "webpool-3",
  change: 15,
  commit: null,
  address: "https://webpool-1df2-4003.prg1.zerops.app",
  state: "asleep",
});
const runs = [...recorded, devCopy];
const change = { appId: "shop", mateProjectId: "mate", number: 15, acceptedVersion: { number: 1 } };
const offering = (open: "dev" | "preview" | null) =>
  open === null
    ? null
    : { slot: open, address: "https://x.example.test", state: "running" as const };
const shown = (open?: "dev" | "preview" | null) => {
  const sites = changeSites(
    runs,
    open === undefined ? change : { ...change, open: offering(open) },
  );
  const drawn = (parts: ReadonlyArray<ChangePart>) =>
    parts.map((part) => [part.name, part.mark, part.address?.host]);
  return sites === undefined ? undefined : [drawn(sites.changed), drawn(sites.unchanged)];
};

// witness: packages/client-runtime/src/zerops/changeSites.ts | (run.role === "caller" ? unchanged : changed) → changed
it("ZV-TRYPARTS: A change lists the parts it runs on from its Mate's runs report, in the place HQ's open offers, the parts it changed apart from those that run as on main beside them, and none where HQ offers no address; breaks: an accepted change's card offers its Draft's copy, a part as on main reads as the change, or a merged change offers its deleted preview", () => {
  expect(shown("preview")).toEqual([
    [["api", "running", "apic15-1df2-3000.prg1.zerops.app"]],
    [["web", "running", "webc15-1df2.prg1.zerops.app"]],
  ]);
  expect(shown("dev")).toEqual([[["web", "asleep", "webpool-1df2-4003.prg1.zerops.app"]], []]);
  expect(shown()).toEqual(shown("preview"));
  expect(shown(null)).toBeUndefined();
});
