import { ArchiveView, type ArchiveViewProps } from "~/components/settings/ArchiveSettings";

import {
  archiveLongNames,
  archiveMany,
  archiveNoneConnected,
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
    unread: archiveUnread,
    refused: archiveRefused,
    "long-names": archiveLongNames,
    "none-connected": archiveNoneConnected,
  },
});
