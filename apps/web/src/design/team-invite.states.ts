export default {
  title: "Team invitation",
  area: "Settings",
  states: [
    { id: "invite", label: "Invite, empty", shows: "form" },
    { id: "invite-from", label: "Invite from Snap", shows: "form" },
    { id: "invite-details", label: "Invite a guest", shows: "form" },
    { id: "invite-developer", label: "Invite a developer", shows: "form" },
    { id: "invite-as-admin", label: "Invite as admin", shows: "form" },
    { id: "invite-refused", label: "Invite by a reader without permission", shows: "refused" },
    { id: "invite-reading", label: "Invite while the account is still being read", shows: "form" },
    { id: "invite-no-projects", label: "Invite with no projects to pick", shows: "form" },
    { id: "invite-only-project", label: "Invite with the only project preselected", shows: "form" },
    { id: "invite-org-wide", label: "Invite with an organization-wide role", shows: "form" },
    { id: "invite-embedded", label: "Invite inside a project's dialog", shows: "form" },
  ],
} as const;
