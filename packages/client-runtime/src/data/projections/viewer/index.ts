/**
 * The reader's door: what waits on the person reading, across the organization, each application
 * and each Mate. A surface imports these and nothing else of the reader's.
 *
 * @module data/projections/viewer
 */
import type { Projection } from "../../store.ts";
import {
  changeWaitsOnViewer,
  needsOfApp,
  needsOfViewer,
  type NeedsYouApp,
  type NeedsYouItem,
  type NeedsYouRead,
  type NeedsYouPerson,
  type NeedsYouStand,
  type ReaderChangeKey,
} from "./needsYou.ts";

export type {
  NeedsYouApp,
  NeedsYouItem,
  NeedsYouRead,
  NeedsYouPerson,
  NeedsYouStand,
  ReaderChangeKey,
};

/** What waits on the reader: every item, its count, and each Mate's (`viewer.asks`). */
export const needsYou: Projection<string, NeedsYouRead> = needsOfViewer;

/** What waits on the reader in one application: its Board, its pages and its Mates' app bars. */
export const appNeedsYou: Projection<
  { readonly orgId: string; readonly appId: string },
  NeedsYouApp
> = needsOfApp;

/** HQ asks the reader for one change's next step: the waits-on-you mark on its phase glyph. */
export const changeWaitsOnYou: Projection<ReaderChangeKey, boolean> = changeWaitsOnViewer;
