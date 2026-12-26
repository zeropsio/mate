/**
 * `designs`: an application's designs as Git holds them (`@t3tools/shared/hqGitBrowse/designs`).
 * Its branches move with every save: read again on a new visit, never on a timer.
 *
 * @module zerops/gitBrowse/designs
 */
import { GitDesigns } from "@t3tools/shared/hqGitBrowse/designs";
import * as Schema from "effect/Schema";

export const designsRead = { query: Schema.Struct({}), value: GitDesigns, moving: true } as const;
