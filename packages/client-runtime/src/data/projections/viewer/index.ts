/**
 * The reader's door: what waits on the person reading, across the organization, each application
 * and each Mate. A surface imports these and nothing else of the reader's.
 *
 * @module data/projections/viewer
 */
import type { Projection } from "../../store.ts";
import {
  changeWaitsOnViewer,
  needsOfViewer,
  type NeedsYouItem,
  type NeedsYouRead,
  type NeedsYouPerson,
  type NeedsYouStand,
  type ReaderChangeKey,
} from "./needsYou.ts";

export type { NeedsYouItem, NeedsYouRead, NeedsYouPerson, NeedsYouStand, ReaderChangeKey };

/** What waits on the reader: every item, its count, and each Mate's (`viewer.asks`). */
export const needsYou: Projection<string, NeedsYouRead> = needsOfViewer;

/** HQ asks the reader for one change's next step: the waits-on-you mark on its phase glyph. */
export const changeWaitsOnYou: Projection<ReaderChangeKey, boolean> = changeWaitsOnViewer;
