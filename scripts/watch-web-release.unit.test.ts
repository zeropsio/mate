import { expect, it } from "vite-plus/test";
import { webReleaseVerdict } from "./watch-web-release.ts";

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
