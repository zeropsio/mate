import { expect, it } from "vite-plus/test";
import * as Option from "effect/Option";

import { decodeMateDetail } from "../families/hqNavigation.ts";

const RAW = {
  identity: {},
  main: null,
  threads: null,
  conversations: null,
  crew: null,
  logins: null,
  presence: null,
  health: null,
  healthState: "none",
  attention: null,
  attentionState: "none",
};

// witness: packages/client-runtime/src/data/families/hqNavigation.ts |     decidedAt: Option.some(decidedAtOf(raw)), →     decidedAt: Option.some(null),
it("PJ-DECIDEDAT: A Mate's detail says when one of its proposals was last decided, and nothing from an HQ that does not; breaks: another person's Send or Not now never reaches an open tab", () => {
  const said = Option.getOrNull(
    decodeMateDetail({ ...RAW, decidedAt: "2026-12-21T22:13:05.123Z" }),
  );
  expect(said?.decidedAt).toBe("2026-12-21T22:13:05.123Z");
  const older = Option.getOrNull(decodeMateDetail(RAW));
  expect(older).not.toBeNull();
  expect(older?.decidedAt).toBeNull();
});
