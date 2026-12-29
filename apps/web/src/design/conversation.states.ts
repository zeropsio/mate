const helpers = [
  { id: "helpers-running", label: "A running subagent alongside Tasks" },
  { id: "helpers-after-turn", label: "Subagents after the turn, one needing you, one failed" },
  { id: "helpers-working-after-turn", label: "A subagent still working after the turn" },
  { id: "helpers-waiting", label: "A subagent waiting after the turn" },
  { id: "helpers-watched", label: "A colleague reading a subagent's wait" },
  { id: "helpers-many", label: "Thirty subagents in one line" },
  { id: "helpers-done", label: "Every subagent finished while the turn still runs" },
] as const;

const jobs = [
  { id: "jobs-running", label: "Two jobs running after the answer" },
  { id: "jobs-one-finished", label: "One job finished, one running" },
  { id: "jobs-one-failed", label: "A job failed beside one running and one finished" },
  { id: "jobs-all-finished", label: "Every job finished" },
  { id: "jobs-many", label: "Five jobs, folded behind their count" },
] as const;

const refusals = [
  { id: "call-refused-working", label: "A refused call while the Mate works on it" },
  { id: "call-refused-ended", label: "A refused call standing after its run ended" },
  {
    id: "workflow-calls-ended",
    label: "A run whose workflow calls all went through, its worked line saying what they did",
  },
] as const;

export default {
  title: "Conversation",
  area: "Conversation",
  states: [
    { id: "watcher", label: "Watching a teammate's conversation" },
    { id: "watcher-shared-name", label: "Watching a teammate with a shared name" },
    {
      id: "watcher-stopped",
      label: "Watching a teammate whose Mate is stopped: Start is here too",
    },
    { id: "not-delivered", label: "Two messages that did not arrive, no reason known" },
    { id: "change-refused", label: "A draft opened on a later try" },
    { id: "change-unresolved", label: "A draft the Mate couldn't prepare for review" },
    { id: "change-limit", label: "A draft refused by the open limit" },
    {
      id: "carried-draft",
      label: "A Draft another one's landing carried: its ended row says it merged with it",
    },
    { id: "asks-settled", label: "The turn's asks answered, each its card under the answer" },
    { id: "asks-open", label: "An ask still open under the answer beside answered ones" },
    { id: "asks-watched", label: "A watcher reading what became of the turn's asks" },
    { id: "put-at-item", label: "A task put on the Board, under the answer it was put at" },
    { id: "answer-pictures", label: "A Mate's answer with two screenshots, side by side" },
    {
      id: "answer-remote-picture",
      label: "A Mate's screenshot beside a picture from another site, not loaded until asked",
    },
    { id: "answer-try", label: "An answer ending on Try it, a press that opens what it built" },
    { id: "context", label: "Context beside Send" },
    { id: "context-open", label: "Context usage and actions" },
    { id: "context-hint", label: "Context marked for a long conversation" },
    { id: "context-hint-open", label: "Context opens with the dot beside the hint" },
    { id: "context-hint-seen", label: "Pie's dot cleared, hint and dot still in Context" },
    { id: "context-unavailable", label: "Why Summarise is unavailable" },
    ...helpers,
    ...jobs,
    ...refusals,
  ],
} as const;
