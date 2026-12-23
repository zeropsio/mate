import * as NodeModule from "node:module";

/**
 * The single source of truth for packages the server CLI bundle must NOT inline.
 *
 * `apps/server/vite.config.ts` derives what stays external to the bundle from
 * this list. A runtime package that is external but absent from the CLI's own
 * production install fails as soon as Node resolves it from the emitted
 * bundle.
 *
 * Entries are matched as prefixes (`id.startsWith(prefix)`), so they also cover
 * a package's platform-specific siblings — `node-gyp-build` covers
 * `node-gyp-build-optional-packages`, `@yuuang/` covers every `ffi-rs-*` binding.
 */
/**
 * External because Node actually loads them from disk at runtime.
 *
 * Native addons (.node), the JS wrappers that dlopen them by real path, and —
 * critically — the ordinary JS packages those wrappers require. An external
 * package is loaded from the real filesystem, so its own `require` also
 * resolves from the real filesystem; a dependency that was bundled away exists
 * only inside the emitted bundle and is unreachable there. This closure is
 * enforced by a test, not by inspection.
 */
export const CLI_RUNTIME_EXTERNAL_PREFIXES = [
  "node-pty",
  "sharp",
  "semver",
  "@img/",
  "ffi-rs",
  "@yuuang/",
  "@ff-labs/",
  "@msgpackr-extract/",
  "msgpackr-extract",
  "node-gyp-build",
  "node-addon-api",
  // Required by node-gyp-build-optional-packages. Not native, but in the
  // closure: without it, WSL gets MODULE_NOT_FOUND while Windows is fine.
  "detect-libc",
  // ws's optional accelerators. Nothing in this repo declares them, so they are
  // not in the staged production install and the packaged app does not ship
  // them either way -- ws wraps the require in try/catch and falls back to its
  // JS paths. They are listed because they were being inlined from the dev
  // store: both carry binding.gyp and prebuilds and load through
  // node-gyp-build, and a native loader inlined into a bundle chunk searches
  // for prebuilds that cannot be beside it. Listing them keeps that from
  // becoming real if either is ever declared as a dependency.
  "bufferutil",
  "utf-8-validate",
  // Tailwind's browser build: never imported, read whole from its package as the file the Mate
  // serves design pages at `/api/mate/design/tailwind.js`, so the package must be on disk.
  "@tailwindcss/browser",
  // A design's picture traced to SVG (Vectorise): its glue reads its wasm from its own folder
  // (`${__dirname}/vtracer_wasm_bg.wasm`), so the package must be on disk.
  "@visioncortex/vtracer",
] as const;

/**
 * External only so the bundler never has to resolve them.
 *
 * These are reached through a runtime-conditional dynamic import that Node
 * never takes, and they resolve `bun:*` specifiers that do not exist when
 * bundling for Node. Because Node never loads them, their dependency closure
 * does not need to be external — only the entry point must stay unbundled.
 */
const CLI_BUILD_ONLY_EXTERNAL_PREFIXES = [
  "@effect/platform-bun",
  "@effect/sql-sqlite-bun",
] as const;

const CLI_EXTERNAL_PACKAGE_PREFIXES = [
  ...CLI_RUNTIME_EXTERNAL_PREFIXES,
  ...CLI_BUILD_ONLY_EXTERNAL_PREFIXES,
] as const;

function isRuntimeExternalCliDependency(id: string): boolean {
  return CLI_RUNTIME_EXTERNAL_PREFIXES.some((prefix) => id.startsWith(prefix));
}

/**
 * True when `id` must stay out of the bundle.
 *
 * This has to be wired to the bundler's `neverBundle`, not just to
 * `alwaysBundle`. `alwaysBundle` only forces packages IN — returning false from
 * it means "no opinion", and the default then applies: a declared dependency
 * stays external, but a transitive one gets bundled. That is how
 * msgpackr-extract, node-gyp-build-optional-packages and detect-libc ended up
 * inlined while node-pty (a declared dependency) stayed external.
 */
export function isExternalCliDependency(id: string): boolean {
  return CLI_EXTERNAL_PACKAGE_PREFIXES.some((prefix) => id.startsWith(prefix));
}

/** True when the CLI bundle should inline `id` rather than leave it external. */
export function shouldBundleCliDependency(id: string): boolean {
  if (id.startsWith("node:")) return false;
  return !isExternalCliDependency(id);
}

