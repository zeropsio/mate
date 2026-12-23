/**
 * The hash of each shape the engine stores for itself, which the server's build writes into its
 * bundle (`scripts/lib/state-shapes.ts`, `apps/server/vite.config.ts`): what was stored under
 * another one is not read. Run from source, nothing wrote it: the shape is this process's own, so
 * nothing written by other code is read.
 *
 * @module engine/store/builtShapes
 */
import * as SecureRandom from "effect/crypto/SecureRandom";
import type { OwnerKind } from "@t3tools/contracts";

declare const __MATE_STATE_SHAPES__: Readonly<Record<string, string>>;
const builtShapes: Readonly<Record<string, string>> =
  typeof __MATE_STATE_SHAPES__ === "undefined" ? {} : __MATE_STATE_SHAPES__;
const processShape = `source-${SecureRandom.uuidV4Unsafe()}`;

/** The shape of an owner kind's state, or of a finished run as it is sent (`sentRuns.ts`). */
export const builtShape = (of: OwnerKind | "sentRun"): string => builtShapes[of] ?? processShape;
