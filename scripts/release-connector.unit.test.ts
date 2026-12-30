import { expect, it } from "vite-plus/test";

import { liveConnector, nextConnector, waitForConnector } from "./release-connector.ts";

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

const latest = (version: string, status = 200) =>
  Response.json({ version, program: "a".repeat(64) }, { status });

// witness: scripts/release-connector.ts | !olderVersion(latest.version, version) → !olderVersion(version, latest.version)
it("GA-CONNECTORSERVED: The web waits for this connector or a newer one at get.zerops.io; breaks: the page offers a line too early or waits past a newer release", async () => {
  for (const version of ["1.0.10", "1.0.11"]) {
    const answers = [
      latest("1.0.9"),
      latest(version, 503),
      new Response(""),
      Response.json({ version }),
      latest(version),
    ];
    const waits: number[] = [];
    await waitForConnector(
      "1.0.10",
      async () => answers.shift()!,
      async (ms) => {
        waits.push(ms);
      },
      () => 0,
    );
    expect(waits).toEqual([10_000, 10_000, 10_000, 10_000]);
  }
});

// witness: scripts/release-connector.ts | attempt < 60 → attempt < 6
it("GA-CONNECTORWAIT: The release fails after ten minutes without a whole answer; breaks: the web waits forever or goes out without its connector", async () => {
  let waited = 0;
  await expect(
    waitForConnector(
      "1.0.10",
      async () => {
        throw new Error("offline");
      },
      async (ms) => {
        waited += ms;
      },
      () => waited,
    ),
  ).rejects.toThrow("1.0.10");
  expect(waited).toBe(600_000);
});
