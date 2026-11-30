import type { HqActivityEntry } from "@t3tools/shared/hqActivity";
import type { ComponentProps } from "react";
import type { ActivityPageView } from "~/components/settings/ActivitySettings";

import { minutesAgo } from "./time.fixtures";

const opened = {
  id: "opened",
  at: minutesAgo(18),
  action: "opened",
  outcome: "ok",
  actor: { kind: "person", userId: "avery-w" },
  appId: "sprig",
  repo: "web",
  number: 3,
  subjectId: null,
  subjectLabel: "Add a contact page",
  sha: null,
} satisfies HqActivityEntry;

const members = new Map([
  ["avery-w", "Avery Park (avery@studio.example)"],
  ["avery-b", "Avery Park (avery@sprig.example)"],
]);

export const sharedNameActivity = {
  before: null,
  names: { person: (id) => members.get(id), project: () => undefined },
  last: true,
  onOlder: () => {},
  again: () => {},
  read: {
    state: "known",
    stale: false,
    page: {
      entries: [
        {
          ...opened,
          id: "merged",
          at: minutesAgo(7),
          action: "merged",
          actor: { kind: "person", userId: "avery-b" },
        },
        opened,
      ],
      next: null,
    },
  },
} satisfies ComponentProps<typeof ActivityPageView>;
