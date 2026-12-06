next: CS10

- CS1 — A standalone usage command opens the usage panel while the conversation is busy; breaks: the composer silently refuses access to usage during a send.
- CS2 — A standalone MCP command opens the MCP panel even without turn admission; breaks: the person cannot reach MCP while their Mate waits to sign in.
- CS3 — A Codex feedback command with a session sends its reason as feedback during a run; breaks: private feedback goes to the conversation instead.
- CS4 — A queued replay leaves an unanswered question untouched; breaks: the replay advances the person's question without their answer.
- CS5 — A follow-up set to queue enters the Mate's queue while a turn is running; breaks: new work goes into the running turn instead of waiting.
- CS6 — A message to a working crewmate goes to the crew engine under that crewmate's handle; breaks: the chat bypasses the crew's task and turn admission.
- CS7 — A follow-up set to steer enters the running turn; breaks: the agent finishes the turn before hearing the correction.
- CS8 — A merged change navigation no longer lists keeps its row in the conversation when HQ links it to a Board task, so its card stands in the task's chapter, and a dropped task change has none; breaks: the work card vanishes from its chapter the moment Merge lands
- CS9 — A crew's run given a Board task stands as its own card at the foot of that task's chapter in the conversation it reports to, beside the Mate's own turn on the same task, and holds the anchor its ask is revealed by; breaks: the Mate's own work on the task leaves the crew's run with no card, so its plan ask and Stop are out of reach
- CS+1 — The bar over a conversation names the task whose chapter the top of the view stands in, and none while that chapter's card is at the top or over a turn no task opened; breaks: a question asked after a task's turn stands under that task's bar, or scrolled into an older chapter the bar names a newer task