/** Select direct dependency roots whose runtime closure belongs in the sidecar. */
export function selectCliRuntimeExternalDependencies(
  dependencies: Readonly<Record<string, string>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(dependencies).filter(([name]) => isRuntimeExternalCliDependency(name)),
  );
}

/**
 * Scan an emitted bundle chunk for runtime-external packages that were inlined.
 *
 * Configuring the bundler is not the same as checking what it produced. The
 * `alwaysBundle` predicate only forces packages IN; returning false from it
 * means "no opinion", so a transitive dependency still gets bundled by default.
 * msgpackr-extract, node-gyp-build-optional-packages and detect-libc were
 * inlined that way while every list-based test passed, which is why this reads
 * the artifact instead.
 *
 * `regionCount` is reported so the caller can tell "nothing was inlined" apart
 * from "the marker format changed and this scan no longer sees anything".
 *
 * `inlinedPackages` is every package seen in a region, which lets the caller
 * check the opposite direction too. Verifying only that externals are absent
 * would still pass if the bundler reverted to leaving everything external: the
 * scan would see source-file regions, report nothing inlined, and the packaged
 * backends would then fail with ERR_MODULE_NOT_FOUND because those packages
 * are not in the selected sidecar closure either.
 */
export function findInlinedExternalPackages(source: string): {
  readonly regionCount: number;
  readonly inlined: ReadonlyArray<string>;
  readonly inlinedPackages: ReadonlyArray<string>;
} {
  // Rolldown marks each inlined module with a `//#region <path>` line; newer
  // releases (vite-plus 1.4) emit a bare `// <path>` line instead.
  const regionPattern = /^\/\/(?:#region)?[ \t]+(\S+)[ \t]*$/gm;
  const packagePattern = /node_modules\/((?:@[^/\s]+\/)?[^/\s]+)\//g;

  let regionCount = 0;
  const inlined = new Set<string>();
  const inlinedPackages = new Set<string>();
  for (const region of source.matchAll(regionPattern)) {
    regionCount += 1;
    const regionPath = region[1] ?? "";
    for (const candidate of regionPath.matchAll(packagePattern)) {
      const name = candidate[1];
      if (name === undefined || name === ".pnpm") continue;
      inlinedPackages.add(name);
      if (isExternalCliDependency(name)) inlined.add(name);
    }
  }

  return {
    regionCount,
    inlined: [...inlined].sort(),
    inlinedPackages: [...inlinedPackages].sort(),
  };
}

/**
 * Package roots the emitted bundle imports STATICALLY, read off the artifact.
 *
 * The release manifest declares only what the bundle still resolves from disk
 * (see `selectCliRuntimeExternalDependencies`); everything else is inlined and
 * would be downloaded for nothing. Pruning against the bundler's config would
 * check the intent — this checks the output, the same reason
 * `findInlinedExternalPackages` exists.
 *
 * Static only. A static import must resolve or the process dies at load; every
 * dynamic one the bundle emits sits behind a runtime branch or a try/catch
 * (ws's optional accelerators, the bun entry points Node never takes), so
 * demanding those be installed would undo the prune.
 *
 * Line-anchored on purpose: docblocks quote import statements — effect's own
 * carry `import { ConfigProvider } from "effect"` — and a scan that reads a
 * comment as an import keeps 47 MB of already-inlined code in the manifest.
 * The word boundary earns its place the same way: effect's Schema codegen holds
 * `importDeclarations: [\`import * as Option from "effect/Option"\`]` as data,
 * and `import` is a prefix of that identifier.
 */
export function findStaticImportedPackages(source: string): ReadonlyArray<string> {
  const roots = new Set<string>();

  const record = (specifier: string) => {
    if (specifier.startsWith(".") || specifier.startsWith("/")) return;
    const segments = specifier.split("/");
    const root = specifier.startsWith("@") ? segments.slice(0, 2).join("/") : (segments[0] ?? "");
    if (root.length === 0 || NodeModule.isBuiltin(root)) return;
    roots.add(root);
  };

  // `import … from "x"` / `export … from "x"`, then the side-effect
  // `import "x"` form. Split in two so `export default "x"` — a string, not a
  // specifier — cannot match.
  for (const match of source.matchAll(
    /^[ \t]*(?:import|export)\b[^;\n]*?\bfrom\s*["']([^"']+)["']/gm,
  )) {
    if (match[1] !== undefined) record(match[1]);
  }
  for (const match of source.matchAll(/^[ \t]*import\b\s*["']([^"']+)["']/gm)) {
    if (match[1] !== undefined) record(match[1]);
  }

  return [...roots].sort();
}
