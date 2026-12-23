/**
 * What the agent that started a Codex subagent is told once a person stopped that subagent alone.
 *
 * Codex mails an agent the end of each subagent it started, which is also what ends its wait for
 * them, but sends nothing for one that was interrupted: the wait then runs out again and again, and
 * its agent takes the work for finished or does it itself. This is that mail, in Codex's own shape
 * (`thread/inject_items` hands an `agent_message` between two agents to their mailbox): read by the
 * turn that runs, or with the next one.
 *
 * @module codexStoppedMail
 */

import { STOPPED_ALONE } from "../stoppedAlone.ts";

interface CodexAgentAddress {
  readonly agentThreadId: string;
  /** `/root/ash`: who it is among its thread's agents. Codex's older subagents have none. */
  readonly agentPath: string | undefined;
}

const ROOT_PATH = "/root";

/** The mail and the thread it goes to; null for a subagent without an address, which gets none. */
export function codexStoppedMail(
  stopped: CodexAgentAddress,
  agents: Iterable<CodexAgentAddress>,
  rootThreadId: string,
) {
  const author = stopped.agentPath;
  if (author === undefined) return null;
  const recipient = author.slice(0, author.lastIndexOf("/"));
  // A path is taken again once its subagent is gone: the latest of that name is the one there now.
  const threadId =
    recipient === ROOT_PATH
      ? rootThreadId
      : [...agents].findLast((agent) => agent.agentPath === recipient)?.agentThreadId;
  if (threadId === undefined) return null;
  return {
    threadId,
    items: [
      {
        type: "agent_message",
        author,
        recipient,
        content: [
          {
            type: "input_text",
            text: `Message Type: FINAL_ANSWER\nTask name: ${recipient}\nSender: ${author}\nPayload:\nThe person stopped this agent before it finished. ${STOPPED_ALONE}`,
          },
        ],
      },
    ],
  };
}
