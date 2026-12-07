next: CS19

- CS1 — A standalone usage command opens the usage panel while the conversation is busy; breaks: the composer silently refuses access to usage during a send.
- CS2 — A standalone MCP command opens the MCP panel even without turn admission; breaks: the person cannot reach MCP while their Mate waits to sign in.
- CS3 — A Codex feedback command with a session sends its reason as feedback during a run; breaks: private feedback goes to the conversation instead.
- CS4 — A queued replay leaves an unanswered question untouched; breaks: the replay advances the person's question without their answer.
- CS5 — A follow-up set to queue enters the Mate's queue while a turn is running; breaks: new work goes into the running turn instead of waiting.
- CS6 — A message to a working crewmate goes to the crew engine under that crewmate's handle; breaks: the chat bypasses the crew's task and turn admission.
- CS7 — A follow-up set to steer enters the running turn; breaks: the agent finishes the turn before hearing the correction.
- CS8 — A merged change navigation no longer lists keeps its row in the conversation when HQ links it to a Board task, so its card stands in the task's chapter, and a dropped task change has none; breaks: the work card vanishes from its chapter the moment Merge lands
- CS9 — A crew's run given a Board task stands as its own card at the foot of that task's chapter in the conversation it reports to, beside the Mate's own turn on the same task, and holds the anchor its ask is revealed by; breaks: the Mate's own work on the task leaves the crew's run with no card, so its plan ask and Stop are out of reach
- CS10 — The bar over a conversation names the task whose chapter the top of the view stands in, and none while that chapter's card is at the top or over a turn no task opened; breaks: a question asked after a task's turn stands under that task's bar, or scrolled into an older chapter the bar names a newer task
- CS11 — A crew run's end report standing right under its own run's card, with nothing but dated lines between, is that card's one line, and a report with a turn between it and its run's card, or with no card of its run here, is a card of its own; breaks: a finished run says itself twice in a row, as its card and as its report
- CS12 — A message sent while a notice stands at the conversation's end arrives at the end, above the notice, and never joins as history; breaks: the sent message is placed in one frame and the column jumps instead of gliding
- CS13 — A turn's change card is anchored to the row that draws it, the answer under whose words it stands, so a row of the Needs you list goes to that row and finds the card in it; breaks: the list goes to the turn's work line above a long answer, the card stays under the composer and never rings
- CS14 — A line of time, a day's or a pause's, stands only before a row it dates: one whose entry drew no row, left last or with only the end's notices after it, is not drawn; breaks: a conversation ends in a date line with nothing under it
- CS15 — When earlier turns land above the conversation, the row that holds the reader's place is the first row in sight of the turns read, which begin at their first message: never a line of time, nor a row kept from earlier turns above them, which joins its turn far above; breaks: the reader is thrown thousands of pixels, following a kept approval or a day line to where it now stands
- CS16 — The tray keeps a carried-over helper that ends at or after the turn starts, and stands as done until the turn ends; breaks: a helper drops out of the tray as soon as it finishes
- CS17 — An open request keeps its waiting helper in the tray below the answer without background liveness; breaks: the helper is treated as cut off when the turn ends and its card is out of reach
- CS18 — When helpers wait and fail together the tray names neither and opens their list; breaks: the press chooses a single helper when several need attention
