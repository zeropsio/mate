/**
 * The reader's door: what waits on the person reading, across the organization, each application
 * and each Mate. A surface imports these and nothing else of the reader's.
 *
 * @module data/projections/viewer
 */
import type { Projection } from "../../store.ts";
import {
  needsOfViewer,
  type NeedsYouItem,
  type NeedsYouRead,
  type NeedsYouStand,
} from "./needsYou.ts";

export type { NeedsYouItem, NeedsYouRead, NeedsYouStand };

/** What waits on the reader: every item, its count, and each Mate's (`viewer.asks`). */
export const needsYou: Projection<string, NeedsYouRead> = needsOfViewer;
