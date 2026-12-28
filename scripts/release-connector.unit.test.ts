import { expect, it } from "vite-plus/test";

import { liveConnector, nextConnector } from "./release-connector.ts";

const commit = (sign: string) => sign.repeat(40);

// witness: scripts/release-connector.ts | (live === undefined || olderVersion(live.version, one.version) ? one : live), → one,
it("GA-CONNECTORNEXT: The next connector follows the highest one published, by number and by no other tag; breaks: a release takes a version that is out, or computers never take it for newer", () => {
  const tags = [
    `${commit("a")}\trefs/tags/connector-v1.0.10`,
    `${commit("b")}\trefs/tags/connector-v1.0.9`,
    `${commit("c")}\trefs/tags/connector-v2.0.0-try`,
    `${commit("d")}\trefs/tags/desktop-v3.0.0`,
  ].join("\n");
  expect(liveConnector(tags)).toEqual({ version: "1.0.10", commit: commit("a") });
  expect(nextConnector(liveConnector(tags)?.version)).toBe("1.0.11");
  expect(nextConnector(liveConnector("")?.version)).toBe("1.0.0");
});
