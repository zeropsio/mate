export const automatedKey = { organization: "Acme" } as const;

export const amosAgents = {
  owner: "Jonah’s",
  signIn: { kind: "signed-in", viewerCanRun: false, signedInAgents: ["codex"] },
} as const;

export const automatedMateRow = {
  spent: "$12.40 this month",
  owner: "Yours",
  signIn: { kind: "without-sign-in", agentReady: false, signedInAgents: [] },
  automatedKey,
} as const;

const errorLine =
  "Payment Required: You have exhausted your budget. Please add funds to continue using the API.";

export const stoppedWork = {
  name: "Pax",
  errorLine,
  row: automatedMateRow,
  chip: { label: "Work stopped", tone: "danger", needsAttention: true, stoppedReason: errorLine },
  rowLine: `${automatedMateRow.spent} · ${automatedMateRow.owner} · Stopped: the model account is out of credit`,
  detailLine: `${errorLine} · ${automatedMateRow.owner}`,
} as const;
