import type { ComponentProps } from "react";

import { MateEntriesView } from "~/components/settingsNext/mates/MateEntries";
import { Page } from "~/components/ui/page";
import { mateEntriesFixtures } from "./mate-entries.fixtures";
import states from "./mate-entries.states";
import { defineFlow } from "./mount";

/** The page in the settings page's column. */
function InColumn(props: ComponentProps<typeof MateEntriesView>) {
  return (
    <Page>
      <MateEntriesView {...props} />
    </Page>
  );
}

export default defineFlow(states, {
  view: InColumn,
  frame: "page",
  states: {
    full: { ...mateEntriesFixtures["full"] },
    "new-owner-visits": { ...mateEntriesFixtures["new-owner-visits"] },
    "visitor-ssh": { ...mateEntriesFixtures["visitor-ssh"] },
    "visitor-zerops": { ...mateEntriesFixtures["visitor-zerops"] },
    "visitor-in-now": { ...mateEntriesFixtures["visitor-in-now"] },
    "visitor-last-seen": { ...mateEntriesFixtures["visitor-last-seen"] },
    "team-with-reason": { ...mateEntriesFixtures["team-with-reason"] },
    "team-no-reason": { ...mateEntriesFixtures["team-no-reason"] },
    "team-refused": { ...mateEntriesFixtures["team-refused"] },
    "variable-changed": { ...mateEntriesFixtures["variable-changed"] },
    "deployed-by-person": { ...mateEntriesFixtures["deployed-by-person"] },
    unwatched: { ...mateEntriesFixtures["unwatched"] },
    "changes-unseen": { ...mateEntriesFixtures["changes-unseen"] },
    knock: { ...mateEntriesFixtures["knock"] },
    "silent-now": { ...mateEntriesFixtures["silent-now"] },
    nobody: { ...mateEntriesFixtures["nobody"] },
    "not-kept": { ...mateEntriesFixtures["not-kept"] },
    "no-watcher": { ...mateEntriesFixtures["no-watcher"] },
    failed: { ...mateEntriesFixtures["failed"] },
    stale: { ...mateEntriesFixtures["stale"] },
    older: { ...mateEntriesFixtures["older"] },
    reading: { ...mateEntriesFixtures["reading"] },
    "unknown-kind": { ...mateEntriesFixtures["unknown-kind"] },
    "new-owner": { ...mateEntriesFixtures["new-owner"] },
    colleague: { ...mateEntriesFixtures["colleague"] },
  },
});
