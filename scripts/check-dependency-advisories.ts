#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off -- Repository check CLI over the registry's advisories.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

// Fails on a High or Critical advisory of a dependency that runs where a stranger can reach it,
// unless ACCEPTED holds its id with why it is not reachable and until when. That is the server's
// and the workspace packages' production tree, and the web's whole tree with its devDependencies:
// the webpool runs the web's Vite dev server on a public preview port (zerops.yml setup webpool,
// which installs "@t3tools/web..."), so vite-plus and its kin are a reached surface there. The
// mobile and desktop apps, the scripts and the tooling ship nothing of a Mate. A new advisory on
// that tree turns main red until it is fixed or accepted here; an acceptance that matches no
// advisory any more fails too, so the list never holds a stale pass.
// Reachability is read from those importers' own installed tree, not from the audit's paths,
// which pnpm cuts at 100 per version (a version shared with the mobile app showed only mobile
// paths). An audit that gives no advisories object fails: unreadable is not clean.

/** Importers whose production dependencies run in a Mate or in a person's browser. */
const PRODUCTION_IMPORTERS = ["./apps/server", "./packages/*"];
/** The web with its workspace dependencies, all of it as the webpool installs it to run Vite. */
const DEV_SERVER_IMPORTERS = ["@t3tools/web..."];

/** Advisories read and judged unreachable: the reason, and the day the acceptance ends. */
export const ACCEPTED: Readonly<Record<string, { readonly why: string; readonly until: string }>> =
  {};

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
  const reached = new Set<string>();
  const failing = Object.values(audit.advisories ?? {})
    .filter((advisory) => advisory.severity === "high" || advisory.severity === "critical")
    .flatMap((advisory) => {
      const id = advisory.github_advisory_id ?? advisory.module_name;
      const versions = advisory.findings
        .map((finding) => `${advisory.module_name}@${finding.version}`)
        .filter((version) => shipped.has(version));
      if (!versions.length) return [];
      reached.add(id);
      const acceptance = Object.hasOwn(accepted, id) ? accepted[id] : undefined;
      if (acceptance && acceptance.until >= today) return [];
      return [
        `${advisory.severity} ${id} ${versions.join(", ")}: ${advisory.title ?? ""}${acceptance ? ` (accepted until ${acceptance.until}, ended)` : ""}`,
      ];
    });
  const stale = Object.keys(accepted)
    .filter((id) => !reached.has(id))
    .map(
      (id) =>
        `stale ${id}: accepted, but no High or Critical advisory reaches it any more; remove it`,
    );
  return [...failing, ...stale];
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
  const lists = [
    vp(root, [
      "list",
      "-r",
      "--prod",
      "--parseable",
      "--long",
      "--depth",
      "100",
      ...PRODUCTION_IMPORTERS.flatMap((importer) => ["--filter", importer]),
    ]),
    vp(root, [
      "list",
      "-r",
      "--parseable",
      "--long",
      "--depth",
      "100",
      ...DEV_SERVER_IMPORTERS.flatMap((importer) => ["--filter", importer]),
    ]),
  ];
  const shipped = shippedVersions(lists.map((list) => list.stdout ?? "").join("\n"));
  const list = lists.find((each) => each.status !== 0) ?? lists[0]!;
  if (list.status !== 0 || shipped.size === 0) {
    console.error(
      `dependency advisories: the shipped dependency list failed (exit ${list.status})`,
    );
    console.error((list.stderr ?? "").slice(-2000));
    return 1;
  }
  const result = vp(root, ["audit", "--json"]);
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
      : `dependency advisories: none High or Critical reach the server, the web or its dev server (${shipped.size} reached versions)`,
  );
  return failing.length ? 1 : 0;
}

if (import.meta.main) {
  const root = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
  process.exitCode = run(root);
}
