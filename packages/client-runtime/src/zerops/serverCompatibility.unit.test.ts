import { expect, it } from "vite-plus/test";

import { recordedValue } from "../data/__fixtures__/recorded.ts";
import { mateArrival, mateNoticeDecision } from "../data/projections/mateArrival.ts";
import { descriptorUpdateValueOf, readMateDescriptor } from "./environments/descriptor.ts";
import { initialEnvironment } from "./environments/environmentMachine.ts";
import { isTerminalReachability, selectReachability } from "./environments/reachability.ts";
import { exchangeAtMate } from "./identityExchange.ts";
import { MINIMUM_MATE_SERVER_VERSION, mateServerCompatibility } from "./serverCompatibility.ts";

// witness: packages/client-runtime/src/zerops/serverCompatibility.ts | return compareSemverVersions(version, MINIMUM_MATE_SERVER_VERSION) < 0 ? "too-old" : "supported"; → return compareSemverVersions(version, MINIMUM_MATE_SERVER_VERSION) <= 0 ? "too-old" : "supported";
it("ZV128: A Mate at or above the protocol minimum is opened whatever its GUI version; one below is refused", () => {
  const [major = 0, minor = 0] = MINIMUM_MATE_SERVER_VERSION.split(".").map(Number);
  for (const version of [
    MINIMUM_MATE_SERVER_VERSION,
    `${MINIMUM_MATE_SERVER_VERSION}+gui.42`,
    `${major}.${minor + 1}.0-dev.abc`,
    `${major + 1}.0.0`,
  ])
    expect(mateServerCompatibility(version), version).toBe("supported");
  for (const version of [`${MINIMUM_MATE_SERVER_VERSION}-rc.1`, "0.0.0"])
    expect(mateServerCompatibility(version), version).toBe("too-old");
});

// witness: packages/client-runtime/src/zerops/environments/reachability.ts | if (latest === "none" || latest === "too-old") return { kind: "update-unavailable" }; → if (latest !== "supported") return { kind: "update-unavailable" };
it("ZV499: A Mate below this app's floor offers Restart unless its tooling answered that it installs nothing newer; breaks: a page with nothing to press for a Mate a restart would repair", async () => {
  const recorded = recordedValue(
    "GET /.well-known/t3/environment 200",
    "mate/descriptor.below-floor",
  );
  if (typeof recorded !== "object" || recorded === null) throw new Error("Missing Mate descriptor");
  const update = {
    installed: "0.15.101",
    latest: MINIMUM_MATE_SERVER_VERSION,
    available: true,
    checkedAt: "2026-12-02T18:24:08Z",
  };
  const cases = [
    {
      name: "compatible latest",
      wire: { ...recorded, updateRead: "answered", update },
      latest: "supported",
    },
    {
      name: "latest still below floor",
      wire: { ...recorded, updateRead: "answered", update: { ...update, latest: "0.15.102" } },
      latest: null,
    },
    {
      name: "answered with no updater",
      wire: { ...recorded, updateRead: "answered" },
      latest: null,
    },
    { name: "tooling failed", wire: { ...recorded, updateRead: "failed" }, latest: "unknown" },
    { name: "released server without update evidence", wire: recorded, latest: "unknown" },
    {
      name: "legacy unmarked status",
      wire: { ...recorded, update: { ...update, latest: "0.15.102" } },
      latest: "unknown",
      reportedLatest: "0.15.102",
    },
    {
      name: "update unreadable",
      wire: { ...recorded, updateRead: "answered", update: null },
      latest: "unknown",
    },
    {
      name: "manifest version unknown",
      wire: { ...recorded, updateRead: "answered", update: { ...update, latest: "" } },
      latest: "unknown",
    },
  ];
  for (const { name, wire, latest, reportedLatest } of cases) {
    const descriptor = readMateDescriptor(wire);
    if (descriptor === null) throw new Error(`Invalid Mate descriptor for ${name}`);
    const answer = await exchangeAtMate(
      { readDescriptor: async () => descriptor },
      "https://mate.example.test",
      { reason: "user", orgId: "org", projectId: "project" },
    );
    if (answer.ok || answer.failure.class !== "refusal" || answer.descriptor === null)
      throw new Error(`No version refusal for ${name}`);
    if (reportedLatest !== undefined)
      expect(descriptorUpdateValueOf(answer.descriptor.update)?.latest, name).toBe(reportedLatest);
    const reachability = selectReachability(
      {
        ...initialEnvironment({ record: descriptor.environmentId }),
        credential: { kind: "refused", reason: answer.failure.reason },
        descriptor: answer.descriptor,
      },
      descriptor.environmentId,
    );
    expect(reachability, name).toEqual(
      latest === null
        ? { kind: "update-unavailable" }
        : {
            kind: "update-required",
            actual: descriptor.serverVersion,
            minimum: MINIMUM_MATE_SERVER_VERSION,
            latest,
          },
    );
    expect(isTerminalReachability(reachability), name).toBe(latest === null);
    const arrival = mateArrival({
      birth: { kind: "none" },
      candidate: { group: "ready" },
      firstBuild: { kind: "unread" },
      link: {
        key: "project:service",
        environmentId: undefined,
        reachability,
        answered: false,
        failuresSinceConnect: 0,
        errorsSinceConnect: 0,
      },
      cameUp: true,
    });
    expect(arrival.page?.kind, name).toBe(latest === null ? "unreachable" : "reaching");
    expect(
      mateNoticeDecision({ reachability, mateName: "Quinn", nowMs: 0, conversationShown: false })
        .actions,
      name,
    ).toEqual(latest === null ? [] : ["restart"]);
  }
});
