// @effect-diagnostics nodeBuiltinImport:off -- Vitest worker preload.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { reportReads } from "./unit-reads.ts";

// Loaded into each T1 worker before Vitest, so a unit with an environment of its own is seen too.
reportReads(NodePath.resolve(import.meta.dirname, "../.."), process.env.MATE_T1_READS!);
// The first line shows that reads are seen: t1.ts keeps nothing of a run whose report is missing.
NodeFS.existsSync(import.meta.filename);
