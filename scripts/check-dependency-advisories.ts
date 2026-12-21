#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository check CLI over the registry's advisories.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

// Fails on a High or Critical advisory of a production dependency the server or the web ships
// (they bundle the workspace packages), unless ACCEPTED holds its id with why it is not reachable.
// The mobile and desktop apps, the scripts and the tooling ship nothing of a Mate; a new advisory
// that reaches the server or web turns main red until it is fixed or accepted here.

/** Importers whose production dependencies run in a Mate or in a person's browser. */
const SHIPPED_IMPORTER = /^(apps__server|apps__web|packages__[\w-]+)$/u;

/** Advisories read and judged unreachable, each with the reason; remove one once its fix lands. */
export const ACCEPTED: Readonly<Record<string, string>> = {
  "GHSA-hrxw-jjj6-2g2j":
    "dompurify before 3.5.0 with SAFE_FOR_TEMPLATES: neither the web nor mermaid sets that option",
};

type Audit = {
  readonly advisories?: Readonly<
    Record<
      string,
      {
        readonly github_advisory_id?: string;
        readonly module_name: string;
        readonly severity: string;
        readonly title?: string;
        readonly findings: ReadonlyArray<{ readonly paths: ReadonlyArray<string> }>;
      }
    >
  >;
};

/** The advisories that fail the check: High or Critical, on a shipped importer's path, not accepted. */
export function reachableAdvisories(
  audit: Audit,
  accepted: Readonly<Record<string, string>> = ACCEPTED,
): ReadonlyArray<string> {
  return Object.values(audit.advisories ?? {})
    .filter((advisory) => advisory.severity === "high" || advisory.severity === "critical")
    .filter((advisory) => !Object.hasOwn(accepted, advisory.github_advisory_id ?? ""))
    .flatMap((advisory) => {
      const paths = advisory.findings
        .flatMap((finding) => finding.paths)
        .filter((path) => SHIPPED_IMPORTER.test(path.split(">")[0] ?? ""));
      return paths.length
        ? [
            `${advisory.severity} ${advisory.github_advisory_id ?? advisory.module_name} ${advisory.module_name}: ${advisory.title ?? ""} (${paths[0]})`,
          ]
        : [];
    });
}

function run(root: string): number {
  const result = NodeChildProcess.spawnSync("vp", ["pm", "audit", "--production", "--json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  let audit: Audit;
  try {
    audit = JSON.parse(result.stdout) as Audit;
  } catch {
    console.error(`dependency advisories: the audit gave no report (exit ${result.status})`);
    console.error(result.stderr.slice(-2000));
    return 1;
  }
  const failing = reachableAdvisories(audit);
  for (const line of failing) console.error(line);
  console.log(
    failing.length
      ? `dependency advisories: ${failing.length} High or Critical reach the server or web; fix them or accept them in scripts/check-dependency-advisories.ts with the reason`
      : "dependency advisories: none High or Critical reach the server or web",
  );
  return failing.length ? 1 : 0;
}

if (import.meta.main) {
  const root = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
  process.exitCode = run(root);
}
