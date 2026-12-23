/**
 * The start-up script holds the first screen's code only: every page load waits for the whole of it
 * before its first word. The build refuses one that grew past its size or reached a library no
 * first screen draws with, and prints the imports that brought it in.
 */
import type { Plugin } from "vite-plus";

/**
 * The start-up script's most bytes, minified and uncompressed. It stands about 0.4 MB over what the
 * first screen takes. Raise it by hand, with the reason here, only for code the first screen draws.
 */
export const STARTUP_SCRIPT_MAX_BYTES = 5_600_000;

/** Libraries the start-up script never holds, by package. A surface that needs one is lazy. */
const NEVER_AT_STARTUP: ReadonlyArray<{ readonly what: string; readonly packages: RegExp }> = [
  {
    what: "the Markdown reader",
    packages: /^(?:micromark|mdast-util-|remark-|react-markdown$|unified$|marked$)/u,
  },
  { what: "the editor", packages: /^(?:@lexical\/|lexical$)/u },
  { what: "the HTML reader", packages: /^(?:parse5$|htmlparser2$|rehype-|hast-util-)/u },
  { what: "the YAML reader", packages: /^(?:yaml$|js-yaml$)/u },
];

const packageOf = (id: string): string | undefined =>
  /^.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/u.exec(id)?.[1]?.replaceAll("\\", "/");

export interface StartupScript {
  readonly bytes: number;
  /** The modules it holds, by id. */
  readonly modules: ReadonlyArray<string>;
  /** The module the page starts. */
  readonly entry: string;
  /** What a module imports statically. */
  readonly importsOf: (id: string) => ReadonlyArray<string>;
}

/** The shortest way from the script's entry to `target`, both included. */
function importChain(script: StartupScript, target: string): ReadonlyArray<string> {
  const from = new Map<string, string | null>([[script.entry, null]]);
  // A map's keys are walked in the order they were added, those added on the way too.
  for (const id of from.keys()) {
    if (id === target) break;
    for (const next of script.importsOf(id)) if (!from.has(next)) from.set(next, id);
  }
  const chain: string[] = [];
  for (let id: string | null | undefined = from.has(target) ? target : null; id; id = from.get(id))
    chain.unshift(id);
  return chain.length === 0 ? [target] : chain;
}

/** Why the build refuses the script, with `root` cut from the paths it names; `null` where it does not. */
export function startupScriptRefusal(script: StartupScript, root: string): string | null {
  const named = (id: string) => id.replace(`${root}/`, "");
  const refusals = NEVER_AT_STARTUP.flatMap(({ what, packages }) => {
    const chains = script.modules
      .filter((id) => packages.test(packageOf(id) ?? ""))
      .map((id) => importChain(script, id));
    const shortest = chains.toSorted((left, right) => left.length - right.length)[0];
    if (shortest === undefined) return [];
    return [
      `The start-up script holds ${what}. Import it lazily where this chain first leaves the first screen:\n  ${shortest.map(named).join("\n  > ")}`,
    ];
  });
  if (script.bytes > STARTUP_SCRIPT_MAX_BYTES) {
    refusals.push(
      `The start-up script is ${script.bytes} bytes, over its ${STARTUP_SCRIPT_MAX_BYTES} (STARTUP_SCRIPT_MAX_BYTES in apps/web/scripts/startupScript.ts). Import what the first screen does not draw lazily; T3CODE_WEB_ANALYZE=1 lists the modules by size.`,
    );
  }
  return refusals.length === 0 ? null : refusals.join("\n\n");
}

/** Refuses the app's build by `startupScriptRefusal`; the harness's pages are no start-up. */
export function startupScriptPlugin(root: string): Plugin {
  return {
    name: "mate:startup-script",
    apply: "build",
    generateBundle(_, bundle) {
      const page = Object.values(bundle).find(
        (file) => file.type === "chunk" && file.isEntry && file.name === "index",
      );
      if (page?.type !== "chunk" || page.facadeModuleId === null)
        this.error("The build has no `index` entry, so its start-up script cannot be measured.");
      const files = new Set([page.fileName]);
      for (const name of files) {
        const file = bundle[name];
        if (file?.type === "chunk") for (const next of file.imports) files.add(next);
      }
      const chunks = [...files].flatMap((name) => {
        const file = bundle[name];
        return file?.type === "chunk" ? [file] : [];
      });
      const refusal = startupScriptRefusal(
        {
          bytes: chunks.reduce((sum, file) => sum + new TextEncoder().encode(file.code).length, 0),
          modules: chunks.flatMap((file) => file.moduleIds),
          entry: page.facadeModuleId,
          importsOf: (id) => this.getModuleInfo(id)?.importedIds ?? [],
        },
        root,
      );
      if (refusal !== null) this.error(refusal);
    },
  };
}
