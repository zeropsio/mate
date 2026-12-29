import { ArchiveView, type ArchiveViewProps } from "~/components/settings/ArchiveSettings";

import {
  archiveAllAway,
  archiveLeft,
  archiveLongNames,
  archiveMany,
  archiveMore,
  archiveNothing,
  archiveOne,
  archiveReading,
  archiveRefused,
  archiveUnread,
} from "./archive.fixtures";
import states from "./archive.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], ArchiveViewProps>(states, {
  view: ArchiveView,
  frame: "page",
  states: {
    many: archiveMany,
    one: archiveOne,
    nothing: archiveNothing,
    reading: archiveReading,
    more: archiveMore,
    unread: archiveUnread,
    refused: archiveRefused,
    left: archiveLeft,
    "long-names": archiveLongNames,
    "all-away": archiveAllAway,
  },
});
