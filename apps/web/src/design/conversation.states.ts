const helpers = [
  { id: "helpers-running", label: "A running helper alongside Tasks" },
  { id: "helpers-after-turn", label: "Helpers after the turn, one needing you, one failed" },
  { id: "helpers-working-after-turn", label: "A helper still working after the turn" },
  { id: "helpers-waiting", label: "A helper waiting after the turn" },
  { id: "helpers-watched", label: "A colleague reading a helper's wait" },
  { id: "helpers-many", label: "Thirty helpers in one line" },
  { id: "helpers-done", label: "Every helper finished while the turn still runs" },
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
    { id: "change-refused", label: "A draft opened after failed attempts in its work log" },
    { id: "change-unresolved", label: "A draft the Mate couldn't prepare for review" },
    { id: "change-limit", label: "A draft refused by the open limit" },
    {
      id: "one-draft-held",
      label: "One draft: the held Draft's note under the turn that moved it",
    },
    { id: "one-draft-checking", label: "One draft: Merge pressed, its check running" },
    { id: "one-draft-merged", label: "One draft: the Draft merged" },
    { id: "one-draft-merged-unread", label: "One draft: merged, before its detail says so" },
    { id: "asks-settled", label: "The turn's asks answered, each its card under the answer" },
    { id: "asks-open", label: "An ask still open under the answer beside answered ones" },
    { id: "asks-watched", label: "A watcher reading what became of the turn's asks" },
    { id: "answer-pictures", label: "A Mate's answer with two screenshots, side by side" },
    ...helpers,
    ...jobs,
    ...refusals,
  ],
} as const;
