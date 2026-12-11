import { expect, it } from "vite-plus/test";

import { mergedChangesHere } from "./groupRows.ts";

// witness: packages/client-runtime/src/zerops/groupRows.ts | const runs = new Set(services.flatMap(({ repository }) => repository ?? [])); → const runs = new Set(services.slice(0, 1).flatMap(({ repository }) => repository ?? []));
it("ZV-STAGEREPOS: An environment's merged changes are those of every repository its services are built from, a change of only one of them included, as each change's own sheet says it is there; breaks: a Stage of two repositories lists only the first one's changes while the other's sheet says it is on Stage", () => {
  const change = (number: number, repos: ReadonlyArray<string>) => ({
    number,
    repos: repos.map((repo) => ({ repo })),
  });
  const merged = [
    change(14, ["api", "web"]),
    change(11, ["web"]),
    change(9, ["api"]),
    change(3, ["docs"]),
  ];
  const services = [
    { hostname: "api", repository: "api" },
    { hostname: "web", repository: "web" },
    { hostname: "db" },
  ];
  expect(mergedChangesHere(merged, services).map(({ number }) => number)).toEqual([14, 11, 9]);
});
