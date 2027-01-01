import { HqGitTargetIntent } from "@t3tools/shared/hqGitTargets";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { gitEnvironmentSetup } from "./setUpEnvironment";

// witness: packages/shared/src/hqGitTargets.ts | seenKeptAt: shown?.keptAt ?? null → seenKeptAt: null
it("CDS-SEEN-KEPT: A press on a repository's connection says to HQ which one the page showed, by its address and when it was kept; breaks: a page left open puts its token on a connection made again since at the same address", async () => {
  const sent: unknown[] = [];
  const setup = gitEnvironmentSetup({
    orgId: "example",
    appId: "shop",
    operations: {
      run: () => Promise.reject(new Error("not asked")),
      runGitCandidate: (intent: unknown) => {
        sent.push(Schema.encodeUnknownSync(HqGitTargetIntent)(intent));
        return Promise.reject(new Error("the answer is not read here"));
      },
    } as unknown as Parameters<typeof gitEnvironmentSetup>[0]["operations"],
  });
  const url = "https://github.com/o/web.git";
  const keptAt = "2026-12-01T08:00:00.000Z";
  await setup.connect("web", url, "token", true, { url, keptAt }).catch(() => {});
  await setup.connect("web", url, "token", false, null).catch(() => {});
  expect(sent).toMatchObject([
    { kind: "replace-git-remote-token", seen: url, seenKeptAt: keptAt },
    { kind: "connect-git-remote", seen: null, seenKeptAt: null },
  ]);
});
