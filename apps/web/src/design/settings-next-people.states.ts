import type { TeamView } from "~/components/settings/teamSettings.logic";

function state<Id extends string, Kind extends TeamView["kind"]>(
  id: Id,
  label: string,
  shows: Kind,
) {
  return { id, label, shows };
}

export default {
  title: "Organization People",
  area: "Settings",
  states: [
    state("members", "Members and invitations", "people"),
    state("admin", "Admin reading People", "people"),
    state("read-only", "Member reading People", "people"),
    state("reading", "Reading members", "reading"),
    state("partial", "Project counts arriving", "people"),
    state("failed", "Member read failed", "unreadable"),
    state("refused", "Member read refused", "unreadable"),
    state("empty", "No members", "people"),
    state("ops", "Access changes", "people"),
    state("resend-sending", "Sending an invitation again", "people"),
    state("resend-refused", "Send again refused", "people"),
    state("resend-unnamed", "No account to resend to", "people"),
  ],
} as const;
