import { expect, it } from "vite-plus/test";
import { sourceOf, stagingBuild } from "./deploy-web.ts";

const base = {
  setup: "static-web",
  build: {
    prepareCommands: ["get pnpm"],
    buildCommands: ["install", "build"],
    deployFiles: ["apps/web/~dist"],
    envVariables: { CI: "1", WORKERS: "0" },
  },
  run: { base: "alpine/static@1.0", routing: { root: "dist" } },
};
const staging = (
  build: Record<string, unknown>,
  run: unknown = { routing: { headers: ["h"] } },
) => ({
  zerops: [base, { setup: "staging", extends: "static-web", build, run }],
});
const vars = { MATE_HQ_URL: "https://hq.alfa", zeropsSubdomain: "https://web.alfa" };
const run = { base: "alpine/static@1.0", routing: { root: "dist", headers: ["h"] } };

// witness: scripts/deploy-web.ts | if (value === null) delete out[key]; → if (value === null) out[key] = value;
it("GA58: A test target's web deploy builds what zerops.yml's staging setup of that commit declares, through extends, with the service's own variables; breaks: alfa's web is built with other commands or another HQ than a Zerops build of the same setup", () => {
  expect(
    stagingBuild(
      staging({
        buildCommands: ["check", "install", "build"],
        envVariables: { HQ: "${RUNTIME_MATE_HQ_URL}", WEB: "${RUNTIME_zeropsSubdomain}" },
      }),
      vars,
    ),
  ).toEqual({
    commands: ["get pnpm", "check", "install", "build"],
    env: { CI: "1", WORKERS: "0", HQ: "https://hq.alfa", WEB: "https://web.alfa" },
    deployFiles: ["apps/web/~dist"],
    run,
  });
  expect(
    stagingBuild(staging({ buildCommands: "build only", envVariables: { WORKERS: null } }), vars),
  ).toEqual({
    commands: ["get pnpm", "build only"],
    env: { CI: "1" },
    deployFiles: ["apps/web/~dist"],
    run,
  });
});

// witness: scripts/deploy-web.ts | throw new Error(`forbidden build variable ${key}`); → continue;
it("GA59: A test target's web deploy refuses a build variable its service lacks and a backend pin; breaks: a deploy ships a web pointed at no HQ or at one backend", () => {
  expect(() => stagingBuild(staging({ envVariables: { HQ: "${RUNTIME_MISSING}" } }), vars)).toThrow(
    "unresolved build variable HQ",
  );
  expect(() => stagingBuild(staging({ envVariables: { VITE_WS_URL: "wss://x" } }), vars)).toThrow(
    "forbidden build variable VITE_WS_URL",
  );
});

// witness: scripts/deploy-web.ts | entry.replace("~", "") → entry
it("GA60: A test target's web deploy sends the files from where the build leaves them; breaks: zcli deploys an empty or wrong directory", () => {
  expect(sourceOf("apps/web/~dist")).toBe("apps/web/dist");
});
