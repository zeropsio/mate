#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalFetch:off -- a CI step over the Zerops API.
/**
 * Cancels the production web builds a newer release has superseded. Each `web-v*` tag starts one
 * Zerops build pipeline on the production web service through Zerops' git trigger, and the
 * pipelines run one at a time, so tags cut minutes apart queue and each builds for minutes though
 * only the newest is ever served. Run after `release-web.ts` cut `--tag`, this cancels every
 * build of an older `web-v*` tag on the service still waiting to build, never the one running; the newest
 * tag's commit contains theirs, so its build serves what they would have.
 *
 *   ZEROPS_TOKEN=… node scripts/cancel-superseded-web-builds.ts --tag web-v0.1.42 --service <id> [--dry-run]
 *
 * The token reaches the service's project with the right to cancel its builds; the service is
 * named by the caller (release-web.yml: the ZEROPS_PROD_WEB_SERVICE variable). Without either it
 * cancels nothing and says so. A build is cancelled as the GUI's Cancel build does it
 * (`PUT /app-version/{id}/cancel-build`). A cancel Zerops refuses leaves that build to run as before: it
 * is a warning, never a failed release. Each cancel prints `CANCELLED <tag> <app version id>`.
 */
import * as NodeUtil from "node:util";

const API = "https://api.app-prg1.zerops.io/api/rest/public";
// Both lists come newest first (read live on production, 12-11), so the builds still waiting or
// running are among the first read.
const LISTED = 50;

export interface BuildProcess {
  readonly id: string;
  readonly actionName: string;
  readonly status: string;
  readonly appVersion?: { readonly id: string } | null;
}

export interface AppVersion {
  readonly id: string;
  readonly status?: string;
  readonly githubIntegration?: { readonly tagName?: string | null } | null;
}

export const versionOf = (tag: string): ReadonlyArray<number> | undefined => {
  const match = /^web-v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  return match ? match.slice(1).map(Number) : undefined;
};

export const older = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean => {
  const at = a.findIndex((part, index) => part !== b[index]);
  return at !== -1 && (a[at] ?? 0) < (b[at] ?? 0);
};

/**
 * The builds `tag` supersedes: each build process still waiting (never the running one) whose app version was
 * built from an older `web-v*` tag. A build of no tag (a deploy by hand) or of a newer one stays.
 */
export const supersededBuilds = (
  processes: ReadonlyArray<BuildProcess>,
  versions: ReadonlyArray<AppVersion>,
  tag: string,
): ReadonlyArray<{ readonly appVersionId: string; readonly tag: string }> => {
  const newest = versionOf(tag);
  if (newest === undefined) return [];
  const tagOf = new Map(
    versions.map((version) => [version.id, version.githubIntegration?.tagName]),
  );
  return processes.flatMap((build) => {
    if (build.actionName !== "stack.build") return [];
    // The running build is never cancelled: tags come faster than a build ends, so cancelling it on
    // each new tag left none to finish (12-11: 1042, 1044 and 1046 cancelled mid-build, production
    // web stuck). It finishes, then the newest waiting build runs.
    if (build.status !== "PENDING") return [];
    const appVersionId = build.appVersion?.id;
    const built = appVersionId ? tagOf.get(appVersionId) : undefined;
    const version = built ? versionOf(built) : undefined;
    return appVersionId && built && version && older(version, newest)
      ? [{ appVersionId, tag: built }]
      : [];
  });
};

export const call = async (token: string, method: string, path: string): Promise<unknown> => {
  // A read Zerops never answers ends here, so a caller's own bound and retry hold.
  const response = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${method} ${path.split("?")[0]} answered ${response.status}`);
  return response.json();
};

export const listOf = <A>(body: unknown): ReadonlyArray<A> =>
  body !== null && typeof body === "object" && Array.isArray((body as { list?: unknown }).list)
    ? (body as { list: ReadonlyArray<A> }).list
    : [];

async function main(): Promise<void> {
  const { values } = NodeUtil.parseArgs({
    options: {
      tag: { type: "string" },
      service: { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const tag = values.tag ?? "";
  if (versionOf(tag) === undefined) throw new Error(`--tag names no web-v<x.y.z> tag: "${tag}"`);
  const service = values.service ?? "";
  const token = process.env.ZEROPS_TOKEN ?? "";
  if (token === "" || service === "") {
    console.log(
      `::notice::no Zerops token or no service named: builds older than ${tag} are left to run`,
    );
    return;
  }
  const [processes, versions] = await Promise.all([
    call(token, "GET", `/service-stack/${service}/process?limit=${LISTED}`),
    call(token, "GET", `/service-stack/${service}/app-version?limit=${LISTED}`),
  ]);
  const builds = listOf<BuildProcess>(processes).filter(
    (build) => build.actionName === "stack.build",
  );
  const tags = listOf<AppVersion>(versions).flatMap((version) => {
    const name = version.githubIntegration?.tagName;
    return name ? [name] : [];
  });
  // What was read, so a log shows a read that found nothing apart from one that read nothing.
  console.log(
    `read ${builds.length} builds (${builds.filter((build) => build.status === "PENDING" || build.status === "RUNNING").length} waiting or running), ${tags.length} tagged versions, newest ${tags[0] ?? "none"}`,
  );
  const superseded = supersededBuilds(listOf(processes), listOf(versions), tag);
  if (superseded.length === 0) console.log(`no build older than ${tag} waits or runs`);
  for (const build of superseded) {
    if (values["dry-run"]) {
      console.log(`would cancel ${build.tag} ${build.appVersionId} (superseded by ${tag})`);
      continue;
    }
    try {
      await call(token, "PUT", `/app-version/${build.appVersionId}/cancel-build`);
      console.log(`CANCELLED ${build.tag} ${build.appVersionId} (superseded by ${tag})`);
    } catch (error) {
      console.log(
        `::warning::${build.tag}'s build ${build.appVersionId} was not cancelled and runs on: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    // Reading the queue failed: the builds run on as before, and the release itself stands.
    console.log(
      `::warning::superseded web builds not cancelled: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
}
