const org = "Organization › Voice and pictures";
const you = "You › Voice and pictures";
const usage = "Usage › Pictures and videos";

export default {
  title: "Voice and pictures: the keys",
  area: "Settings",
  states: [
    { id: "org-both", group: org, label: "Both keys, Mira gave them" },
    { id: "org-managing", group: org, label: "The OpenRouter key opened" },
    { id: "org-calls", group: org, label: "The OpenAI key opened, for calls alone" },
    { id: "org-asked", group: org, label: "No key yet, two people ask" },
    { id: "org-not-giver", group: org, label: "An Owner who did not give the key" },
    { id: "org-none", group: org, label: "No key yet" },
    { id: "org-adding", group: org, label: "An OpenRouter key being added" },
    { id: "org-trouble", group: org, label: "OpenRouter has no credit left" },
    { id: "you-own", group: you, label: "Ana's own OpenRouter key" },
    { id: "you-none", group: you, label: "No key of her own" },
    { id: "usage", group: usage, label: "The organisation's month" },
    { id: "usage-day", group: usage, label: "One day pressed" },
    { id: "usage-member", group: usage, label: "A member's own month" },
  ],
} as const;
