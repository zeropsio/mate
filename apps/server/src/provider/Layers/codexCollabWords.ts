/**
 * What a Codex call does with its agent's subagents, as a person says it while it runs ("Waiting
 * for 3 subagents"): Codex names only the tool (`wait`, `spawnAgent`), never words, and its name
 * never reaches a person. The client says them in the past once the call ended.
 *
 * @module codexCollabWords
 */

/** The fields of Codex's `collabAgentToolCall` item the words are read from. */
export interface CodexCollabCall {
  readonly tool: string;
  readonly receiverThreadIds: ReadonlyArray<string>;
}

const WORDS: Readonly<Record<string, string>> = {
  spawnAgent: "Starting a subagent",
  sendInput: "Writing to a subagent",
  sendMessage: "Writing to a subagent",
  followupTask: "Writing to a subagent",
  resumeAgent: "Starting a subagent again",
  interruptAgent: "Stopping a subagent",
  closeAgent: "Closing a subagent",
  listAgents: "Checking its subagents",
};

export function codexCollabWords(call: CodexCollabCall): string {
  if (call.tool !== "wait") return WORDS[call.tool] ?? "Working with its subagents";
  // A wait names the subagents it waits on, or none while it waits on all of them.
  const count = call.receiverThreadIds.length;
  if (count === 0) return "Waiting for its subagents";
  return count === 1 ? "Waiting for a subagent" : `Waiting for ${String(count)} subagents`;
}
