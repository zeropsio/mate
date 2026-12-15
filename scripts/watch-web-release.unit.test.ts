import { expect, it } from "vite-plus/test";
import { againAfter, webReleaseVerdict } from "./watch-web-release.ts";

// Production's web app versions as read on 12-14 22:49Z (GET /service-stack/{app}/app-version):
// 1276 and 1280 killed at exit 137, 1277 cancelled by the next tag, 1299 replaced by 1300.
const recorded = [
  {
    id: "trTibJvkSESby5uNFXaSqQ",
    status: "ACTIVE",
    githubIntegration: { tagName: "web-v0.1.1300" },
  },
  {
    id: "eI6lbnQcR36WAO4KOPEbAg",
    status: "BACKUP",
    githubIntegration: { tagName: "web-v0.1.1299" },
  },
  {
    id: "sB3iqJkJSTKSOBXVatcoAg",
    status: "BUILD_FAILED",
    githubIntegration: { tagName: "web-v0.1.1280" },
  },
  {
    id: "iOidBTu1TWSOcS86BaSEpQ",
    status: "CANCELLED",
    githubIntegration: { tagName: "web-v0.1.1277" },
  },
  {
    id: "Q2T46pRbSKA9n5v8shAk5Q",
    status: "BUILD_FAILED",
    githubIntegration: { tagName: "web-v0.1.1276" },
  },
];

// witness: scripts/watch-web-release.ts | if (UNDERWAY.has(status)) return { state: "underway", status }; → return { state: "underway", status };
it("GA-WEB-RELEASE-RED: A web release whose production build fails fails red with its app version, and one production serves (or served before a newer tag) passes; breaks: a killed build leaves production on the old web while the release reads green", () => {
  expect(webReleaseVerdict(recorded, "web-v0.1.1280")).toMatchObject({
    state: "failed",
    status: "BUILD_FAILED",
  });
  expect(webReleaseVerdict(recorded, "web-v0.1.1276")).toMatchObject({
    state: "failed",
    status: "BUILD_FAILED",
  });
  expect(webReleaseVerdict(recorded, "web-v0.1.1300")).toMatchObject({
    state: "live",
    status: "ACTIVE",
  });
  expect(webReleaseVerdict(recorded, "web-v0.1.1299")).toMatchObject({
    state: "live",
    status: "BACKUP",
  });
  expect(webReleaseVerdict(recorded, "web-v0.1.1277")).toMatchObject({
    state: "superseded",
    by: "web-v0.1.1300",
  });
  expect(
    webReleaseVerdict(
      [{ id: "x", status: "DEPLOY_FAILED", githubIntegration: { tagName: "web-v0.1.9" } }],
      "web-v0.1.9",
    ),
  ).toMatchObject({ state: "failed" });
});

// witness: scripts/watch-web-release.ts | if (version === undefined) return { state: "underway", status: "no build yet" }; → if (version === undefined) return { state: "failed", appVersionId: "", status: "absent" };
it("GA-WEB-RELEASE-WAITS: A web release waits while its build has not started or is still building; breaks: the watch fails a release whose build only queues behind another", () => {
  expect(webReleaseVerdict(recorded, "web-v0.1.1301")).toEqual({
    state: "underway",
    status: "no build yet",
  });
  expect(
    webReleaseVerdict(
      [{ id: "y", status: "BUILDING", githubIntegration: { tagName: "web-v0.1.1301" } }],
      "web-v0.1.1301",
    ),
  ).toEqual({ state: "underway", status: "BUILDING" });
});

// witness: scripts/watch-web-release.ts | if (newer) return { state: "superseded", appVersionId: version.id, by: newer }; → return { state: "superseded", appVersionId: version.id, by: newer ?? "" };
it("GA-WEB-RELEASE-CANCELLED: A web release whose build is cancelled passes only when a newer tag has a build, and fails when none does; breaks: a person's Cancel build of the newest tag leaves production behind behind a green run", () => {
  const cancelledAlone = recorded.filter((each) =>
    ["web-v0.1.1277", "web-v0.1.1276"].includes(each.githubIntegration.tagName),
  );
  expect(webReleaseVerdict(cancelledAlone, "web-v0.1.1277")).toMatchObject({
    state: "failed",
    status: "CANCELLED",
  });
});

// Failed build processes' error codes on production's web (GET /service-stack/{app}/process):
// web-v0.1.1318 "containerAction" "unexpected EOF" (12-15, CI green), web-v0.1.1280 "commandExec"
// "build command failed" exit status 137 (12-14).
// witness: scripts/watch-web-release.ts | const platform = code === "containerAction"; → const platform = code !== undefined;
it("GA-WEB-RELEASE-AGAIN: A web release whose build Zerops' platform broke is deployed again after 10 s, 1 min and 5 min and then fails, while one whose own build command failed fails at once unless a person re-ran it; breaks: a platform fault leaves production on the old web, or a broken commit is built four times", () => {
  expect([0, 1, 2, 3].map((n) => againAfter("BUILD_FAILED", "containerAction", n, false))).toEqual([
    10_000,
    60_000,
    300_000,
    undefined,
  ]);
  expect(againAfter("BUILD_FAILED", "commandExec", 0, false)).toBeUndefined();
  expect(againAfter("BUILD_FAILED", undefined, 0, false)).toBeUndefined();
  expect(againAfter("BUILD_FAILED", "commandExec", 0, true)).toBe(10_000);
  expect(againAfter("BUILD_FAILED", "commandExec", 1, true)).toBeUndefined();
});

// witness: scripts/watch-web-release.ts | if (status === "CANCELLED") return undefined; → if (status === "CANCELED") return undefined;
it("GA-WEB-CANCEL-KEPT: A web release whose build was cancelled is never deployed again, not even on a person's re-run; breaks: re-running an old red release puts a build someone cancelled into production", () => {
  expect(againAfter("CANCELLED", undefined, 0, true)).toBeUndefined();
  expect(againAfter("CANCELLED", "containerAction", 0, false)).toBeUndefined();
});
