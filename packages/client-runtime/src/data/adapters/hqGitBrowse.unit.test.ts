import { expect, it } from "@effect/vitest";
import { AtomRegistry } from "effect/reactivity";
import type { GitBrowseKey } from "../families/hqGitBrowse.ts";
import * as Effect from "effect/Effect";
import { settle } from "../__fixtures__/zeropsWire.ts";
import { streamOf } from "../reducer.ts";
import { HqError } from "../../zerops/hq/client.ts";
import { gitBrowseId, gitBrowseLink } from "../families/hqGitBrowse.ts";
import { makeAccountStore } from "../store.ts";
import { KEPT_READS, makeGitBrowseReads } from "./hqGitBrowse.ts";

const SHA = "a".repeat(40);
const tree = (path: string): GitBrowseKey => ({
  orgId: "v1",
  appId: "v2",
  repo: "v3",
  read: "tree",
  params: { sha: SHA, path },
});
const RAW: GitBrowseKey = {
  orgId: "v1",
  appId: "v2",
  repo: "v3",
  read: "raw",
  params: { sha: SHA, path: "v4.png" },
};

// witness: packages/client-runtime/src/data/adapters/hqGitBrowse.ts | if (resting.size <= KEPT_READS) break; → if (resting.size <= KEPT_READS + 1) break;
it("AD-GIT-KEPT: A repository read its page let go stays for a return, its bytes do not, and past the newest kept reads the oldest is forgotten", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const reads = makeGitBrowseReads(store, {
    gitBrowse: async () => ({ entries: [], truncated: false }) as never,
    gitBrowseBytes: async () => new Blob(["v5"]) as never,
  });
  const held = (key: GitBrowseKey) =>
    store.state().facts.get(`hqGitBrowse:${gitBrowseId(key)}`)?.content.kind === "value";
  const answered = (key: GitBrowseKey) =>
    new Promise<void>((resolve) => {
      const check = () => {
        if (!held(key)) return;
        stop();
        resolve();
      };
      const stop = store.subscribe(check);
      check();
    });
  const visit = async (key: GitBrowseKey) => {
    const release = reads.demand(key);
    await answered(key);
    release();
  };
  await visit(RAW);
  expect(held(RAW)).toBe(false);
  for (let folder = 0; folder <= KEPT_READS; folder++) await visit(tree(`v${folder}`));
  expect(held(tree("v0"))).toBe(false);
  expect(held(tree("v1"))).toBe(true);
  expect(held(tree(`v${KEPT_READS}`))).toBe(true);
  reads.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/adapters/hqGitBrowse.ts | if (identity.read === "storage" && streamOf(store.state(), key).phase === "refused") → if (identity.read === "home" && streamOf(store.state(), key).phase === "refused")
it.effect(
  "AD-STORAGE-RETURN: Returning to Git after promotion reads a previously refused storage cap",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const key = { ...RAW, read: "storage", params: {} } as const;
      const cap = {
        capGiB: 1,
        usedBytes: 3,
        limitBytes: 2 ** 30,
        billedGiB: 1,
        priceUsdPer30Days: 1,
      };
      let allowed = false;
      const reads = makeGitBrowseReads(store, {
        gitBrowse: async () => {
          if (!allowed)
            throw new HqError({ kind: "refused", code: "forbidden", status: 403, message: "v4" });
          return cap as never;
        },
        gitBrowseBytes: async () => new Blob() as never,
      });
      try {
        const leave = reads.demand(key);
        yield* settle;
        expect(streamOf(store.state(), gitBrowseLink(key)).phase).toBe("refused");
        leave();
        allowed = true;
        reads.accessChanged();
        reads.demand(key);
        yield* settle;
        expect(store.state().facts.get(`hqGitBrowse:${gitBrowseId(key)}`)?.content).toEqual({
          kind: "value",
          value: cap,
        });
      } finally {
        reads.close();
        store.close();
      }
    }),
);
