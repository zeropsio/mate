import { expect, it } from "@effect/vitest";

import { releaseVersionToInstall } from "./agentCliRelease.ts";

const agent = (version: string | null, named: string | null, installed = true) => ({
  enabled: true,
  installed,
  version,
  compatibilityAdvisory: {
    status: "supported" as const,
    message: null,
    recommendedVersion: named,
    recommendedRange: null,
  },
});

// witness: apps/server/src/spi/agentCliRelease.ts | compareSemverVersions(installed, named) < 0 ? named : undefined → compareSemverVersions(installed, named) !== 0 ? named : undefined
it("SP-CLIRELEASE: A Mate's agent whose installed CLI is older than the version its release names gets that version; one at it or newer, one whose version is unread or not a release, one not installed and one with no named version are left as they are. Breaks: a Mate keeps the CLI it was born with, or a newer CLI a person installed is taken back.", () => {
  expect({
    older: releaseVersionToInstall(agent("2.1.322", "2.1.347")),
    olderWithPrefix: releaseVersionToInstall(agent("v0.156.1", "0.177.1")),
    same: releaseVersionToInstall(agent("2.1.347", "2.1.347")),
    newer: releaseVersionToInstall(agent("2.1.350", "2.1.347")),
    unread: releaseVersionToInstall(agent(null, "2.1.347")),
    prerelease: releaseVersionToInstall(agent("2.1.348-beta.1", "2.1.347")),
    notInstalled: releaseVersionToInstall(agent(null, "2.1.347", false)),
    noneNamed: releaseVersionToInstall(agent("2.1.322", null)),
  }).toEqual({
    older: "2.1.347",
    olderWithPrefix: "0.177.1",
    same: undefined,
    newer: undefined,
    unread: undefined,
    prerelease: undefined,
    notInstalled: undefined,
    noneNamed: undefined,
  });
});
