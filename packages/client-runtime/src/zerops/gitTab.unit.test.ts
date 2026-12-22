import { expect, it } from "vite-plus/test";

import { gitCheckoutHostnames } from "./gitTab.ts";

// witness: packages/client-runtime/src/zerops/gitTab.ts |     pools: poolHostnames(services), →     pools: [],
it("ZV-POOLSTAGE: A part whose code lives in a dev pool lists its stage as no checkout even while no envelope of the Mate is read, its pool paired by its stem whether or not the tier on main still names the dev service it retired; breaks: an asleep or signed-out Mate's shell opens in a stage, which holds none of its code", () => {
  const services = [
    { hostname: "webpool", type: "swarm@1", group: "infrastructure" },
    { hostname: "webstage", type: "alpine/nodejs@24", group: "runtimes" },
    { hostname: "zcp", type: "zcp@1", group: "infrastructure" },
  ] as const;
  // The tier on main from before the part moved to its pool: its dev service is gone.
  const retired = [
    "services:",
    "  - hostname: webdev",
    "    type: nodejs@24",
    "    buildFromGit: https://example.com/web",
    "  - hostname: webstage",
    "    type: nodejs@24",
    "    buildFromGit: https://example.com/web",
  ].join("\n");
  expect([gitCheckoutHostnames(services), gitCheckoutHostnames(services, retired)]).toEqual([
    [],
    [],
  ]);
});
