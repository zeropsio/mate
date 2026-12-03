import type { ReleasePosition } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";
import { makeHqApi } from "./hq/client.ts";

const at = (number: number, ...states: ReadonlyArray<"live" | "not" | "unknown">) =>
  ({
    repo: "v1",
    number,
    stage: false,
    production: states.map((state, index) => ({ projectId: `v-prod-${String(index)}`, state })),
  }) satisfies ReleasePosition;

// witness: packages/client-runtime/src/zerops/hq/client.ts | for (let at = 0; at < changes.length; at += RELEASE_POSITIONS_PER_READ) { → for (let at = 0; at < changes.length; at += changes.length) {
it("ZV364: Where merged changes stand is asked of HQ at most fifty changes a read, and the answers come back as one list; breaks: a Board with many merged tasks is refused for asking too many at once", async () => {
  const asked: Array<ReadonlyArray<string>> = [];
  const api = makeHqApi({
    address: "https://hq.invalid",
    orgId: "v2",
    fetch: (input) => {
      const url = new URL(String(input));
      const changes = url.searchParams.getAll("change");
      asked.push(changes);
      return Promise.resolve(
        Response.json({
          positions: changes.map((key) => at(Number(key.split(":")[1]), "live")),
        }),
      );
    },
    accessToken: () => Promise.reject(new Error("no door")),
    openSocket: () => {
      throw new Error("no socket");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "v-session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });
  const changes = Array.from({ length: 51 }, (_, index) => ({ repo: "v1", number: index + 1 }));
  const positions = await api.releasePositions("v3", changes);
  expect({ reads: asked.map((each) => each.length), answered: positions.length }).toEqual({
    reads: [50, 1],
    answered: 51,
  });
});
