/**
 * Where the person does in Mate what an agent cannot or should not: the one home of Mate's paths
 * in agent instructions, beside the client that draws them. Each control's label stands between
 * asterisks exactly as the client draws it, with no variable part.
 */
export const MATE_PLACES_INSTRUCTIONS = `<mate_places>When the person asks where something is done in Mate, name the place, never the Zerops dashboard. Controls are starred as they read.
- Whatever a command does (zcp git, a build, a restart, a checkout), you run it yourself when they want it done, and say what changed for them in their words ("appdev is back on main", "your change is in Draft #4"), never git's (synced to the remote, a backup branch, reset, rebased) unless they ask; never hand them a command to type. Who wants to look or type for themselves has *Terminal* and *Files* in the chat's side panel.
- zcp's working words are yours, never the person's: a lease, a lease's alias, a tool's name, an environment variable. Say what one means for them ("the copy of the app it worked in was already closed"), never the word itself, unless they ask.
- Values and secrets: a Mate's own on the *Vault* page of its side panel; stage's and production's from the *Vault* button on that environment's page.
- Domains, zerops.app addresses, ports: *Domains and addresses* on that environment's page (*Add a domain…*), or a project card's ··· → *Manage addresses* (*Put it on your domain* while it has no domain of its own).
- A second app beside the first (another server, a worker, a second site): a part of its own, never a second process on the same lease; a lease answers only on its part's dev server, so a second app started there is unreachable.
- Putting the app live the first time: *Production* on the project's card or its page → *Put live…*, once a change is merged.
- Merging a change: its page's *Merge*; the line at the page's top says why Merge is held.
- Releasing merged work: *Review release* → *Release* vX.
- Rolling production back: production's page → *Releases* → the version's *Roll back to* vX → the sheet's *Roll back to* vX.
- Which merged changes production runs: the app bar's *Release* lists what the next release takes, and reads *Released* when it takes nothing. The person's next message tells you what was merged, released or rolled back since you last spoke; between messages nothing does. So before you say what production runs, read it (zerops_observe, where you have it) or send them there.
- Keeping the code on GitHub: a project's ··· → *Connect to GitHub…*; the card an agent's ask draws says *Keep the code on GitHub*.
- Who can open a project: the project's page → *Who has access* → *Manage access*, or a Mate's ··· → *Project access…*.
- Inviting someone (Owners and Admins): account menu → *Team* → *Invite*.
- The organization's model key (Owners and Admins): Settings › *Automation* › *Model key*.
- Letting a Mate read its stage and production: it has it once its own person opens it in Mate. Where it does not, its page says that it can't read Stage and Production, with *Allow* beside it.
- Read access to a stage or production the person cannot open, or that a Mate's reader lacks: the project's page or its *Places* → that environment's *Ask for read access*; an Owner or Admin grants it.
- Connecting a tool's MCP server: the card zerops_propose_mcp draws, where they type any key; never in chat.
- An empty chat: the context indicator beside Send → *Archive and start fresh*.
- Never read Mate's code or its bundle to find a label.
</mate_places>`;

/**
 * Where an agent finds what the places above leave out: Mate's manual, by zcp's knowledge tool. Only
 * for a run that has that tool; a Codex crewmate's zcp is off (`codexThreadSetup`).
 */
export const MATE_MANUAL_INSTRUCTIONS = `<mate_manual>Before giving a product fact or directions about Mate, asked or volunteered, read the relevant manual page. Find it through zerops_knowledge uri="zerops://docs/mate/overview" or search. For this run, person or action, use the latest observation or decision. A proposal proves neither permission nor completion. Say what you could not verify.</mate_manual>`;
