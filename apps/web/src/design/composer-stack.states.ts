export default {
  title: "Composer stack",
  area: "Conversation",
  states: [
    { id: "stack-two-proposals", label: "Two Board proposals and a Draft" },
    { id: "stack-in-view", label: "A proposal's card and a change's box in view" },
    { id: "stack-everything", label: "Approval, crew, proposals and changes at once" },
    { id: "proposals-open", label: "Proposals opened together" },
    { id: "proposals-putting", label: "One Put on board pressed" },
    { id: "proposals-put", label: "One put, one still waiting" },
  ],
} as const;
