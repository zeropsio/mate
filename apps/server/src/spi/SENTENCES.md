next: SP12

- SP1 — A tool item the bus recognizes reaches its subscribers with the tool call's name and result text added, and every other event reaches them unaltered, in the order the provider published them
- SP2 — A tool item whose data the bus cannot read still reaches its subscribers, without a tool call, and every occurrence is reported on the enrichment-failure stream with its event id, provider and item type
- SP3 — A provider update waits while any session is opening, running or on a turn, failed ones included; an idle session, or one that failed with no turn open, lets it go. Breaks: one failed run keeps its Mate from every release, the release that fixes it among them.
- SP4 — A remote MCP server's sign-in is answered by a listener in the container only when its redirect is a plain-http loopback address; any other goes back through the Mate's page
- SP5 — Claude turn usage counts its own and its child models' tokens and cost once, from the native ledger, without restored history or the assistant, Task and main-only meters
- SP6 — An OpenCode turn counts each step once under the model that ran it, subagents included; a step without a cost leaves its model's cost unknown, never free
- SP7 — A Codex turn counts each of its own responses once, and conflicting retries fail instead of inflating the count
- SP8 — A provider session whose open turn the engine leaves to the restart holds no update, while another session with a turn open still holds it. Breaks: a question waiting on its person keeps its Mate from every release through its live session.
- SP9 — A person's Claude thread gets the policy's tools for it as a tool server of its own beside zcp's, and a crewmate's thread only the tools its profile carries
- SP10 — A declined ACP call carries the refusal's words its agent was told as a failed result; breaks: a refused call shows as declined with no words
- SP11 — An MCP call Antigravity names whole in its input is that server's tool, and its input is the tool's arguments alone; breaks: a Zerops call reaches the client wrapped in its server and tool names, so a Draft the Mate opens is never recognized and gets no card
