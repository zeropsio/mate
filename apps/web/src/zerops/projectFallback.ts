/**
 * What a screen holds of the project door (`projectList`, `projectOffers`, `projectRelease`) until
 * it names a project to read or the account store answers: nothing read, nothing offered. Each is
 * the door's own unread answer; a screen hands it to `useProjection` as the door's fallback.
 */
import type { ReleaseSheetRead } from "@t3tools/client-runtime/zerops/work/releaseSheet";
import type { MergedGateState } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { Atom } from "effect/reactivity";

export const UNREAD_PROJECT_LIST = Atom.make({
  known: false,
  projects: [],
  names: {},
});

export const UNREAD_PROJECT_OFFERS = Atom.make({
  app: undefined,
  org: undefined,
  putLive: false,
  addStage: false,
  editAccess: undefined,
  actions: [],
  readOnly: false,
});

/** The Merged gate before HQ said of the application's release (`mergedGate`). */
export const UNREAD_MERGED_GATE = Atom.make<MergedGateState>({ g: "unread" });

/** The release sheet before HQ listed what a release carries (`releaseSheet`). */
export const UNREAD_RELEASE_SHEET = Atom.make<ReleaseSheetRead>({ s: "reading" });

export const UNREAD_PROJECT_RELEASE = Atom.make({
  known: false,
  offered: false,
  refused: false,
  count: 0,
  inFlight: null,
  suggestion: null,
  failed: null,
  says: null,
  releasers: null,
  asked: null,
  putLiveBy: null,
  fromRoot: false,
  hidden: false,
});
