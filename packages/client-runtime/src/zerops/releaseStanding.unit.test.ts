import type { ReleasePosition } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";
import { makeHqApi } from "./hq/client.ts";
import { changeReleaseStanding, taskReleaseStanding } from "./releaseStanding.ts";

const at = (number: number, ...states: ReadonlyArray<"live" | "not" | "unknown">) =>
  ({
    repo: "v1",
    number,
    stage: false,
    production: states.map((state, index) => ({ projectId: `v-prod-${String(index)}`, state })),
  }) satisfies ReleasePosition;

// witness: packages/client-runtime/src/zerops/releaseStanding.ts | if (states.includes("live")) return "live"; → if (states.every((state) => state === "live")) return "live";
it("ZV363: A merged change is live where any production runs it, waits where every production says it does not, and is final where HQ names no production for it (none Mate delivers to), and says no more where a release with no history comes first; a task stands as the least of its changes, merged where the read failed, and unknown until HQ was asked about each; breaks: work one production runs reads as waiting, or a change nobody can place is called live or waiting", () => {
  const answer = {
    asked: ["v1:1", "v1:2", "v1:3", "v1:4"],
    positions: [at(1, "live", "unknown"), at(2, "not", "not"), at(3, "not", "unknown"), at(4)],
  };
  const change = (number: number) => ({ repo: "v1", number });
  expect({
    changes: answer.positions.map((position) => changeReleaseStanding(position)),
    omitted: changeReleaseStanding(undefined),
    tasks: [
      taskReleaseStanding([change(1)], answer),
      taskReleaseStanding([change(1), change(2)], answer),
      taskReleaseStanding([change(1), change(3)], answer),
      taskReleaseStanding([change(1)], null),
      taskReleaseStanding([change(5)], answer),
      taskReleaseStanding([change(4)], answer),
    ],
  }).toEqual({
    changes: ["live", "waiting", "merged", "final"],
    omitted: "merged",
    tasks: ["live", "waiting", "merged", "merged", undefined, "final"],
  });
});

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
