import { expect, it } from "vite-plus/test";
import { supersededBuilds } from "./cancel-superseded-web-builds.ts";

const build = (id: string, status: string, appVersion: string, actionName = "stack.build") => ({
  id,
  actionName,
  status,
  appVersion: { id: appVersion },
});
const version = (id: string, tagName: string | null) => ({ id, githubIntegration: { tagName } });

// witness: scripts/cancel-superseded-web-builds.ts | return at !== -1 && (a[at] ?? 0) < (b[at] ?? 0); → return at !== -1;
it("GA-WEB-SUPERSEDED: A new web release cancels only the builds of older web tags still waiting, by version not by name; breaks: the newest release's own build, a finished one or a deploy by hand is cancelled, or tags queue behind each other again", () => {
  const versions = [
    version("v9", "web-v0.1.9"),
    version("v10", "web-v0.1.10"),
    version("v11", "web-v0.1.11"),
    version("v12", "web-v0.1.12"),
    version("hand", null),
    version("next", "web-v0.2.0"),
  ];
  const processes = [
    build("p9", "PENDING", "v9"),
    build("p10", "PENDING", "v10"),
    build("p11", "FINISHED", "v11"),
    build("p12", "PENDING", "v12"),
    build("pHand", "PENDING", "hand"),
    build("pNext", "PENDING", "next"),
    build("pDeploy", "PENDING", "v10", "stack.deploy"),
  ];
  expect(supersededBuilds(processes, versions, "web-v0.1.12")).toEqual([
    { appVersionId: "v9", tag: "web-v0.1.9" },
    { appVersionId: "v10", tag: "web-v0.1.10" },
  ]);
  expect(supersededBuilds(processes, versions, "web-vX")).toEqual([]);
});

// witness: scripts/cancel-superseded-web-builds.ts | if (build.status !== "PENDING") return []; → if (build.status !== "PENDING" && build.status !== "RUNNING") return [];
it("GA-WEB-RUNNING-STAYS: A new web release leaves the older build already running to finish and cancels only the waiting ones; breaks: tags cut faster than a build ends cancel every build mid-way and production web never updates", () => {
  const versions = [version("v40", "web-v0.1.40"), version("v41", "web-v0.1.41")];
  const processes = [build("p40", "RUNNING", "v40"), build("p41", "PENDING", "v41")];
  expect(supersededBuilds(processes, versions, "web-v0.1.42")).toEqual([
    { appVersionId: "v41", tag: "web-v0.1.41" },
  ]);
});
