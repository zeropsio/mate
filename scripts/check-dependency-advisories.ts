#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off -- Repository check CLI over the registry's advisories.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

// Fails on a High or Critical advisory of a production dependency the server or the web ships
// (they bundle the workspace packages), unless ACCEPTED holds its id with why it is not reachable
// and until when. The mobile and desktop apps, the scripts and the tooling ship nothing of a Mate;
// a new advisory that reaches the server or web turns main red until it is fixed or accepted here.
// Reachability is read from the shipped importers' own production tree, not from the audit's
// paths, which pnpm cuts at 100 per version (a version shared with the mobile app showed only
// mobile paths). An audit that gives no advisories object fails: unreadable is not clean.

/** Importers whose production dependencies run in a Mate or in a person's browser. */
const SHIPPED_IMPORTERS = ["./apps/server", "./apps/web", "./packages/*"];

/** Advisories read and judged unreachable: the reason, and the day the acceptance ends. */
export const ACCEPTED: Readonly<Record<string, { readonly why: string; readonly until: string }>> =
  {
    "GHSA-hrxw-jjj6-2g2j": {
      why: "dompurify before 3.5.0 with SAFE_FOR_TEMPLATES: neither the web nor mermaid sets that option",
      until: "2027-03-31",
    },
    "GHSA-ghv9-86vm-4v8m": {
      why: "cross-spawn 7.0.6 via the MCP SDK in the server: Windows only, and the server runs on Linux in a Mate, with no Windows build shipped",
      until: "2027-03-31",
    },
    "GHSA-m6qr-m48x-3xhh": {
      why: "cross-spawn 7.0.6 via the MCP SDK in the server: Windows only, and the server runs on Linux in a Mate, with no Windows build shipped",
      until: "2027-03-31",
    },
    "GHSA-w3gc-668g-rf8f": {
      why: "cross-spawn 7.0.6 via the MCP SDK in the server: Windows only, and the server runs on Linux in a Mate, with no Windows build shipped",
      until: "2027-03-31",
    },
  };

type Audit = {
  readonly error?: unknown;
  readonly advisories?: Readonly<
    Record<
      string,
      {
        readonly github_advisory_id?: string;
        readonly module_name: string;
        readonly severity: string;
        readonly title?: string;
        readonly findings: ReadonlyArray<{ readonly version: string }>;
      }
    >
  >;
};

/**
 * The lines that fail the check: High or Critical advisories whose module version is in
 * `shipped` (name@version) and that are not accepted until after `today` (YYYY-MM-DD).
 */
export function reachableAdvisories(
  audit: Audit,
  shipped: ReadonlySet<string>,
  today: string,
  accepted: typeof ACCEPTED = ACCEPTED,
): ReadonlyArray<string> {
  return Object.values(audit.advisories ?? {})
    .filter((advisory) => advisory.severity === "high" || advisory.severity === "critical")
    .flatMap((advisory) => {
      const id = advisory.github_advisory_id ?? advisory.module_name;
      const versions = advisory.findings
        .map((finding) => `${advisory.module_name}@${finding.version}`)
        .filter((version) => shipped.has(version));
      if (!versions.length) return [];
      const acceptance = Object.hasOwn(accepted, id) ? accepted[id] : undefined;
      if (acceptance && acceptance.until >= today) return [];
      return [
        `${advisory.severity} ${id} ${versions.join(", ")}: ${advisory.title ?? ""}${acceptance ? ` (accepted until ${acceptance.until}, ended)` : ""}`,
      ];
    });
}

/** An audit that answered an error, or no advisories object: unreadable, which is not clean. */
export function auditUnreadable(audit: Audit): boolean {
  return (
    audit.error !== undefined || typeof audit.advisories !== "object" || audit.advisories === null
  );
}

/** name@version of every production dependency of the shipped importers, from `list --parseable --long`. */
export function shippedVersions(parseable: string): ReadonlySet<string> {
  return new Set(
    parseable
      .split("\n")
      .filter((line) => line.includes("/node_modules/"))
      .map((line) => line.slice(line.lastIndexOf(":") + 1).trim())
      .filter((entry) => entry.lastIndexOf("@") > 0),
  );
}

function vp(root: string, args: ReadonlyArray<string>) {
  return NodeChildProcess.spawnSync("vp", ["pm", ...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    timeout: 180_000,
  });
}

function run(root: string): number {
  const list = vp(root, [
    "list",
    "-r",
    "--prod",
    "--parseable",
    "--long",
    "--depth",
    "100",
    ...SHIPPED_IMPORTERS.flatMap((importer) => ["--filter", importer]),
  ]);
  const shipped = shippedVersions(list.stdout ?? "");
  if (list.status !== 0 || shipped.size === 0) {
    console.error(
      `dependency advisories: the shipped dependency list failed (exit ${list.status})`,
    );
    console.error((list.stderr ?? "").slice(-2000));
    return 1;
  }
  const result = vp(root, ["audit", "--production", "--json"]);
  let audit: Audit;
  try {
    audit = JSON.parse(result.stdout) as Audit;
  } catch {
    console.error(`dependency advisories: the audit gave no report (exit ${result.status})`);
    console.error((result.stderr ?? "").slice(-2000));
    return 1;
  }
  if (auditUnreadable(audit)) {
    console.error(
      `dependency advisories: the audit is unreadable (exit ${result.status}); re-run the step`,
    );
    console.error(result.stdout.slice(0, 2000));
    return 1;
  }
  const failing = reachableAdvisories(audit, shipped, new Date().toISOString().slice(0, 10));
  for (const line of failing) console.error(line);
  console.log(
    failing.length
      ? `dependency advisories: ${failing.length} failing; fix each, or accept it in scripts/check-dependency-advisories.ts with the reason and an end day`
      : `dependency advisories: none High or Critical reach the server or web (${shipped.size} shipped versions)`,
  );
  return failing.length ? 1 : 0;
}

if (import.meta.main) {
  const root = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
  process.exitCode = run(root);
}
