export default {
  title: "Mate notice",
  area: "Conversation",
  states: [
    { id: "N-mate", label: "Conflict repair notice" },
    { id: "N-mate-repos", label: "Conflict repair notice of a change in two repositories" },
    { id: "N-checks", label: "GitHub's checks failed on a change" },
    { id: "N-checks-many", label: "Many of GitHub's checks failed, one with a long name" },
    { id: "N-checks-unread", label: "GitHub's checks failed, with none listed" },
    {
      id: "N-merged-checks",
      label: "Merged unchecked, and GitHub's checks on the merged code then failed",
    },
    {
      id: "N-merged-checks-unread",
      label: "Merged unchecked, and its checks on the merged code were not read",
    },
    { id: "N-repair-dropped", label: "Dropped after a conflict notice" },
    { id: "N-repair-merged", label: "Merged after a conflict notice" },
    { id: "N-commented", label: "A comment told to the Mate" },
    { id: "N-setup-working", label: "Setup failure while the Mate still works" },
    { id: "N-setup-resting", label: "Setup failure offered for repair" },
    { id: "N-woke-working", label: "A run the checks notice woke, still working" },
    { id: "N-woke-ended", label: "A run the checks notice woke, ended" },
    { id: "N-service", label: "A service of a new Mate that did not build" },
    {
      id: "N-woke-service-working",
      label: "A run the notice of an unbuilt service woke, still working",
    },
    { id: "N-woke-service-ended", label: "A run the notice of an unbuilt service woke, ended" },
    { id: "N-woke-task-working", label: "A run its own background command woke, still working" },
    { id: "N-woke-task-ended", label: "A run its own background command woke, ended" },
    { id: "N-limit-continued", label: "Continue on a usage limit, its resume starting" },
    {
      id: "N-limit-continued-on-another",
      label: "Continue on another agent after a usage limit, its resume starting",
    },
    {
      id: "N-signed-in-again",
      label: "A task's brief started again after its person signed in again",
    },
    {
      id: "N-steer-compact-working",
      label: "A turn ends past a steered message, the compaction after it working on it",
    },
    {
      id: "N-steer-compact-ended",
      label: "A turn ended past a steered message, the compaction after it answered it",
    },
    {
      id: "N-engine-compacting",
      label: "The engine summarises the earlier conversation on its own after a turn",
    },
  ],
} as const;
