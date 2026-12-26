/**
 * The reader's door: what waits on the person reading, across the organization, each application
 * and each Mate. A surface imports these and nothing else of the reader's.
 *
 * @module data/projections/viewer
 */
import type { Projection } from "../../store.ts";
import {
  changeWaitsOnViewer,
  crewWaitsOfViewer,
  needsOfApp,
  needsOfViewer,
  releaseWaitOfViewer,
  type CrewWaitsRead,
  type NeedsYouApp,
  type NeedsYouItem,
  type NeedsYouRead,
  type NeedsYouPerson,
  type ReaderChangeKey,
  type ReleaseWait,
} from "./needsYou.ts";

export type {
  CrewWaitsRead,
  NeedsYouApp,
  NeedsYouItem,
  NeedsYouRead,
  NeedsYouPerson,
  ReaderChangeKey,
  ReleaseWait,
};

/** What waits on the reader: every item, its count, and each Mate's (`viewer.asks`). */
export const needsYou: Projection<string, NeedsYouRead> = needsOfViewer;

/** What each Mate's crews wait on the reader for, for the Mates whose word is of now (the bell). */
export const crewWaits: Projection<string, CrewWaitsRead> = crewWaitsOfViewer;

/** What waits on the reader in one application: its Board, its pages and its Mates' app bars. */
export const appNeedsYou: Projection<
  { readonly orgId: string; readonly appId: string },
  NeedsYouApp
> = needsOfApp;

/** Whether an application's release waits on the reader now, where a pressed notification lands. */
export const releaseWait: Projection<
  { readonly orgId: string; readonly appId: string },
  ReleaseWait
> = releaseWaitOfViewer;

/** HQ asks the reader for one change's next step: the waits-on-you mark on its phase glyph. */
export const changeWaitsOnYou: Projection<ReaderChangeKey, boolean> = changeWaitsOnViewer;
