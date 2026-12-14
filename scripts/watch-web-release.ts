#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalFetch:off globalDate:off globalTimers:off -- a CI step waiting on the Zerops API.
/**
 * Waits until the production web serves the release `--tag` cut, and fails when it never will. Each
 * `web-v*` tag starts one Zerops build pipeline on the production web service (Zerops' git trigger),
 * after the release job has ended green, so without this a failed build left production on the old
 * web while every run read green (12-14: web-v0.1.1271 to 1280 killed at exit 137, production 273
 * minutes behind, found by hand).
 *
 *   ZEROPS_TOKEN=… node scripts/watch-web-release.ts --tag web-v0.1.42 --service <id>
 *
 * Zerops' own status of the tag's app version is the verdict: ACTIVE or BACKUP (it was activated)
 * passes; CANCELLED passes with a notice when a newer tag has an app version, since that tag's own
 * run judges what production serves; a cancel with no newer tag, any failed status, or no
 * activation within the bound fails with Zerops' words. Its `tag` is the one the run cut, or on a
 * re-run the one already cut for that commit. A read that fails is retried until the
 * bound. The token reads the service's app versions and processes (release-web.yml:
 * ZEROPS_PROD_BUILD_TOKEN); without it or the service the watch fails, since it cannot see.
 */
import * as NodeUtil from "node:util";
import { type AppVersion, call, listOf, older, versionOf } from "./cancel-superseded-web-builds.ts";

// A build takes about 2-6 minutes and pipelines run one at a time, so a tag waits behind at most
// the one build running (older waiting ones are cancelled): 30 minutes is several builds.
const BOUND_MS = 30 * 60_000;
const EVERY_MS = 20_000;

// Zerops' app version statuses still on the way to serving (the GUI's AppVersionStatuses).
const UNDERWAY = new Set([
  "WAITING_TO_UPLOAD",
  "UPLOADING",
  "WAITING_TO_BUILD",
  "BUILDING",
  "PREPARING_RUNTIME",
  "WAITING_TO_DEPLOY",
  "DEPLOYING",
]);

export type WebReleaseVerdict =
  | { readonly state: "underway"; readonly status: string }
  | { readonly state: "live"; readonly appVersionId: string; readonly status: string }
  | { readonly state: "superseded"; readonly appVersionId: string; readonly by: string }
  | { readonly state: "failed"; readonly appVersionId: string; readonly status: string };

/** The verdict on `tag` from the service's app versions: absent counts as not started yet. */
export const webReleaseVerdict = (
  versions: ReadonlyArray<AppVersion>,
  tag: string,
): WebReleaseVerdict => {
  const version = versions.find((each) => each.githubIntegration?.tagName === tag);
  if (version === undefined) return { state: "underway", status: "no build yet" };
  const status = version.status ?? "";
  if (status === "ACTIVE" || status === "BACKUP")
    return { state: "live", appVersionId: version.id, status };
  if (status === "CANCELLED") {
    // Passed only for a newer tag, whose own run then judges production; a cancel with none
    // (a person's Cancel build) leaves production behind, so it fails like a failed build.
    const own = versionOf(tag);
    const by = versions.find((each) => {
      const other = versionOf(each.githubIntegration?.tagName ?? "");
      return own !== undefined && other !== undefined && older(own, other);
    });
    const newer = by?.githubIntegration?.tagName;
    if (newer) return { state: "superseded", appVersionId: version.id, by: newer };
  }
  if (UNDERWAY.has(status)) return { state: "underway", status };
  // BUILD_FAILED, DEPLOY_FAILED, PREPARING_RUNTIME_FAILED, BUILD_VALIDATION_FAILED, or a status
  // Zerops added since: production does not serve this tag.
  return { state: "failed", appVersionId: version.id, status };
};

interface Process {
  readonly actionName: string;
  readonly status: string;
  readonly appVersion?: { readonly id: string } | null;
  readonly error?: unknown;
}

const failureWords = async (token: string, service: string, appVersionId: string) => {
  try {
    const processes = listOf<Process>(
      await call(token, "GET", `/service-stack/${service}/process?limit=50`),
    );
    const failed = processes.find(
      (each) => each.appVersion?.id === appVersionId && each.status !== "FINISHED",
    );
    return failed ? `${failed.actionName} ${failed.status}: ${JSON.stringify(failed.error)}` : "";
  } catch (error) {
    return `its process unread: ${error instanceof Error ? error.message : String(error)}`;
  }
};

async function main(): Promise<number> {
  const { values } = NodeUtil.parseArgs({
    options: { tag: { type: "string" }, service: { type: "string" } },
  });
  const tag = values.tag ?? "";
  const service = values.service ?? "";
  const token = process.env.ZEROPS_TOKEN ?? "";
  if (!/^web-v\d+\.\d+\.\d+$/.test(tag)) {
    console.log(`::error::--tag names no web-v<x.y.z> tag: "${tag}"`);
    return 1;
  }
  if (token === "" || service === "") {
    console.log(
      `::error::no Zerops token or no service named: ${tag}'s production build is unseen`,
    );
    return 1;
  }
  const deadline = Date.now() + BOUND_MS;
  let last = "";
  for (;;) {
    try {
      const versions = listOf<AppVersion>(
        await call(token, "GET", `/service-stack/${service}/app-version?limit=50`),
      );
      const verdict = webReleaseVerdict(versions, tag);
      switch (verdict.state) {
        case "live":
          console.log(`LIVE ${tag} ${verdict.appVersionId} (${verdict.status})`);
          return 0;
        case "superseded":
          console.log(
            `::notice::${tag}'s build ${verdict.appVersionId} was cancelled for ${verdict.by}, whose release judges production`,
          );
          return 0;
        case "failed":
          console.log(
            `::error::${tag} does not reach production: app version ${verdict.appVersionId} ${verdict.status}; ${await failureWords(token, service, verdict.appVersionId)}`,
          );
          return 1;
        case "underway":
          if (verdict.status !== last) console.log(`${tag}: ${verdict.status}`);
          last = verdict.status;
      }
    } catch (error) {
      last = `read failed: ${error instanceof Error ? error.message : String(error)}`;
      console.log(`::warning::${tag}: ${last}`);
    }
    const left = deadline - Date.now();
    if (left <= 0) {
      console.log(
        `::error::${tag} did not reach production within ${BOUND_MS / 60_000} minutes; last seen: ${last}`,
      );
      return 1;
    }
    // The last wait ends at the bound, so the last reading is taken there.
    await new Promise((resolve) => setTimeout(resolve, Math.min(EVERY_MS, left)));
  }
}

if (import.meta.main) process.exitCode = await main();
