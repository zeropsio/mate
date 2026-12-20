export default {
  title: "Needs you",
  area: "Menu",
  states: [
    { id: "failed-and-waits", label: "A failed change and a stopped Mate among what waits" },
    { id: "p73-across-mates", label: "Two asks across Mates, the list open" },
    { id: "p62-release-ready", label: "A ready release: never a need" },
    { id: "p98-release-failed", label: "A release the viewer pressed that failed" },
    { id: "rollback-asked", label: "A developer asked the viewer to roll back" },
    { id: "every-kind", label: "One of every kind that waits" },
    { id: "held-broken", label: "A held task says which need broke" },
    { id: "one-mate-newest", label: "One Mate's three Drafts, newest first" },
    { id: "long-day", label: "A long day: four changes one press frees, twelve sign-ins folded" },
    { id: "long-day-opened", label: "A long day, its folds open" },
  ],
} as const;
