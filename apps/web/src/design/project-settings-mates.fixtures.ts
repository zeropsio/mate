export const automatedKey = { agent: "Claude Code", organization: "Acme" } as const;

const errorLine =
  "Payment Required: You have exhausted your budget. Please add funds to continue using the API.";
const row = { spent: "$12.40 this month", owner: "Yours", automatedKey } as const;

export const stoppedWork = {
  name: "Pax",
  errorLine,
  row,
  chip: { label: "Work stopped", tone: "danger", needsAttention: true, stoppedReason: errorLine },
  rowLine: `${row.spent} · ${row.owner} · Stopped: the model account is out of credit`,
  detailLine: `${errorLine} · ${row.owner}`,
} as const;
