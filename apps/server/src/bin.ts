// @effect-diagnostics nodeBuiltinImport:off
// The code cache is turned on before any Effect module loads, so this stays on Node built-ins.
/**
 * The `mate` executable. V8's code cache is on before the CLI's modules compile: every
 * static import compiles before a module body runs, so the CLI comes in through import().
 * The cache sits beside the bundle, so zcp's install check (`mate --version`) writes a
 * version's cache before that version first starts, and removing the version removes it.
 */
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

NodeModule.enableCompileCache(NodePath.join(import.meta.dirname, ".compile-cache"));
const { runCli } = await import("./cli.ts");
runCli();
