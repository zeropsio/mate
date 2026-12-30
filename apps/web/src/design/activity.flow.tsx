import { ActivityPagesView } from "~/components/settings/ActivitySettings";

import {
  crewActivity,
  diagnosticActivity,
  emptyActivity,
  failedActivity,
  olderActivity,
  olderFailedActivity,
  olderReadingActivity,
  peopleActivity,
  peopleEmptyActivity,
  productNameActivity,
  readingActivity,
  sharedNameActivity,
  staleActivity,
  visitsActivity,
  withheldActivity,
} from "./activity.fixtures";
import states from "./activity.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ActivityPagesView,
  frame: "page",
  states: {
    day: crewActivity,
    "people-acts": peopleActivity,
    reading: readingActivity,
    failed: failedActivity,
    withheld: withheldActivity,
    empty: emptyActivity,
    "people-empty": peopleEmptyActivity,
    stale: staleActivity,
    older: olderActivity,
    "older-reading": olderReadingActivity,
    "older-failed": olderFailedActivity,
    "shared-name": sharedNameActivity,
    "product-names": productNameActivity.props,
    "diagnostic-sessions": diagnosticActivity,
    visits: visitsActivity,
  },
});
