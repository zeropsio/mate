const detail = <const Id extends string>(id: Id, label: string) =>
  ({ id, label, shows: "detail" }) as const;

export default {
  title: "Project Settings / Mates",
  area: "Settings",
  states: [
    { id: "one", label: "One Mate, no automated Mates", shows: "list" },
    { id: "many-automated", label: "Mates and automated Mates", shows: "list" },
    { id: "reader", label: "Mates with read access", shows: "list" },
    detail("mate-page", "Mate ready to try"),
    detail("coming", "Mate being set up"),
    { id: "empty", label: "Project without Mates", shows: "list" },
    { id: "reading", label: "Mates arriving from HQ", shows: "loading" },
    { id: "hq-unavailable", label: "HQ unavailable", shows: "failure" },
    detail("restarting", "Restart underway"),
    detail("restart-failed", "Restart failed"),
    detail("stopped", "Stopped Mate"),
    detail("sign-in-needed", "Sign-in needed"),
    detail("read-only", "Colleague’s Mate"),
    detail("automated", "Automated Mate"),
    detail("deletion-stopped", "Deletion stopped"),
  ],
} as const;
