// @effect-diagnostics nodeBuiltinImport:off -- Vite's build runs outside Effect.
/** Puts the files each address opens with into the built page (`src/lib/pageFilesBuild.logic.ts`). */
import * as NodeFS from "node:fs";
import type { Plugin } from "vite-plus";

import { addressFilesOf } from "../src/lib/pageFilesBuild.logic.ts";

/** Between the start-up script, which it must not delay, and the boot entry that reads it (`bootEntryPlugin`). */
export function pageFilesPlugin(web: string): Plugin {
  return {
    name: "mate:page-files",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        if (bundle === undefined) throw new Error("The page files need the build's own graph");
        const list = addressFilesOf(
          NodeFS.readdirSync(`${web}/src/routes`).map((name) => `src/routes/${name}`),
          Object.values(bundle).flatMap((file) =>
            file.type === "chunk"
              ? [
                  {
                    fileName: file.fileName,
                    of:
                      file.facadeModuleId === null
                        ? null
                        : file.facadeModuleId.replace(`${web}/`, ""),
                    isEntry: file.isEntry,
                    imports: file.imports,
                  },
                ]
              : [],
          ),
        );
        const json = JSON.stringify(list).replaceAll("<", "\\u003c");
        const startup = /<script type="module"[^>]* src="[^"]*"><\/script>/u.exec(html);
        if (startup === null) throw new Error("The page names no start-up script");
        const at = startup.index + startup[0].length;
        return `${html.slice(0, at)}\n    <script>window.__pageFiles=${json}</script>${html.slice(at)}`;
      },
    },
  };
}
