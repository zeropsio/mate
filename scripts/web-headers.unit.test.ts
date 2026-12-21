// @effect-diagnostics nodeBuiltinImport:off -- it reads the repository's zerops.yml.
import { expect, it } from "vite-plus/test";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { parse as parseYaml } from "yaml";

interface Setup {
  readonly setup: string;
  readonly run?: {
    readonly routing?: {
      readonly headers?: ReadonlyArray<{ for: string; values: Record<string, string> }>;
    };
  };
}

const zerops = (
  parseYaml(
    NodeFS.readFileSync(NodePath.join(import.meta.dirname, "..", "zerops.yml"), "utf8"),
  ) as { zerops: ReadonlyArray<Setup> }
).zerops;
const pageHeaders = (name: string) =>
  zerops.find((one) => one.setup === name)?.run?.routing?.headers?.find((one) => one.for === "/*")
    ?.values;

// witness: zerops.yml | Content-Security-Policy: '"frame-ancestors ''self''" always' → Content-Security-Policy: '"frame-ancestors *" always'
it("GA-FRAMING: The hosted web's page (production and the test targets' staging) may be framed only by its own origin, and tells another site at most its origin; breaks: another site frames a signed-in Mate web under its own overlay and the person's click approves or merges", () => {
  for (const name of ["prod", "staging"]) {
    expect(pageHeaders(name), name).toMatchObject({
      "Content-Security-Policy": `"frame-ancestors 'self'" always`,
      "X-Frame-Options": "'SAMEORIGIN' always",
      "Referrer-Policy": "'strict-origin-when-cross-origin' always",
      "Cache-Control": "'no-cache' always",
      "X-Content-Type-Options": "'nosniff' always",
    });
  }
});
