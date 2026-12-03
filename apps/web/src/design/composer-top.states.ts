export default {
  title: "Composer top",
  area: "Conversation",
  states: [
    { id: "context-archive", label: "Archive and start fresh" },
    { id: "stack-two-proposals", label: "Two Board proposals and a Draft" },
    { id: "stack-in-view", label: "A proposal’s card in view above Work status" },
    { id: "stack-everything", label: "Approval, crew, proposals and Work status at once" },
    { id: "stack-arrives", label: "A proposal arrives over a waiting Draft" },
    { id: "proposals-open", label: "Proposals opened together" },
    { id: "proposals-putting", label: "One Put on board pressed" },
    { id: "proposals-put", label: "One put, one still waiting" },
  ],
} as const;
