import type { ZeropsVersionRun } from "@t3tools/contracts";
import { DateTime } from "effect";

import type { AppAddress } from "./placeAddresses.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import type { AcceptedRunVersion } from "./runVersion.ts";

export type RunVersionLabel = Pick<AcceptedRunVersion, "title" | "acceptedAt">;

const runDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export function versionRunLabel(version: RunVersionLabel): string {
  return `${version.title} as accepted ${DateTime.formatIntl(DateTime.makeUnsafe(version.acceptedAt), runDate)}`;
}

export interface RunVersionSite {
  readonly line: AppAddress["line"];
  readonly addresses: ReadonlyArray<AppAddress>;
}

const runStateTitle = {
  running: "Running",
  starting: "Starting",
  failed: "Did not start",
  stopped: "Stopped",
} as const;

/** A published run supplies availability and hosts. HQ supplies the accepted version's name. */
export function runVersionSite(run: ZeropsVersionRun, version?: RunVersionLabel): RunVersionSite {
  const line: string[] = [runStateTitle[run.state]];
  if (version !== undefined) line.push(versionRunLabel(version));
  if (run.state === "failed" && run.reason !== undefined) line.push(run.reason);
  const addresses = new Map<string, AppAddress>();
  if (run.state === "running") {
    for (const { address: url, alias } of run.parts) {
      if (!isBrowsableUrl(url)) continue;
      const { hostname: host } = new URL(url);
      if (addresses.has(host)) continue;
      addresses.set(host, {
        key: host,
        host,
        url,
        place: "draft",
        kind: "running",
        part: alias,
        // The run publishes the addresses it serves at.
        state: "live",
        answers: "serves",
        open: true,
        tab: `Running · ${version?.title ?? host}`,
        line,
        versionKey: run.id,
      });
    }
  }
  return { line, addresses: [...addresses.values()] };
}
