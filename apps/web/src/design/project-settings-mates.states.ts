function leadState<const Id extends string>(id: Id, label: string) {
  return { id, label, shows: "detail" } as const;
}

export default {
  title: "Project Settings / Mates",
  area: "Settings",
  states: [
    { shows: "list", id: "one", label: "One Mate, no automated Mates" },
    { shows: "list", id: "many-automated", label: "Mates and automated Mates" },
    { shows: "list", id: "move-stopped", label: "Mate whose move stopped" },
    { shows: "list", id: "work-stopped", label: "Automated Mate whose work stopped" },
    { shows: "list", id: "reader", label: "Mates with read access" },
    { shows: "list", id: "empty", label: "Project without Mates" },
    { shows: "loading", id: "reading", label: "Mates arriving from HQ" },
    { shows: "failure", id: "hq-unavailable", label: "HQ unavailable" },

    { shows: "detail", id: "mate-page", label: "Your running Mate" },
    {
      shows: "detail",
      id: "agent-states",
      label: "Agent accounts, expired sign-in, project key, waiting for a code and OpenCode keys",
    },
    { shows: "detail", id: "read-only", label: "Colleague’s Mate" },
    { shows: "detail", id: "automated", label: "Automated Mate" },
    { shows: "detail", id: "working", label: "Working Mate" },
    { shows: "detail", id: "needs-you", label: "Mate waiting on you" },
    { shows: "detail", id: "waits-on", label: "Mate waiting on a colleague" },
    { shows: "detail", id: "paused", label: "Mate paused on a usage limit" },
    { shows: "detail", id: "sign-in-needed", label: "Sign-in needed" },
    { shows: "detail", id: "coming", label: "Mate being set up" },
    { shows: "detail", id: "connecting", label: "Connecting to a Mate" },
    { shows: "detail", id: "not-answering", label: "Mate not answering" },
    { shows: "detail", id: "updating", label: "Mate updating" },
    { shows: "detail", id: "restarting", label: "Restart underway" },
    { shows: "detail", id: "restart-failed", label: "Restart failed" },
    { shows: "detail", id: "stopped", label: "Stopped Mate" },
    { shows: "detail", id: "deleting", label: "Mate being deleted" },
    { shows: "detail", id: "deletion-stopped", label: "Deletion stopped" },
    { shows: "detail", id: "move-stopped-detail", label: "Move waiting for Continue" },
    { shows: "detail", id: "work-stopped-detail", label: "Automated Mate with stopped work" },

    { shows: "mate-loading", id: "mate-loading", label: "Mate settings arriving" },
    { shows: "mate-unavailable", id: "mate-missing", label: "Mate no longer here" },
    { shows: "mate-unavailable", id: "mate-no-access", label: "Mate with no access" },
    { shows: "mate-unavailable", id: "mate-unavailable", label: "Mate settings unavailable" },

    leadState("lead-calm", "Mate current, computer live"),
    leadState("lead-checking", "Checking for updates"),
    leadState("lead-checked", "Checked and up to date"),
    leadState("lead-check-failed", "Update check failed"),
    leadState("lead-update-waits", "Mate update available"),
    leadState("lead-update-together", "Two updates available"),
    leadState("lead-updated", "Updated Mate answers"),
    leadState("lead-update-failed", "Mate update failed"),
    leadState("lead-computer-failed", "Computer read failed"),
    leadState("lead-start-failed", "Start failed"),
  ],
} as const;
