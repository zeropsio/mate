import type { ComponentProps } from "react";

import { MateEntriesView } from "~/components/settingsNext/mates/MateEntries";
import { mateEntriesFixtures } from "./mate-entries.fixtures";
import states from "./mate-entries.states";
import { defineFlow } from "./mount";

/** The view in the settings page's column. */
function InColumn(props: ComponentProps<typeof MateEntriesView>) {
  return (
    <div className="mx-auto w-full max-w-4xl p-6 max-sm:p-4">
      <MateEntriesView {...props} />
    </div>
  );
}

export default defineFlow(states, {
  view: InColumn,
  frame: "page",
  states: {
    full: { ...mateEntriesFixtures["full"], section: false },
    "section-full": { ...mateEntriesFixtures["full"], section: true },
    "new-owner-visits": { ...mateEntriesFixtures["new-owner-visits"], section: false },
    "section-new-owner-visits": { ...mateEntriesFixtures["new-owner-visits"], section: true },
    "visitor-ssh": { ...mateEntriesFixtures["visitor-ssh"], section: false },
    "section-visitor-ssh": { ...mateEntriesFixtures["visitor-ssh"], section: true },
    "visitor-zerops": { ...mateEntriesFixtures["visitor-zerops"], section: false },
    "section-visitor-zerops": { ...mateEntriesFixtures["visitor-zerops"], section: true },
    "visitor-in-now": { ...mateEntriesFixtures["visitor-in-now"], section: false },
    "section-visitor-in-now": { ...mateEntriesFixtures["visitor-in-now"], section: true },
    "visitor-last-seen": { ...mateEntriesFixtures["visitor-last-seen"], section: false },
    "section-visitor-last-seen": { ...mateEntriesFixtures["visitor-last-seen"], section: true },
    "team-with-reason": { ...mateEntriesFixtures["team-with-reason"], section: false },
    "section-team-with-reason": { ...mateEntriesFixtures["team-with-reason"], section: true },
    "team-no-reason": { ...mateEntriesFixtures["team-no-reason"], section: false },
    "section-team-no-reason": { ...mateEntriesFixtures["team-no-reason"], section: true },
    "team-refused": { ...mateEntriesFixtures["team-refused"], section: false },
    "section-team-refused": { ...mateEntriesFixtures["team-refused"], section: true },
    "variable-changed": { ...mateEntriesFixtures["variable-changed"], section: false },
    "section-variable-changed": { ...mateEntriesFixtures["variable-changed"], section: true },
    "deployed-by-person": { ...mateEntriesFixtures["deployed-by-person"], section: false },
    "section-deployed-by-person": { ...mateEntriesFixtures["deployed-by-person"], section: true },
    unwatched: { ...mateEntriesFixtures["unwatched"], section: false },
    "section-unwatched": { ...mateEntriesFixtures["unwatched"], section: true },
    "changes-unseen": { ...mateEntriesFixtures["changes-unseen"], section: false },
    "section-changes-unseen": { ...mateEntriesFixtures["changes-unseen"], section: true },
    knock: { ...mateEntriesFixtures["knock"], section: false },
    "section-knock": { ...mateEntriesFixtures["knock"], section: true },
    "silent-now": { ...mateEntriesFixtures["silent-now"], section: false },
    "section-silent-now": { ...mateEntriesFixtures["silent-now"], section: true },
    nobody: { ...mateEntriesFixtures["nobody"], section: false },
    "section-nobody": { ...mateEntriesFixtures["nobody"], section: true },
    "not-kept": { ...mateEntriesFixtures["not-kept"], section: false },
    "section-not-kept": { ...mateEntriesFixtures["not-kept"], section: true },
    "no-watcher": { ...mateEntriesFixtures["no-watcher"], section: false },
    "section-no-watcher": { ...mateEntriesFixtures["no-watcher"], section: true },
    failed: { ...mateEntriesFixtures["failed"], section: false },
    "section-failed": { ...mateEntriesFixtures["failed"], section: true },
    stale: { ...mateEntriesFixtures["stale"], section: false },
    "section-stale": { ...mateEntriesFixtures["stale"], section: true },
    older: { ...mateEntriesFixtures["older"], section: false },
    "section-older": { ...mateEntriesFixtures["older"], section: true },
    reading: { ...mateEntriesFixtures["reading"], section: false },
    "section-reading": { ...mateEntriesFixtures["reading"], section: true },
    "unknown-kind": { ...mateEntriesFixtures["unknown-kind"], section: false },
    "section-unknown-kind": { ...mateEntriesFixtures["unknown-kind"], section: true },
    "new-owner": { ...mateEntriesFixtures["new-owner"], section: false },
    "section-new-owner": { ...mateEntriesFixtures["new-owner"], section: true },
    colleague: { ...mateEntriesFixtures["colleague"], section: false },
    "section-colleague": { ...mateEntriesFixtures["colleague"], section: true },
  },
});
