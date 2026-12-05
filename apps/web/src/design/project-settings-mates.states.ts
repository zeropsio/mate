const detail = <const Id extends string>(id: Id, label: string) =>
  ({ id, label, shows: "detail" }) as const;

export default {
  title: "Project Settings / Mates",
  area: "Settings",
  states: [
    { id: "list", label: "Mates and add doors", shows: "list" },
    { id: "coming", label: "Mate being set up", shows: "list" },
    { id: "empty", label: "Project without Mates", shows: "list" },
    { id: "reading", label: "Mates arriving from HQ", shows: "loading" },
    { id: "hq-unavailable", label: "HQ unavailable", shows: "failure" },
    detail("running", "Running Mate"),
    detail("update-offered", "Update offered"),
    detail("restarting", "Restart underway"),
    detail("restart-failed", "Restart failed"),
    detail("stopped", "Stopped Mate"),
    detail("sign-in-needed", "Sign-in needed"),
    detail("read-only", "Colleague’s Mate"),
    detail("automated", "Automated Mate"),
    detail("deletion-stopped", "Deletion stopped"),
  ],
} as const;
