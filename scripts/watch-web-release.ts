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
 * bound.
 *
 * A build the platform broke (its process failed with `containerAction`, 12-15: web-v0.1.1318
 * "unexpected EOF" while CI was green) is deployed again after 10 s, 1 min and 5 min: Zerops
 * builds a tag only when it is pushed, so `release-web.ts --again` cuts the next tag at the same
 * commit and the watch follows that tag; a newer release's tag ends the watch, since that release
 * deploys the commit and judges production. A build whose own command failed (`commandExec`) fails
 * the run: the same commit fails again. A person's re-run (`--rerun`) deploys a failed tag again
 * whatever broke it, once, then follows the same rule. The token reads the service's app versions and processes (release-web.yml:
 * ZEROPS_PROD_BUILD_TOKEN); without it or the service the watch fails, since it cannot see.
 */
import * as NodeChildProcess from "node:child_process";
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

// The waits before each new deploy of a failed release (OWNER.md, External services).
const AGAIN_AFTER_MS = [10_000, 60_000, 300_000] as const;

/**
 * How long to wait before deploying a failed release again, or none: after a build Zerops' platform
 * broke (`containerAction`), up to three times; after any other failure only on a person's re-run,
 * whose first new deploy is their own choice. A cancelled build is never deployed again: a person
 * cancelled it. `code` is the failed process's error code, absent when it could not be read.
 */
export const againAfter = (
  status: string,
  code: string | undefined,
  deployedAgain: number,
  rerun: boolean,
): number | undefined => {
  if (status === "CANCELLED") return undefined;
  const platform = code === "containerAction";
  if (!platform && !(rerun && deployedAgain === 0)) return undefined;
  return AGAIN_AFTER_MS[deployedAgain];
};

interface Process {
  readonly actionName: string;
  readonly status: string;
  readonly appVersion?: { readonly id: string } | null;
  readonly error?: unknown;
}

const failure = async (
  token: string,
  service: string,
  appVersionId: string,
): Promise<{ readonly code?: string; readonly words: string }> => {
  try {
    const processes = listOf<Process>(
      await call(token, "GET", `/service-stack/${service}/process?limit=50`),
    );
    const failed = processes.find(
      (each) => each.appVersion?.id === appVersionId && each.status !== "FINISHED",
    );
    if (!failed) return { words: "" };
    const code = (failed.error as { code?: unknown } | null | undefined)?.code;
    return {
      ...(typeof code === "string" ? { code } : {}),
      words: `${failed.actionName} ${failed.status}: ${JSON.stringify(failed.error)}`,
    };
  } catch (error) {
    return {
      words: `its process unread: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
};

// Cuts the next tag at `tag`'s commit; answers that tag, or undefined when a newer release has one.
const deployAgain = (tag: string): string | undefined => {
  const out = NodeChildProcess.execFileSync(
    process.execPath,
    [new URL("./release-web.ts", import.meta.url).pathname, "--again", tag],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  process.stdout.write(out);
  return /^RELEASED (web-v\d+\.\d+\.\d+) /mu.exec(out)?.[1];
};

async function main(): Promise<number> {
  const { values } = NodeUtil.parseArgs({
    options: {
      tag: { type: "string" },
      service: { type: "string" },
      rerun: { type: "boolean", default: false },
    },
  });
  let tag = values.tag ?? "";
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
  let deadline = Date.now() + BOUND_MS;
  let last = "";
  let deployedAgain = 0;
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
        case "failed": {
          const { code, words } = await failure(token, service, verdict.appVersionId);
          const wait = againAfter(verdict.status, code, deployedAgain, values.rerun);
          if (wait === undefined) {
            console.log(
              `::error::${tag} does not reach production: app version ${verdict.appVersionId} ${verdict.status}; ${words}`,
            );
            return 1;
          }
          console.log(
            `::warning::${tag}'s build ${verdict.appVersionId} ${verdict.status} (${words}); deploying its commit again in ${wait / 1000} s`,
          );
          await new Promise((resolve) => setTimeout(resolve, wait));
          let next: string | undefined;
          try {
            next = deployAgain(tag);
          } catch (error) {
            console.log(
              `::error::${tag} could not be deployed again: ${error instanceof Error ? error.message : String(error)}`,
            );
            return 1;
          }
          if (next === undefined) {
            console.log(`::notice::a newer release deploys ${tag}'s commit and judges production`);
            return 0;
          }
          deployedAgain += 1;
          tag = next;
          deadline = Date.now() + BOUND_MS;
          last = "";
          continue;
        }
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
