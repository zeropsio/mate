export default {
  title: "An address that names its organization",
  area: "Conversation",
  states: [
    { id: "organization-opening", label: "An organization's link opens it first" },
    { id: "organization-not-a-member", label: "The signed-in account is not its member" },
    {
      id: "conversation-opening",
      label: "A notification's conversation opens its organization first",
    },
    { id: "conversation-not-a-member", label: "The person left the conversation's organization" },
  ],
} as const;
