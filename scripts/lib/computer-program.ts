// @effect-diagnostics nodeBuiltinImport:off -- A build's own step, before any Effect runtime.
import * as NodePath from "node:path";
import type { build as viteBuild } from "vite-plus";

import type { ConnectorRelease } from "@t3tools/shared/connectorReleases";

/** The program's source and what it carries: every repository file its bundle is made of starts here. */
export const COMPUTER_PROGRAM_SOURCE = "apps/server/src/zerops/computer/host/main.ts";

/**
 * The program a person's own computer runs, as the one file it is downloaded as. `release` makes it the
 * published one (`host/release.ts`). Zerops builds the web with the web's packages alone, so the builder
 * is the caller's and nothing here is found through the server's own packages.
 */
export async function buildComputerProgram(
  build: typeof viteBuild,
  repositoryRoot: string,
  release?: ConnectorRelease,
): Promise<string> {
  const server = NodePath.join(repositoryRoot, "apps/server");
  const built = await build({
    configFile: false,
    logLevel: "warn",
    root: server,
    resolve: {
      alias: [
        {
          find: /^@t3tools\/shared\/(.+)$/u,
          replacement: NodePath.join(repositoryRoot, "packages/shared/src/$1.ts"),
        },
      ],
    },
    ...(release && { define: { __CONNECTOR_RELEASE__: JSON.stringify(release) } }),
    ssr: { noExternal: true, target: "node" },
    build: {
      ssr: NodePath.join(repositoryRoot, COMPUTER_PROGRAM_SOURCE),
      write: false,
      emptyOutDir: false,
      copyPublicDir: false,
      minify: false,
      sourcemap: false,
      target: "node24",
      rolldownOptions: {
        moduleTypes: { ".tgz": "base64" },
        output: { codeSplitting: false, entryFileNames: "program.mjs" },
      },
    },
  });
  const files = (Array.isArray(built) ? built : [built]).flatMap((output) =>
    "output" in output ? output.output : [],
  );
  const [program] = files;
  if (files.length !== 1 || program?.type !== "chunk") {
    throw new Error("The connector's program did not come out as one file");
  }
  return program.code;
}
